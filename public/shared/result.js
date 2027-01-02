"use strict";
// "Print or save this result" and "Copy this result", under a variant check on both pages.
// The printed sheet is built from the answer on screen, so the two can't differ. It is made on the device and sent nowhere.
const ResultSheet = (() => {
  const node = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const root = document.documentElement;
  const css = node("style"); css.textContent = `
    #sheet { display: none; }
    .sheetbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0; }
    @media print {
      html.sheet-only, html.sheet-only body { background: #fff; }
      html.sheet-only body > *:not(#sheet) { display: none !important; }
      html.sheet-only #sheet { display: block; color: #000; font: 12pt/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
      #sheet * { color: #000; }      /* whatever the screen's colours, dark mode included */
      #sheet h1 { font-size: 17pt; margin: 0 0 10pt; }
      #sheet h2 { font-size: 13pt; margin: 14pt 0 5pt; }
      #sheet p, #sheet li { max-width: none; margin: 0 0 6pt; overflow-wrap: anywhere; }
      #sheet ul { margin: 0 0 6pt; padding-left: 16pt; }
      #sheet dl { display: grid; grid-template-columns: max-content 1fr; gap: 3pt 12pt; margin: 0; padding: 8pt 0; border: solid #999; border-width: 1px 0; }
      #sheet dt { font-weight: 600; } #sheet dd { margin: 0; overflow-wrap: anywhere; }
      #sheet .foot { margin-top: 14pt; padding-top: 8pt; border-top: 1px solid #999; font-size: 10pt; }
      #sheet .foot p { margin: 0 0 3pt; }
    }`; document.head.append(css);

  let wanted = false, oldTitle = "";
  // printing the page any other way still prints the page
  addEventListener("beforeprint", () => root.classList.toggle("sheet-only", wanted));
  addEventListener("afterprint", () => { wanted = false; if (oldTitle) { document.title = oldTitle; oldTitle = ""; } });

  const day = d => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // the timeline is printed and copied whether or not it has been opened: a clinic needs the dates
  // o: { box: the answer on screen, heading (if the answer's own needs the page around it), page, home, gene, variant (ClinVar's name, if found), typed, at (Date), record (web address), source }
  function build(o) {
    const s = node("section"); s.id = "sheet";
    const dl = node("dl"), row = (k, v) => { if (v) dl.append(node("dt", k), node("dd", v)); };
    row("Date checked", day(o.at)); row("Gene", o.gene); row("Variant", o.variant || o.typed);
    if (o.variant && o.variant !== o.typed) row("Typed as", o.typed);
    const parts = [...o.box.children].flatMap(n => n.matches("details.timeline") ? [...n.children].slice(1) : [n]).filter(n => !n.matches("details, .noprint, .sheetbar, .hidden")), ans = parts.find(n => n.matches(".ans"));
    s.append(node("h1", "ClinVar check" + (o.gene ? ": " + o.gene : "")), dl, node("h2", o.heading || (ans ? ans.textContent : "Result")));
    for (const p of parts) if (p !== ans) { const c = p.cloneNode(true); c.querySelectorAll(".noprint").forEach(x => x.remove()); c.querySelectorAll("a").forEach(a => a.replaceWith(a.textContent)); s.append(c); }
    const f = node("div", "", "foot");
    if (o.record) s.append(node("p", "ClinVar record: " + o.record));
    f.append(node("p", o.source), node("p", "Checked with the " + o.page + ", " + o.home + ". ClinVar changes every week, so check again there."),
      node("p", "This doesn't give medical advice and doesn't change your test result."));
    s.append(f); return s;
  }
  const asText = s => [...s.children].flatMap(n => n.tagName === "DL" ? [[...n.children].reduce((a, e) => a + (e.tagName === "DT" ? (a ? "\n" : "") + e.textContent + ": " : e.textContent), "")]
    : n.matches("ol.miles") ? [[...n.children].map(li => "- " + li.dataset.line).join("\n")] : n.tagName === "UL" ? [[...n.children].map(li => "- " + li.textContent).join("\n")] : n.classList.contains("foot") ? [[...n.children].map(p => p.textContent).join("\n")] : [n.textContent]).join("\n\n");

  function buttons(o) {
    const bar = node("div", "", "sheetbar"), print = node("button", "Print or save this result"), copy = node("button", "Copy"), said = node("span", "", "muted");
    print.type = copy.type = "button"; copy.setAttribute("aria-label", "Copy this result"); said.setAttribute("role", "status");
    print.addEventListener("click", () => {
      document.getElementById("sheet")?.remove(); document.body.append(build(o));
      wanted = true; root.classList.add("sheet-only");
      oldTitle = oldTitle || document.title; document.title = "ClinVar check" + (o.gene ? " " + o.gene : "") + ", " + day(o.at);      // the name the saved file gets
      said.textContent = "";
      try { window.print(); } catch (e) { said.textContent = "Printing isn't available here. Copy the result instead."; }
    });
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(asText(build(o))); said.textContent = "Copied."; }
      catch (e) { said.textContent = "This browser wouldn't copy it. Print or save it instead."; }
    });
    bar.append(print, copy, said); return bar;
  }
  return { buttons, day };
})();
