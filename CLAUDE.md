# REPS Website (getreps.io)

Static marketing site for REPS. Hosted on Vercel with auto-deploy on push to `main`.

## Structure

- `index.html` — Landing page (Tailwind v4 CDN + Viral Loops waitlist)
- `start.html` — Educational article ("Why You Forget Everything You Read") — loaded in-app via WebView
- `privacy.html` — Privacy policy
- `terms.html` — Terms of service
- `icons/` — SVG icons
- `vercel.json` — Route config (clean URLs, referral redirects)
- `support.html` — Support page (form + FAQ + mailto fallback)
- `api/support.ts` — Edge function for support form submissions
- `know/`, `fr/savoir/`, `sitemap-know.xml` — the 15 topic starter packs as pages (EN + FR) plus an index each. **Generated, never hand-edited:** `node scripts/build-know.mjs` from `work/topic-starter-packs-261204/packs.json` (sha256-pinned to the approved copy in reps-backend), then `node scripts/build-markdown.mjs`.

## Routes

| URL | File | Notes |
|-----|------|-------|
| `/` | index.html | Landing page |
| `/start` | start.html | In-app WebView target (`GUIDED_PREFILL_URL` in reps-app) |
| `/privacy` | privacy.html | |
| `/terms` | terms.html | |
| `/r/:code` | Redirects to `/?ref=:code` | Referral links from reps-app `SocialScreen` |
| `/support` | `support.html` | Support form (writes to `support_requests` table, pings `#reps-support`) |

`cleanUrls: true` in vercel.json strips `.html` extensions automatically.

## Brand Rules

The website follows the REPS brand in `get-reps/reps-app`. Read these files fresh at `main` before changing colours, type, Echo or copy:

- `docs/truth/WEBSITE.md`: getreps.io pages, hosting, and the website's visual rules (Brand Rules, lines 276-277)
- `docs/truth/DESIGN_DECISIONS.md`: brand voice and copy rules
- `docs/truth/ECHO_ART_DIRECTION.md`: Echo, including the retired elephant
- `docs/truth/TYPOGRAPHY.md` and `docs/truth/PITCH.md`: type and brand lines
- `.claude/agents/copywriter.md`: copy voice and surface rules
- `docs/truth/TRUTH_REGISTRY.md`: which truth doc covers what

**Visuals:** the website stays on its current coral/peach palette and the node-sprite Echo for now (Mike, 12 Dec 2026). Its visual rules follow `WEBSITE.md`.

- **Palette:** cream (`#FFFAF7`), coral (`#FF6B6B`), peach (`#FF8E53`), as in `WEBSITE.md:276` and the live `pages.css`.
- **Echo:** the node-sprite on the website. Echo is never an elephant (retired 30 Apr 2026).
- **Context only:** the app uses terracotta and the limbless teal orb, and email uses the teal orb with `#B95E34` buttons. Do not port these to website pages.

**Voice and copy:** the reps-app truth docs win, including `copywriter.md` and Mike's 12 Dec 2026 rule: no product-internal or coined terms a new user wouldn't know. Use plain words a new reader already understands.

## Deployment

Push to `main` auto-deploys via Vercel.

**Markdown copies for AI agents:** every page in `sitemap-*.xml` has a `.md` twin (`home.md`, `about.md`, `compare/*.md`, …) served with `Link: rel=alternate` headers from `vercel.json`, and `llms.txt` links to them. After editing any sitemap page, run `node scripts/build-markdown.mjs` and commit the twins with it; `npm test` fails while a twin is stale. A new sitemap page also needs its `Link` header in `vercel.json` and a line in `llms.txt`. Internal files (`CLAUDE.md`, `docs/`, `work/`) are kept off the live site by `.vercelignore`.

Use Vercel MCP from Claude Code to monitor deployments and check build logs.

## Required Vercel env vars

