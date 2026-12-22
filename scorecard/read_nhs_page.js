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
  const rows = tag(await xml(path.startsWith("/") ? path.slice(1) : "xl/" + path), "row").map(r => tag(r, "c").map(c => { const x = tag(c, "v")[0]; return !x ? "" : c.getAttribute("t") === "s" ? words[Number(x.textContent)] : c.getAttribute("t") === "str" ? x.textContent : Number(x.textContent); }).filter(x => x !== ""));
  if (!rows.slice(0, 25).some(r => r.some(c => /Rare and Inherited Disease/.test(c)))) return JSON.stringify({ error: "Tab 5 isn't rare and inherited disease activity" });
  const isDate = c => typeof c === "number" && c > 45000 && c < 60000, head = rows.find(r => r.filter(isDate).length > 2).filter(isDate);
  const england = rows.find(r => /^national$/i.test(String(r[0]).trim()) && r.length > 3).slice(1).filter(c => typeof c === "number");
  const month = n => new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 7);
  const published = (rows.find(r => r[0] === "Published:") || [])[1] || "", months = {};
  head.forEach((d, i) => { if (england[i] != null) months[month(d)] = Math.round(england[i]); });
  return JSON.stringify({ file: links[0].split("/").pop(), published, dates: head.length, figures: england.length, months });
})();
