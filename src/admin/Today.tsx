import { useEffect, useState } from "react";
import { messageOf, request } from "../api";
import { clock, countdown, left, day, plural, syncClock, time, useNow } from "../time";
import { schoolName, type School } from "../schools";
import { Confirm, Empty, Head, Loading, useLoad, type Exam, type Question, type Say } from "./shared";

type Attempt = { id: string; examId: string; name: string; answered: number; total: number; lastActivitySeconds: number; leftCount: number; leftSeconds: number; away: boolean; status: string };
const ago = (s: number) => s < 60 ? plural(s, "second") + " ago" : s < 3600 ? plural(Math.floor(s / 60), "minute") + " ago" : plural(Math.floor(s / 3600), "hour") + " ago";

export default function Today({ say }: { say: Say }) {
  const exams = useLoad<{ data: Exam[]; now: string }>("/api/admin/exams", 15_000);
  const attempts = useLoad<{ data: Attempt[] }>("/api/admin/monitoring", 15_000);
  const students = useLoad<{ data: { status: string; school: School | null }[] }>("/api/admin/students");
  const results = useLoad<{ data: { summary: { awaitingMarking: number; readyForReview: number } } }>("/api/admin/results", 60_000);
  const [ask, setAsk] = useState<Question | null>(null);
  const now = useNow();
  useEffect(() => { if (exams.data) syncClock(exams.data.now); }, [exams.data]);
  if (!exams.data) return <><Head title="Today" /><Loading error={exams.error} retry={exams.reload} /></>;

  const reload = async () => { await Promise.all([exams.reload(), attempts.reload()]); };
  const act = async (id: string, action: string, done: string, extra = {}) => { await request("/api/admin/exams", { id, action, ...extra }, "PATCH"); await reload(); say(done); };
  const opens = (e: Exam) => new Date(e.opens!).getTime(), closes = (e: Exam) => new Date(e.closes!).getTime();
  const live = exams.data.data.filter((e) => e.status === "running" || (e.status === "upcoming" && opens(e) <= now)).filter((e) => e.closes && closes(e) > now);
  const next = exams.data.data.filter((e) => e.status === "upcoming" && opens(e) > now).sort((a, b) => opens(a) - opens(b));
  const registered = (e: Exam) => students.data?.data.filter((s) => s.status === "active" && (!e.school || s.school === e.school)).length ?? 0;
  const mark = results.data?.data.summary.awaitingMarking ?? 0, ready = results.data?.data.summary.readyForReview ?? 0;

  return <>
    <Head title={live.length > 1 ? live.length + " exams are running" : live.length ? "An exam is running" : "No exam is running"}><a className="btn line" href="#exams/new">Set an exam</a></Head>
    {live.map((e) => {
      const rows = attempts.data?.data.filter((a) => a.examId === e.id) ?? [], writing = rows.filter((a) => a.status === "in progress").length;
      return <section key={e.id}>
        <div className="live"><div>
          <h2>{e.title}</h2><p><b>{schoolName(e.school)}.</b> {plural(e.count, "question")}, {plural(e.duration, "minute")}. Started {time(e.opens!)}, closes {time(e.closes!)}</p>
          <div className="actions">
            <button className="btn line" onClick={() => act(e.id, "extend", "10 minutes added.", { minutes: 10 }).catch((x) => say(messageOf(x), true))}>Add 10 minutes</button>
            <button className="btn red" onClick={() => setAsk({ title: "End this exam for everyone?", text: (writing ? plural(writing, "student") + " still writing will be submitted with the answers they have saved." : "Nobody is writing right now.") + " No one else will be able to start.", yes: "End exam", run: () => act(e.id, "end", "The exam has ended.") })}>End exam now</button>
          </div></div>
          <div className="live-clock"><span>Closes in</span><b role="timer">{clock(closes(e) - now)}</b></div></div>
        <h2 className="gap">Students in this exam</h2>
        <p className="muted">{writing} writing, {rows.length - writing} submitted, {Math.max(0, registered(e) - rows.length)} not started</p>
        {rows.length > 0 && <table><thead><tr><th>Name</th><th>Answered</th><th>Last seen</th><th>Left the page</th><th>Status</th></tr></thead>
          <tbody>{rows.map((a) => { const on = a.status === "in progress", gone = on && a.lastActivitySeconds > 75; return <tr key={a.id}><th scope="row">{a.name}</th><td data-l="Answered">{a.answered} of {a.total}</td><td data-l="Last seen">{on ? ago(a.lastActivitySeconds) : "–"}</td><td data-l="Left the page" className={a.leftCount ? "warn" : ""}>{left(a.leftCount, a.leftSeconds)}</td><td data-l="Status" className={gone || (on && a.away) ? "warn" : ""}>{on && a.away ? "Away from the page" : gone ? "Lost connection" : on ? "Writing" : "Submitted"}</td></tr>; })}</tbody></table>}
      </section>;
    })}
    {(mark > 0 || ready > 0) && <section><h2>To do</h2><div className="rows">
      {mark > 0 && <a className="row" href="#results"><b>{plural(mark, "exam paper")} with written answers to mark</b><u>Mark now</u></a>}
      {ready > 0 && <a className="row" href="#results"><b>{plural(ready, "result")} ready to release</b><u>See results</u></a>}
    </div></section>}
    <section><h2>Next exams</h2>
      {next.length ? <div className="rows">{next.slice(0, 5).map((e) => <div className="row" key={e.id}><div><b>{e.title}</b><span>{schoolName(e.school)}. {day(e.opens!)}, {time(e.opens!)}. {plural(e.count, "question")}, {plural(e.duration, "minute")}</span></div><strong>in {countdown(opens(e) - now)}</strong></div>)}</div>
        : <Empty title="Nothing is set">Set an exam and the students in that school will see it when they log in.</Empty>}
    </section>
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}
