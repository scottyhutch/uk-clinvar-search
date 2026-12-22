// Hub scorecard at scorecard.raredisease.tools. The page and its figures are built into the Worker.
// Behind the same login as stats.raredisease.tools: this Worker asks raredisease-stats to check it.
// Set the PUBLIC variable to "true" to open the page to everyone.
import PAGE from "./index.html";
import DATA from "./data.json";
import CSV from "./scorecard.csv";

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};
// data.json arrives as text when uploaded through the Cloudflare API, and as an object when wrangler bundles it.
const DATA_TEXT = typeof DATA === "string" ? DATA : JSON.stringify(DATA);
const FILES = {
  "/": [PAGE, "text/html; charset=utf-8"],
  "/data.json": [DATA_TEXT, "application/json; charset=utf-8"],
  "/scorecard.csv": [CSV, "text/csv; charset=utf-8", { "Content-Disposition": 'attachment; filename="nhs-hub-clinvar-scorecard.csv"' }]
};

function respond(body, status, type, isPublic, extra) {
  const h = new Headers(SECURITY);
  h.set("Content-Type", type);
  h.set("Cache-Control", isPublic ? "public, max-age=300" : "private, no-store");
  if (!isPublic) h.set("X-Robots-Tag", "noindex, nofollow");
  if (extra) for (const k in extra) h.set(k, extra[k]);
  return new Response(body, { status: status, headers: h });
}

// Same usernames and password as the usage page: whoever may open stats.raredisease.tools may open this.
async function allowed(request, env) {
  if (env.PUBLIC === "true") return { status: 200 };
  const auth = request.headers.get("Authorization");
  if (!auth || !env.STATS) return { status: 401 };
  // the visitor's address goes too, so wrong passwords tried here count towards the same limit
  const res = await env.STATS.fetch(new Request("https://stats.raredisease.tools/", { method: "HEAD", headers: { Authorization: auth, "X-Client-IP": request.headers.get("cf-connecting-ip") || "" } }));
  if (res.body) await res.body.cancel();
  return { status: res.status, wait: Number(res.headers.get("Retry-After")) || 900 };
}

export default {
  async fetch(request, env) {
    const isPublic = env.PUBLIC === "true";
    if (request.method !== "GET" && request.method !== "HEAD") return respond("Not allowed.", 405, "text/plain; charset=utf-8", isPublic, { Allow: "GET, HEAD" });
    // Phones ask for the site's icon without sending the login: answer "not found" rather than prompt for the password again
    const f = FILES[new URL(request.url).pathname];
    if (!f) return respond("Not found.", 404, "text/plain; charset=utf-8", isPublic);
    const { status, wait } = await allowed(request, env);
    if (status === 429) return respond("Too many wrong passwords. Try again in " + (wait > 60 ? Math.ceil(wait / 60) + " minutes." : "a minute."), 429, "text/plain; charset=utf-8", false, { "Retry-After": String(wait) });
    if (status !== 200) {
      return respond("Password needed.", 401, "text/plain; charset=utf-8", false, { "WWW-Authenticate": 'Basic realm="raredisease.tools stats", charset="UTF-8"' });
    }
    return respond(request.method === "HEAD" ? null : f[0], 200, f[1], isPublic, f[2]);
  }
};