Set these in Vercel → Project Settings → Environment Variables for **Production**. Preview is optional and should only be configured if you intentionally want preview deployments to hit the same support inbox; otherwise leave Preview unset so test submissions from preview URLs do not reach the production `#reps-support` channel or Supabase table.

| Var                          | Used in          | Source                                                                                     |
| ---------------------------- | ---------------- | ------------------------------------------------------------------------------------------ |
| `SUPABASE_URL`               | `api/support.ts` | Supabase project URL (public — the REST API URL).                                          |
| `SUPABASE_SERVICE_ROLE_KEY`  | `api/support.ts` | Supabase → Project Settings → API → `service_role` key. **Server-only — never ship to the client.** |
| `SLACK_SUPPORT_WEBHOOK_URL`  | `api/support.ts` | Slack app → Incoming Webhooks → webhook URL for `#reps-support`.                           |

The `#reps-support` Slack channel must have an Incoming Webhook app installed before the support form goes live. Configure manually in Slack admin.

After setting the three vars, redeploy from the Vercel UI so the edge function picks them up.

## Angel deck: 30-minute thread follow-up

30 minutes after an Angel-deck alert in `#reps-support` ("someone is reading it", "possibly forwarded", "access code requested"), a reply lands in that alert's own Slack thread: slides ranked by time, video played or not, whether they kept reading or came back. Internal only; nothing is sent to the visitor.

- `angel/index.html` beacons slide and video time to `api/deck-track.ts` (visit derived from the signed session cookie). `lib/deck-gate.ts` `postSlackAlert` posts these alerts with `chat.postMessage` to capture the message `ts` (webhook fallback keeps the alert; the follow-up is skipped without a `ts`). `api/deck-followup.ts` is the cron sweep (`vercel.json`, every 5 minutes). Logic in `lib/deck-followup.ts`; storage in `lib/deck-visit-store.ts`; tables in `scripts/deck-followup-tables.sql` (apply BEFORE deploying, or beacons return 502).
- Rules: reply once per visit (the slot is claimed atomically and an unknown Slack outcome is never retried); only visits at least 30 minutes old; visits more than 3 hours late are dropped, not sent late; events pruned after 48 hours.
- Database (Production): `DECK_SUPABASE_URL` and `DECK_SUPABASE_SERVICE_ROLE_KEY` only, pointing at the internal Cockpit Supabase project (ref `ewddegddqbuyvlohhfun`), not the app's production database. The deck code never reads the generic `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` (used by `api/support.ts`, `api/resolve.ts`, `api/quotle-round.ts`, `api/invite-preview.ts`, `api/faculty/slack.ts`), so setting either pair cannot affect the other. Without the `DECK_*` pair, tracking and the sweep quietly do nothing.
- Slack (Production): the bot token is `SLACK_SUPPORT_BOT_TOKEN` if set, otherwise the project's existing `SLACK_BOT_TOKEN` (`slackBotToken()` in `lib/deck-gate.ts`; alerts and thread replies share it). The token's app needs `chat:write` and membership in `#reps-support`. `SLACK_SUPPORT_CHANNEL_ID` (id of `#reps-support`) is what switches alerts from the webhook to `chat.postMessage`; with it unset alerts keep going by `SLACK_SUPPORT_WEBHOOK_URL` and no thread reply happens. `CRON_SECRET` (cron auth; the route refuses without it). Optional `DECK_FOLLOWUP_DRY_RUN=1` logs the replies instead of posting; `?dry=1` on the cron URL does the same once.
- `angel/index.html` is described as generated by a `build-web.mjs` that is not in this repo; if the deck is ever rebuilt from a source elsewhere, the "1b. first-party reading record" block must be carried over.

## Related Repos

| Repo | What |
|------|------|
| `get-reps/reps-app` | Mobile app (React Native / Expo) |
| `get-reps/reps-ops` | Backend ops, scripts, n8n, Supabase migrations |
