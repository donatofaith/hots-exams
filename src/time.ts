import { useEffect, useState } from "react";

// Everything on screen counts from the server's clock, so changing the phone's clock changes nothing.
let base = Date.now(), mark = performance.now();
export function syncClock(serverNow: string) { base = new Date(serverNow).getTime(); mark = performance.now(); }
export const serverNow = () => base + (performance.now() - mark);

export function useNow(every = 1000) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(serverNow()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

const two = (n: number) => String(n).padStart(2, "0");
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? h + ":" + two(m) + ":" + two(s % 60) : m + ":" + two(s % 60);
}
export function countdown(ms: number) {
  const days = Math.floor(ms / 86_400_000);
  if (days < 1) return clock(ms);
  const hours = Math.floor(ms / 3_600_000) % 24;
  return days + (days === 1 ? " day" : " days") + (hours ? " " + hours + " hr" : "");
}
const LAGOS = "Africa/Lagos";
export const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: LAGOS }).format(new Date(iso));
export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: LAGOS }).format(new Date(iso));
export const shortDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: LAGOS }).format(new Date(iso));
/** "2027-01-11" and "10:00", for date and time boxes. */
export function lagosParts(ms: number) {
  const iso = new Date(ms + 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
export const fromLagos = (date: string, at: string) => date + "T" + at + ":00+01:00";
export const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
export const away = (seconds: number) => seconds < 60 ? plural(seconds, "second") : plural(Math.round(seconds / 60), "minute");
/** For the admin: "2 times, 3 minutes" */
export const left = (count: number, seconds: number) => count ? plural(count, "time") + (seconds ? ", " + away(seconds) : "") : "No";
