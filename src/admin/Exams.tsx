import { useEffect, useState, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { day, fromLagos, lagosParts, plural, serverNow, time } from "../time";
import { Confirm, Empty, Head, Loading, useLoad, type Course, type Exam, type Question, type Say } from "./shared";

const labels = { draft: "Draft", upcoming: "Set", running: "Running", ended: "Ended" };

export default function Exams({ say }: { say: Say }) {
  const [making, setMaking] = useState(window.location.hash === "#exams/new");
  useEffect(() => { const change = () => setMaking(window.location.hash === "#exams/new"); window.addEventListener("hashchange", change); return () => window.removeEventListener("hashchange", change); }, []);
  return making ? <SetExam say={say} /> : <List say={say} />;
}

function List({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: Exam[] }>("/api/admin/exams", 30_000);
  const [ask, setAsk] = useState<Question | null>(null);
  const [moving, setMoving] = useState("");
  const act = async (id: string, action: string, done: string, extra = {}) => { await request("/api/admin/exams", { id, action, ...extra }, "PATCH"); await reload(); say(done); };
  return <>
    <Head title="Exams"><a className="btn navy" href="#exams/new">Set an exam</a></Head>
    {!data ? <Loading error={error} retry={reload} /> : !data.data.length ? <Empty title="No exams yet">Add your questions first, then set the exam.</Empty> :
      <div className="rows">{data.data.map((e) => <div className="row wrap" key={e.id}>
        <div><b>{e.title}</b><span>{e.opens ? day(e.opens) + ", " + time(e.opens) + (e.closes ? " to " + time(e.closes) : "") : "No date"}. {plural(e.count, "question")}, {plural(e.duration, "minute")}</span></div>
        <div className="actions"><em className={"state " + e.status}>{labels[e.status]}</em>
          {e.status === "draft" && <button className="btn line" onClick={() => act(e.id, "publish", "The exam is set.").catch((x) => say(messageOf(x), true))}>Set it now</button>}
          {e.status === "upcoming" && <button className="btn line" onClick={() => setMoving(moving === e.id ? "" : e.id)}>Change time</button>}
          {(e.status === "upcoming" || e.status === "draft") && <button className="btn line" onClick={() => setAsk({ title: "Cancel this exam?", text: "Students will no longer see " + e.title + ". You can set it again later.", yes: "Cancel exam", run: () => act(e.id, "cancel", "The exam is cancelled.") })}>Cancel</button>}
          {e.status === "running" && <a className="btn line" href="#today">Watch</a>}
          {e.status === "ended" && e.started > 0 && <a className="btn line" href="#results">Results</a>}
        </div>
        {moving === e.id && <form className="move" onSubmit={async (event) => {
          event.preventDefault(); const d = new FormData(event.currentTarget);
          try { await act(e.id, "move", "The new time is saved.", { opens: fromLagos(String(d.get("date")), String(d.get("time"))) }); setMoving(""); } catch (x) { say(messageOf(x), true); }
        }}><label className="field">Date<input type="date" name="date" defaultValue={lagosParts(new Date(e.opens!).getTime()).date} required /></label><label className="field">Start time<input type="time" name="time" defaultValue={lagosParts(new Date(e.opens!).getTime()).time} required /></label><button className="btn navy">Save time</button></form>}
      </div>)}</div>}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}

function SetExam({ say }: { say: Say }) {
  const courses = useLoad<{ data: Course[] }>("/api/admin/courses");
  const settings = useLoad<{ data: { defaultQuestions: number; defaultDuration: number } }>("/api/admin/settings");
  if (!courses.data || !settings.data) return <><Head title="Set an exam" /><Loading error={courses.error || settings.error} retry={() => { void courses.reload(); void settings.reload(); }} /></>;
  const usable = courses.data.data.filter((c) => c.is_active);
  if (!usable.length) return <><Head title="Set an exam" /><Empty title="Add a course first">An exam takes its questions from a course.</Empty><a className="btn navy" href="#questions">Go to Questions</a></>;
  return <Form courses={usable} minutes={settings.data.data.defaultDuration} count={settings.data.data.defaultQuestions} say={say} />;
}

function Form({ courses, minutes, count, say }: { courses: Course[]; minutes: number; count: number; say: Say }) {
  const tomorrow = lagosParts(serverNow() + 86_400_000).date;
  const [f, setF] = useState({ course: courses[0].code, date: tomorrow, time: "10:00", minutes: String(minutes || 60), late: "15", count: String(count || 60) });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const course = courses.find((c) => c.code === f.course)!, wanted = Number(f.count) || 0, short = wanted - course.questions;
  const start = f.date && f.time ? new Date(fromLagos(f.date, f.time)) : null, ok = start && !Number.isNaN(start.getTime());
  const close = ok ? new Date(start.getTime() + (Number(f.minutes) + Number(f.late)) * 60_000).toISOString() : "";
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await request("/api/admin/exams", { courseCode: f.course, opens: fromLagos(f.date, f.time), duration: Number(f.minutes), lateMinutes: Number(f.late), count: wanted });
      say("The exam is set. Students can see it now."); window.location.hash = "exams";
    } catch (x) { setError(messageOf(x)); } finally { setBusy(false); }
  }
  return <>
    <a className="link" href="#exams">Back to exams</a>
    <Head title="Set an exam" /><p className="lead">Every registered student will see it when they log in.</p>
    <div className="split"><form onSubmit={save} className="stack">
      <label className="field">Course<select value={f.course} onChange={set("course")}>{courses.map((c) => <option key={c.id} value={c.code}>{c.name} ({plural(c.questions, "question")})</option>)}</select></label>
      <div className="two">
        <label className="field">Date<input type="date" value={f.date} onChange={set("date")} required /></label>
        <label className="field">Start time<input type="time" value={f.time} onChange={set("time")} required /></label>
        <label className="field">Minutes<input type="number" inputMode="numeric" min="1" max="600" value={f.minutes} onChange={set("minutes")} required /></label>
        <label className="field">Questions<input type="number" inputMode="numeric" min="1" max="500" value={f.count} onChange={set("count")} required /></label>
      </div>
      <label className="field">Keep it open for late students<select value={f.late} onChange={set("late")}>{[0, 5, 10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n ? plural(n, "extra minute") : "No extra time"}</option>)}</select></label>
      {ok && <div className="alert">Opens {day(start.toISOString())} at {time(start.toISOString())} and closes at {time(close)}, Lagos time. Each student gets {plural(Number(f.minutes) || 0, "minute")} from when they tap Start. Anyone still writing when it closes is submitted.</div>}
      {short > 0 && <div className="alert bad">This course has {plural(course.questions, "question")}. Add {short} more, or set fewer questions.</div>}
      {error && <div className="alert bad" role="alert">{error}</div>}
      <button className="btn navy big" disabled={busy || short > 0}>{busy ? "Setting…" : "Set this exam"}</button>
    </form>
    <aside className="preview" aria-label="What students will see"><b>What students will see</b><div className="arch small"><img className="crest" src="/hots-logo.jpg" alt="" /><h2>Student’s name</h2><p>{course.name}</p><div className="facts"><div><b>{wanted}</b><span>questions</span></div><div><b>{f.minutes || 0}</b><span>minutes</span></div></div><span className="btn gold">Start exam</span></div></aside></div>
  </>;
}
