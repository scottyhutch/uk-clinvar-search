"use strict";
// Has a lab ever changed its classification? Shared by both pages.
// ClinVar's record only shows today's classification, so the weekly data compares the copy ClinVar keeps for each month,
// back to August 2016. Only the changes are kept: history/NN.json, by gene, and history/cnv.json.
//   { from: "2016-08", labs: { OrgID: name }, genes: { GENE: { VariationID: [[OrgID, steps, first, submissions], ...] } } }
//   steps: [[when, from, to, shown], ...], oldest first. when is the month of the lab's own review (yyyymm) and shown the month
//          ClinVar first had it: a lab can take months to send a change. Without shown, the lab gave no new review date, and
//          when is the month ClinVar first had it.
//   or     [times, now], for an entry that has gone back and forth: that isn't a lab changing its mind over and over
//   first: the month of the lab's review before the first of these changes, or 0
//   submissions: the numbers of the lab's submissions that changed this way. The steps and first are the first one's
const Reclass = (() => {
  const NAME = { B: "benign", LB: "likely benign", VUS: "uncertain", LP: "likely pathogenic", P: "pathogenic" };
  const SIDE = { B: "b", LB: "b", VUS: "u", LP: "p", P: "p" }, GROUP = { b: "benign or likely benign", u: "uncertain", p: "pathogenic or likely pathogenic" }, COLOUR = { p: "var(--plp)", u: "var(--vus)", b: "var(--blb)" };
  const node = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const num = n => n.toLocaleString("en-GB"), cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const month = n => new Date(Date.UTC(Math.floor(n / 100), n % 100 - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const css = node("style"); css.textContent = `
    fieldset.who.hidden { display: none; }
    #moved > .reclass { margin-top: 24px; } .reclass > :first-child { margin-top: 0; }
    @media (min-width: 60rem) { .reclass p { max-width: none; } }
    .moves { display: grid; grid-template-columns: minmax(0, auto) minmax(30px, 1fr) auto; gap: 7px 12px; align-items: center; margin: 12px 0; font-size: .93rem; }
    .moves .bar { height: 10px; border-radius: 0 4px 4px 0; min-width: 2px; }
    .moves b { font-variant-numeric: tabular-nums; text-align: right; }
    .reclass details.help .scroll { margin-top: 8px; max-height: 26rem; overflow-y: auto; }
    .reclass details.help td { color: var(--ink); }
    .tlhead { border-top: 1px solid var(--line); margin-top: 16px; padding-top: 14px; }
    .check details.timeline { font-size: inherit; margin: 6px 0 12px; } .check details.timeline p { color: var(--ink); } .check details.timeline p.muted { color: var(--muted); }
    ol.miles { list-style: none; margin: 14px 0; padding: 0; }
    ol.miles > li { display: grid; grid-template-columns: 4.7rem 24px minmax(0, 1fr); column-gap: 10px; max-width: none; margin: 0 !important; padding: 0; line-height: 1.4; }
    ol.miles .when { color: var(--muted); font-size: .9rem; padding-top: 1px; }
    ol.miles .what { padding-bottom: 16px; } ol.miles > li:last-child .what { padding-bottom: 0; }
    ol.miles .sub { display: block; color: var(--muted); font-size: .9rem; } ol.miles .sub b { color: var(--ink); white-space: nowrap; }
    ol.miles .dot { position: relative; }
    ol.miles .dot::before { content: ""; position: absolute; left: 11px; top: 0; bottom: 0; width: 2px; background: var(--line); }
    ol.miles > li:first-child .dot::before { top: 10px; } ol.miles > li:last-child .dot::before { bottom: auto; height: 10px; } ol.miles > li:only-child .dot::before { display: none; }
    ol.miles .dot i { position: absolute; left: 5px; top: 4px; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); }
    ol.miles .dot i.lab { background: var(--panel); border: 3px solid var(--accent); } ol.miles .dot i.now { background: var(--ink); border-radius: 4px; }
    ol.miles .dot i.who { left: 0; top: -1px; width: 24px; height: 24px; color: var(--accent-ink); font: 700 13px/24px inherit; font-style: normal; font-weight: 700; font-size: 13px; line-height: 24px; text-align: center; } ol.miles .dot i.two { font-size: 11px; }
    @media (max-width: 22rem) { ol.miles > li { grid-template-columns: 24px minmax(0, 1fr); } ol.miles .dot { grid-row: 1 / 3; } ol.miles .when { grid-area: 1 / 2; } ol.miles .what { grid-area: 2 / 2; } }
    @media (max-width: 34rem) { .moves { grid-template-columns: minmax(30px, 1fr) auto; } .moves .way { grid-column: 1 / -1; margin-bottom: -5px; } }`; document.head.append(css);

  // the changes for these genes' variants, or null if they can't be read (the page then says nothing about them)
  async function load(genes, bucket, get) {
    try {
      const files = [...new Set(genes.map(bucket))], [cnv, ...parts] = await Promise.all([get("history/cnv.json"), ...files.map(b => get("history/" + String(b).padStart(2, "0") + ".json"))]);
      const vars = {}, take = (list, labs) => { for (const v in list || {}) vars[v] = list[v].map(([org, st, first, scvs]) => ({ org: String(org), first: first || 0, scvs: scvs || [], lab: [...new Set((labs[org] || "A lab").split("; "))].join(", "), ...(typeof st[0] === "number" ? { steps: [], times: st[0], now: st[1] } : { steps: st }) })); };
      take(cnv.vars, cnv.labs); files.forEach((b, i) => genes.forEach(g => { if (bucket(g) === b) take(parts[i].genes[g], parts[i].labs); }));
      return { from: cnv.from, vars };
    } catch (e) { return null; }
  }
  const iso = n => String(n).slice(0, 4) + "-" + String(n).slice(4), crossed = steps => steps.some(([, a, b]) => SIDE[a] !== SIDE[b]), last = x => x.steps[x.steps.length - 1], labs = list => new Set(list.map(x => x.org)).size;
  const all = (moved, vids) => moved ? vids.flatMap(v => moved.vars[v] || []) : [], newest = list => list.filter(x => x.steps.length).sort((a, b) => last(b)[0] - last(a)[0]), unsettled = list => list.filter(x => !x.steps.length);
  // labs whose classification has ended up on a different side: benign, uncertain or pathogenic
  const shifted = list => newest(list).filter(x => SIDE[x.steps[0][1]] !== SIDE[last(x)[2]]);
  // both dates, and how long the change took to reach ClinVar
  const months = n => Math.floor(n / 100) * 12 + n % 100, gap = ([m, , , shown]) => shown ? months(shown) - months(m) : null;
  const later = n => n === 0 ? "the same month" : n === 1 ? "a month later" : monthsWords(n) + " later";
  const dates = st => st[3] ? "reviewed " + month(st[0]) + ", on ClinVar " + month(st[3]) + ", " + later(gap(st)) : "on ClinVar " + month(st[0]);
  const told = steps => steps.map((st, i) => (!i ? "from " + NAME[st[1]] + " to " + NAME[st[2]] : st[1] === steps[i - 1][2] ? "then to " + NAME[st[2]] : "then from " + NAME[st[1]] + " to " + NAME[st[2]]) + " (" + dates(st) + ")").join(", ");

  // ---- the milestones under a variant that was found ----
  // subs: ClinVar's submissions of it today, [{ scv: number, org, created, evaluated (both yyyy-mm-dd or ""), cls }], tumour-only ones left out
  const CLS = { "benign": "B", "benign/likely benign": "B", "likely benign": "LB", "uncertain significance": "VUS", "vus-low": "VUS", "vus-mid": "VUS", "vus-high": "VUS", "likely pathogenic": "LP", "likely pathogenic, low penetrance": "LP",
    "pathogenic": "P", "pathogenic/likely pathogenic": "P", "pathogenic, low penetrance": "P" };
  const ORDER = ["P", "LP", "VUS", "LB", "B"], ym = d => d ? +(d.slice(0, 4) + d.slice(5, 7)) : 0, span = (a, b) => months(b) - months(a), names = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
  const short = n => new Date(Date.UTC(Math.floor(n / 100), n % 100 - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");
  const code = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + i % 26);

  // a row: { at: yyyymm, when (if it isn't a month), mark: "lab" | "cv" | "now" | a letter, text: [strings and nodes], sub: [the same] }
  function list(rows) {
    const ol = node("ol", "", "miles"), said = new Set();
    for (const r of rows) {
      const li = node("li"), when = r.when || short(r.at), dot = node("span", "", "dot"), what = node("span", "", "what"), i = node("i", r.mark.length < 3 && r.mark !== "cv" ? r.mark : "", r.mark.length < 3 && r.mark !== "cv" ? "who" + (r.mark.length > 1 ? " two" : "") : r.mark);
      dot.setAttribute("aria-hidden", "true"); dot.append(i); what.append(...r.text); const line = when + ": " + what.textContent;
      if (r.sub && r.sub.length) { const sub = node("span", "", "sub"); sub.append(...r.sub); what.append(" ", sub); }
      li.dataset.line = line + (r.sub && r.sub.length ? ". " + what.lastChild.textContent : ""); if (said.has(li.dataset.line)) continue; said.add(li.dataset.line);      // a lab's entries for two conditions can say the same thing
      li.append(node("span", when, "when"), dot, what); ol.append(li);
    }
    return ol;
  }
  function timeline(moved, vids, subs) {
    const every = all(moved, vids), by = new Map(); every.forEach(x => x.scvs.forEach((n, i) => by.set(n, { x, told: i === 0 })));
    const seen = new Set(), entries = [];
    for (const s of subs) { const cls = CLS[(s.cls || "").toLowerCase()]; if (!cls || seen.has(s.scv)) continue; seen.add(s.scv); const c = by.get(s.scv); entries.push({ org: s.org, cls, added: ym(s.created), rev: ym(s.evaluated), x: c ? c.x : null, told: !!c && c.told, flips: !!c && !c.x.steps.length }); }
    entries.sort((a, b) => a.added - b.added);
    const orgs = [...new Set(entries.map(e => e.org))], changed = entries.filter(e => e.told && !e.flips), mixed = new Set(changed.map(e => e.x.steps[0][1] + last(e.x)[2])).size > 1, flips = every.filter(x => !x.steps.length), since = +moved.from.replace("-", ""), b = t => node("strong", t), gapOf = (a, z) => node("b", later(span(a, z))), after = (a, z) => node("b", cap(later(span(a, z))));
    if (!entries.length || !entries.every(e => e.added)) return null;
    const single = entries.length === 1, few = orgs.length > 1 && orgs.length <= 3 && entries.length <= 6;
    // letters: in the order they come up. With many labs, the ones whose changes are shown first come first
    const order = few ? orgs : [...new Set([...changed.slice().sort((p, q) => p.x.steps[0][0] - q.x.steps[0][0]).map(e => e.org), ...orgs])], letter = org => orgs.length === 1 ? "" : code(order.indexOf(org));
    const who = e => orgs.length === 1 ? (single ? "One lab" : "The lab") : "Lab " + letter(e.org), again = e => single ? "The same lab" : who(e), mark = (e, m) => letter(e.org) || m;
    const onCv = (a, z) => span(a, z) > 0 ? ["On ClinVar in " + month(z) + ", ", gapOf(a, z)] : ["On ClinVar the same month"];
    // how each entry began, and each change since
    const start = e => {
      const from = e.flips ? "" : e.told ? e.x.steps[0][1] : e.x ? "" : e.cls, first = e.flips || (e.x && !e.told) ? 0 : e.x ? e.x.first : e.rev, sure = from && e.added >= since;      // what it said before our history starts isn't known
      if (from && first && first <= e.added) return single && first < e.added
        ? [{ at: first, mark: "lab", text: ["One lab classified it as " + NAME[from]] }, { at: e.added, mark: "cv", text: ["Its result was added to ClinVar"], sub: [after(first, e.added)] }]
        : [{ at: first, mark: mark(e, "lab"), text: [who(e) + " classified it as " + NAME[from]], sub: onCv(first, e.added) }];
      const out = [{ at: e.added, mark: mark(e, "cv"), text: [(single ? "One lab's" : who(e) + "'s") + " result was added to ClinVar" + (sure ? ", as " + NAME[from] : "")], sub: !single && !e.x && first > e.added ? ["Last reviewed in " + month(first)] : [] }];
      if (single && first > e.added) out.push({ at: first, mark: "lab", text: [sure ? "The same lab looked again. It still said " + NAME[from] : "The same lab classified it as " + NAME[from]] });
      return out;
    };
    const moves = e => !e.told || e.flips ? [] : e.x.steps.flatMap(([at, was, to, shown]) => !shown
      ? [{ at, mark: mark(e, "cv"), text: ["ClinVar showed " + (orgs.length === 1 ? "the lab" : who(e)) + "'s change " + (mixed ? "from " + NAME[was] + " " : "") + "to ", b(NAME[to])], sub: [(orgs.length === 1 ? "The lab" : who(e)) + " gave no new date, so we can't tell how long this took"] }]
      : single && span(at, shown) > 0
        ? [{ at, mark: "lab", text: ["The same lab looked again and changed it to ", b(NAME[to])] }, { at: shown, mark: "cv", text: ["ClinVar showed the change"], sub: [after(at, shown)] }]
        : [{ at, mark: mark(e, "lab"), text: [again(e) + (single ? " looked again and changed it " : " changed it ") + (mixed ? "from " + NAME[was] + " " : "") + "to ", b(NAME[to])], sub: onCv(at, shown) }]);
    const inOrder = rows => rows.map((r, i) => [r, i]).sort((p, q) => p[0].at - q[0].at || p[1] - q[1]).map(p => p[0]);
    // where they all stand today
    const now = () => {
      const groups = ORDER.map(k => [k, entries.filter(e => e.cls === k)]).filter(g => g[1].length), text = [];
      const labsIn = groups.map(g => [...new Set(g[1].map(e => letter(e.org)))].sort()), clash = labsIn.flat().length !== new Set(labsIn.flat()).size;
      if (few && !clash) text.push(groups.length === 1 ? (orgs.length === 2 ? "Both labs say " : "All " + orgs.length + " labs say ") + NAME[groups[0][0]]
        : groups.map(([k, es], i) => { const still = changed.length && es.every(e => !e.x && e.added < Math.max(...changed.map(c => last(c.x)[0]))); return (labsIn[i].length > 1 ? "Labs " : "Lab ") + names(labsIn[i]) + (still ? " still" : "") + (labsIn[i].length > 1 ? " say " : " says ") + NAME[k]; }).join(". "));
      else {
        const sides = ["p", "u", "b"].map(k => [k, entries.filter(e => SIDE[e.cls] === k)]).filter(g => g[1].length).sort((p, q) => q[1].length - p[1].length), called = ([k, es]) => new Set(es.map(e => e.cls)).size === 1 ? NAME[es[0].cls] : GROUP[k];
        text.push(sides.length === 1 ? (entries.length === 2 ? "Both" : "All " + num(entries.length)) + " entries say " + called(sides[0]) : names(sides.map((g, i) => num(g[1].length) + (i ? "" : g[1].length === 1 ? " entry" : " entries") + (g[1].length === 1 ? " says " : " say ") + called(g))));
      }
      return { at: 999912, when: "Now", mark: "now", text };
    };
    const full = () => list([...inOrder(entries.flatMap(e => [...start(e), ...moves(e)])), ...(single ? [] : [now()])]);
    const out = [], head = node("p", "", "tlhead"), n = labs(changed.map(e => e.x)), ways = [...new Set(changed.map(e => e.x.steps[0][1] + ">" + last(e.x)[2]))], [a, z] = ways.length === 1 ? ways[0].split(">") : [];
    const way = !a ? "" : a === z ? ", then changed it back" : ", from " + NAME[a] + " to " + NAME[z];
    head.append(b(n ? (orgs.length === 1 ? "It has been reclassified" + (a && a === z ? ", then changed back" : way) : (n === 1 ? "One lab has" : num(n) + " labs have") + " reclassified it" + way) : flips.length ? "We can't tell whether it has been reclassified" : "We can't see any reclassification")); out.push(head);
    // closed to start with: some are long
    const box = node("details", "", "help timeline"); box.setAttribute("aria-live", "off"); box.append(node("summary", "See the timeline")); out.push(box);
    const note = node("p", (orgs.length === 1 ? (single ? "" : "One lab has more than one entry for this variant, usually for different conditions. ") : "Each letter is a different lab or organisation. ") + "Your test may have been done by " + (orgs.length > 1 ? "another lab." : "a different lab."), "small muted"); box.append(note);
    if (single || few || entries.length <= 3) box.append(full());
    else {
      const SHOW = 6, steps = inOrder(changed.flatMap(moves)), first = entries[0], rest = entries.slice(1), same = new Set(rest.map(e => e.cls)).size === 1, y = m => Math.floor(m / 100), to = y(rest[rest.length - 1].added), from = y(rest[0].added);
      const brief = () => list([...(steps.length ? steps.slice(-SHOW) : [{ at: first.added, mark: "cv", text: ["The first result was added to ClinVar"] }, { at: rest[0].added, when: from === to ? String(from) : from + " to " + to, mark: "cv", text: [num(rest.length) + " more were added" + (same ? ", all " + NAME[rest[0].cls] : "")] }]), now()]);
      if (!steps.length) note.classList.add("hidden");      // no letters yet
      const cut = steps.length > SHOW ? node("p", "The " + SHOW + " latest changes:", "small") : null; if (cut) box.append(cut);
      let ol = brief(), open = false; const bar = node("p", "", "noprint"), t = node("button", "Show all " + num(entries.length) + " entries"); t.type = "button"; t.setAttribute("aria-expanded", "false"); bar.append(t);
      t.addEventListener("click", () => { open = !open; const next = open ? full() : brief(); ol.replaceWith(next); ol = next; if (cut) cut.classList.toggle("hidden", open); if (!steps.length) note.classList.toggle("hidden", !open); t.setAttribute("aria-expanded", String(open)); t.textContent = open ? "Show fewer" : "Show all " + num(entries.length) + " entries"; });
      box.append(ol, bar);
    }
    flips.forEach(x => { const e = entries.find(e => e.x === x), at = n ? box : { append: q => out.push(q) }; at.append(node("p", (e && few ? who(e) + "'s" : orgs.length === 1 ? "The lab's" : "One lab's") + " entry has gone back and forth " + num(x.times) + " times on ClinVar" + (n ? ", so those changes aren't shown here" : "") + ". It now says " + NAME[x.now] + ".")); });
    if (!n) out.push(node("p", "We can see changes back to " + month(since) + ". A lab may have changed its mind without telling ClinVar.", "small muted"));
    return out;
  }

  // o: { subs, unsure: they've been asked to check it's their NM_ code, so no advice yet, more: a link to the message, to go after the advice }
  function answer(moved, vids, o) {
    if (!moved) return [];
    const out = timeline(moved, vids, o.subs || []); if (!out) return [];
    const s = shifted(all(moved, vids));
    if (s.length && !o.unsure) {
      // what a report from before the change may say: the classes on the side it has moved away from
      const was = new Set(s.flatMap(x => x.steps.map(st => st[1]).filter(c => SIDE[c] !== SIDE[last(x)[2]]))), sides = new Set([...was].map(c => SIDE[c]));
      const p = node("p", "Reports dated before " + month(last(s[0])[0]) + " may still say " + (was.size === 1 ? NAME[[...was][0]] : sides.size === 1 ? GROUP[[...sides][0]] : "something different") + ". If yours does, ask your genetics team whether it could be looked at again.");
      if (o.more) p.append(" ", o.more); out.push(p);
    }
    return out;
  }
  // the same, for the letter: { now, text } or null when no lab has ended up on a different side
  function letter(moved, vids) {
    const s = shifted(all(moved, vids)), SHOW = 5; if (!s.length) return null;
    const way = x => "from " + NAME[x.steps[0][1]] + " to " + NAME[last(x)[2]] + " (" + (x.steps.length > 1 ? "last " : "") + dates(last(x)) + ")";
    const n = labs(s), now = [...new Set(s.map(x => GROUP[SIDE[last(x)[2]]]))];
    return { now: now.length === 1 ? now[0] : "", key: vids.join(), text: s.length === 1 ? s[0].lab + " changed its classification of this variant " + way(s[0]) + "."
      : (n === 1 ? s[0].lab + " changed its classification of this variant, for different conditions:" : num(n) + " labs changed their classification of this variant:") + "\n" + s.slice(0, SHOW).map(x => "- " + (n === 1 ? "" : x.lab + ", ") + way(x)).join("\n") + (s.length > SHOW ? "\n- and " + num(s.length - SHOW) + " more" : "") + "\n\n" };
  }
  // the question above the letter. Nothing is chosen to start with, and each variant asks afresh; the page is told true only for Yes
  function ask(box, name, onChange) {
    box.className = "who hidden"; box.append(node("legend")); let says = null, key = ""; const radios = [];
    [["Yes", true], ["No", false]].forEach(([t, v]) => { const l = node("label"), r = node("input"); r.type = "radio"; r.name = name; radios.push(r); r.addEventListener("change", () => { says = v; onChange(); }); l.append(r, " " + t); box.append(l, " "); });
    return m => {
      if ((m ? m.key : "") !== key) { key = m ? m.key : ""; says = null; radios.forEach(r => { r.checked = false; }); }
      box.classList.toggle("hidden", !m); if (m) box.firstChild.textContent = "There has been a change in the ClinVar history regarding the classification of this variant, as above. Does your report say something " + (m.now ? "other than " + m.now + "?" : "different from what the labs say now?");
      return m ? says : false;
    };
  }
  // for a gene or condition: how many of its variants have been reclassified, and which way
  function panel(moved, vids, title, o) {
    const rows = [], way = {}; let n = 0;
    for (const v of vids) {
      const list = (moved.vars[v] || []).filter(x => crossed(x.steps)); if (!list.length) continue; n++;
      const seen = new Set();
      for (const x of list) for (const [m, a, b, shown] of x.steps) if (SIDE[a] !== SIDE[b]) { seen.add(SIDE[a] + SIDE[b]); rows.push({ vid: v, variant: title(v), lab: x.lab, from: NAME[a], to: NAME[b], reviewed: shown ? m : 0, shown: shown || m, gap: shown ? months(shown) - months(m) : null, side: SIDE[b] }); }
      seen.forEach(k => { way[k] = (way[k] || 0) + 1; });
    }
    const box = node("div", "", "panel check reclass"), since = month(+moved.from.replace("-", ""));
    box.append(node(o.heading || "h3", "Have any been reclassified?"));
    if (!n) { box.append(node("p", "We can't see any on ClinVar since " + since + ". A lab may have changed its mind without telling ClinVar.")); return box; }
    const p = node("p"); p.append(node("strong", num(n) + " of the " + num(vids.length) + (o.subject ? " " + o.subject : "") + " variants on ClinVar"), (n === 1 ? " has" : " have") + " been reclassified. That means at least one lab, anywhere in the world, has moved " + (n === 1 ? "it" : "them") + " between benign, uncertain and pathogenic since " + since + ".");
    const g = node("div", "", "moves"), top = Math.max(...Object.values(way));
    for (const k of ["up", "ub", "bu", "pu", "bp", "pb"]) if (way[k]) {
      const bar = node("span", "", "bar"); bar.style.cssText = "width:" + way[k] / top * 100 + "%;background:" + COLOUR[k[1]]; bar.setAttribute("aria-hidden", "true");
      g.append(node("span", cap(GROUP[k[0]]) + " to " + GROUP[k[1]], "way"), bar, node("b", num(way[k])));
    }
    box.append(p, g);
    if (Object.values(way).reduce((a, b) => a + b, 0) > n) box.append(node("p", "A variant that has moved more than one way is counted in each.", "small muted"));
    // how long they usually take to reach ClinVar: only said when there are enough to go on
    const gaps = rows.map(r => r.gap).filter(g => g !== null).sort((a, b) => a - b), mid = gaps[Math.floor(gaps.length / 2)];
    const undated = rows.length - gaps.length;
    if (gaps.length >= 10) box.append(node("p", (mid ? "Half of these changes took " + (mid === 1 ? "a month" : monthsWords(mid)) + " or more to reach ClinVar after the lab reviewed the variant. " + (gaps[gaps.length - 1] >= 12 ? num(gaps.filter(g => g >= 12).length) + " of the " + num(gaps.length) + " took a year or more." : "") : "At least half of these changes reached ClinVar the same month the lab reviewed the variant.") + (undated ? " This leaves out " + num(undated) + (undated === 1 ? " change" : " changes") + " where the lab gave no new date." : "")));
    // the list: moves to pathogenic first, then uncertain, then benign; newest first in each
    rows.sort((a, b) => "pub".indexOf(a.side) - "pub".indexOf(b.side) || b.shown - a.shown || a.variant.localeCompare(b.variant));
    const SHOW = 200, d = node("details", "", "help"), t = node("table", "", "cards"), hr = node("tr"), body = node("tbody"), wrap = node("div", "", "scroll");
    d.append(node("summary", n === 1 ? "See which variant" : "See which variants"));
    ["Variant", "Changed", "Lab", "Lab reviewed it", "On ClinVar since"].forEach(h => { const th = node("th", h, "t"); th.scope = "col"; hr.append(th); });
    d.addEventListener("toggle", () => {
      if (!d.open || body.children.length) return;
      for (const r of rows.slice(0, SHOW)) {
        const tr = node("tr"), a = node("a", r.variant); a.href = "https://www.ncbi.nlm.nih.gov/clinvar/variation/" + r.vid + "/"; a.target = "_blank"; a.rel = "noopener";
        const c = node("td", "", "t lead"); c.append(a); tr.append(c);
        [["Changed", cap(r.from) + " to " + r.to], ["Lab", r.lab], ["Lab reviewed it", r.reviewed ? month(r.reviewed) : "no new date given"], ["On ClinVar since", month(r.shown) + (r.gap === null ? "" : ", " + later(r.gap))]].forEach(([k, v]) => { const td = node("td", v, "t"); td.dataset.label = k; tr.append(td); }); body.append(tr);
      }
    });
    const th = node("thead"); th.append(hr); t.append(th, body); wrap.append(t); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Reclassified variants");
    const csv = node("button", "Download this list (CSV)"); csv.type = "button"; csv.addEventListener("click", () => o.download(rows.map(r => ({ variant: r.variant, lab: r.lab, from: r.from, to: r.to, lab_reviewed: r.reviewed ? iso(r.reviewed) : "", on_clinvar_since: iso(r.shown), months_to_reach_clinvar: r.gap === null ? "" : r.gap, clinvar_record: "https://www.ncbi.nlm.nih.gov/clinvar/variation/" + r.vid + "/" }))));
    const bar = node("div", "", "toolbar"); bar.append(csv);
    d.append(...(rows.length > SHOW ? [node("p", "The first " + num(SHOW) + " of " + num(rows.length) + " changes, those towards pathogenic first. Download the list for all of them.")] : []), wrap, bar);
    const how = node("details", "", "help"); how.append(node("summary", "How we know, and what we can't see"),
      node("p", "ClinVar's own pages only show each lab's classification today, but it keeps a copy of everything for each month. We compare each month with the one before, back to " + since + ". \u201cLab reviewed it\u201d is the date the lab gives for its new classification, and \u201cOn ClinVar since\u201d is when ClinVar first showed it, which can be out by a month."),
      node("p", "We can only see changes labs send to ClinVar. Some send it long after changing their mind, and some never do. So no change here doesn't mean a lab has checked again."));
    box.append(d, how); return box;
  }
  return { load, answer, letter, ask, panel };
})();
