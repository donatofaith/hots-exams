import { lazy, Suspense, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { plural } from "../time";
import { schoolName, schools } from "../schools";
import { Confirm, download, Empty, Head, Loading, useLoad, type Course, type Question as Ask, type Say } from "./shared";

import QuestionForm, { blank, kinds, type Values } from "./QuestionForm";
import type { Found } from "./word";

const WordImport = lazy(() => import("./WordImport"));
type Q = { id: string; courseCode: string; prompt: string; questionType: string; marks: string; options: { key: string; text: string }[]; markingNotes: string | null; answerPayload: { correctOptionKeys?: string[]; correctValue?: boolean; acceptedAnswers?: string[]; rubric?: string } | null };
const letters = ["A", "B", "C", "D"], fileLetters = [...letters, "E"];
const answerOf = (q: Q) => q.answerPayload?.correctOptionKeys?.join(",") ?? q.answerPayload?.acceptedAnswers?.join("|") ?? (typeof q.answerPayload?.correctValue === "boolean" ? q.answerPayload.correctValue ? "True" : "False" : "");
const valuesOf = (q: Q): Values => ({ type: q.questionType, prompt: q.prompt, options: q.options, right: q.answerPayload?.correctOptionKeys ?? [], truth: q.answerPayload?.correctValue ?? true, text: q.questionType === "essay" ? q.answerPayload?.rubric || q.markingNotes || "" : q.answerPayload?.acceptedAnswers?.join(" | ") ?? "", marks: Number(q.marks) });
const toSend = (course: Course, v: Values) => ({ courseCode: course.code, prompt: v.prompt, type: v.type, marks: v.marks, options: v.options, answer: v.right.length ? v.right.join(",") : v.type === "true_false" ? v.truth ? "True" : "False" : v.text, markingNotes: v.type === "essay" ? v.text : undefined });
const columns = ["question", "type", "option_a", "option_b", "option_c", "option_d", "option_e", "correct_answer", "marks"];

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
  const [word, setWord] = useState<{ file: string; found: Found[]; skipped: string[] } | null>(null);
  const [editing, setEditing] = useState("");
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
    setProblems([]); setWord(null); setForm("");
    if (!/\.csv$/i.test(chosen.name)) {
      const bytes = new Uint8Array(await chosen.arrayBuffer()), name = chosen.name; input.value = "";
      if (/\.pdf$/i.test(name)) return setProblems(["That is a PDF. Choose the Word file (.docx) instead."]);
      if (/\.doc$/i.test(name) || bytes[0] === 0xd0) return setProblems(["That is an old Word file (.doc). Open it in Word or Google Docs, save it as .docx, then choose it again."]);
      try {
        const { readWord } = await import("./word"), result = readWord(bytes);
        if (!result.questions.length) return setProblems(["No questions were found in " + name + ". Number each question and put A, B, C, D before the options, like the Word sample."]);
        return setWord({ file: name, found: result.questions, skipped: result.skipped });
      } catch (x) { return setProblems([messageOf(x)]); }
    }
    const rows = parseCsv(await chosen.text()); input.value = "";
    const head = (rows.shift() ?? []).map((v) => v.trim().toLowerCase().replaceAll(" ", "_"));
    const missing = ["question", "correct_answer"].filter((c) => !head.includes(c));
    if (missing.length) return setProblems(["The file needs these columns: " + missing.join(", ") + ". Download the template to see the layout."]);
    const bad: string[] = [], good: unknown[] = [];
    rows.forEach((row, i) => {
      const get = (key: string) => (head.includes(key) ? row[head.indexOf(key)] ?? "" : "").trim(), line = "Row " + (i + 2) + ": ";
      const type = get("type").toLowerCase().replaceAll(" ", "_") || "single_choice", answer = get("correct_answer"), marks = Number(get("marks") || 1);
      const options = fileLetters.map((key) => ({ key, text: get("option_" + key.toLowerCase()) })).filter((o) => o.text), keys = answer.toUpperCase().split(/[;,]/).map((x) => x.trim()).filter(Boolean);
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
      <div className="chips" role="group" aria-label="Course">{active.map((c) => <button key={c.id} aria-pressed={c === course} onClick={() => { setPicked(c.code); setProblems([]); setWord(null); setEditing(""); }}>{c.name} <span>{schoolName(c.school)}, {c.questions}</span></button>)}</div>
      <label className="field narrow-2">School for {course.name}<select value={course.school ?? "all"} onChange={async (e) => { try { await request("/api/admin/courses", { id: course.id, name: course.name, school: e.target.value }, "PATCH"); await reload(); say("Saved."); } catch (x) { say(messageOf(x), true); } }}>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="all">All schools</option></select></label>
      <div className="actions"><button className="btn navy" onClick={() => file.current?.click()}>Add many from Word</button><button className="btn line" onClick={() => { setWord(null); setForm(form === "question" ? "" : "question"); }}>Add one question</button>
        <button className="link" onClick={async () => { const { sampleWord } = await import("./word"); const url = URL.createObjectURL(sampleWord()), a = document.createElement("a"); a.href = url; a.download = "hots-questions-sample.docx"; a.click(); URL.revokeObjectURL(url); }}>Word sample</button>
        <button className="link" onClick={() => download("hots-questions-template.csv", [columns, ["Who wrote the book of Acts?", "single_choice", "Luke", "Mark", "Paul", "Barnabas", "", "A", 1], ["Paul was from Tarsus.", "true_false", "", "", "", "", "", "True", 1]])}>Excel sample (CSV)</button>
        {list.length > 0 && <button className="link" onClick={() => download("hots-questions.csv", [columns, ...list.map((q) => [q.prompt, q.questionType, ...fileLetters.map((k) => q.options.find((o) => o.key === k)?.text ?? ""), answerOf(q), Number(q.marks)])])}>Download these questions</button>}
        <input ref={file} type="file" accept=".docx,.doc,.csv,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={readFile} /></div>
      {problems.length > 0 && <div className="alert bad" role="alert">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      {word && <Suspense fallback={<p className="muted">Reading the file…</p>}><WordImport key={word.file + course.id + word.found.length} {...word} course={course} existing={list.map((q) => q.prompt)} say={say} saved={reload} close={() => setWord(null)} /></Suspense>}
      {form === "question" && <QuestionForm title={"Add a question to " + course.name + ", " + schoolName(course.school)} initial={blank} label="Save question" close={() => setForm("")} onSave={async (v) => { await request("/api/admin/questions", toSend(course, v)); await reload(); say("Question added. You can add the next one."); }} />}
      {!word && list.length > 5 && <input className="search" type="search" aria-label="Search questions" placeholder="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />}
      {word ? null : !list.length ? <Empty title={"No questions in " + course.name}>Choose a Word file with all the questions, or type them in one by one.</Empty> :
        <ol className="questions">{shown.map((q) => editing === q.id ? <li key={q.id}><QuestionForm title="Edit question" note="Exams that have not started will use the new version. Papers already submitted keep their marks." initial={valuesOf(q)} label="Save changes" close={() => setEditing("")} onSave={async (v) => { await request("/api/admin/questions", { id: q.id, ...toSend(course, v) }, "PATCH"); await reload(); setEditing(""); say("Changes saved."); }} /></li> : <li key={q.id}><div className="grow"><b>{q.prompt}</b>{q.options.length > 0 ? <ul>{q.options.map((o) => { const right = q.answerPayload?.correctOptionKeys?.includes(o.key); return <li key={o.key} className={right ? "right" : ""}>{o.key}. {o.text}{right && " (right answer)"}</li>; })}</ul> : <span>{q.questionType === "essay" ? "Essay, you mark it" : "Answer: " + answerOf(q)}</span>}<span>{kinds[q.questionType]}, {plural(Number(q.marks), "mark")}</span></div>
          <div className="side"><button className="link" onClick={() => setEditing(q.id)}>Edit</button><button className="link red" onClick={() => setAsk({ title: "Remove this question?", text: "It won’t be used in new exams. Exams already set keep it.", yes: "Remove question", run: async () => { await request("/api/admin/questions?id=" + q.id, undefined, "DELETE"); await reload(); say("Question removed."); } })}>Remove</button></div></li>)}</ol>}
    </>}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}
