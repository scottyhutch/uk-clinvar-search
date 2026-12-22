// raredisease-contact: the contact form linked from the footers of clinvar.raredisease.tools and /world.
// GET /  shows the form; POST /send checks it (size, Turnstile, a rate limit) and emails it
// to Scott with Sophie in Cc, with the visitor's address as Reply-To. Nothing is stored.
// Its email() handler also passes mail for info@raredisease.tools on to both of them.
//
// Bindings (set when the Worker is uploaded, not in this file):
//   EMAIL      send_email, allowed_destination_addresses: TO and CC below
//   TS_SITEKEY plain text, the Turnstile site key
//   TS_SECRET  secret text, the Turnstile secret key
//   RL         ratelimit, a few sends a minute from one address
import { EmailMessage } from "cloudflare:email";

const FROM = { email: "info@raredisease.tools", name: "raredisease.tools contact form" };
const TO = { email: "scott@champ1.uk", name: "Scott" };
const CC = { email: "sophie@timothysyndrome.org", name: "Sophie" };
const PAGES = {
  uk: { name: "UK ClinVar record search", url: "https://clinvar.raredisease.tools/" },
  world: { name: "ClinVar by Country", url: "https://clinvar.raredisease.tools/world/" },
};
const LIMITS = { name: 100, email: 254, message: 5000 };

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const oneLine = s => String(s ?? "").replace(/[\r\n\t]+/g, " ").trim();
const validEmail = s => s.length <= LIMITS.email && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(s);

