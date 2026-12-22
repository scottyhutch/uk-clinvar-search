"use strict";
// Has a lab ever changed its classification? Shared by both pages.
// ClinVar's record only shows today's classification, so the weekly data compares the copy ClinVar keeps for each month,
// back to August 2016 (clinvar-data/history.py). Only the changes are kept: history/NN.json, by gene, and history/cnv.json.
//   { from: "2016-08", labs: { OrgID: name }, genes: { GENE: { VariationID: [[OrgID, [[yyyymm, from, to], ...]], ...] } } }
const Reclass = (() => {
  const NAME = { B: "benign", LB: "likely benign", VUS: "uncertain", LP: "likely pathogenic", P: "pathogenic" };
  const SIDE = { B: "b", LB: "b", VUS: "u", LP: "p", P: "p" }, GROUP = { b: "benign or likely benign", u: "uncertain", p: "pathogenic or likely pathogenic" }, COLOUR = { p: "var(--plp)", u: "var(--vus)", b: "var(--blb)" };
  const node = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const num = n => n.toLocaleString("en-GB"), cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const month = n => new Date(Date.UTC(Math.floor(n / 100), n % 100 - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const css = node("style"); css.textContent = `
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
      const vars = {}, take = (list, labs) => { for (const v in list || {}) vars[v] = list[v].map(([org, steps]) => ({ org: String(org), lab: [...new Set((labs[org] || "A lab").split("; "))].join(", "), steps })); };
      take(cnv.vars, cnv.labs); files.forEach((b, i) => genes.forEach(g => { if (bucket(g) === b) take(parts[i].genes[g], parts[i].labs); }));
      return { from: cnv.from, vars };
    } catch (e) { return null; }
  }
  const crossed = steps => steps.some(([, a, b]) => SIDE[a] !== SIDE[b]), last = x => x.steps[x.steps.length - 1];
  const newest = list => [...list].sort((a, b) => last(b)[0] - last(a)[0]);
  // labs whose classification has ended up on a different side: benign, uncertain or pathogenic
  const shifted = list => newest(list).filter(x => SIDE[x.steps[0][1]] !== SIDE[last(x)[2]]);
  const told = steps => steps.map(([m, a, b], i) => (!i ? "from " + NAME[a] + " to " + NAME[b] : a === steps[i - 1][2] ? "then to " + NAME[b] : "then from " + NAME[a] + " to " + NAME[b]) + " in " + month(m)).join(", ");

  // the lines under a variant that was found
  function answer(moved, vids) {
    if (!moved) return [];
    const list = newest(vids.flatMap(v => moved.vars[v] || [])), q = node("strong", "Has it been reclassified? "), p = node("p"); p.append(q);
    if (!list.length) { p.append("Not that ClinVar shows. No lab has changed its classification there since " + month(+moved.from.replace("-", "")) + "."); return [p]; }
    const SHOW = 6, out = [p];
    if (list.length === 1) p.append("Yes. " + list[0].lab + " changed its classification on ClinVar " + told(list[0].steps) + ".");
    else {
      p.append("Yes, " + num(list.length) + " labs have changed theirs on ClinVar:");
      const ul = node("ul"); list.slice(0, SHOW).forEach(x => ul.append(node("li", x.lab + " changed it " + told(x.steps) + "."))); out.push(ul);
      if (list.length > SHOW) out.push(node("p", "And " + num(list.length - SHOW) + " more.", "small muted"));
    }
    const s = shifted(list);
    if (s.length) out.push(node("p", "If your report is older than " + month(last(s[0])[0]) + ", ask your genetics team whether your result could be looked at again."));
    return out;
  }
  // the same, for the letter: { text, when } or null when no lab has ended up on a different side
  function letter(moved, vids) {
    const s = moved ? shifted(vids.flatMap(v => moved.vars[v] || [])) : [], SHOW = 5; if (!s.length) return null;
    const way = x => "from " + NAME[x.steps[0][1]] + " to " + NAME[last(x)[2]] + (x.steps.length > 1 ? ", most recently in " : " in ") + month(last(x)[0]);
    return { when: month(last(s[0])[0]), text: s.length === 1 ? s[0].lab + " changed its classification of this variant " + way(s[0]) + "."
      : num(s.length) + " labs changed their classification of this variant:\n" + s.slice(0, SHOW).map(x => "- " + x.lab + ", " + way(x)).join("\n") + (s.length > SHOW ? "\n- and " + num(s.length - SHOW) + " more" : "") + "\n\n" };
  }
  // the question above the letter: a report newer than the last change doesn't need looking at again because of it
  function ask(box, name, onChange) {
    box.className = "who hidden"; box.append(node("legend")); let old = true;
    [["Yes", true], ["No", false]].forEach(([t, v]) => { const l = node("label"), r = node("input"); r.type = "radio"; r.name = name; r.checked = v; r.addEventListener("change", () => { old = v; onChange(); }); l.append(r, " " + t); box.append(l, " "); });
    return m => { box.classList.toggle("hidden", !m); if (m) box.firstChild.textContent = "A lab changed its classification in " + m.when + ". Is your report older than that?"; return !!m && old; };
  }
  // for a gene or condition: how many of its variants have been reclassified, and which way
  function panel(moved, vids, title, o) {
    const rows = [], way = {}; let n = 0;
    for (const v of vids) {
      const list = (moved.vars[v] || []).filter(x => crossed(x.steps)); if (!list.length) continue; n++;
      const seen = new Set();
      for (const x of list) for (const [m, a, b] of x.steps) if (SIDE[a] !== SIDE[b]) { seen.add(SIDE[a] + SIDE[b]); rows.push({ vid: v, variant: title(v), lab: x.lab, from: NAME[a], to: NAME[b], month: m, side: SIDE[b] }); }
      seen.forEach(k => { way[k] = (way[k] || 0) + 1; });
    }
    const box = node("div", "", "panel check reclass"), since = month(+moved.from.replace("-", ""));
    box.append(node(o.heading || "h3", "Have any been reclassified?"));
    if (!n) { box.append(node("p", "Not that ClinVar shows. No lab has moved " + (o.subject ? "a " + o.subject : "one of these") + " variant between benign, uncertain and pathogenic since " + since + ".")); return box; }
    const p = node("p"); p.append(node("strong", num(n) + " of the " + num(vids.length) + (o.subject ? " " + o.subject : "") + " variants on ClinVar"), (n === 1 ? " has" : " have") + " been reclassified. That means at least one lab, anywhere in the world, has moved " + (n === 1 ? "it" : "them") + " between benign, uncertain and pathogenic since " + since + ".");
    const g = node("div", "", "moves"), top = Math.max(...Object.values(way));
    for (const k of ["up", "ub", "bu", "pu", "bp", "pb"]) if (way[k]) {
      const bar = node("span", "", "bar"); bar.style.cssText = "width:" + way[k] / top * 100 + "%;background:" + COLOUR[k[1]]; bar.setAttribute("aria-hidden", "true");
      g.append(node("span", cap(GROUP[k[0]]) + " to " + GROUP[k[1]], "way"), bar, node("b", num(way[k])));
    }
    box.append(p, g);
    if (Object.values(way).reduce((a, b) => a + b, 0) > n) box.append(node("p", "A variant that has moved more than one way is counted in each.", "small muted"));
    // the list: moves to pathogenic first, then uncertain, then benign; newest first in each
    rows.sort((a, b) => "pub".indexOf(a.side) - "pub".indexOf(b.side) || b.month - a.month || a.variant.localeCompare(b.variant));
    const SHOW = 200, d = node("details", "", "help"), t = node("table", "", "cards"), hr = node("tr"), body = node("tbody"), wrap = node("div", "", "scroll");
    d.append(node("summary", n === 1 ? "See which variant" : "See which variants"));
    ["Variant", "Changed", "Lab", "When"].forEach(h => { const th = node("th", h, "t"); th.scope = "col"; hr.append(th); });
    d.addEventListener("toggle", () => {
      if (!d.open || body.children.length) return;
      for (const r of rows.slice(0, SHOW)) {
        const tr = node("tr"), a = node("a", r.variant); a.href = "https://www.ncbi.nlm.nih.gov/clinvar/variation/" + r.vid + "/"; a.target = "_blank"; a.rel = "noopener";
        const c = node("td", "", "t lead"); c.append(a); tr.append(c);
        [["Changed", cap(r.from) + " to " + r.to], ["Lab", r.lab], ["When", month(r.month)]].forEach(([k, v]) => { const td = node("td", v, "t"); td.dataset.label = k; tr.append(td); }); body.append(tr);
      }
    });
    const th = node("thead"); th.append(hr); t.append(th, body); wrap.append(t); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Reclassified variants");
    const csv = node("button", "Download this list (CSV)"); csv.type = "button"; csv.addEventListener("click", () => o.download(rows.map(r => ({ variant: r.variant, lab: r.lab, from: r.from, to: r.to, month: String(r.month).slice(0, 4) + "-" + String(r.month).slice(4), clinvar_record: "https://www.ncbi.nlm.nih.gov/clinvar/variation/" + r.vid + "/" }))));
    const bar = node("div", "", "toolbar"); bar.append(csv);
    d.append(...(rows.length > SHOW ? [node("p", "The first " + num(SHOW) + " of " + num(rows.length) + " changes, those towards pathogenic first. Download the list for all of them.")] : []), wrap, bar);
    const how = node("details", "", "help"); how.append(node("summary", "How we know, and what we can't see"),
      node("p", "ClinVar's own pages only show each lab's classification today, but it keeps a copy of everything for each month. We compare each month with the one before, back to " + since + ". The month shown can be out by one."),
      node("p", "We can only see changes labs send to ClinVar. Some update it long after changing their mind, and some never do. So no change here doesn't mean a lab has checked again."));
    box.append(d, how); return box;
  }
  return { load, answer, letter, ask, panel };
})();
