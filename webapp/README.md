# Kraka Ops Copilot

A Next.js web app of **software agents that run the paperwork side of a charcoal trading and production business**
(coconut shell, hardwood, sawdust briquette). It does not do physical work: production, lab tests, packing and trucking stay
with your people. The agents read your data, compute, draft, and file *proposals*; **nothing changes until you approve** (every reply to a buyer, order, purchase order, outreach message and content pack is a proposal only you can approve). An order of at least 3 x 40ft containers (75 t) is a *large order* and needs a second confirmation.

| Agent | What it does for you |
|---|---|
| Lead finder | Imports importer/distributor lists (LinkedIn Sales Navigator exports, trade data), discovers more through a web-search API, checks the legal entity in GLEIF, scans public websites, scores and ranks leads (tier A/B/C with visible reasons), drafts a 3-message outreach sequence |
| RFQ agent | Reads a buyer's e-mail/WhatsApp text, extracts grade, quantity, port, terms, price, deadline; checks the MOQ; prices it at your FOB list price (no freight added); drafts the reply |
| Negotiation agent | Capped concessions: holds list price first, never goes below your floor |
| Sales agent | Turns an agreed quote into an order proposal with a down-payment invoice |
| Procurement agent | Picks the supplier (primary, else backup) by lead time and monthly capacity, drafts the purchase order, tracks supplier confirmation |
| Documents agent | HS code suggestion, document checklist by destination, invoice and packing-list drafts |
| Logistics agent | Closing-date / roll-over risk per shipment, missing documents |
| Finance agent | Unpaid invoices, reminder drafts, supplier payments vs. down payments, margin per order |
| Content studio agent | Makes marketing pictures (SVG/PNG) and short videos (WebM, rendered in your browser) for Instagram, Facebook, YouTube, LinkedIn, TikTok, X and WhatsApp status, with captions in 8 languages (English, Indonesian, Arabic, Turkish, German, Dutch, Korean, Japanese). Layout follows each platform's size and safe zones. Verified claims only; translations are drafts; it never posts |
| Marketing agent | Suggests where to spend the weekly ad budget (Thompson sampling), which product earns most per container, and drafts content that only uses verified claims |
| Governance | Approval inbox, hash-chained audit log, daily briefing that ranks what needs attention |

## Office page (`/office`)
A 3D picture (three.js, runs in the browser, no paid service) of the 13 agents and the owner in one open-plan office: desk clusters per division, a meeting table, a coffee bar with stools, a lounge, a mission board and the owner's glass room with the approval desk.
* **It is an animation of recorded data, not agents thinking in real time.** Scenes are built from the event log, the proposals and the audit log, and they now appear as the app records them (live feed, below). Nothing from outside the app shows up unless it reaches the app, for example through the WhatsApp webhook. No real language model was tested behind it.
* **It cannot approve, reject or send.** The page reads the store and can pass a request to an agent (Ask, below); every commitment still becomes a proposal that waits for the owner on Today.
* What recorded events look like: `inquiry.received` makes the Intake agents turn to each other and talk; `quote.proposed` makes the Quote agent carry a document to the owner's desk; `proposal.decided` shows the decision that was made on Today; freight and supplier events show a bubble or a visit between desks. Notices from the event log appear as speech bubbles. Every pending proposal is a sheet on the owner's tray.
* Between events the agents wander on a seeded schedule (own desk, the coffee bar where they stand or sit on a stool, meeting table, a colleague, lounge) and walk around the furniture. The wander is decoration, not recorded behaviour.
* Every proposal is a document: its agent carries it to the approval desk, and it stays on the owner's tray until the decision made on Today is recorded. Nothing in the office can decide it.
* Click a person (or pick one from the list) for a compact card at the bottom left, which can be collapsed or closed, with its tier (auto / approval, from `tiers.ts`), its actions with their tiers (hard-blocked ones are marked), its proposal counts and its last recorded actions. Money amounts in log lines are masked before they reach this page.
* "Replay day (30 s)" plays the latest active day in 30 seconds, built from the proposals, the event log and the audit log. It runs in the browser; there is no video export. If everything was recorded within a few minutes, the replay covers those minutes, not a full day.
* On load the page acts out the latest 6 recorded items, then repeats them while nothing new arrives. New records arrive over the live feed; the 8-second re-read of the store is the fallback while the feed is down. The clock shows the browser's current time, or the recorded time during a replay.
* Movement, timeline and feed rules are pure functions in `src/lib/office/` (`layout.ts`, `path.ts`, `sim.ts`, `screen.ts`, `timeline.ts`, `feed.ts`) with tests in `office.test.ts`; `src/components/OfficeScene.tsx` only draws.
* Checked by unit tests: floor plan, path-finding, seeded wander, facing, event-to-scene mapping, travelling documents, the coffee bar, the replay schedule and the panel; the feed's cursor, diff and merge (no duplicates, no loss, order, masking, reset); routine scheduling (due times, once per day, time zone, catch-up once, tiers); Ask (injection flagged, hard-blocked actions refused, the right proposal for a normal request) and the rate limit.
* Checked in a headless browser against a throwaway store: orbit, zoom, pan, Reset view and the camera limits; clicking a walking agent; position samples and frames of a walking agent; a new event reaching the scene over the live feed without a reload; the stream stopped, frozen and restarted with nothing lost or shown twice; the fallback indicator and re-read; each routine's bubble under the demo clock and no duplicate proposals on re-runs; every Ask flow, the Simulate button and a proposal appearing on Today undecided. Not checked: how the motion feels to a person, real GPUs and browsers other than Chromium, touch input, small screens, and any real language model.
* `window.__officeDebug()` in the browser console reports where people, the camera and the tray are. It is read-only and exists for automated checks.
* Known limits: the stream, the scheduler and the rate limits live in one Node server process, so run a single instance (`next start` or the Docker image), not serverless and not several replicas; a routine or an Ask request that writes while another request is in the middle of a slow write can make that other request fail with a conflict, which the client can retry; the wander between events is decoration; people still overlap now and then in narrow places such as the owner's door; the event log keeps the last 500 events and the page reads the last 200 events, 300 audit entries and 200 proposals.

