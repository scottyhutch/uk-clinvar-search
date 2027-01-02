"use strict";
// Reads a variant as a family types it from a report and matches it to ClinVar's names.
// Shared by the UK page (/) and ClinVar by Country (/world/), so both give the same answer.
// Nothing here sends anything anywhere. Tests: node monitor/variant_test.mjs
//
// ClinVar writes names like "NM_007294.4(BRCA1):c.68_69del (p.Glu23fs)": no deleted or duplicated letters after
// del and dup, three-letter amino acids, Ter for a stop, and frameshifts cut short at "fs". Reports, older ones above
// all, write the same change as c.68_69delAG, p.E23fs, p.(Glu23Valfs*17), p.R398* or p.Arg398X.
const VariantName = (() => {
  const AA = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys",
    M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val", U: "Sec", X: "Ter", "*": "Ter" };
  const THREE = [...new Set(Object.values(AA))].map(s => s.toLowerCase()).join("|");
  const POS = "[*-]?\\d+(?:[+-]\\d+)?(?:_[*-]?\\d+(?:[+-]\\d+)?)?";       // 1192, 68_69, 123+1, *45, -12

  // ---------- c. names ----------
  // { q: the name as ClinVar would write it, whole: is the change there, not just a position }
  function readC(text, prefixed) {
    const m = text.match(new RegExp((prefixed ? "(?:^|[^a-z])c\\.?\\s*" : "^\\s*") + "[\\[(]*(" + POS + ")\\s*(.*)$", "i"));
    if (!m) return null;
    const pos = m[1], rest = m[2].replace(/&gt;|→|->/g, ">").trim();
    let x;
    if ((x = rest.match(/^([acgt])\s*>\s*([acgt])(?![a-z])/i))) return { q: "c." + pos + x[1] + ">" + x[2], whole: true };
    if ((x = rest.match(/^del\s*[acgtn]*\s*ins\s*([acgtn]+|\S+)/i))) return { q: "c." + pos + "delins" + x[1], whole: true };
    if ((x = rest.match(/^(del|dup)\s*([acgtn]*|\d*)(?![a-z0-9])/i))) return { q: "c." + pos + x[1], whole: true, letters: x[2], single: !pos.includes("_") };
    if ((x = rest.match(/^ins\s*([acgtn]+)(?![a-z])/i))) return { q: "c." + pos + "ins" + x[1], whole: true, letters: x[1], single: !pos.includes("_"), ins: true };
    if (/^inv(?![a-z])/i.test(rest)) return { q: "c." + pos + "inv", whole: true };
    if (/^=/.test(rest)) return { q: "c." + pos + "=", whole: true };
    if (!rest || /^[,;)\]]/.test(rest) || /^\(?p\./i.test(rest)) return { q: "c." + pos, whole: false };
    if ((x = rest.match(/^([acgt])>?$/i))) return { q: "c." + pos + x[1], whole: false };
    return { q: "c." + pos + rest.split(/[\s,;]/)[0].replace(/[()]/g, ""), whole: false, odd: true };
  }

  // ---------- p. names ----------
  const aa3 = s => !s ? "" : s.length === 1 ? AA[s.toUpperCase()] || "" : /^stop$/i.test(s) ? "Ter" : s;
  function readP(text) {
    const t = text.replace(/[Δδ∆]\s*|\bdelta[\s-]*/gi, "Δ");
    let m, ref, pos, rest;
    if ((m = t.match(/Δ([a-z])(\d+)/i)) && AA[m[1].toUpperCase()]) return { q: "p." + aa3(m[1]) + m[2] + "del", whole: true };      // ΔF508
    if ((m = t.match(new RegExp("(?:^|p\\.?|[^a-z])[\\[(]*(" + THREE + ")\\s?(\\d+)(.*)$", "i")))) [, ref, pos, rest] = m;            // p.Arg398..., Arg398...
    else if ((m = t.match(/(?:^|[^a-z])p\.?\s*[\[(]*([a-z*])(\d+)(.*)$/i)) && AA[m[1].toUpperCase()]) [, ref, pos, rest] = m;        // p.R398...
    else if ((m = t.match(/(?:^|[\s:,(-])([a-z])(\d+)(_[a-z*]\d+(?:del|dup|ins).*)$/i)) && AA[m[1].toUpperCase()]) [, ref, pos, rest] = m;      // S1042_S1043del
    else if ((m = t.match(/^\s*\(?([a-z])(\d+)((?:[a-z*]|del|dup|stop|fs|[a-z]fs)?.*)$/i)) && AA[m[1].toUpperCase()] && /^(?:[a-z*](?![a-z])|del|dup|stop|ter(?![a-z])|[a-z]?fs)/i.test(m[3])) [, ref, pos, rest] = m;   // R398X, F508del
    else if ((m = t.match(/^\s*\(?([a-z])(\d+)()\)?\s*$/i)) && AA[m[1].toUpperCase()]) [, ref, pos, rest] = m;                 // R398
    else if ((m = t.match(/[\s:,(-]([a-z])(\d+)((?:[a-z*](?![a-z0-9])|del(?![a-z])|dup(?![a-z])|stop|ter(?![a-z])|[a-z]?fs).*)$/i)) && AA[m[1].toUpperCase()]) [, ref, pos, rest] = m;   // CACNA1C G406R, as papers write it
    if (!ref) return null;
    const at = "p." + aa3(ref) + pos; rest = rest.trim();
    let x;
    if ((x = rest.match(new RegExp("^_(" + THREE + "|[a-z*])(\\d+)(del\\s*ins|del|dup|ins)?((?:" + THREE + "|[a-z*])*)", "i"))) && aa3(x[1])) {
      const kind = (x[3] || "").toLowerCase().replace(/\s/g, "");
      let tail = "";
      if (/ins$/.test(kind) && x[4]) { const t3 = x[4].replace(/\*/g, "Ter"); tail = new RegExp("^(?:" + THREE + ")+$", "i").test(t3) ? t3 : [...x[4]].map(aa3).join(""); }
      return { q: at + "_" + aa3(x[1]) + x[2] + kind + tail, whole: !!kind };
    }
    // a frameshift: ClinVar keeps only "fs", so a name like p.Glu23Valfs*17 can't be told from others at that place
    if (new RegExp("^(?:" + THREE + "|[a-z*])?\\s*\\(?fs", "i").test(rest)) return { q: at + "fs", whole: true, shared: true };
    if (/^del\s*ins/i.test(rest)) { const a = rest.replace(/^del\s*ins/i, "").match(new RegExp("^(?:" + THREE + ")+", "i")); return { q: at + "delins" + (a ? a[0] : ""), whole: !!a }; }
    if ((x = rest.match(/^(del|dup)(?![a-z])/i))) return { q: at + x[1], whole: true };
    if (/^=/.test(rest)) return { q: at + "=", whole: true };
    if ((x = rest.match(new RegExp("^(" + THREE + "|stop)(?![a-z])", "i"))) || (x = rest.match(/^([a-z*])(?![a-z])/i))) {
      const alt = aa3(x[1]); if (alt) return { q: at + (alt.toLowerCase() === aa3(ref).toLowerCase() ? "=" : alt), whole: true };
    }
    if (!rest || /^[\s,;)\]?]/.test(rest)) return { q: at, whole: false };
    return { q: at + rest.split(/[\s,;)\]]/)[0], whole: false, odd: true };
  }

  // What was typed: { kind: "c" | "p" | "n" | "other", q, whole, shared, p, why }
  //   whole:  names one change, so "not found" is an answer; if false it is part of a name, and only suggestions make sense
  //   shared: several different changes carry this name in ClinVar, so it is only ever a list to pick from
  //   p:      the p. name typed alongside a c. name (saidP: it was written as one, with "p.")
  //   range:  the same change with an underscore, when a hyphen was typed between two positions (c.68-69del)
  //   why:    "several" (more than one variant), "old" (numbering from before c. names) or "other" (not a c. or p. name)
  function read(raw) {
    const text = String(raw || "").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u00a0/g, " ").trim();
    const other = why => ({ kind: "other", q: "", whole: false, why });
    if (!text) return other("other");
    const body = text.replace(/N[MRPCG]_\d+(?:\.\d+)?(?:\([^)]*\))?\s*:?/gi, " ").trim();
    const changes = body.match(new RegExp("(?:c\\.|;\\s*|\\[)\\s*[\\[(]*" + POS + "\\s*(?:[acgt]\\s*>\\s*[acgt]|del|dup|ins|inv)", "gi")) || [];
    if (new Set(changes.map(s => s.toLowerCase().replace(/[^a-z0-9>+_*-]/g, "").replace(/^c(?=[\d*-])/, ""))).size > 1) return other("several");
    if (/(?:^|[^a-z])[nmg]\.\s*[\[(]*[*-]?\d/i.test(body) && !/(?:^|[^a-z])c\./i.test(body)) {
      const m = body.match(/[nmg]\.\S+/i); return { kind: "n", q: m[0].replace(/[()[\],;]/g, ""), whole: false, why: "other" };
    }
    // "c" with no dot is a c. name only when a change to the DNA follows: C is also the letter for cysteine (p.C194Y)
    const typedC = /(?:^|[^a-z.])c\.\s*[\[(]*[*-]?\d/i.test(body) || new RegExp("(?:^|[^a-zA-Z.(])(?:c\\s*" + POS + "\\s*(?:[acgtACGT]\\s*>|del|dup|ins|inv)|C\\s*" + POS + "\\s*[acgtACGT]\\s*>)").test(body);
    const lit = (body.match(/(?:^|[^a-z.])(c\.\S+)/i) || [])[1];      // as typed, for names of whole exons and repeats
    const c = typedC ? readC(body, true) : /^[*-]?\d+(?:[+-]\d+)?(?:_[*-]?\d+(?:[+-]\d+)?)?\s*(?:[acgt]\s*>|del|dup|ins|inv)/i.test(body) ? readC(body, false) : null;
    if (c) {
      const r = c.q.match(/^c\.(\d+)-(\d+)((?:del|dup|ins|inv).*)$/), range = r && +r[2] > +r[1] ? "c." + r[1] + "_" + r[2] + r[3] : "";
      // 185delAG, 5382insC: one position with several letters gone, or letters put in at one position, is the older numbering, whether or not "c." is in front
      if (!range && c.single && (c.ins || (c.letters && !/^\d+$/.test(c.letters) && c.letters.length > 1))) return other("old");
      const p = readP(body.replace(/^.*?(?=p\.|\()/i, "")) || null;
      return { kind: "c", q: c.q, whole: c.whole, odd: !!c.odd, p, range, saidP: /(?:^|[^a-z])p\.\s*[\[(]*[a-z*]/i.test(body), lit: lit ? trim(key(lit.replace(/[,;.]+$/, ""))) : "" };
    }
    if (lit) return { kind: "c", q: "", whole: false, odd: true, p: null, lit: trim(key(lit.replace(/[,;.]+$/, ""))) };
    const p = readP(body);
    if (p) return { kind: "p", q: p.q, whole: p.whole, shared: !!p.shared, odd: !!p.odd };
    return other("other");
  }

  // ---------- matching ----------
  const keys = new Map(), trim = k => k.replace(/^\|+|\|+$/g, "");
  function key(name) {
    let k = keys.get(name);
    if (k === undefined) {
      k = "|" + String(name || "").toLowerCase().replace(/\*(?=[a-z)|]|$)/g, "ter").replace(/\s+/g, "|").replace(/[()]/g, "|") + "|";
      k = k.replace(/(del|dup)[acgtn]+(?=\|)/g, "$1").replace(/del[acgtn]+ins/g, "delins");
      keys.set(name, k);
    }
    return k;
  }
  // 2: the whole change; 1: this name starts the same way
  function match(name, v) {
    if (!v || !v.q) return 0;
    const k = key(name), q = v.q.toLowerCase(); let best = 0;
    for (let i = k.indexOf(q); i >= 0; i = k.indexOf(q, i + 1)) {
      if (/[0-9a-z]/.test(k[i - 1] || "|")) continue;
      const next = k[i + q.length] || "|";
      if (/[0-9a-z_>+\-=[\]]/.test(next)) { if (!(v.kind === "p" && /\d$/.test(q) && /\d/.test(next))) best = 1; }     // p.Arg39 is not the start of p.Arg398
      else return 2;
    }
    return best;
  }
  // ClinVar lists a variant under every gene it overlaps, named for one of them: a search of CACNA1C also brings in
  // NM_152640.5(DCP1B):c.80A>G. Its c. name counts along the other gene, so it's never an answer about this one.
  const geneOf = name => (String(name || "").match(/^[^:(]*\(([^()]+)\):/) || [])[1] || "", txOf = name => (String(name || "").match(/^(N[MR]_\d+)/) || [])[1] || "";
  // a combination, such as c.[20A>T;249G>Y], isn't the same as one of its parts
  const combined = name => /\[[^\]]*;/.test(String(name || ""));
  // exact: names that are this variant; near: names it could be, best first; pBased: near came from the p. name instead;
  // range: near came from reading a hyphen as an underscore; genes: the genes searched;
  // elsewhere: nothing in those genes has this name, but a record named for an overlapping gene does
  function find(names, v, genes, typedTx) {
    const r = findOurs(names, v, genes), all = genes ? findOurs(names, v).exact : [], theirs = typedTx ? all.filter(n => txOf(n) === typedTx && !r.exact.includes(n)) : [];
    if (theirs.length && !r.exact.some(n => txOf(n) === typedTx)) return { exact: [], near: [], elsewhere: theirs };      // the NM_ code typed is the overlapping gene's
    if (genes && !r.exact.length && !r.near.length) r.elsewhere = all.filter(n => !combined(n));      // only in an overlapping gene's records
    return r;
  }
  function findOurs(names, v, genes) {
    const mine = new Set((genes || []).map(g => g.toUpperCase())), ours = n => { const g = geneOf(n); return !mine.size || !g || g.split(/[,;]\s*/).some(x => mine.has(x.toUpperCase())); };
    const all = [...new Set(names.filter(n => n && ours(n)))], hit = (x, n) => all.filter(s => match(s, x) === n);
    const sorted = (list, x) => { const at = (x.q.match(/\d+/) || [""])[0], place = s => { const m = key(s).match(new RegExp(x.kind === "p" ? "p\\.[a-z]{3}(\\d+)" : "c\\.[*-]?(\\d+)")); return m && m[1] === at ? 0 : 1; }; return list.sort((a, b) => place(a) - place(b) || a.length - b.length || a.localeCompare(b)); };
    const e = v.lit && (v.odd || !v.whole) ? all.filter(s => key(s).includes("|" + v.lit + "|") || key(s).includes(":" + v.lit + "|")) : [];
    if (!e.length) e.push(...hit(v, 2));
    if (v.shared) return { exact: [], near: sorted(e, v), shared: true };
    if (e.length) { const one = e.filter(n => !combined(n)); return one.length || v.lit && v.odd ? { exact: one.length ? one : e, near: [] } : { exact: [], near: sorted(e, v) }; }
    const near = v.kind === "c" || v.kind === "p" ? hit(v, 1) : [];
    if (near.length) return { exact: [], near: sorted(near, v) };
    if (v.range) { const r = hit({ ...v, q: v.range }, 2); if (r.length) return { exact: [], near: r, range: true }; }
    if (v.p) { const x = { ...v.p, kind: "p" }, viaP = [...hit(x, 2), ...(x.whole ? [] : hit(x, 1))]; if (viaP.length) return { exact: [], near: sorted(viaP, x), pBased: true }; }
    return { exact: [], near: [] };
  }
  // when one c. name fits several entries: the one on the report's NM_ code, else the one on the code ClinVar uses for most of
  // the gene's variants. others: the rest, to be flagged. "" if neither settles it, and the person has to pick.
  function choose(exact, typedTx, main) {
    if (exact.length < 2) return { use: exact[0] || "", others: [] };
    const by = tx => tx ? exact.filter(n => txOf(n) === tx) : [], typed = by(typedTx), usual = by(main);
    if (typed.length === 1) return { use: typed[0], others: [] };
    if (!typedTx && new Set(exact.map(geneOf)).size === 1 && usual.length === 1) return { use: usual[0], others: exact.filter(n => n !== usual[0]) };
    return { use: "", others: exact };
  }
  // the NM_ code, with its version, that most of a gene's names are on, each name counted once
  function mainTx(names, gene) {
    const c = {}; for (const n of new Set(names)) { const m = String(n || "").match(/^N[MR]_\d+\.\d+/); if (m && (!gene || geneOf(n).toUpperCase() === gene.toUpperCase())) c[m[0]] = (c[m[0]] || 0) + 1; }
    return (Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [""])[0];
  }
  // a c. name and a p. name were both typed, and ClinVar's p. name for that c. name is a different one: what ClinVar has, else ""
  function pMismatch(name, v) {
    const p = (String(name || "").match(/\((p\.[^()]+)\)/) || [])[1];
    return v.kind === "c" && v.saidP && v.p && v.p.whole && p && match(name, { ...v.p, kind: "p" }) !== 2 ? p : "";
  }
  return { read, match, find, choose, mainTx, geneOf, txOf, pMismatch };
})();
// "2025-08-16" as "16 August 2025"
const longDate = iso => /^\d{4}-\d{2}-\d{2}/.test(iso || "") ? new Date(iso.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
// "classified as likely benign on 17 April 2019, shared with ClinVar on 16 August 2025"
// A lab can look at a variant again after sharing it: then the second date is when it was first shared.
function labDates(phrase, evaluated, shared) {
  const on = phrase === "not classified" ? "" : longDate(evaluated), day = longDate(shared);
  return phrase + (on ? " on " + on : "") + (day ? ", " + (on && evaluated.slice(0, 10) > shared.slice(0, 10) ? "first shared" : "shared") + " with ClinVar on " + day : "");
}
// days from the lab classifying it to ClinVar first having it; null without both dates, or if the lab has looked at it again since
function daysToShare(evaluated, shared) {
  const a = Date.parse(String(evaluated || "").slice(0, 10)), b = Date.parse(String(shared || "").slice(0, 10));
  return a <= b ? Math.round((b - a) / 86400000) : null;
}
// a number of months as "5 months" or "5 years 6 months"
const monthsWords = n => { const y = Math.floor(n / 12), m = n % 12, s = (k, w) => k + " " + w + (k === 1 ? "" : "s"); return n < 24 ? s(n, "month") : s(y, "year") + (m ? " " + s(m, "month") : ""); };
const gapWords = days => days === 0 ? "the same day" : days === 1 ? "a day later" : days < 61 ? days + " days later" : monthsWords(Math.floor(days / 30.4375)) + " later";
// classifications from pathogenic down to benign, then the kinds that aren't on that scale, then "not classified"
const SEVERITY = ["pathogenic", "oncogenic", "pathogenic/likely pathogenic", "likely pathogenic", "likely oncogenic", "pathogenic, low penetrance", "likely pathogenic, low penetrance",
  "established risk allele", "likely risk allele", "uncertain risk allele", "vus-high", "uncertain significance", "vus-mid", "vus-low", "likely benign", "benign/likely benign", "benign", "no known pathogenicity"];
const severity = c => { const s = String(c).toLowerCase(), i = SEVERITY.indexOf(s); return i >= 0 ? i : s === "not classified" ? 99 : 50; };
// { "likely benign": 1, "pathogenic": 6 } as "pathogenic (6), likely benign (1)"; no numbers when there is only one submission
function classList(counts) {
  const e = Object.entries(counts), n = e.reduce((a, [, c]) => a + c, 0);
  return e.sort((a, b) => severity(a[0]) - severity(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, c]) => k + (n > 1 ? " (" + c + ")" : "")).join(", ");
}
// ClinVar's own overall view of a variant, as in "conflicting, labs disagree" or "benign, reviewed by an expert panel".
// how is "panel", "guideline" or "". Empty when ClinVar gives no overall view.
function overallView(description, how) {
  const parts = String(description || "").split(";").map(s => s.trim().toLowerCase()).filter(s => s && s !== "not provided" && !/^no classification/.test(s));
  const useful = parts.length > 1 ? parts.filter(s => s !== "other") : parts;
  if (!useful.length) return "";
  const words = useful.map(s => /^conflicting/.test(s) ? "conflicting, labs disagree" : s).join("; ");
  return words + (how === "panel" ? ", reviewed by an expert panel" : how === "guideline" ? ", from a practice guideline" : "");
}
const reviewKind = status => /expert panel/i.test(status || "") ? "panel" : /practice guideline/i.test(status || "") ? "guideline" : "";
if (typeof module !== "undefined") module.exports = VariantName;
