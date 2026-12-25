import { useState, type FormEvent } from "react";
import { messageOf } from "../api";

export const kinds: Record<string, string> = { single_choice: "One right answer", multiple_select: "Several right answers", true_false: "True or false", short_answer: "Short answer", essay: "Essay" };
const KEYS = "ABCDEFGHIJ";
export type Values = { type: string; prompt: string; options: { key: string; text: string }[]; right: string[]; truth: boolean; text: string; marks: number };
export const blank: Values = { type: "single_choice", prompt: "", options: [], right: [], truth: true, text: "", marks: 1 };

/** One form for adding a question, changing a saved one, and correcting one read from Word. */
export default function QuestionForm({ title, note, initial, label, essay = true, onSave, close }: { title: string; note?: string; initial: Values; label: string; essay?: boolean; onSave: (v: Values) => Promise<void> | void; close: () => void }) {
  const start = () => ({ prompt: initial.prompt, options: Object.fromEntries(initial.options.map((o) => [o.key, o.text])) as Record<string, string>, right: initial.right, truth: initial.truth, text: initial.text, marks: String(initial.marks) });
  const [type, setType] = useState(initial.type), [f, setF] = useState(start), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [rows, setRows] = useState(() => Math.max(4, ...initial.options.map((o) => KEYS.indexOf(o.key) + 1)));
  const many = type === "multiple_select", choice = type === "single_choice" || many;
  async function save(event: FormEvent) {
    event.preventDefault(); event.stopPropagation(); setError("");
    const options = choice ? [...KEYS].slice(0, rows).map((key) => ({ key, text: (f.options[key] ?? "").trim() })).filter((o) => o.text) : [], right = f.right.filter((k) => options.some((o) => o.key === k));
    if (!f.prompt.trim()) return setError("Write the question.");
    if (choice && options.length < 2) return setError("Write at least two options.");
    if (choice && !right.length) return setError("Tap the letter of the right answer.");
    setBusy(true);
    try { await onSave({ type, prompt: f.prompt.trim(), options, right: choice ? right : [], truth: f.truth, text: f.text.trim(), marks: Number(f.marks) }); setF({ ...start(), marks: f.marks }); }
    catch (x) { setError(messageOf(x)); } finally { setBusy(false); }
  }
  return <form className="panel stack grow" onSubmit={save}>
    <div><h2>{title}</h2>{note && <p className="muted">{note}</p>}</div>
    <label className="field">Kind of question<select value={type} onChange={(e) => { setType(e.target.value); setF({ ...f, right: f.right.slice(0, 1) }); }}>{Object.entries(kinds).filter(([k]) => essay || k !== "essay").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="field">Question<textarea rows={3} required maxLength={10000} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></label>
    {choice && <fieldset><legend>Options. Tap the letter of the right answer.</legend>{[...KEYS].slice(0, rows).map((k, i) => { const on = f.right.includes(k); return <div className="opt" key={k}><button type="button" aria-pressed={on} aria-label={"Option " + k + " is right"} onClick={() => setF({ ...f, right: many ? on ? f.right.filter((x) => x !== k) : [...f.right, k] : [k] })}>{k}</button><input aria-label={"Option " + k} maxLength={1000} placeholder={i > 1 ? "Leave empty if not needed" : ""} value={f.options[k] ?? ""} onChange={(e) => setF({ ...f, options: { ...f.options, [k]: e.target.value } })} /></div>; })}{rows < 6 && <button type="button" className="link" onClick={() => setRows(rows + 1)}>Add another option</button>}</fieldset>}
    {type === "true_false" && <label className="field">Right answer<select value={f.truth ? "True" : "False"} onChange={(e) => setF({ ...f, truth: e.target.value === "True" })}><option>True</option><option>False</option></select></label>}
    {type === "short_answer" && <label className="field">Right answer<input required value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /><small>If more than one is right, put | between them. Anything else comes to you to mark.</small></label>}
    {type === "essay" && <label className="field">Marking notes, only you see them<textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
    <label className="field narrow">Marks<input type="number" min="0.25" step="0.25" max="1000" required value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} /></label>
    {error && <div className="alert bad" role="alert">{error}</div>}
    <div className="actions"><button className="btn navy" disabled={busy}>{busy ? "Saving…" : label}</button><button type="button" className="btn line" onClick={close}>Close</button></div>
  </form>;
}
