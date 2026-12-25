import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { request, RequestError } from "../api";
import { clock, plural, syncClock, useNow } from "../time";

type Response = { optionKeys?: string[]; value?: boolean; text?: string };
type Question = { id: string; type: "single_choice" | "multiple_select" | "true_false" | "short_answer" | "essay"; prompt: string; options: { key: string; text: string }[]; response: Response | null };
export type Paper = { id: string; open: boolean; title: string; course: string; deadline: string; now: string; questions: Question[] };
type State = { open: boolean; deadline: string; now: string };

const filled = (r?: Response | null) => Boolean(r && (r.optionKeys?.length || typeof r.value === "boolean" || r.text?.trim()));
const storeKey = (id: string) => "hots.unsent." + id;
function readUnsent(id: string): Record<string, Response> { try { return JSON.parse(localStorage.getItem(storeKey(id)) ?? "{}"); } catch { return {}; } }
function writeUnsent(id: string, value: Record<string, Response>) {
  try { Object.keys(value).length ? localStorage.setItem(storeKey(id), JSON.stringify(value)) : localStorage.removeItem(storeKey(id)); } catch { /* Answers still go to the server. */ }
}

export default function ExamPage({ paper, onDone }: { paper: Paper; onDone: () => void }) {
  // Answers picked while the network was down are kept on the phone and win over the saved copy.
  const unsent = useRef<Record<string, Response>>(readUnsent(paper.id));
  const [answers, setAnswers] = useState<Record<string, Response>>(() => ({
    ...Object.fromEntries(paper.questions.filter((q) => q.response).map((q) => [q.id, q.response!])), ...unsent.current,
  }));
  const [index, setIndex] = useState(() => Math.max(0, paper.questions.findIndex((q) => !filled(answers[q.id]))));
  const [deadline, setDeadline] = useState(() => new Date(paper.deadline).getTime());
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [sheet, setSheet] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState<"" | "now" | "time">("");
  const [problem, setProblem] = useState("");
  const busy = useRef(false), timer = useRef(0), finished = useRef(false), ending = useRef(false);
  const now = useNow(500), left = deadline - now;

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true; writeUnsent(paper.id, {}); onDone();
  }, [onDone, paper.id]);
  const apply = useCallback((state: State) => {
    syncClock(state.now); setDeadline(new Date(state.deadline).getTime());
    if (!state.open) finish();
  }, [finish]);
  const lost = (cause: unknown) => cause instanceof RequestError && (cause.status === 401 || cause.status === 403);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (busy.current || finished.current || ending.current) return;
    const batch = { ...unsent.current }, ids = Object.keys(batch);
    if (!ids.length) return setStatus("saved");
    busy.current = true; setStatus((s) => s === "offline" ? s : "saving");
    let again = 0;
    try {
      const { data } = await request<{ data: State }>("/api/student", { action: "save", attemptId: paper.id, answers: ids.map((questionId) => ({ questionId, response: batch[questionId] })) });
      for (const id of ids) if (unsent.current[id] === batch[id]) delete unsent.current[id];
      writeUnsent(paper.id, unsent.current);
      again = Object.keys(unsent.current).length ? 1 : 0;
      setStatus(again ? "saving" : "saved"); apply(data);
    } catch (cause) {
      if (lost(cause)) return window.location.reload();
      setStatus("offline"); again = 4000;
    } finally { busy.current = false; }
    if (again && !finished.current) timer.current = window.setTimeout(() => void flush(), again);
  }, [apply, paper.id]);

  const answer = (id: string, response: Response, delay = 0) => {
    unsent.current[id] = response; writeUnsent(paper.id, unsent.current);
    setAnswers((a) => ({ ...a, [id]: response })); setStatus((s) => s === "offline" ? s : "saving");
    window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), delay);
  };

  const submit = useCallback(async (timeUp: boolean) => {
    if (ending.current || finished.current) return;
    ending.current = true; setSubmitting(timeUp ? "time" : "now"); setProblem("");
    try {
      const { data } = await request<{ data: State }>("/api/student", { action: "submit", attemptId: paper.id, timeUp, answers: Object.entries(unsent.current).map(([questionId, response]) => ({ questionId, response })) });
      syncClock(data.now); finish();
    } catch (cause) {
      if (lost(cause)) return window.location.reload();
      setProblem(timeUp ? "Time is up. We’ll finish as soon as your network is back." : "No network. Your exam is not submitted yet. Try again.");
      if (timeUp) window.setTimeout(() => { ending.current = false; void submit(true); }, 4000);
      else { ending.current = false; setSubmitting(""); }
    }
  }, [finish, paper.id]);

  useEffect(() => { if (!paper.open) finish(); else if (Object.keys(unsent.current).length) void flush(); }, [finish, flush, paper.open]);
  useEffect(() => { if (left <= 0) void submit(true); }, [left <= 0, submit]);
  useEffect(() => {
    const ping = (gone = false) => {
      if (finished.current) return;
      request<{ data: State }>("/api/student", { action: "ping", attemptId: paper.id, left: gone }, "POST", gone).then(({ data }) => { if (!gone) apply(data); }).catch(() => undefined);
    };
    const every = window.setInterval(() => { if (!document.hidden) ping(); }, 20_000);
    const change = () => { if (document.hidden) ping(true); else { ping(); void flush(); } };
    const online = () => void flush();
    document.addEventListener("visibilitychange", change); window.addEventListener("online", online);
    return () => { window.clearInterval(every); window.clearTimeout(timer.current); document.removeEventListener("visibilitychange", change); window.removeEventListener("online", online); };
  }, [apply, flush, paper.id]);

  const count = useMemo(() => paper.questions.filter((q) => filled(answers[q.id])).length, [answers, paper.questions]);
  const total = paper.questions.length, q = paper.questions[index], given = answers[q.id], blank = total - count;
  const move = (i: number) => { setIndex(i); setSheet(false); setConfirming(false); window.scrollTo(0, 0); };
  const pick = (key: string) => {
    const keys = given?.optionKeys ?? [];
    answer(q.id, { optionKeys: q.type === "multiple_select" ? keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key] : [key] });
  };

  if (submitting === "time") return <main className="exam"><div className="exam-wait" role="status"><h1>Time is up</h1><p>{problem || "Sending your answers…"}</p></div></main>;
  return <main className="exam">
    <header className="exam-top"><div className="exam-bar">
      <div><span className="exam-title">{paper.title}</span>
        <span className="exam-saved" role="status">{status === "offline" ? "No network. Keep going, we’ll save it" : status === "saving" ? "Saving…" : "All answers saved"}</span></div>
      <div className={"exam-clock" + (left < 300_000 ? " low" : "")} role="timer"><b>{clock(left)}</b><span>left</span></div>
    </div></header>
    {sheet ? <section className="exam-body">
      <div className="sheet-head"><h1>All questions</h1><button className="link" onClick={() => { setSheet(false); setConfirming(false); }}>Close</button></div>
      <p className="muted">Dark means answered. Tap a number to go to it.</p>
      <div className="grid60">{paper.questions.map((x, i) => { const on = filled(answers[x.id]); return <button key={x.id} className={(on ? "on" : "") + (i === index ? " here" : "")} aria-label={"Question " + (i + 1) + (on ? ", answered" : ", not answered")} onClick={() => move(i)}>{i + 1}</button>; })}</div>
      <p className="muted">{blank ? plural(blank, "question") + " still " + (blank === 1 ? "has" : "have") + " no answer." : "You have answered every question."}</p>
      {problem && <div className="alert bad" role="alert">{problem}</div>}
      {confirming ? <div className="confirm"><p><b>Submit your exam now?</b> You can’t change your answers after this.</p><div className="pair"><button className="btn line big" onClick={() => setConfirming(false)}>Not yet</button><button className="btn red big" disabled={Boolean(submitting)} onClick={() => void submit(false)}>{submitting ? "Sending…" : "Yes, submit"}</button></div></div>
        : <button className="btn red big" onClick={() => setConfirming(true)}>Submit exam</button>}
    </section> : <>
      <section className="exam-body">
        <p className="muted strong">Question {index + 1} of {total}</p>
        <h1 className="prompt" id="prompt">{q.prompt}</h1>
        {q.type === "multiple_select" && <p className="muted">Pick every right answer.</p>}
        {(q.type === "single_choice" || q.type === "multiple_select") && <div className="options" role="group" aria-labelledby="prompt">{q.options.map((o, i) => { const on = Boolean(given?.optionKeys?.includes(o.key)); return <button key={o.key} className={"option" + (on ? " on" : "")} aria-pressed={on} onClick={() => pick(o.key)}><i>{"ABCDEFGHIJ"[i]}</i><span>{o.text}</span></button>; })}</div>}
        {q.type === "true_false" && <div className="options" role="group" aria-labelledby="prompt">{[true, false].map((v) => <button key={String(v)} className={"option" + (given?.value === v ? " on" : "")} aria-pressed={given?.value === v} onClick={() => answer(q.id, { value: v })}><i>{v ? "T" : "F"}</i><span>{v ? "True" : "False"}</span></button>)}</div>}
        {q.type === "short_answer" && <input className="answer" aria-labelledby="prompt" autoComplete="off" maxLength={500} placeholder="Type your answer" value={given?.text ?? ""} onChange={(e) => answer(q.id, { text: e.target.value }, 800)} />}
        {q.type === "essay" && <textarea className="answer" aria-labelledby="prompt" rows={10} maxLength={20000} placeholder="Write your answer" value={given?.text ?? ""} onChange={(e) => answer(q.id, { text: e.target.value }, 800)} />}
      </section>
      <footer className="exam-foot"><div>
        <button className="count" onClick={() => setSheet(true)}><span>{count} of {total} answered</span><u>See all questions</u></button>
        <div className="pair"><button className="btn line big" disabled={index === 0} onClick={() => move(index - 1)}>Back</button>
          {index < total - 1 ? <button className="btn navy big" onClick={() => move(index + 1)}>Next</button> : <button className="btn navy big" onClick={() => setSheet(true)}>Finish</button>}</div>
      </div></footer>
    </>}
  </main>;
}