function page(env, { from = "", values = {}, error = "", sent = false } = {}) {
  const back = PAGES[from];
  const backLink = back ? `<p class="back"><a href="${back.url}">Back to ${esc(back.name)}</a></p>` : "";
  const body = sent
    ? `<div class="done" role="status"><h2>Thank you, your message has been sent.</h2><p>We read every message. If you asked a question, we'll reply to the email address you gave.</p></div>`
    : `${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
      <form method="post" action="/send" novalidate>
        <input type="hidden" name="from" value="${esc(from)}">
        <label for="name">Your name <span class="opt">(optional)</span></label>
        <input id="name" name="name" autocomplete="name" maxlength="${LIMITS.name}" value="${esc(values.name)}">
        <label for="email">Your email address</label>
        <p class="hint" id="emailhint">So we can reply. We won't use it for anything else.</p>
        <input id="email" name="email" type="email" autocomplete="email" required maxlength="${LIMITS.email}" aria-describedby="emailhint" value="${esc(values.email)}">
        <label for="message">Your message</label>
        <textarea id="message" name="message" rows="8" required maxlength="${LIMITS.message}">${esc(values.message)}</textarea>
        <div class="cf-turnstile" data-sitekey="${esc(env.TS_SITEKEY)}" data-theme="auto" data-size="flexible"></div>
        <p class="priv">Your message goes by email to the two people who run this site, so they can reply. It isn't stored on this site. Cloudflare checks that you're a person, not a bot. Please don't include anything you wouldn't want to send by email.</p>
        <button type="submit">Send message</button>
      </form>`;
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contact us · raredisease.tools</title>
<meta name="robots" content="noindex">
<style>
  :root { --bg:#fbfaf7; --panel:#ffffff; --ink:#1c1b19; --muted:#5f5b53; --line:#dcd8cf; --accent:#1f5f8b; --accent-ink:#ffffff; --warn:#8a4b00; }
  @media (prefers-color-scheme: dark) { :root { --bg:#17181a; --panel:#202225; --ink:#ecebe7; --muted:#a9a59c; --line:#3a3c40; --accent:#7db7e0; --accent-ink:#0f1113; --warn:#f0b56a; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 40rem; margin: 0 auto; padding: 28px 18px 48px; }
  h1 { font-size: 2rem; line-height: 1.15; margin: 0 0 8px; letter-spacing: -.01em; }
  .lede { color: var(--muted); margin: 0 0 22px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 20px; }
  label { display:block; font-weight: 600; margin: 16px 0 6px; }
  label:first-of-type { margin-top: 0; }
  .opt, .hint { font-weight: 400; color: var(--muted); }
  .hint { margin: -2px 0 6px; font-size: .92rem; }
  input, textarea { width: 100%; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
  textarea { resize: vertical; min-height: 9rem; }
  input:focus, textarea:focus, button:focus, a:focus { outline: 3px solid var(--accent); outline-offset: 2px; }
  .cf-turnstile { margin: 18px 0 4px; min-height: 65px; }
  .priv { color: var(--muted); font-size: .92rem; margin: 12px 0 16px; }
  button { font: inherit; font-weight: 600; background: var(--accent); color: var(--accent-ink); border: 0; border-radius: 8px; padding: 10px 18px; cursor: pointer; }
  .err { color: var(--warn); font-weight: 600; margin: 0 0 14px; }
  .done h2 { font-size: 1.2rem; margin: 0 0 6px; }
  .done p { margin: 0; color: var(--muted); }
  a { color: var(--accent); }
  .back { margin: 18px 0 0; }
</style>
${sent ? "" : `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`}
</head>
<body>
<main>
  <h1>Contact us</h1>
  <p class="lede">Spotted an error or have a question about these tools? Send us a message.</p>
  <div class="card">${body}</div>
  ${backLink}
</main>
</body>
</html>`;
}

const html = (s, status = 200) => new Response(s, { status, headers: {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "strict-transport-security": "max-age=31536000",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
} });

async function turnstileOk(env, token, ip) {
  if (!token) return false;
  const form = new FormData();
  form.append("secret", env.TS_SECRET); form.append("response", token); if (ip) form.append("remoteip", ip);
  // if the check itself can't be reached, the visitor is asked to try again and keeps what they wrote
  const j = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form }).then(r => r.json()).catch(() => ({}));
  return j.success === true && (!j.hostname || j.hostname === "contact.raredisease.tools");
}

// RFC 2047 for headers, base64 for the body: only used if the structured send isn't available
const b64 = s => { const b = new TextEncoder().encode(s); let t = ""; for (const x of b) t += String.fromCharCode(x); return btoa(t); };
const hdr = s => /^[\x20-\x7e]*$/.test(s) ? s : "=?UTF-8?B?" + b64(s) + "?=";
const addr = a => `${hdr(a.name)} <${a.email}>`;
function rawMime({ subject, text, replyTo }) {
  const lines = [
    `From: ${addr(FROM)}`, `To: ${addr(TO)}`, `Cc: ${addr(CC)}`,
    `Reply-To: ${replyTo.name ? addr(replyTo) : replyTo.email}`,
    `Subject: ${hdr(subject)}`, `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@raredisease.tools>`, "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "",
    b64(text).replace(/.{76}/g, "$&\r\n"),
  ];
  return lines.join("\r\n");
}

async function deliver(env, msg) {
  try {
    await env.EMAIL.send({ from: FROM, to: TO, cc: [CC], replyTo: msg.replyTo.name ? msg.replyTo : msg.replyTo.email, subject: msg.subject, text: msg.text });
    return "structured";
  } catch (e) {
    // Sophie's address may not be verified yet, or structured sending may not be set up for the domain:
    // fall back to one raw copy per recipient, so Scott's copy always goes
    const raw = rawMime(msg);
    await env.EMAIL.send(new EmailMessage(FROM.email, TO.email, raw));
    try { await env.EMAIL.send(new EmailMessage(FROM.email, CC.email, raw)); } catch (e2) { console.log("cc copy failed: " + (e2.code || e2.message)); }
    console.log("structured send failed, sent raw copies: " + (e.code || e.message));
    return "raw";
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const from = PAGES[url.searchParams.get("from")] ? url.searchParams.get("from") : "";
    if (request.method === "GET" && url.pathname === "/") return html(page(env, { from }));
    if (request.method === "HEAD" && url.pathname === "/") return html(null);
    if (url.pathname !== "/send") return html(page(env, { from }), 404);
    if (request.method !== "POST") return Response.redirect(url.origin + "/", 303);

    if (Number(request.headers.get("content-length")) > 100000) return html(page(env, { from, error: "That message is too long to send. Please shorten it and try again." }), 413);
    const f = await request.formData().catch(() => null);
    if (!f) return html(page(env, { error: "Something went wrong reading the form. Please try again." }), 400);
    const get = k => String(f.get(k) ?? "");
    const src = PAGES[get("from")] ? get("from") : "";
    const values = { name: oneLine(get("name")).slice(0, LIMITS.name), email: oneLine(get("email")), message: get("message").replace(/\r\n/g, "\n").trim() };
    const again = (error, status = 400) => html(page(env, { from: src, values, error }), status);

    const ip = request.headers.get("cf-connecting-ip") || "";
    if (!validEmail(values.email)) return again("Please enter your email address, so we can reply.");
    if (!values.message) return again("Please write your message.");
    if (values.message.length > LIMITS.message) return again(`Please keep your message under ${LIMITS.message.toLocaleString("en-GB")} characters.`);
    // the limit counts messages that are ready to send, so a typo or two doesn't use it up
    if (env.RL) { const { success } = await env.RL.limit({ key: ip || "none" }); if (!success) return again("You've sent several messages in the last minute. Please wait a minute and try again.", 429); }
    if (!(await turnstileOk(env, get("cf-turnstile-response"), ip))) return again("We couldn't confirm you're not a bot. Please tick the check above Send and try again.", 403);

    const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" });
    const who = values.name ? `${values.name} <${values.email}>` : values.email;
    const text = `${values.message}\n\n--\nFrom: ${who}\nPage: ${src ? PAGES[src].name + " (" + PAGES[src].url + ")" : "contact.raredisease.tools"}\nSent: ${when} (UK time)\n\nReply to this email to answer them.\n`;
    const msg = { subject: `raredisease.tools: message from ${values.name || values.email}`, text, replyTo: values.name ? { email: values.email, name: values.name } : { email: values.email } };
    try { await deliver(env, msg); }
    catch (e) { console.log("send failed: " + (e.code || e.message)); return again("Your message couldn't be sent just now. Please try again in a few minutes.", 502); }
    return html(page(env, { from: src, sent: true }));
  },

  // info@raredisease.tools: Email Routing hands each message here, and it goes on to both of us.
  // (A routing rule can forward to only one address.) Scott's copy first; if it fails, the sender gets a bounce.
  async email(message) {
    await message.forward(TO.email);
    try { await message.forward(CC.email); } catch (e) { console.log("forward to Sophie failed: " + (e.code || e.message)); }
  },
};
