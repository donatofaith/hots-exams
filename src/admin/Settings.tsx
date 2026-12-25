import { useState, type FormEvent } from "react";
import { messageOf, request } from "../api";
import { Head, Loading, useLoad, type Say } from "./shared";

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
  return <><Head title="Settings" /><p className="lead">These are used for every new exam you set.</p>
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
