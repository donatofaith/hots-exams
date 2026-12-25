import { useState, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { left, plural, shortDay } from "../time";
import { schoolName, type School } from "../schools";
import { Confirm, download, Empty, Head, Loading, useLoad, type Question, type Say } from "./shared";

type Row = { id: string; examId: string; school: School | null; opens: string | null; candidate: string; examination: string; finalScore: string | null; totalScore: string; percentage: string | null; passScore: string; passed: boolean | null; status: string; submittedAt: string; autoSubmitted: boolean; leftCount: number; leftSeconds: number };
type Written = { attemptId: string; questionId: string; candidate: string; examination: string; prompt: string; response: { text?: string } | string; marksAvailable: string };
const states: Record<string, string> = { awaiting_manual_mark: "Needs marking", marked: "Not released", approved: "Not released", released: "Released" };

export default function Results({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: { rows: Row[]; markingQueue: Written[] } }>("/api/admin/results", 30_000);
  const [ask, setAsk] = useState<Question | null>(null);
  if (!data) return <><Head title="Results" /><Loading error={error} retry={reload} /></>;
  const { rows, markingQueue: queue } = data.data;
  const exams = [...new Set(rows.map((r) => r.examId))].map((id) => rows.filter((r) => r.examId === id));
  async function mark(event: FormEvent<HTMLFormElement>, w: Written) {
    event.preventDefault(); const marks = Number(new FormData(event.currentTarget).get("marks"));
    try { await request("/api/admin/results", { action: "mark", attemptId: w.attemptId, questionId: w.questionId, marks }, "PATCH"); await reload(); say("Mark saved."); } catch (x) { say(messageOf(x), true); }
  }
  return <>
    <Head title="Results" />
    {queue.length > 0 && <section><h2>Written answers to mark ({queue.length})</h2><div className="rows">{queue.map((w) => <article className="row wrap" key={w.attemptId + w.questionId}><div><span>{w.candidate}, {w.examination}</span><b>{w.prompt}</b><p className="written">{typeof w.response === "string" ? w.response : w.response?.text}</p></div>
      <form className="actions" onSubmit={(e) => mark(e, w)}><label className="field narrow">Marks out of {Number(w.marksAvailable)}<input name="marks" type="number" min="0" max={Number(w.marksAvailable)} step="0.25" required /></label><button className="btn navy">Save mark</button></form></article>)}</div></section>}
    {!exams.length ? <Empty title="No results yet">Results show here as soon as a student submits. Students only see theirs after you release them.</Empty> : exams.map((list) => {
      const e = list[0], ready = list.filter((r) => r.status === "marked" || r.status === "approved").length, unmarked = list.filter((r) => r.status === "awaiting_manual_mark").length;
      const done = list.filter((r) => r.finalScore !== null), average = done.length ? done.reduce((n, r) => n + Number(r.finalScore), 0) / done.length : 0;
      return <section key={e.examId}>
        <div className="head"><div><h2>{e.examination}, {schoolName(e.school)}</h2><p className="muted">{e.opens && shortDay(e.opens) + ". "}{plural(list.length, "student")} submitted, {done.filter((r) => r.passed).length} passed, average {average.toFixed(1)} of {Number(e.totalScore)}{unmarked > 0 && ". " + unmarked + " still to mark"}</p></div>
          <div className="actions"><button className="btn line" onClick={() => download("hots-results-" + (schoolName(e.school) + " " + e.examination).toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".csv", [["Name", "School", "Exam", "Score", "Out of", "Pass mark", "Outcome", "Times left the page", "Seconds away", "Status"], ...list.map((r) => [r.candidate, schoolName(r.school), r.examination, r.finalScore === null ? "" : Number(r.finalScore), Number(r.totalScore), Number(r.passScore), r.passed === null ? "" : r.passed ? "Passed" : "Failed", r.leftCount, r.leftSeconds, states[r.status] ?? r.status])])}>Download for Excel</button>
            {ready > 0 && <button className="btn navy" onClick={() => setAsk({ title: "Release " + plural(ready, "result") + "?", text: "Students will see their scores for " + e.examination + " right away. You can’t hide them again.", yes: "Release results", run: async () => { await request("/api/admin/results", { action: "release_exam", examId: e.examId }, "PATCH"); await reload(); say("Results released."); } })}>Release {plural(ready, "result")}</button>}</div></div>
        <table><thead><tr><th>Name</th><th>Score</th><th>Outcome</th><th>Left the page</th><th>Students can see it</th></tr></thead><tbody>{[...list].sort((a, b) => Number(b.finalScore ?? -1) - Number(a.finalScore ?? -1)).map((r) => <tr key={r.id}><th scope="row">{r.candidate}</th><td data-l="Score">{r.finalScore === null ? "–" : Number(r.finalScore) + " of " + Number(r.totalScore)}</td><td data-l="Outcome">{r.passed === null ? "–" : r.passed ? "Passed" : "Failed"}</td><td data-l="Left the page" className={r.leftCount ? "warn" : ""}>{left(r.leftCount, r.leftSeconds)}</td><td data-l="Status">{states[r.status] ?? r.status}</td></tr>)}</tbody></table>
      </section>;
    })}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}