### Live feed (`/api/office/stream`)
* Server-sent events on the Node runtime. About once a second the server checks whether the store file changed and sends only what was recorded since the client's cursor: events, proposals and audit entries.
* Money amounts are masked on the server and proposal titles, summaries and details are never sent (audit lines about proposals are cut down to the proposal id).
* The cursor (last event id, number of proposals, number of audit entries) is the SSE `id`, so a reconnect with `Last-Event-ID` or `?since=` neither repeats nor loses items; the page also drops anything it already has. If more than 500 events pass while a client is away, it gets the latest 200.
* A heartbeat comment goes out every 15 s and a small `ping` event every 5 s. The page shows **Live** or **Reconnecting**; after 12 s without a ping it treats the stream as dropped, reconnects, and re-reads the store every 8 s until the stream is back.
* Timers are cleared when the client disconnects, and open streams are closed when the server is asked to stop, so a stream cannot keep the process alive. `/api/office/stream?stats=1` reports the number of open streams.

### Daily routines (`src/lib/routines.ts`, `src/lib/scheduler.ts`)
| Routine | Agent | Default time | What it does |
|---|---|---|---|
| Morning briefing | Orchestrator | 08:30 | Builds the briefing and raises a notice with the number of items |
| Follow-up scan | Follow-up agent | 10:00 | Runs the follow-up scan, at most three drafts, each a proposal |
| Freight staleness check | Logistics | 14:00 | Notices open shipments whose lane has no recent freight quote |
| End-of-day report | Orchestrator | 17:30 | Notice with the day's events and the pending and decided proposals |

* A routine only reads, raises a notice or files a proposal. None can send, pay, approve or decide; a test checks that no routine creates a proposal of an auto or hard-blocked tier.
* Times and on/off are on the Settings page and are stored in the store. Times are in **Jakarta time (Asia/Jakarta)**: the server sets this itself at start-up. Set `APP_TZ` to use another time zone.
* Each routine runs once per local day (the last run is recorded in the store) through `transact()`, and logs a `routine.run` audit entry. A server that starts late catches up once for today; days missed entirely are not made up. A failing routine is logged as `routine.failed` and never blocks the others.
* The scheduler is an in-process timer started once when the Node server starts (`src/instrumentation.ts`). It needs a long-running Node server and does **not** work on serverless hosting. Set `ROUTINES=off` to disable it.
* "Run routines now" runs all four at once. "Compressed demo clock" runs one demo run of each within about half a minute; demo runs are marked `[Demo run]` in the notice, `(demo run)` in the audit log and `demo: true` on the event, and they do not use up the day's real run. Both buttons are on Settings and under the Office scene.
* In the Office, a routine run is a bubble at the agent's desk, for example "Morning briefing ready: 10 item(s), 2 urgent."

