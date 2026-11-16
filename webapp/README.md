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
* **It is an animation of recorded data, not agents working in real time.** Scenes are built from the event log, the proposals and the audit counts. No real language model was tested behind it.
* **Read-only.** The page only reads the store. It never approves, rejects or sends anything; approve / reject stays on Today.
* What recorded events look like: `inquiry.received` makes the Intake agents turn to each other and talk; `quote.proposed` makes the Quote agent carry a document to the owner's desk; `proposal.decided` shows the decision that was made on Today; freight and supplier events show a bubble or a visit between desks. Notices from the event log appear as speech bubbles. Every pending proposal is a sheet on the owner's tray.
* Between events the agents wander on a seeded schedule (own desk, the coffee bar where they stand or sit on a stool, meeting table, a colleague, lounge) and walk around the furniture. The wander is decoration, not recorded behaviour.
* Every proposal is a document: its agent carries it to the approval desk, and it stays on the owner's tray until the decision made on Today is recorded. Nothing in the office can decide it.
* Click a person (or pick one from the list) for a compact card at the bottom left, which can be collapsed or closed, with its tier (auto / approval, from `tiers.ts`), its actions with their tiers (hard-blocked ones are marked), its proposal counts and its last recorded actions. Money amounts in log lines are masked before they reach this page.
* "Replay day (30 s)" plays the latest active day in 30 seconds, built from the proposals, the event log and the audit log. It runs in the browser; there is no video export. If everything was recorded within a few minutes, the replay covers those minutes, not a full day.
* On load the page acts out the latest 6 recorded items, then repeats them while nothing new arrives; it re-reads the store every 8 seconds. The clock shows the browser's current time, or the recorded time during a replay.
* Movement and timeline rules are pure functions in `src/lib/office/` (`layout.ts`, `path.ts`, `sim.ts`, `screen.ts`, `timeline.ts`) with tests in `office.test.ts`; `src/components/OfficeScene.tsx` only draws.
* Checked by unit tests: floor plan, path-finding, seeded wander, facing, event-to-scene mapping, travelling documents, the coffee bar (reachable, stools block no walkway), the replay schedule and the panel.
* Checked in a headless browser against a throwaway store: orbit, zoom, pan, Reset view and the camera limits; clicking a walking agent; position samples and frames of a walking agent (no jump beyond walking speed); a new proposal picked up by the 8-second re-read without a reload and carried to the tray; the freight, supplier and decision scenes; Pause, Replay and the panel controls. Not checked: how the motion feels to a person, real GPUs and browsers other than Chromium, touch input, and small screens.
* `window.__officeDebug()` in the browser console reports where people, the camera and the tray are. It is read-only and exists for automated checks.
* Known limits: the wander between events is decoration; people still overlap now and then in narrow places such as the owner's door; the event log keeps the last 500 events and the page reads the last 200 events, 300 audit entries and 200 proposals.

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
