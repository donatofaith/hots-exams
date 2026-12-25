import { useCallback, useEffect, useState } from "react";
import { logOut } from "../Root";
import Today from "./Today";
import Exams from "./Exams";
import Questions from "./Questions";
import Students from "./Students";
import Results from "./Results";
import Settings from "./Settings";

const pages = { today: "Today", exams: "Exams", questions: "Questions", students: "Students", results: "Results", settings: "Settings" };
export type Page = keyof typeof pages;
const current = (): Page => { const p = window.location.hash.slice(1).split("/")[0]; return p in pages ? p as Page : "today"; };

export default function AdminApp({ name }: { name: string }) {
  const [page, setPage] = useState<Page>(current);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => { const change = () => { setPage(current()); window.scrollTo(0, 0); }; window.addEventListener("hashchange", change); return () => window.removeEventListener("hashchange", change); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), toast.bad ? 7000 : 3500); return () => window.clearTimeout(t); }, [toast]);
  const say = useCallback((text: string, bad = false) => setToast({ text, bad }), []);
  return <div className="admin">
    <nav aria-label="Admin">
      <div className="brand"><img src="/hots-logo.jpg" alt="" /><b>HOTS Exam Desk</b></div>
      <div className="tabs">{(Object.keys(pages) as Page[]).map((p) => <a key={p} href={"#" + p} aria-current={page === p ? "page" : undefined}>{pages[p]}</a>)}</div>
      <div className="who"><span>{name}</span><button className="link light" onClick={logOut}>Log out</button></div>
    </nav>
    <main>
      {page === "today" && <Today say={say} />}{page === "exams" && <Exams say={say} />}{page === "questions" && <Questions say={say} />}
      {page === "students" && <Students say={say} />}{page === "results" && <Results say={say} />}{page === "settings" && <Settings say={say} />}
    </main>
    {toast && <div className={"toast" + (toast.bad ? " bad" : "")} role={toast.bad ? "alert" : "status"}>{toast.text}</div>}
  </div>;
}
