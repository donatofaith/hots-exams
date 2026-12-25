import { useCallback, useEffect, useState } from "react";
import { messageOf, request, RequestError } from "../api";
import { logOut, Notice } from "../Root";
import { countdown, day, plural, shortDay, syncClock, time, useNow } from "../time";
import ExamPage, { type Paper } from "./ExamPage";

type Exam = {
  id: string; title: string; course: string; opens: string; closes: string; minutes: number; questions: number;
  attemptId: string | null; submittedAt: string | null; state: "upcoming" | "open" | "started" | "submitted";
  result: { score: number; total: number; passMark: number } | null;
};
type Home = { name: string; now: string; exams: Exam[] };
const at = (iso: string) => new Date(iso).getTime();

export default function StudentApp() {
  const [home, setHome] = useState<Home | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await request<{ data: Home }>("/api/student");
      syncClock(data.now); setHome(data); setError("");
    } catch (cause) {
      if (cause instanceof RequestError && (cause.status === 401 || cause.status === 403)) return window.location.reload();
      setError(messageOf(cause));
    }
  }, []);
  useEffect(() => {
    if (paper) return;
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    const back = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [load, paper]);

  async function start(exam: Exam) {
    if (starting) return;
    setStarting(true); setError("");
    try {
      const { data } = await request<{ data: Paper }>("/api/student", { action: "start", examId: exam.id });
      syncClock(data.now); setPaper(data); window.scrollTo(0, 0);
    } catch (cause) { await load(); setError(messageOf(cause)); }
    finally { setStarting(false); }
  }

  if (paper) return <ExamPage paper={paper} onDone={() => { setPaper(null); window.scrollTo(0, 0); }} />;
  if (!home) return error ? <Notice title="We couldn’t connect" text={error} action={load} label="Try again" /> : <Notice title="Loading…" />;
  return <HomeScreen home={home} error={error} starting={starting} start={start} />;
}

function HomeScreen({ home, error, starting, start }: { home: Home; error: string; starting: boolean; start: (e: Exam) => void }) {
  const now = useNow();
  const [rules, setRules] = useState<Exam | null>(null);
  // The Start button turns on by itself: the state follows the clock between refreshes.
  const exams = home.exams
    .map((e) => e.state === "upcoming" && at(e.opens) <= now ? { ...e, state: "open" as const } : e)
    .filter((e) => e.state !== "open" || at(e.closes) > now);
  const find = (state: Exam["state"]) => exams.find((e) => e.state === state);
  const done = exams.filter((e) => e.state === "submitted").sort((a, b) => at(b.submittedAt!) - at(a.submittedAt!));
  const soon = find("upcoming");
  // A paper just handed in stays on top until the next exam is less than an hour away.
  const fresh = done[0] && (!soon || at(soon.opens) - now > 3_600_000) && now - at(done[0].submittedAt!) < 12 * 3_600_000 ? done[0] : undefined;
  const main = find("started") ?? find("open") ?? fresh ?? soon ?? done[0];
  const later = exams.filter((e) => e !== main && e.state !== "submitted");
  const past = done.filter((e) => e !== main);

  if (rules) return <main className="night"><div className="night-body"><section className="arch rules">
    <img className="crest" src="/hots-logo.jpg" alt="" /><h1>Before you start</h1>
    <ul>
      <li><b>Do not leave the exam page until you submit.</b> Don’t open another app, tab or message.</li>
      <li>The seminary sees every time you leave, and for how long.</li>
      <li>Your time does not stop. When it finishes, your exam is submitted by itself.</li>
      <li>Put your phone on Do Not Disturb so calls don’t take you away.</li>
    </ul>
    {error && <div className="alert bad" role="alert">{error}</div>}
    <button className="btn gold big" disabled={starting} onClick={() => start(rules)}>{starting ? "Opening…" : "I understand, start"}</button>
    <button className="link" onClick={() => setRules(null)}>Go back</button>
  </section></div></main>;
  return <main className="night">
    <header className="night-top"><b>HOTS Exam Desk</b><button className="link light" onClick={logOut}>Log out</button></header>
    <div className="night-body">
      <section className="arch">
        <img className="crest" src="/hots-logo.jpg" alt="Heaven-Oriented Theological Seminary crest" />
        {main ? <Card exam={main} name={home.name} now={now} starting={starting} start={(e) => e.state === "started" ? start(e) : setRules(e)} />
          : <><h1>{home.name}</h1><p>You have no exam yet. When one is set, it will show here with the time.</p></>}
        {error && <div className="alert bad" role="alert">{error}</div>}
      </section>
      {main && <Hint exam={main} now={now} />}
      {later.length > 0 && <section className="others"><h2>Other exams</h2>{later.map((e) => <div className="other" key={e.id}><div><b>{e.title}</b><span>{day(e.opens)}, {time(e.opens)}</span></div></div>)}</section>}
      {past.length > 0 && <section className="others"><h2>Past exams</h2>{past.map((e) => <div className="other" key={e.id}><div><b>{e.title}</b><span>{shortDay(e.submittedAt!)}</span></div><strong>{e.result ? e.result.score + " / " + e.result.total : "Result not out yet"}</strong></div>)}</section>}
    </div>
  </main>;
}

