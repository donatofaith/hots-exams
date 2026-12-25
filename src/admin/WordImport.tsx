import { useMemo, useState } from "react";
import { messageOf, request } from "../api";
import { plural } from "../time";
import { schoolName } from "../schools";
import type { Course, Say } from "./shared";
import QuestionForm from "./QuestionForm";
import type { Found } from "./word";

type Item = Found & { id: number; out: boolean; repeat: boolean };
const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** What still has to be sorted out before this question can be added. */
function need(q: Item) {
  if (!q.prompt) return "The question has no text.";
  if (q.options.length === 1) return "Only one option was found.";
  if (q.options.some((o) => !o.text)) return "One of the options is empty.";
  if (q.options.length && !q.right.length) return "Tap the right answer.";
  if (!q.options.length && q.truth === null && !q.text) return "No options and no answer were found.";
  return "";
}

/** Shows what was found in the Word file. Nothing is saved until the admin adds it. */
export default function WordImport({ file, found, skipped, course, existing, say, saved, close }: { file: string; found: Found[]; skipped: string[]; course: Course; existing: string[]; say: Say; saved: () => Promise<void>; close: () => void }) {
  const [items, setItems] = useState<Item[]>(() => {
    const seen = new Set(existing.map(plain));
    return found.map((q, id) => { const p = plain(q.prompt), repeat = Boolean(p) && seen.has(p); seen.add(p); return { ...q, id, repeat, out: repeat }; });
  });
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [only, setOnly] = useState(false), [editing, setEditing] = useState(-1);
  const change = (id: number, with_: Partial<Item>) => setItems((all) => all.map((q) => q.id === id ? { ...q, ...with_ } : q));
  const going = items.filter((q) => !q.out), stuck = going.filter(need), repeats = items.filter((q) => q.repeat).length;
  const shown = useMemo(() => only ? items.filter((q) => !q.out && need(q)).map((q) => q.id) : null, [only]); // eslint-disable-line -- keeps a fixed question on screen
  async function add() {
    setBusy(true); setError("");
    const ready = going.map((q) => ({
      id: q.id, send: { courseCode: course.code, prompt: q.prompt, marks: q.marks, difficulty: "medium", options: q.options,
        type: q.options.length ? q.right.length > 1 ? "multiple_select" : "single_choice" : q.truth !== null ? "true_false" : "short_answer",
        answer: q.options.length ? q.right.join(",") : q.truth !== null ? q.truth ? "True" : "False" : q.text },
    }));
    let done = 0;
    try {
      for (; done < ready.length; done += 50) {
        const batch = ready.slice(done, done + 50); await request("/api/admin/questions", { questions: batch.map((x) => x.send) });
        const ids = new Set(batch.map((x) => x.id)); setItems((all) => all.filter((q) => !ids.has(q.id)));
      }
      await saved(); say(plural(ready.length, "question") + " added to " + course.name + "."); close();
    } catch (x) { if (done) await saved(); setError((done ? done + " were added. The rest are still here. " : "") + messageOf(x)); setBusy(false); }
  }
  return <section className="panel stack" aria-label="Questions from Word">
    <div><h2>Check the questions</h2><p className="muted">From <span className="break">{file}</span>, for {course.name}, {schoolName(course.school)}. Nothing is saved until you add them.</p></div>
    <div className={"alert" + (stuck.length ? " bad" : "")}>{plural(going.length, "question")} ready to go{stuck.length ? ", but " + stuck.length + (stuck.length === 1 ? " needs" : " need") + " fixing" : ""}.{repeats > 0 && " " + plural(repeats, "question") + " already in this course " + (repeats === 1 ? "is" : "are") + " left out."}</div>
    {(stuck.length > 0 || only) && <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /><span>Show only the ones that need fixing</span></label>}
    {skipped.length > 0 && <details><summary>{plural(skipped.length, "line")} not used</summary><ul className="skipped">{skipped.slice(0, 60).map((s, i) => <li key={i}>{s}</li>)}</ul></details>}
    <ol className="questions">{items.filter((q) => !shown || shown.includes(q.id)).map((q) => { const wrong = q.out ? "" : need(q); if (editing === q.id) return <li key={q.id}><QuestionForm title={"Edit question " + (items.indexOf(q) + 1)} essay={false} label="Save changes" close={() => setEditing(-1)}
      initial={{ type: q.options.length || (q.truth === null && !q.text) ? q.right.length > 1 ? "multiple_select" : "single_choice" : q.truth !== null ? "true_false" : "short_answer", prompt: q.prompt, options: q.options, right: q.right, truth: q.truth ?? true, text: q.options.length ? "" : q.text, marks: q.marks }}
      onSave={(v) => { change(q.id, { prompt: v.prompt, options: v.options, right: v.right, truth: v.type === "true_false" ? v.truth : null, text: v.type === "short_answer" ? v.text : "", marks: v.marks }); setEditing(-1); }} /></li>;
      return <li key={q.id} className={q.out ? "out" : ""}><div className="grow">
      <b>{items.indexOf(q) + 1}. {q.prompt}</b>
      {q.options.length > 0 && <div className="picks" role="group" aria-label={"Right answer for question " + (items.indexOf(q) + 1)}>{q.options.map((o) => { const yes = q.right.includes(o.key); return <button type="button" key={o.key} aria-pressed={yes} disabled={q.out} onClick={() => change(q.id, { right: [o.key] })}><i>{o.key}</i><span>{o.text}{yes && " (right answer)"}</span></button>; })}</div>}
      {!q.options.length && (q.truth !== null || q.text) && <span>Answer: {q.truth !== null ? q.truth ? "True" : "False" : q.text}</span>}
      {q.right.length > 1 && <span>Several right answers. Students must pick all of them.</span>}
      {q.picture && !q.out && <span className="warn">This question has a picture, which can’t be added. Leave it out if it needs the picture.</span>}
      {wrong && <span className="warn">{wrong}</span>}{q.repeat && <span>Already in this course</span>}
      </div><div className="side">{!q.out && <button type="button" className="link" onClick={() => setEditing(q.id)}>Edit</button>}<button type="button" className="link" onClick={() => change(q.id, { out: !q.out })}>{q.out ? "Put back" : "Leave out"}</button></div></li>; })}</ol>
    {error && <div className="alert bad" role="alert">{error}</div>}
    <div className="actions sticky"><button type="button" className="btn navy" disabled={busy || editing >= 0 || !going.length || stuck.length > 0} onClick={add}>{editing >= 0 ? "Save your edit first" : busy ? "Adding…" : stuck.length ? "Fix " + stuck.length + " first" : "Add " + plural(going.length, "question")}</button><button type="button" className="btn line" disabled={busy} onClick={close}>Cancel</button></div>
  </section>;
}
