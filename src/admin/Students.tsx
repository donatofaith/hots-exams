import { useState } from "react";
import { messageOf, request } from "../api";
import { plural, shortDay } from "../time";
import { Confirm, Empty, Head, Loading, useLoad, type Question, type Say } from "./shared";

type Student = { id: string; name: string; email: string; status: string; createdAt: string; exams: number };
export default function Students({ say }: { say: Say }) {
  const { data, error, reload } = useLoad<{ data: Student[] }>("/api/admin/students", 60_000);
  const [search, setSearch] = useState(""), [ask, setAsk] = useState<Question | null>(null);
  const change = async (s: Student, action: string, done: string) => { await request("/api/admin/students", { id: s.id, action }, "PATCH"); await reload(); say(done); };
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.origin); say("Link copied. Send it to your students."); } catch { say("Your link is " + window.location.origin); } };
  const all = data?.data ?? [], shown = all.filter((s) => (s.name + " " + s.email).toLowerCase().includes(search.toLowerCase())), active = all.filter((s) => s.status === "active").length;
  return <>
    <Head title="Students"><button className="btn navy" onClick={copy}>Copy sign-up link</button></Head>
    {!data ? <Loading error={error} retry={reload} /> : !all.length ? <Empty title="Nobody has registered yet">Copy the sign-up link and send it to your students. They will show here once they confirm their email and log in.</Empty> : <>
      <p className="lead">{plural(active, "student")} can take exams.</p>
      {all.length > 5 && <input className="search" type="search" aria-label="Search students" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />}
      <table><thead><tr><th>Name</th><th>Email</th><th>Registered</th><th>Exams taken</th><th></th></tr></thead><tbody>{shown.map((s) => { const off = s.status !== "active"; return <tr key={s.id}><th scope="row">{s.name}{off && <em className="state ended">Removed</em>}</th><td data-l="Email" className="break">{s.email}</td><td data-l="Registered">{shortDay(s.createdAt)}</td><td data-l="Exams taken">{s.exams}</td><td>{off ? <button className="link" onClick={() => change(s, "restore", s.name + " can log in again.").catch((x) => say(messageOf(x), true))}>Let back in</button>
        : <button className="link red" onClick={() => setAsk({ title: "Remove " + s.name + "?", text: "They won’t be able to log in or take exams. Their past results stay, and you can let them back in later.", yes: "Remove student", run: () => change(s, "remove", s.name + " has been removed.") })}>Remove</button>}</td></tr>; })}</tbody></table>
    </>}
    {ask && <Confirm ask={ask} close={() => setAsk(null)} say={say} />}
  </>;
}
