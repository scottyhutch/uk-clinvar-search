// Usage page for the UK ClinVar record search: stats.raredisease.tools
// Reads the GoatCounter API server-side with a key kept as a Cloudflare secret,
// so the key never reaches the browser. Everything sits behind a username and password.
// Secrets (added in the Cloudflare dashboard, never in this file):
//   GOATCOUNTER_KEY  - GoatCounter API key with "Read statistics" permission
//   STATS_PASSWORD   - the password Scott shares with Sophie
// Plain variables: GC_SITE (GoatCounter site code), STATS_USERS (usernames allowed in,
// comma-separated, not case-sensitive), GC_BASE (optional, for local testing).
// GUARD is the Durable Object LoginGuard below: it counts tries, so nobody can guess the password by brute force.
import PAGE from "./dashboard.html";

const LAUNCH = Date.parse("2026-12-19T17:00:00Z"); // first full hour on Cloudflare
const CACHE_SECONDS = 300;
const HOUR = 3600000;
const DAY = 24 * HOUR;

const CHECK_LABELS = {
  "included": "Shared by a UK lab",
  "outside-uk-only": "Only shared by labs outside the UK",
  "close-matches": "Not found, close matches shown",
  "several-p-names": "Several variants share that p. name",
  "several-c-names": "Several entries share that c. name",
  "other-gene": "Belongs to an overlapping gene",
  "in-clinvar-tumour-only": "In ClinVar only from tumour tests",
  "cant-check": "Written in a way the check can't read",
  "not-found": "Not in ClinVar",
  "worldwide-not-counted": "Answered before worldwide figures were ready"
};

// ClinVar by Country (clinvar.raredisease.tools/world) sends its own events under "world/":
//   world/search/<gene|condition>/<country>/<gene or condition>
//   world/variant-check/<gene|condition>/<country>/<outcome>
//   world/copied-note/<gene|condition>/<country>
// They are kept apart, so the UK page's figures mean what they always have.
const WORLD_CHECK_LABELS = {
  "included": "Shared from the chosen country",
  "elsewhere-only": "Only shared from other countries",
  "close-matches": "Not found, close matches shown",
  "several-p-names": "Several variants share that p. name",
  "several-c-names": "Several entries share that c. name",
  "other-gene": "Belongs to an overlapping gene",
  "cant-check": "Written in a way the check can't read",
  "not-found": "Not in ClinVar",
  "in-clinvar-tumour-only": "In ClinVar only from tumour tests"
};
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };

const SECURITY = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

function respond(body, status, type, extra) {
  const h = new Headers(SECURITY);
  h.set("Content-Type", type);
  if (extra) for (const k in extra) h.set(k, extra[k]);
  return new Response(body, { status: status, headers: h });
}
const json = (obj, status) => respond(JSON.stringify(obj), status || 200, "application/json; charset=utf-8");

async function passwordOk(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Basic ")) return false;
  let decoded = "";
  try { decoded = new TextDecoder().decode(Uint8Array.from(atob(auth.slice(6)), c => c.charCodeAt(0))); } catch (e) { return false; }
  const cut = decoded.indexOf(":");
  if (cut < 0) return false;
  const user = decoded.slice(0, cut).trim().toLowerCase();
  const allowed = (env.STATS_USERS || "").split(",").map(u => u.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(user)) return false;
  const given = decoded.slice(cut + 1);
  const enc = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(given)));
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(env.STATS_PASSWORD)));
  return crypto.subtle.timingSafeEqual(a, b);
}

// ---------- limit on wrong passwords ----------
// Ten wrong passwords in a row, within 15 minutes, and that address has to wait 15 minutes.
// Every try goes through the counter, one at a time, before the visitor hears whether it was right, so sending many
// at once doesn't get round it. The right password clears the count, and any number of right ones at once is fine.
const TRIES = 10, WAIT_MS = 15 * 60000;
export class LoginGuard {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const store = this.state.storage, now = Date.now(), right = new URL(request.url).pathname === "/right";
    let s = (await store.get("s")) || { n: 0, since: now, until: 0 };
    if (s.until > now) return Response.json({ wait: Math.ceil((s.until - now) / 1000) });
    if (right) { if (s.n) { await store.deleteAll(); await store.deleteAlarm(); } return Response.json({ wait: 0 }); }
    if (s.until || now - s.since > WAIT_MS) s = { n: 0, since: now, until: 0 };
    s.n++;
    if (s.n >= TRIES) s.until = now + WAIT_MS;      // this try still hears "wrong"; the next one has to wait
    await store.put("s", s); await store.setAlarm(now + WAIT_MS + 1000);
    return Response.json({ wait: 0 });
  }
  async alarm() { await this.state.storage.deleteAll(); }
}
// one count per address; an IPv6 connection owns a whole /64, so that counts as one address.
// cf-connecting-ip is set by Cloudflare and can't be faked; x-client-ip is only read when it's absent, which is
// when the scorecard Worker asks on a visitor's behalf.
function addressOf(request) {
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-client-ip") || "unknown";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("::"), h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return full.slice(0, 4).map(x => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
// { ok } or { ok: false, wait: seconds }
async function login(request, env) {
  if (!request.headers.get("Authorization")) return { ok: false, wait: 0 };
  const ok = await passwordOk(request, env);
  if (env.GUARD) {
    try {
      const guard = env.GUARD.get(env.GUARD.idFromName(addressOf(request)));
      const { wait } = await (await guard.fetch("https://guard/" + (ok ? "right" : "wrong"))).json();
      if (wait) return { ok: false, wait };
    } catch (e) { console.log("login guard: " + e.message); }      // if the counter is down, the password still protects the page
  }
  return { ok, wait: 0 };
}

// Midnight in the UK, as a UTC time, for "Today".
function londonMidnight(now) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  const h = Number(parts.find(p => p.type === "hour").value), m = Number(parts.find(p => p.type === "minute").value);
  return Math.floor((now - (h * 60 + m) * 60000) / HOUR) * HOUR;
}

