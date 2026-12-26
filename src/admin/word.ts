import { strToU8, unzipSync, zipSync } from "fflate";

// Reads objective questions out of a Word file. It copes with typed and automatic numbering, options on
// one line or on separate lines, "Answer: B" lines, an answer list at the end, and answers that were
// marked by bold, underline, colour, highlight, a star or a tick.

export type Found = {
  number: number; prompt: string; options: { key: string; text: string }[]; right: string[];
  truth: boolean | null; text: string; marks: number; picture: boolean;
};
type Marks = number; // One bit for each way of marking an answer.
const BOLD = 1, UNDERLINE = 2, COLOUR = 4, HIGHLIGHT = 8;
type Auto = { kind: "number" | "letter" | "bullet"; level: number; marks: Marks } | null;
type Line = { text: string; marks: Marks[]; auto: Auto; picture: boolean };
const KEYS = "ABCDEFGHIJ";

const kids = (node: Element, name: string) => [...node.children].filter((c) => c.localName === name);
const kid = (node: Element | undefined, name: string) => node ? kids(node, name)[0] : undefined;
const val = (node: Element | undefined) => node?.getAttribute("w:val") ?? node?.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "val") ?? null;
const on = (node: Element | undefined) => Boolean(node) && !["0", "false", "none"].includes(val(node) ?? "1");

function runMarks(run: Element, named: Map<string, Marks>): Marks {
  const p = kid(run, "rPr"); if (!p) return 0;
  const style = named.get(val(kid(p, "rStyle")) ?? "") ?? 0, bold = kid(p, "b");
  const colour = (val(kid(p, "color")) ?? "").toLowerCase(), shade = (kid(p, "shd")?.getAttribute("w:fill") ?? "").toLowerCase();
  return (bold ? on(bold) ? BOLD : 0 : style & BOLD) | (style & ~BOLD) | (on(kid(p, "u")) ? UNDERLINE : 0)
    | (colour && !["auto", "000000"].includes(colour) ? COLOUR : 0)
    | (on(kid(p, "highlight")) || (shade && !["auto", "ffffff"].includes(shade)) ? HIGHLIGHT : 0);
}

function readLines(bytes: Uint8Array): Line[] {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes, { filter: (f) => /^word\/(document|numbering|styles)\.xml$/.test(f.name) && f.originalSize < 60_000_000 }); }
  catch { throw new Error("This isn’t a Word file we can read. In Word, choose Save as, pick Word Document (.docx), then try again."); }
  if (!files["word/document.xml"]) throw new Error("This isn’t a Word file we can read. In Word, choose Save as, pick Word Document (.docx), then try again.");
  const xml = (name: string) => files[name] ? new DOMParser().parseFromString(new TextDecoder().decode(files[name]), "application/xml") : null;
  const doc = xml("word/document.xml")!, numbering = xml("word/numbering.xml"), styles = xml("word/styles.xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("This Word file is damaged. Open it in Word, save it again and retry.");

  const abstract = new Map<string, Element>(), format = new Map<string, Element>();
  for (const a of numbering ? [...numbering.getElementsByTagName("w:abstractNum")] : []) abstract.set(a.getAttribute("w:abstractNumId") ?? "", a);
  for (const n of numbering ? [...numbering.getElementsByTagName("w:num")] : []) { const a = abstract.get(val(kid(n, "abstractNumId")) ?? ""); if (a) format.set(n.getAttribute("w:numId") ?? "", a); }
  const styleNum = new Map<string, Element>();
  for (const s of styles ? [...styles.getElementsByTagName("w:style")] : []) { const n = kid(kid(s, "pPr"), "numPr"); if (n) styleNum.set(s.getAttribute("w:styleId") ?? "", n); }
  const named = new Map<string, Marks>();
  for (const s of styles ? [...styles.getElementsByTagName("w:style")] : []) if (s.getAttribute("w:type") === "character") named.set(s.getAttribute("w:styleId") ?? "", runMarks(s, new Map()));
  const autoOf = (p: Element): Auto => {
    const props = kid(p, "pPr"), num = kid(props, "numPr") ?? styleNum.get(val(kid(props, "pStyle")) ?? "");
    const id = val(kid(num, "numId")); if (!id || id === "0") return null;
    const level = Number(val(kid(num, "ilvl")) ?? 0), a = format.get(id);
    const fmt = val(kid(a ? kids(a, "lvl").find((l) => l.getAttribute("w:ilvl") === String(level)) : undefined, "numFmt")) ?? "decimal";
    return { kind: /letter|roman/i.test(fmt) ? "letter" : fmt === "bullet" || fmt === "none" ? "bullet" : "number", level, marks: props ? runMarks(props, named) : 0 };
  };

  const lines: Line[] = [];
  for (const p of [...doc.getElementsByTagName("w:p")]) {
    let up = p.parentElement, copy = false;
    while (up) { if (up.localName === "Fallback") { copy = true; break; } up = up.parentElement; }
    if (copy) continue;
    let text = "", picture = false; const marks: Marks[] = [];
    const add = (t: string, m: Marks) => { for (const ch of t) { text += ch; for (let i = 0; i < ch.length; i++) marks.push(m); } };
    const walk = (node: Element, m: Marks) => {
      for (const c of [...node.children]) {
        const n = c.localName;
        if (n === "p" || n === "Fallback" || n === "pPr" || n === "del") continue;
        if (n === "t") add(c.textContent ?? "", m);
        else if (n === "tab") add("\t", m);
        else if (n === "br" || n === "cr") add("\n", m);
        else if (n === "noBreakHyphen") add("-", m);
        else if (n === "sym") add(/f0(fc|fe|52)/i.test(c.getAttribute("w:char") ?? "") ? "✓" : "", m);
        else if (n === "blip" || n === "imagedata") picture = true;
        else walk(c, n === "r" && c.prefix === "w" ? runMarks(c, named) : m);
      }
    };
    walk(p, 0);
    text = text.replace(/\u00a0/g, " ");
    let from = 0, auto = autoOf(p);
    for (const piece of text.split("\n")) { if (piece.trim() || picture) lines.push({ text: piece, marks: marks.slice(from, from + piece.length), auto, picture }); from += piece.length + 1; auto = null; picture = false; }
  }
  return lines;
}

