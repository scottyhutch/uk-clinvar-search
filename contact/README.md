# Contact form (contact.raredisease.tools)

`worker.js` is the Worker `raredisease-contact`. The footers of the UK page and `/world` link to it. It shows a short form (name, email address, message). When someone sends it, the Worker emails the message to scott@champ1.uk with sophie@timothysyndrome.org in Cc. Reply-To is set to the visitor's address, so a reply goes straight to them. Nothing is stored.

- **Spam:** Cloudflare Turnstile (widget "raredisease.tools contact form"), a hidden field, and a limit of 3 sends a minute from one address.
- **Sending:** Cloudflare Email Routing on raredisease.tools, from info@raredisease.tools. Both recipients must be verified destination addresses (Email, Email Routing, Destination addresses). If Sophie's address isn't verified, Scott's copy still goes.
- **info@raredisease.tools:** the Email Routing rule for info@ sends each message to this Worker, and its `email()` handler forwards it to both addresses. A routing rule on its own can forward to only one address.
- **Bindings, set on upload:** `EMAIL` (send_email, allowed destinations: the two addresses), `TS_SITEKEY`, `TS_SECRET` (secret) and `RL` (rate limit).
- **Deploying:** the Worker isn't deployed from this repo. Upload `worker.js` with the same bindings, keeping the secret. workers.dev and preview URLs are off, and the only route is the custom domain contact.raredisease.tools.
