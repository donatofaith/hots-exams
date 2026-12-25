import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { plural } from "../time";
import { schoolName, schools } from "../schools";
import { Confirm, download, Empty, Head, Loading, useLoad, type Course, type Question as Ask, type Say } from "./shared";

type Q = { id: string; courseCode: string; prompt: string; questionType: string; marks: string; options: { key: string; text: string }[]; answerPayload: { correctOptionKeys?: string[]; correctValue?: boolean; acceptedAnswers?: string[]; rubric?: string } | null };
const kinds: Record<string, string> = { single_choice: "One right answer", multiple_select: "Several right answers", true_false: "True or false", short_answer: "Short answer", essay: "Essay" };
const letters = ["A", "B", "C", "D"];
const answerOf = (q: Q) => q.answerPayload?.correctOptionKeys?.join(",") ?? q.answerPayload?.acceptedAnswers?.join("|") ?? (typeof q.answerPayload?.correctValue === "boolean" ? q.answerPayload.correctValue ? "True" : "False" : "");
const columns = ["question", "type", "option_a", "option_b", "option_c", "option_d", "correct_answer", "marks"];

function parseCsv(text: string) {
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  const end = () => { row.push(cell); if (row.some((v) => v.trim())) rows.push(row); row = []; cell = ""; };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && quoted && input[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) { if (ch === "\r" && input[i + 1] === "\n") i++; end(); }
    else cell += ch;
  }
  end(); return rows;
}