const part = (l: Line, from: number, to = l.text.length, auto: Auto = null): Line => ({ text: l.text.slice(from, to), marks: l.marks.slice(from, to), auto, picture: false });

/** Where an option starts. `tag` says how its letter is written, since some papers make only the letter bold. */
type Spot = { at: number; end: number; key: string; tag: Marks };
/**
 * Finds "A. … B. … C. …" inside one line. Two-column papers put A and C on one line and B and D on the next,
 * so a letter may be missed out, but only across a wide gap.
 */
function splitOptions(l: Line, used: string[] = []): Spot[] {
  const spots: Spot[] = [], taken = [...used];
  // "(a)" may touch the word or dots before it. "a." and "a)" need a space, or they could be the end of a word.
  const marker = /(^|\s+|[*✓✔√]\s*|)\(\s*([a-j])\s*\)\s*(?=\S)|(^|\s+|[*✓✔√]\s*)([a-j])\s*[.):\]]\s*(?=\S)/gi;
  for (let m = marker.exec(l.text); m; m = marker.exec(l.text)) {
    const before = m[1] ?? m[3] ?? "", key = (m[2] ?? m[4]).toUpperCase(), i = KEYS.indexOf(key), last = Math.max(-1, ...taken.map((k) => KEYS.indexOf(k)));
    const tick = /[*✓✔√]/.test(before), wide = m.index === 0 || /\t|\s{2,}/.test(before) || tick;
    if (taken.includes(key) || (taken.length ? i > last + 2 || (i !== last + 1 && !wide) : i !== 0)) { marker.lastIndex = m.index + Math.max(1, before.length); continue; }
    const at = m.index + (tick ? 0 : before.length), letter = l.text.toUpperCase().indexOf(key, m.index + before.length);
    spots.push({ at, end: m.index + m[0].length, key, tag: l.marks[letter] ?? 0 }); taken.push(key);
  }
  return spots;
}
const ANSWER = /^\s*[[(]?\s*(?:the\s+)?(?:correct\s+)?(?:option|answers?|ans|key)\s*(?:is\b|[:.=\-–])+\s*/i;
const KEY_HEAD = /^\s*(?:correct\s+)?(?:answers?(?:\s+(?:key|sheet|guide))?|answer\s*keys?|key|solutions?|marking\s+(?:guide|scheme))(?:\s+to\s+.*)?\s*[:.]?\s*$/i;
const NUMBER = /^\s*(?:question|q)?\s*\.?\s*\(?(\d{1,3})\s*(?:[).:\]]|[-–]\s)\s*(?!\d)/i;
const STAR = /[*✓✔√]|\(\s*(?:correct|right|answer|ans)\s*\)/i, STARS = /[*✓✔√]|\(\s*(?:correct|right|answer|ans)\s*\)/gi;
const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const same = (t: string) => clean(t).toLowerCase().replace(/[.;,]+$/, "");

type Draft = Found & { lines: Line[]; tags: Marks[]; loose: boolean };

function setAnswer(q: Draft, raw: string) {
  const t = clean(raw).replace(/[\])]+$/, "").trim(); if (!t) return;
  const full = q.options.find((o) => same(o.text) === same(t));
  const letters = /^\(?([a-j])\)?(?:\s*(?:,|;|&|\/|\band\b)\s*\(?[a-j]\)?)*(?=\s*$|\s*[.):\-–])/i.exec(t);
  if (letters) q.right = [...new Set(letters[0].toUpperCase().replace(/AND/g, " ").match(/[A-J]/g) ?? [])];
  else if (full) q.right = [full.key];
  if (/^(true|false)\b/i.test(t)) q.truth = /^true/i.test(t);
  q.text = t;
}