function Card({ exam, name, now, starting, start }: { exam: Exam; name: string; now: number; starting: boolean; start: (e: Exam) => void }) {
  const first = name.split(" ")[0];
  if (exam.state === "submitted") return exam.result
    ? <><h1>Your result is ready</h1><p>{exam.title}</p><div className="arch-part"><div className="huge">{exam.result.score}</div><p>out of {exam.result.total}</p>
      <p className="strong">{exam.result.score >= exam.result.passMark ? "You passed." : "You didn’t pass this time."} The pass mark is {exam.result.passMark}.</p></div></>
    : <><h1>Your exam is in</h1><p>Well done, {first}. We received your answers for {exam.title} at {time(exam.submittedAt!)}.</p><div className="arch-part"><p>Your result will show here when the seminary releases it.</p></div></>;
  const left = at(exam.closes) - now, late = exam.state === "open" && left < exam.minutes * 60_000;
  return <>
    <h1>{name}</h1><p className="course">{exam.title}</p>
    {exam.state === "upcoming" ? <>
      <div className="arch-part"><p>Your exam opens in</p><div className="huge" role="timer">{countdown(at(exam.opens) - now)}</div><p>{day(exam.opens)}, {time(exam.opens)}</p></div>
      <p className="fine">{plural(exam.questions, "question")}, {plural(exam.minutes, "minute")}</p>
      <button className="btn big" disabled>Start opens at {time(exam.opens)}</button>
    </> : <>
      <div className="facts"><div><b>{exam.questions}</b><span>questions</span></div><div><b>{late ? Math.max(1, Math.floor(left / 60_000)) : exam.minutes}</b><span>minutes</span></div></div>
      <button className="btn gold big" disabled={starting} onClick={() => start(exam)}>{starting ? "Opening…" : exam.state === "started" ? "Continue exam" : "Start exam"}</button>
      <p className="fine">{exam.state === "started" ? "Your time is still running." : late ? "You are starting late. The exam closes at " + time(exam.closes) + "." : "Your time starts when you tap Start. The exam closes at " + time(exam.closes) + "."}</p>
    </>}
  </>;
}
function Hint({ exam, now }: { exam: Exam; now: number }) {
  if (exam.state === "submitted") return null;
  if (exam.state === "upcoming") return <p className="hint">{at(exam.opens) - now > 3_600_000 ? "Log in 10 minutes before the time so you are ready." : "Keep this page open. The Start button turns on by itself when it is time."}</p>;
  return <p className="hint">Your answers save as you pick them. If your network drops, stay on the page and keep going. Do not leave the exam page until you submit: the seminary can see it.</p>;
}