export default function Questions({ say }: { say: Say }) {
  const courses = useLoad<{ data: Course[] }>("/api/admin/courses");
  const questions = useLoad<{ data: Q[] }>("/api/admin/questions");
  const [picked, setPicked] = useState(""), [search, setSearch] = useState(""), [form, setForm] = useState<"" | "course" | "question">("");
  const [ask, setAsk] = useState<Ask | null>(null), [problems, setProblems] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  if (!courses.data || !questions.data) return <><Head title="Questions" /><Loading error={courses.error || questions.error} retry={() => { void courses.reload(); void questions.reload(); }} /></>;
  const active = courses.data.data.filter((c) => c.is_active), course = active.find((c) => c.code === picked) ?? active[0];
  const list = questions.data.data.filter((q) => q.courseCode === course?.code), shown = list.filter((q) => q.prompt.toLowerCase().includes(search.toLowerCase()));
  const reload = async () => { await Promise.all([courses.reload(), questions.reload()]); };

  async function addCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const d = new FormData(event.currentTarget), name = String(d.get("name")).trim(), school = String(d.get("school"));
    if (active.some((c) => c.name.toLowerCase() === name.toLowerCase() && (c.school ?? "all") === school)) return say("That school already has a course with that name.", true);
    try { const r = await request<{ data: Course }>("/api/admin/courses", { name, school }); await reload(); setPicked(r.data.code); setForm(""); say("Course added."); } catch (x) { say(messageOf(x), true); }
  }
  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target, chosen = input.files?.[0]; if (!chosen || !course) return;
    setProblems([]);
    const rows = parseCsv(await chosen.text()); input.value = "";
    const head = (rows.shift() ?? []).map((v) => v.trim().toLowerCase().replaceAll(" ", "_"));
    const missing = ["question", "correct_answer"].filter((c) => !head.includes(c));
    if (missing.length) return setProblems(["The file needs these columns: " + missing.join(", ") + ". Download the template to see the layout."]);
    const bad: string[] = [], good: unknown[] = [];
    rows.forEach((row, i) => {
      const get = (key: string) => (head.includes(key) ? row[head.indexOf(key)] ?? "" : "").trim(), line = "Row " + (i + 2) + ": ";
      const type = get("type").toLowerCase().replaceAll(" ", "_") || "single_choice", answer = get("correct_answer"), marks = Number(get("marks") || 1);
      const options = letters.map((key) => ({ key, text: get("option_" + key.toLowerCase()) })).filter((o) => o.text), keys = answer.toUpperCase().split(/[;,]/).map((x) => x.trim()).filter(Boolean);
      if (!get("question")) return bad.push(line + "the question is empty.");
      if (!(type in kinds)) return bad.push(line + "the type “" + type + "” isn’t known.");
      if (!(marks > 0)) return bad.push(line + "marks must be a number above 0.");
      if (type === "single_choice" || type === "multiple_select") {
        if (options.length < 2) return bad.push(line + "it needs at least two options.");
        if (!keys.length || keys.some((k) => !options.some((o) => o.key === k)) || (type === "single_choice" && keys.length > 1)) return bad.push(line + "the correct answer must be the letter of an option.");
      } else if (type === "true_false" && !/^(true|false)$/i.test(answer)) return bad.push(line + "the correct answer must be True or False.");
      else if (type === "short_answer" && !answer) return bad.push(line + "the correct answer is empty.");
      good.push({ courseCode: course.code, prompt: get("question"), type, marks, options, answer, difficulty: get("difficulty") || "medium" });
    });
    if (bad.length) return setProblems(["Nothing was added yet. Fix these and choose the file again:", ...bad.slice(0, 20), ...(bad.length > 20 ? ["and " + (bad.length - 20) + " more"] : [])]);
    if (!good.length) return setProblems(["The file has no questions in it."]);
    try { await request("/api/admin/questions", { questions: good }); await reload(); say(plural(good.length, "question") + " added to " + course.name + ", " + schoolName(course.school) + "."); } catch (x) { setProblems([messageOf(x)]); }
  }

  return <>
    <Head title="Questions"><button className="btn line" onClick={() => setForm(form === "course" ? "" : "course")}>Add course</button></Head>
    {form === "course" && <form className="panel inline" onSubmit={addCourse}><label className="field">Course name<input name="name" required maxLength={180} autoFocus placeholder="e.g. New Testament Survey" /></label><label className="field">School<select name="school" required defaultValue=""><option value="" disabled>Choose</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="all">All schools</option></select></label><button className="btn navy">Save course</button></form>}
    {!course ? form !== "course" && <Empty title="No courses yet">Add a course, then add its questions.</Empty> : <>
      <div className="chips" role="group" aria-label="Course">{active.map((c) => <button key={c.id} aria-pressed={c === course} onClick={() => { setPicked(c.code); setProblems([]); }}>{c.name} <span>{schoolName(c.school)}, {c.questions}</span></button>)}</div>
      <label className="field narrow-2">School for {course.name}<select value={course.school ?? "all"} onChange={async (e) => { try { await request("/api/admin/courses", { id: course.id, name: course.name, school: e.target.value }, "PATCH"); await reload(); say("Saved."); } catch (x) { say(messageOf(x), true); } }}>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="all">All schools</option></select></label>
      <div className="actions"><button className="btn navy" onClick={() => setForm(form === "question" ? "" : "question")}>Add a question</button><button className="btn line" onClick={() => file.current?.click()}>Add many from a file</button>
        <button className="link" onClick={() => download("hots-questions-template.csv", [columns, ["Who wrote the book of Acts?", "single_choice", "Luke", "Mark", "Paul", "Barnabas", "A", 1], ["Paul was from Tarsus.", "true_false", "", "", "", "", "True", 1]])}>Download the file template</button>
        {list.length > 0 && <button className="link" onClick={() => download("hots-questions.csv", [columns, ...list.map((q) => [q.prompt, q.questionType, ...letters.map((k) => q.options.find((o) => o.key === k)?.text ?? ""), answerOf(q), Number(q.marks)])])}>Download these questions</button>}
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={readFile} /></div>
      {problems.length > 0 && <div className="alert bad" role="alert">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      {form === "question" && <QuestionForm course={course} say={say} saved={reload} close={() => setForm("")} />}
      {list.length > 5 && <input className="search" type="search" aria-label="Search questions" placeholder="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />}
      {!list.length ? <Empty title={"No questions in " + course.name}>Type them in one by one, or add many from a CSV file made in Excel or Google Sheets.</Empty> :
        <ol className="questions">{shown.map((q) => <li key={q.id}><div><b>{q.prompt}</b>{q.options.length > 0 ? <ul>{q.options.map((o) => { const right = q.answerPayload?.correctOptionKeys?.includes(o.key); return <li key={o.key} className={right ? "right" : ""}>{o.key}. {o.text}{right && " (right answer)"}</li>; })}</ul> : <span>{q.questionType === "essay" ? "Essay, you mark it" : "Answer: " + answerOf(q)}</span>}<span>{kinds[q.questionType]}, {plural(Number(q.marks), "mark")}</span></div>
          <button className="link" onClick={() => setAsk({ title: "Remove this question?", text: "It won’t be used in new exams. Exams already set keep it.", yes: "Remove question", run: async () => { await request("/api/admin/questions?id=" + q.id, undefined, "DELETE"); await reload(); say("Question removed."); } })}>Remove</button></li>)}</ol>}
    </>}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}

function QuestionForm({ course, say, saved, close }: { course: Course; say: Say; saved: () => Promise<void>; close: () => void }) {
  const blank = { prompt: "", options: ["", "", "", ""], right: [] as string[], truth: "True", text: "", marks: "1" };
  const [type, setType] = useState("single_choice"), [f, setF] = useState(blank), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const many = type === "multiple_select", choice = type === "single_choice" || many;
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const options = letters.map((key, i) => ({ key, text: f.options[i].trim() })).filter((o) => o.text), right = f.right.filter((k) => options.some((o) => o.key === k));
    if (choice && options.length < 2) return setError("Write at least two options.");
    if (choice && !right.length) return setError("Mark the right answer.");
    setBusy(true);
    try {
      await request("/api/admin/questions", { courseCode: course.code, prompt: f.prompt, type, marks: Number(f.marks), options: choice ? options : [], answer: choice ? right.join(",") : type === "true_false" ? f.truth : f.text, markingNotes: type === "essay" ? f.text : undefined });
      await saved(); setF({ ...blank, marks: f.marks }); say("Question added. You can add the next one.");
    } catch (x) { setError(messageOf(x)); } finally { setBusy(false); }
  }
  return <form className="panel stack" onSubmit={save}>
    <h2>Add a question to {course.name}, {schoolName(course.school)}</h2>
    <label className="field">Kind of question<select value={type} onChange={(e) => { setType(e.target.value); setF({ ...f, right: [] }); }}>{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="field">Question<textarea rows={3} required maxLength={10000} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></label>
    {choice && <fieldset><legend>Options. Tap the letter of the right answer.</legend>{letters.map((k, i) => { const on = f.right.includes(k); return <div className="opt" key={k}><button type="button" aria-pressed={on} aria-label={"Option " + k + " is right"} onClick={() => setF({ ...f, right: many ? on ? f.right.filter((x) => x !== k) : [...f.right, k] : [k] })}>{k}</button><input aria-label={"Option " + k} maxLength={1000} placeholder={i > 1 ? "Leave empty if not needed" : ""} value={f.options[i]} onChange={(e) => setF({ ...f, options: f.options.map((o, j) => j === i ? e.target.value : o) })} /></div>; })}</fieldset>}
    {type === "true_false" && <label className="field">Right answer<select value={f.truth} onChange={(e) => setF({ ...f, truth: e.target.value })}><option>True</option><option>False</option></select></label>}
    {type === "short_answer" && <label className="field">Right answer<input required value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /><small>If more than one is right, put | between them. Anything else comes to you to mark.</small></label>}
    {type === "essay" && <label className="field">Marking notes, only you see them<textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
    <label className="field narrow">Marks<input type="number" min="0.25" step="0.25" max="1000" required value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} /></label>
    {error && <div className="alert bad" role="alert">{error}</div>}
    <div className="actions"><button className="btn navy" disabled={busy}>{busy ? "Saving…" : "Save question"}</button><button type="button" className="btn line" onClick={close}>Close</button></div>
  </form>;
}
