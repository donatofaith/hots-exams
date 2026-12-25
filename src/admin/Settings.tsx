import { useState, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { Confirm, Head, Loading, useLoad, type Question, type Say } from "./shared";

type Values = { adminDisplayName: string; defaultQuestions: number; defaultTotal: number; defaultPass: number; defaultDuration: number; scoreMode: string; randomise: boolean; shuffle: boolean };
export default function Settings({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: Values }>("/api/admin/settings");
  const [busy, setBusy] = useState(false);
  if (!data) return <><Head title="Settings" /><Loading error={error} retry={reload} /></>;
  const v = data.data;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const d = new FormData(event.currentTarget); setBusy(true);
    try {
      await request("/api/admin/settings", { adminDisplayName: v.adminDisplayName, defaultQuestions: Number(d.get("questions")), defaultDuration: Number(d.get("minutes")), defaultTotal: Number(d.get("total")), defaultPass: Number(d.get("pass")), scoreMode: v.scoreMode, defaultAttempts: 1, randomise: d.has("randomise"), shuffle: d.has("shuffle"), backtracking: true, showResultImmediately: false }, "PATCH");
      await reload(); say("Settings saved.");
    } catch (x) { say(messageOf(x), true); } finally { setBusy(false); }
  }
  return <><Head title="Settings" /><Admins say={say} /><h2>New exams start with</h2>
    <form className="stack settings" onSubmit={save}>
      <div className="two">
        <label className="field">Questions<input name="questions" type="number" min="1" max="500" defaultValue={v.defaultQuestions} required /></label>
        <label className="field">Minutes<input name="minutes" type="number" min="1" max="600" defaultValue={v.defaultDuration} required /></label>
        <label className="field">Score out of<input name="total" type="number" min="1" defaultValue={Number(v.defaultTotal)} required /></label>
        <label className="field">Pass mark<input name="pass" type="number" min="0" defaultValue={Number(v.defaultPass)} required /></label>
      </div>
      <label className="check"><input type="checkbox" name="randomise" defaultChecked={v.randomise} /><span>Give each student the questions in a different order</span></label>
      <label className="check"><input type="checkbox" name="shuffle" defaultChecked={v.shuffle} /><span>Mix up the options (A, B, C, D) for each student</span></label>
      <button className="btn navy big" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
    </form></>;
}

type Admin = { id: string; name: string; email: string; you: boolean };
function Admins({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: Admin[] }>("/api/admin/admins");
  const [email, setEmail] = useState(""), [ask, setAsk] = useState<Question | null>(null);
  const add = (event: FormEvent) => {
    event.preventDefault(); const address = email.trim();
    setAsk({ title: "Make this person an admin?", text: address + " will be able to see the questions and answers, set and end exams, release results and add other admins.", yes: "Make admin",
      run: async () => { const r = await request<{ data: { name: string } }>("/api/admin/admins", { email: address }); await reload(); setEmail(""); say(r.data.name + " is now an admin."); } });
  };
  return <section>
    <h2>Admins</h2>
    {!data ? <Loading error={error} retry={reload} /> : <div className="rows">{data.data.map((a) => <div className="row" key={a.id}><div><b>{a.name}{a.you && " (you)"}</b><span className="break">{a.email}</span></div>
      {!a.you && <button className="link red" onClick={() => setAsk({ title: "Remove " + a.name + " as admin?", text: "They will become a normal student account.", yes: "Remove admin", run: async () => { await request("/api/admin/admins?id=" + a.id, undefined, "DELETE"); await reload(); say(a.name + " is no longer an admin."); } })}>Remove</button>}</div>)}</div>}
    <form className="panel inline" onSubmit={add}><label className="field">Add an admin by email<input type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" /></label><button className="btn navy">Add admin</button></form>
    <p className="muted">They must create a normal account and log in once first. After you add them, the same link opens the admin side for them.</p>
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </section>;
}