export function parseLines(input: Line[]): { questions: Found[]; skipped: string[] } {
  // "D. Barnabas   Answer: A" on one line becomes two lines.
  // In a table, "A." and its text sit in different cells, so a lonely "A." or "1." joins what follows it.
  const lonely = /^\s*(?:\(\s*(?:[a-j]|\d{1,3})\s*\)|(?:[a-j]|\d{1,3})\s*[.):])\s*$/i, joined: Line[] = [];
  for (const l of input) {
    const last = joined.at(-1);
    if (last && (!last.auto && lonely.test(last.text) || /\(\s*[b-j]\s*\)\s*$/i.test(last.text)) && l.text.trim() && !lonely.test(l.text)) joined[joined.length - 1] = { text: last.text.trimEnd() + " " + l.text, marks: [...last.marks.slice(0, last.text.trimEnd().length), 0, ...l.marks], auto: last.auto, picture: last.picture || l.picture };
    else joined.push(l);
  }
  const lines: Line[] = joined.flatMap((l) => {
    const m = /\s[[(]?\s*(?:correct\s+)?(?:answer|ans)\s*[:=]/i.exec(l.text);
    return m && m.index > 0 && !/^\s*(the\s+)?(correct)?\s*$/i.test(l.text.slice(0, m.index)) ? [{ ...part(l, 0, m.index, l.auto), picture: l.picture }, part(l, m.index)] : [l];
  });
  const list: Draft[] = [], skipped: string[] = [], key = new Map<number, string>();
  let q: Draft | null = null, inKey = false, keyCount = 0;
  const start = (l: Line, number: number, loose = false) => {
    q = { number, prompt: "", options: [], right: [], truth: null, text: "", marks: 1, picture: false, lines: [], tags: [], loose }; list.push(q); body(q, l);
  };
  const option = (d: Draft, l: Line, letter?: string, tag: Marks = l.auto?.marks ?? 0) => {
    const k = letter ?? [...KEYS].find((x) => !d.options.some((o) => o.key === x)); if (!k) return;
    d.options.push({ key: k, text: l.text }); d.lines.push(l); d.tags.push(tag);
  };
  // Question text, which may have its options on the same line.
  const body = (d: Draft, l: Line) => {
    if (l.picture) d.picture = true;
    const spots = d.options.length ? [] : splitOptions(l);
    if (spots.length >= 2) { d.prompt = clean(d.prompt + " " + l.text.slice(0, spots[0].at)); spots.forEach((s, i) => option(d, part(l, s.end, spots[i + 1]?.at), s.key, s.tag)); mark(d, l, spots); }
    else d.prompt = (d.prompt ? d.prompt + "\n" : "") + clean(l.text);
  };
  const mark = (d: Draft, l: Line, spots: Spot[]) => { const from = d.options.length - spots.length; spots.forEach((s, i) => { if (STAR.test(l.text.slice(s.at, s.end))) d.options[from + i].text += " *"; }); };

  lines.forEach((l, i) => {
    const t = l.text, cur = q as Draft | null;
    if (!t.trim()) { if (l.picture && cur) cur.picture = true; return; }
    if (KEY_HEAD.test(t) && list.length) { inKey = true; return; }
    if (inKey) {
      const pairs = [...t.matchAll(/(\d{1,3})\s*[.):\-–=]*\s*\(?([a-j]|true|false)\)?(?![a-z])/gi)];
      if (pairs.length) { for (const m of pairs) key.set(Number(m[1]), m[2]); return; }
      if (l.auto?.kind === "number" || /^\s*\(?([a-j]|true|false)\)?\s*[.)]?\s*$/i.test(t)) { key.set(++keyCount, t); return; }
      skipped.push(clean(t)); return;
    }
    if (cur && ANSWER.test(t)) { setAnswer(cur, t.replace(ANSWER, "")); return; }
    const typed = l.auto ? null : NUMBER.exec(t);
    if (typed) return start(part(l, typed[0].length), Number(typed[1]));
    const next = lines.slice(i + 1).find((x) => x.text.trim());
    const nextIsOption = Boolean(next) && (splitOptions(next!)[0]?.at === 0 || (/^\s*/.exec(next!.text)![0].length === splitOptions(next!)[0]?.at) || next!.auto?.kind === "letter");
    if (l.auto?.kind === "number" && (l.auto.level === 0 && !(cur && cur.lines.length === 0 && cur.loose))) return start(l, (list.at(-1)?.number ?? 0) + 1);
    if (cur) {
      if (l.auto) return option(cur, l); // An automatic a, b, c list, bullets, or an inner numbered list.
      const spots = splitOptions(l, cur.options.map((o) => o.key)), lead = /^\s*/.exec(t)![0].length;
      if (spots[0] && (spots[0].at === lead || STAR.test(t.slice(0, spots[0].at + 1)))) { spots.forEach((s, k) => option(cur, part(l, s.end, spots[k + 1]?.at), s.key, s.tag)); mark(cur, l, spots); return; }
      // A line broken with Enter: "God" on one line and "with us (c) God for us" on the next.
      if (spots[0] && cur.options.length && splitOptions(l).length < 2) {
        const n = cur.options.length - 1, rest = part(l, 0, spots[0].at), old = cur.lines[n];
        cur.options[n].text += " " + rest.text; cur.lines[n] = { ...old, text: old.text + " " + rest.text, marks: [...old.marks, 0, ...rest.marks] };
        spots.forEach((s, k) => option(cur, part(l, s.end, spots[k + 1]?.at), s.key, s.tag)); mark(cur, l, spots); return;
      }
      if (!cur.options.length) return body(cur, l);
    }
    // No number: it is a question when its options come next or sit on the same line, otherwise a heading or note.
    if (nextIsOption || splitOptions(l).length >= 2 || l.auto) return start(l, (list.at(-1)?.number ?? 0) + 1, true);
    skipped.push(clean(t));
  });

  list.forEach((d, i) => {
    const order = d.options.map((o, k) => ({ o, l: d.lines[k], t: d.tags[k] })).sort((x, y) => x.o.key < y.o.key ? -1 : 1);
    d.options = order.map((x) => x.o); d.lines = order.map((x) => x.l); d.tags = order.map((x) => x.t);
    const m = /[[(]\s*(\d+(?:\.\d+)?)\s*marks?\s*[\])]/i.exec(d.prompt);
    if (m && Number(m[1]) > 0) { d.marks = Number(m[1]); d.prompt = clean(d.prompt.replace(m[0], "")); }
    const starred = d.options.filter((o) => STAR.test(o.text)).map((o) => o.key);
    d.options.forEach((o) => { o.text = clean(o.text.replace(STARS, "")); });
    if (!d.right.length && d.truth === null && !d.text) {
      const repeats = list.filter((x) => x.number === d.number).length > 1, fromKey = key.get(repeats ? i + 1 : d.number);
      if (fromKey) setAnswer(d, fromKey);
    }
    if (!d.right.length && starred.length && starred.length < d.options.length) d.right = starred;
    // One option that stands out from the others is the answer.
    for (const bit of [HIGHLIGHT, COLOUR, UNDERLINE, BOLD]) {
      if (d.right.length || d.text || d.options.length < 2) break;
      const hit = d.options.filter((_, k) => { const l = d.lines[k], seen = [...l.text].map((c, n) => c.trim() ? l.marks[n] & bit : -1).filter((x) => x !== -1); return seen.length > 0 && seen.filter(Boolean).length >= seen.length * 0.8; });
      if (hit.length === 1) { d.right = [hit[0].key]; continue; }
      const letter = d.options.filter((_, k) => d.tags[k] & bit); // Only the small letter is bold: (b)
      if (letter.length === 1) d.right = [letter[0].key];
    }
    d.right = d.right.filter((k) => d.options.some((o) => o.key === k));
    d.options = d.options.filter((o) => o.text || d.right.includes(o.key));
  });
  return { questions: list.filter((d) => d.prompt || d.options.length).map(({ lines: _l, tags: _t, loose: _s, ...rest }) => rest), skipped };
}

export const readWord = (bytes: Uint8Array) => parseLines(readLines(bytes));

/** A small Word file that shows how to lay the questions out. */
export function sampleWord() {
  const text = ["1. Who wrote the book of Acts?", "A. Luke", "B. Mark", "C. Paul", "D. Barnabas", "Answer: A", "", "2. On which island was John when he received the Revelation?", "A. Malta", "B. Cyprus", "C. Patmos", "D. Crete", "Answer: C", "", "3. Paul was from Tarsus.", "Answer: True"];
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const body = text.map((t) => "<w:p>" + (t ? '<w:r><w:t xml:space="preserve">' + t + "</w:t></w:r>" : "") + "</w:p>").join("");
  const zip = zipSync({
    "[Content_Types].xml": strToU8(head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    "_rels/.rels": strToU8(head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    "word/document.xml": strToU8(head + "<w:document " + ns + "><w:body>" + body + "</w:body></w:document>"),
  });
  return new Blob([zip as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
