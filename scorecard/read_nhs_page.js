// Run on NHS England's page, in a real browser, to read England's monthly rare and inherited disease tests:
// https://www.england.nhs.uk/statistics/statistical-work-areas/genomic-testing-activity/
// The site doesn't let scripts fetch its files, so this can't run in the weekly job. It opens the newest workbook
// listed on the page, saves nothing, and gives the JSON that scorecard/england.py --months takes.
(async () => {
  const links = [...document.querySelectorAll('a[href*="Genomics-performance-data"][href$=".xlsx"]')].map(a => a.href);
  if (!links.length) return JSON.stringify({ error: "no workbook on the page", title: document.title });
  const res = await fetch(links[0]), buf = await res.arrayBuffer(), v = new DataView(buf), u8 = new Uint8Array(buf);
  if (u8[0] !== 0x50 || u8[1] !== 0x4b) return JSON.stringify({ error: "not a spreadsheet", status: res.status });
  // an .xlsx is a zip of XML files: find them from the list at its end
  let e = buf.byteLength - 22; while (v.getUint32(e, true) !== 0x06054b50) e--;
  const files = {}; let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const n = v.getUint16(p + 28, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + n));
    files[name] = { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const xml = async name => {
    const f = files[name], s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), part = u8.slice(s, s + f.size);
    const text = f.how ? await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : new TextDecoder().decode(part);
    return new DOMParser().parseFromString(text, "text/xml");
  };
  const tag = (d, t) => [...d.getElementsByTagNameNS("*", t)], book = await xml("xl/workbook.xml"), rels = await xml("xl/_rels/workbook.xml.rels");
  const id = tag(book, "sheet").find(s => s.getAttribute("name") === "Tab 5").getAttribute("r:id"), path = tag(rels, "Relationship").find(r => r.getAttribute("Id") === id).getAttribute("Target");
  const words = tag(await xml("xl/sharedStrings.xml"), "si").map(s => tag(s, "t").map(t => t.textContent).join(""));
  // each row as { column letter: value }, so a blank cell can't shift the figures onto the wrong months
  const value = c => { const x = tag(c, "v")[0]; return !x ? "" : c.getAttribute("t") === "s" ? words[Number(x.textContent)] : c.getAttribute("t") === "str" ? x.textContent : Number(x.textContent); };
  const rows = tag(await xml(path.startsWith("/") ? path.slice(1) : "xl/" + path), "row").map(r => Object.fromEntries(tag(r, "c").map(c => [c.getAttribute("r").replace(/\d+/, ""), value(c)]).filter(c => c[1] !== "")));
  if (!rows.slice(0, 25).some(r => Object.values(r).some(x => /Rare and Inherited Disease/.test(x)))) return JSON.stringify({ error: "Tab 5 isn't rare and inherited disease activity" });
  const isDate = x => typeof x === "number" && x > 45000 && x < 60000, head = rows.find(r => Object.values(r).filter(isDate).length > 2);
  const england = rows.find(r => Object.keys(r).length > 2 && /^national$/i.test(String(Object.values(r)[0]).trim()));
  const month = n => new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 7), months = {};
  for (const [col, d] of Object.entries(head)) if (isDate(d) && typeof england[col] === "number") months[month(d)] = Math.round(england[col]);
  const published = Object.values(rows.find(r => Object.values(r)[0] === "Published:") || {})[1] || "";
  return JSON.stringify({ file: links[0].split("/").pop(), published, months });
})();
