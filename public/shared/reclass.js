"use strict";
// Has a lab ever changed its classification? Shared by both pages.
// ClinVar's record only shows today's classification, so the weekly data compares the copy ClinVar keeps for each month,
// back to August 2016. Only the changes are kept: history/NN.json, by gene, and history/cnv.json.
//   { from: "2016-08", labs: { OrgID: name }, genes: { GENE: { VariationID: [[OrgID, steps], ...] } } }
//   steps: [[when, from, to, shown], ...], oldest first. when is the month of the lab's own review (yyyymm) and shown the month
//          ClinVar first had it: a lab can take months to send a change. Without shown, the lab gave no new review date, and
//          when is the month ClinVar first had it.
//   or     [times, now], for an entry that has gone back and forth: that isn't a lab changing its mind over and over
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
    @media (max-width: 34rem) { .moves { grid-template-columns: minmax(30px, 1fr) auto; } .moves .way { grid-column: 1 / -1; margin-bottom: -5px; } }`; document.head.append(css);

  // the changes for these genes' variants, or null if they can't be read (the page then says nothing about them)
  async function load(genes, bucket, get) {
    try {
      const files = [...new Set(genes.map(bucket))], [cnv, ...parts] = await Promise.all([get("history/cnv.json"), ...files.map(b => get("history/" + String(b).padStart(2, "0") + ".json"))]);
      const vars = {}, take = (list, labs) => { for (const v in list || {}) vars[v] = list[v].map(([org, st]) => ({ org: String(org), lab: [...new Set((labs[org] || "A lab").split("; "))].join(", "), ...(typeof st[0] === "number" ? { steps: [], times: st[0], now: st[1] } : { steps: st }) })); };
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

  // the lines under a variant that was found
  function answer(moved, vids, unsure) {      // unsure: they've been asked to check it's their NM_ code, so no advice yet
    if (!moved) return [];
    const every = all(moved, vids), list = newest(every), back = unsettled(every), p = node("p"), out = [p], SHOW = 6; p.append(node("strong", "Has it been reclassified? "));
    if (!list.length) p.append(back.length ? "Not clearly." : "We can't see any change on ClinVar since " + month(+moved.from.replace("-", "")) + ". A lab may have changed its mind without telling ClinVar.");
    else if (list.length === 1 && list[0].steps.length === 1) {
      const x = list[0], st = x.steps[0], ul = node("ul"); p.append("Yes. " + x.lab + " changed it from " + NAME[st[1]] + " to " + NAME[st[2]] + ".");
      [["Lab reviewed it: ", st[3] ? month(st[0]) : "no new date given"], ["On ClinVar since: ", month(st[3] || st[0]) + (st[3] ? ", " + later(gap(st)) : "")]].forEach(([k, v]) => { const li = node("li"); li.append(node("strong", k), v); ul.append(li); }); out.push(ul);
    } else if (list.length === 1) p.append("Yes. " + list[0].lab + " changed it " + told(list[0].steps) + ".");
    else {
      const n = labs(list); p.append(n === 1 ? "Yes. " + list[0].lab + " has changed it more than once, for different conditions:" : "Yes, by " + num(n) + " labs:");
      const ul = node("ul"); list.slice(0, SHOW).forEach(x => { const li = node("li"); if (n > 1) li.append(node("strong", x.lab + ": ")); li.append((n > 1 ? told(x.steps) : cap(told(x.steps))) + "."); ul.append(li); }); out.push(ul);
      if (list.length > SHOW) out.push(node("p", "And " + num(list.length - SHOW) + " more.", "small muted"));
    }
    back.forEach(x => out.push(node("p", x.lab + "'s entry has gone back and forth " + num(x.times) + " times. It now says " + NAME[x.now] + ".")));
    const s = shifted(every);
    if (s.length && !unsure) out.push(node("p", "If your report says something different, ask your genetics team whether your result could be looked at again. That matters most if the report is older than " + month(last(s[0])[0]) + "."));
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
