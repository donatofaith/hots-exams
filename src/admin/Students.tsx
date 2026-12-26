import { useState } from "react";
import { messageOf, request } from "../api";
import { plural, shortDay } from "../time";
import { schools, type School } from "../schools";
import { Confirm, Empty, Head, Loading, useLoad, type Question, type Say } from "./shared";

type Student = { id: string; name: string; email: string; school: School | null; status: string; createdAt: string; exams: number };
export default function Students({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: Student[] }>("/api/admin/students", 60_000);
  const [search, setSearch] = useState(""), [ask, setAsk] = useState<Question | null>(null), [only, setOnly] = useState<School | "">("");
  const change = async (s: Student, action: string, done: string, extra = {}) => { await request("/api/admin/students", { id: s.id, action, ...extra }, "PATCH"); await reload(); say(done); };
  const erase = async (s: Student) => { await request("/api/admin/students?id=" + s.id, undefined, "DELETE"); await reload(); say(s.name + " has been deleted."); };
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.origin); say("Link copied. Send it to your students."); } catch { say("Your link is " + window.location.origin); } };
  const all = data?.data ?? [], shown = all.filter((s) => (!only || s.school === only) && (s.name + " " + s.email).toLowerCase().includes(search.toLowerCase())), active = all.filter((s) => s.status === "active").length;
  return <>
    <Head title="Students"><button className="btn navy" onClick={copy}>Copy sign-up link</button></Head>
    {!data ? <Loading error={error} retry={reload} /> : !all.length ? <Empty title="Nobody has registered yet">Copy the sign-up link and send it to your students. They will show here once they confirm their email and log in.</Empty> : <>
      <p className="lead">{plural(active, "student")} can take exams.</p>
      <div className="chips" role="group" aria-label="School">{[{ id: "" as const, name: "All" }, ...schools].map((x) => <button key={x.id} aria-pressed={only === x.id} onClick={() => setOnly(x.id)}>{x.name} <span>{x.id ? all.filter((s) => s.school === x.id).length : all.length}</span></button>)}</div>
      {all.length > 5 && <input className="search" type="search" aria-label="Search students" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />}
      <table><thead><tr><th>Name</th><th>Email</th><th>School</th><th>Registered</th><th>Exams taken</th><th></th></tr></thead><tbody>{shown.map((s) => { const off = s.status !== "active"; return <tr key={s.id}><th scope="row">{s.name}{off && <em className="state ended">Blocked</em>}</th><td data-l="Email" className="break">{s.email}</td><td data-l="School"><select className="mini" aria-label={"School of " + s.name} value={s.school ?? ""} onChange={(e) => { const next = schools.find((x) => x.id === e.target.value); if (next) change(s, "school", s.name + " is now in " + next.name + ".", { school: next.id }).catch((x) => say(messageOf(x), true)); }}>{!s.school && <option value="">Not picked yet</option>}{schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td><td data-l="Registered">{shortDay(s.createdAt)}</td><td data-l="Exams taken">{s.exams}</td><td><div className="actions">{off ? <button className="link" onClick={() => change(s, "restore", s.name + " can log in again.").catch((x) => say(messageOf(x), true))}>Let back in</button>
        : <button className="link" onClick={() => setAsk({ title: "Block " + s.name + "?", text: "They won’t be able to log in or take exams. Their past results stay, and you can let them back in later.", yes: "Block student", run: () => change(s, "remove", s.name + " has been blocked.") })}>Block</button>}
        <button className="link red" onClick={() => setAsk({ title: "Delete " + s.name + " forever?", text: (s.exams ? "Their account and " + plural(s.exams, "exam") + " with the results will be erased. Download the results first if you need them. " : "Their account will be erased. ") + "You can’t undo this. To only stop them from logging in, use Block.", yes: "Delete forever", run: () => erase(s) })}>Delete</button></div></td></tr>; })}</tbody></table>
    </>}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}
