import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { messageOf, request } from "../api";
import type { School } from "../schools";

export type Course = { id: string; code: string; name: string; questions: number; is_active: boolean; school: School | null };
export type Exam = {
  id: string; title: string; course: string; courseCode: string; school: School | null; opens: string | null; closes: string | null; duration: number; count: number; total: number;
  status: "draft" | "upcoming" | "running" | "ended"; started: number; writing: number;
};
export type Say = (message: string, bad?: boolean) => void;

export function useLoad<T>(path: string, every = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setData(await request<T>(path)); setError(""); } catch (cause) { setError(messageOf(cause)); }
  }, [path]);
  useEffect(() => {
    void reload();
    if (!every) return;
    const timer = window.setInterval(() => { if (!document.hidden) void reload(); }, every);
    return () => window.clearInterval(timer);
  }, [reload, every]);
  return { data, error, reload };
}

export function Loading({ error, retry }: { error: string; retry: () => void }) {
  return error ? <div className="alert bad" role="alert">{error} <button className="link" onClick={retry}>Try again</button></div> : <p className="muted">Loading…</p>;
}
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="head"><h1>{title}</h1>{children && <div className="actions">{children}</div>}</div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children && <p>{children}</p>}</div>;
}

export type Question = { title: string; text: string; yes: string; run: () => Promise<void> };
/** A yes or no question before anything that can't be taken back. */
export function Confirm({ ask, close, say }: { ask: Question; close: () => void; say: Say }) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} onClose={close} aria-label={ask.title}>
    <h2>{ask.title}</h2><p>{ask.text}</p>
    <div className="pair"><button className="btn line" onClick={close}>Go back</button>
      <button className="btn red" disabled={busy} onClick={async () => { setBusy(true); try { await ask.run(); } catch (cause) { say(messageOf(cause), true); } finally { close(); } }}>{ask.yes}</button></div>
  </dialog>;
}

export function download(name: string, rows: unknown[][]) {
  // A leading = + - @ would run as a formula in Excel, so those cells get a quote mark in front.
  const cell = (v: unknown) => { let s = String(v ?? ""); if (typeof v === "string" && /^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
  const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