### Ask an agent and Simulate an inquiry
* The details card has an **Ask** box for five agents: Orchestrator (who should handle this request), RFQ agent (paste a buyer's inquiry), Follow-up (scan now), Customer memory (summarise a buyer) and Logistics (explain a shipment's roll-over decision).
* A request goes to `/api/office/ask`, which calls the same functions as the rest of the app (`delegate`, `intakeMessage`, `runFollowUps`, customer memory, shipment risk), so the injection detector, source trust, tiers and the checks inside `propose()` apply.
* An injection attempt is flagged, logged (`ai.flag`) and not passed on. A pasted buyer message that contains one is recorded as flagged data and is never followed. A request for a hard-blocked action, or a request to approve or reject, is refused and logged (`policy.violation`).
* The answer is text in the card. When something commits the business it is a proposal, with a "Needs your approval on Today" link. Nothing is decided from the Office.
* **Simulate an inquiry** posts one of three built-in SAMPLE inquiries (two English, one Indonesian, no prices) to the normal RFQ intake. The text, the inquiry's source (`SAMPLE`) and the audit log (`sample.inquiry`) all say it is a sample. This is the demo path when no WhatsApp is connected.
* Limits: a request is at most 1,200 characters; Ask allows 10 requests a minute, Simulate and the routine buttons 6 a minute (per client address, kept in the server process).
* **There is no user login.** The only protection is the optional shared `APP_PASSWORD`. Ask, Simulate and the routine buttons are meant for a local or trusted deployment.

## Your business model in the app
One or two suppliers per product, each able to fill a container. You buy at the supplier price and sell at your list price (USD/MT, **FOB Central Java, freight not included**); your income is the difference, so the markup differs per grade (roughly 6-10% on coconut and sawdust, higher on hardwood with the current sheets). Negotiation is capped: the floor is the higher of "supplier price + minimum markup" and "list price less the maximum discount" (defaults 5% and 1.5%: assumptions, change them in Settings). Prices come from your price sheets; hardwood supplier quotes are IDR at 17,500 per USD and are assumed per MT.

## Run locally
```
cd webapp
npm install
npm run dev          # http://localhost:3000   (or: npm run build && npm start)
npm test             # agent unit tests (network calls are mocked)
```
Data lives in `data/store.json` (created from demo seed data on first run). Edit products, suppliers and settings in the app, or reset from the Today page.

## Deploy
* **Docker (recommended, any VPS / Railway / Fly / Render)**: `docker build -t kraka-ops .` then
  `docker run -p 3000:3000 -v kraka-data:/data -e APP_PASSWORD=change-me kraka-ops` (the volume keeps your data).
* **Vercel / serverless**: the filesystem is read-only there. Replace `load()`/`save()` in `src/lib/store.ts` with a Postgres/KV client; the agents are pure functions and need no change.

## Environment variables (`.env.example`)
* `APP_PASSWORD`: HTTP Basic auth for the whole app (user `admin`). Set it on any public deployment.
* `BRAVE_SEARCH_API_KEY`: turns on web discovery in the Lead finder (public search results only; LinkedIn pages are never scraped).
* `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` (key only if the provider needs one), optional `AI_REVIEW_MODEL`: any OpenAI-compatible endpoint, including a free local model (Ollama). Lets a language model read free-form RFQs, review translations and polish drafts. Without them everything runs on rules and templates. The model never decides prices, numbers or claims; guards in code check it on the way in and out.
* `AI_PRICE_IN_PER_M`, `AI_PRICE_OUT_PER_M`: optional price per million tokens, only to estimate cost on the Assurance page.
* `DATA_FILE`: path of the JSON data file.

## Honest limits
* Agents propose; they do not send e-mail/WhatsApp/LinkedIn messages, buy ads, or move money. You copy the approved drafts.
* Lead discovery, GLEIF checks and website scans need internet access on the server. They are unit-tested with mocked responses; they were not exercised against the live services in the build sandbox (no outbound access there).
* LinkedIn: use Sales Navigator exports or paste. Automated scraping breaks LinkedIn's terms. B2B outreach must follow local rules (opt-out line is included; EU/GDPR: keep the source and a reason for storing each contact).
* GLEIF only covers entities that have an LEI; many small importers do not. "Not found" is a prompt to check the national company registry, not a red flag.
* Document checklists, HS codes and country requirements are starting points: confirm with your buyer, forwarder and customs broker.
* Single-user, single-file store. Add a database and per-user login before multiple people use it.