function rangeTimes(range, now) {
  let start = LAUNCH;
  if (range === "today") start = Math.max(LAUNCH, londonMidnight(now));
  if (range === "7d") start = Math.max(LAUNCH, londonMidnight(now - 6 * DAY));
  const end = Math.ceil((now + 1) / HOUR) * HOUR;
  return { start: start, end: Math.max(end, start + HOUR) };
}

async function gc(env, path, params) {
  const base = env.GC_BASE || ("https://" + env.GC_SITE + ".goatcounter.com");
  const url = new URL(base + "/api/v0" + path);
  for (const k in params) url.searchParams.set(k, params[k]);
  const res = await fetch(url.toString(), { headers: { "Authorization": "Bearer " + env.GOATCOUNTER_KEY, "Content-Type": "application/json" } });
  if (!res.ok) { const err = new Error("GoatCounter " + res.status); err.status = res.status; throw err; }
  return res.json();
}

function list(stats, n) {
  return (stats || []).filter(s => s.count > 0).slice(0, n).map(s => ({ id: s.id, name: s.name || "", count: s.count }));
}
const iso = (ms) => new Date(ms).toISOString().replace(".000", "");

async function buildStats(env, range, now) {
  const t = rangeTimes(range, now);
  const q = { start: iso(t.start), end: iso(t.end) };
  const lim = (n) => Object.assign({ limit: String(n) }, q);
  // GoatCounter gives 100 paths at a time, and every gene, condition and country searched is a path of its own:
  // keep asking for the ones not seen yet, up to 1,000
  const hits = { hits: [], more: true };
  for (let page = 0; page < 10 && hits.more; page++) {
    if (page) await new Promise(r => setTimeout(r, 300));      // GoatCounter allows four requests a second
    const seen = hits.hits.map(h => h.path_id), part = await gc(env, "/stats/hits", seen.length ? Object.assign(lim(100), { exclude_paths: seen.join(",") }) : lim(100));
    const fresh = (part.hits || []).filter(h => !seen.includes(h.path_id));
    hits.hits.push(...fresh); hits.more = !!part.more;
    if (!fresh.length) break;
  }
  // Where-from, country and region figures count the page itself only, not
  // each search or check. GoatCounter keeps countries and regions as whole
  // UTC days, so those start at the first whole day in the period.
  const isWorld = h => (h.path || "").replace(/^\//, "").startsWith("world");
  const pageIds = (hits.hits || []).filter(h => !h.event && !isWorld(h)).map(h => h.path_id).join(",");
  const dailyFrom = t.start % DAY === 0 ? t.start : Math.ceil(t.start / DAY) * DAY;
  const daily = (n) => ({ limit: String(n), start: iso(dailyFrom), end: iso(t.end), include_paths: pageIds });
  const none = { stats: [] };
  const hasDays = pageIds && dailyFrom < t.end;
  const [refs, countries] = await Promise.all([
    pageIds ? gc(env, "/stats/toprefs", Object.assign(lim(10), { include_paths: pageIds })) : none,
    hasDays ? gc(env, "/stats/locations", daily(10)) : none
  ]);
  let regions = [];
  const gb = (countries.stats || []).find(s => s.id === "GB");
  if (gb) { try { regions = list((await gc(env, "/stats/locations/GB", daily(15))).stats, 15); } catch (e) { regions = []; } }

  const out = { range: range, start: t.start, end: t.end, launch: LAUNCH, generatedAt: now, dailyFrom: dailyFrom,
    visitors: 0, why: 0, genes: [], conditions: [], checks: [], copied: 0, other: [], truncated: !!hits.more,
    series: [], refs: list(refs.stats, 10), countries: list(countries.stats, 10), regions: regions,
    world: { visitors: 0, searches: 0, countries: [], genes: [], conditions: [], checks: [], copied: 0 } };
  const W = out.world, wCountry = {}, wGene = {}, wCond = {}, wChecks = {};
  const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };
  const byDay = {};
  const bump = (day, key, n) => { byDay[day] = byDay[day] || { visits: 0, searches: 0, hourly: new Array(24).fill(0) }; byDay[day][key] += n; };
  const checks = {};
  for (const h of hits.hits || []) {
    const p = (h.path || "").replace(/^\//, "");
    if (p.startsWith("world")) {
      const parts = p.split("/").map(dec);   // world, kind of event, gene|condition, country, ...
      if (!h.event) W.visitors += h.count;
      else if (parts[1] === "search" && parts.length >= 5) {
        W.searches += h.count; add(wCountry, parts[3], h.count);
        add(parts[2] === "condition" ? wCond : wGene, parts.slice(4).join("/"), h.count);
      } else if (parts[1] === "variant-check" && parts.length >= 5) add(wChecks, parts[4], h.count);
      else if (parts[1] === "copied-note") W.copied += h.count;
      else out.other.push({ name: p, count: h.count });
      continue;
    }
    if (!h.event) {
      out.visitors += h.count;
      for (const s of h.stats || []) {
        bump(s.day, "visits", s.daily || 0);
        (s.hourly || []).forEach((v, i) => { byDay[s.day].hourly[i] += v || 0; });
      }
    } else if (p.startsWith("search/condition/")) {
      out.conditions.push({ name: dec(p.slice(17)), count: h.count });
      for (const s of h.stats || []) bump(s.day, "searches", s.daily || 0);
    } else if (p.startsWith("search/")) {
      out.genes.push({ name: dec(p.slice(7)), count: h.count });
      for (const s of h.stats || []) bump(s.day, "searches", s.daily || 0);
    } else if (p.startsWith("variant-check/")) {
      const k = p.slice(14);
      checks[k] = (checks[k] || 0) + h.count;
    } else if (p === "copied-message") {
      out.copied += h.count;
    } else if (p === "arrived-why") {
      out.why += h.count; // opened at clinvar.raredisease.tools/#why
    } else {
      out.other.push({ name: p, count: h.count });
    }
  }
  const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name);
  out.genes.sort(byCount); out.conditions.sort(byCount); out.other.sort(byCount);
  out.checks = Object.keys(CHECK_LABELS).map(k => ({ key: k, name: CHECK_LABELS[k], count: checks[k] || 0 }));
  for (const k in checks) if (!CHECK_LABELS[k]) out.checks.push({ key: k, name: k, count: checks[k] });
  const ranked = o => Object.keys(o).map(k => ({ name: k, count: o[k] })).sort(byCount);
  W.countries = ranked(wCountry); W.genes = ranked(wGene); W.conditions = ranked(wCond);
  W.checks = Object.keys(WORLD_CHECK_LABELS).map(k => ({ key: k, name: WORLD_CHECK_LABELS[k], count: wChecks[k] || 0 }));
  for (const k in wChecks) if (!WORLD_CHECK_LABELS[k]) W.checks.push({ key: k, name: k, count: wChecks[k] });
  out.series = Object.keys(byDay).sort().map(d => ({ day: d, visits: byDay[d].visits, searches: byDay[d].searches, hourly: byDay[d].hourly }));
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!env.STATS_PASSWORD) return respond("This page isn't set up yet: its password hasn't been added in Cloudflare.", 503, "text/plain; charset=utf-8");
    // Phones ask for the site's icon without sending the login. Asking for the password there would make a second prompt appear
    // over the page, so anything that isn't one of the two addresses below is simply "not found", with no login asked for.
    if (url.pathname !== "/" && url.pathname !== "/api/stats") return respond("Not found.", 404, "text/plain; charset=utf-8");
    const entry = await login(request, env);
    if (entry.wait) return respond("Too many wrong passwords. Try again in " + (entry.wait > 60 ? Math.ceil(entry.wait / 60) + " minutes." : "a minute."), 429, "text/plain; charset=utf-8", { "Retry-After": String(entry.wait) });
    if (!entry.ok) {
      return respond("Password needed.", 401, "text/plain; charset=utf-8", { "WWW-Authenticate": 'Basic realm="raredisease.tools stats", charset="UTF-8"' });
    }
    if (url.pathname === "/" ) return respond(PAGE, 200, "text/html; charset=utf-8");
    if (!env.GOATCOUNTER_KEY) return json({ error: "setup", message: "The GoatCounter key hasn't been added in Cloudflare yet." }, 503);

    const range = ["today", "7d", "all"].includes(url.searchParams.get("range")) ? url.searchParams.get("range") : "all";
    const cacheKey = new Request("https://stats-cache.invalid/v5/" + range);
    const cache = caches.default;
    const fresh = url.searchParams.get("fresh") === "1";
    if (!fresh) { const hit = await cache.match(cacheKey); if (hit) return json(await hit.json()); }
    try {
      const data = await buildStats(env, range, Date.now());
      ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(data), { headers: { "Cache-Control": "max-age=" + CACHE_SECONDS, "Content-Type": "application/json" } })));
      return json(data);
    } catch (e) {
      const s = e.status || 0;
      const message = s === 401 || s === 403 ? "GoatCounter refused the key. Check the key in Cloudflare has the \"Read statistics\" permission."
        : s === 429 ? "GoatCounter is busy. Try again in a minute."
        : "Couldn't reach GoatCounter just now. Try again in a minute.";
      return json({ error: "goatcounter", message: message }, 502);
    }
  }
};
