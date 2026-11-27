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

## Content studio (`/content`)
A daily content pipeline for five product lines (Coconut shisha charcoal, Sawdust charcoal, Hardwood Halaban, Tamarind and Mixed). Grades and prices never appear in content.

**The day, step by step**
1. **Idea (default 06:30).** Topic analysis picks one line and one angle (close-up, burn test, production, packing and loading, quality check, buyer question) from what the app records: what was posted and when, inquiries of the last 14 days, footage in the library, and your own buying windows. The brief says why and which footage it needs.
2. **Edit (default 07:00, once the footage is there; or press Start).** The editor cuts your own photos and clips for every platform: a hook in the first 2 seconds, shots of about 1.5 to 2.5 s, hard cuts, at most two short lines of text inside each platform's safe zone, one typeface, natural colour, loudness levelled to -14 LUFS, a 2.5 s end card. No generated footage.
3. **Review.** Editor, Asset manager, Marketing and Compliance run fixed checklists on two versions (A and B); the Supervisor picks one and asks for one revision when re-editing can fix a problem (for example replacing weaker footage). The chosen cut is then delivered for every platform and checked again.
4. **Your decision.** The final edit waits on the Content page, on Today (a `publish_content` proposal) and in Telegram: OK, change (for example "shorter", "brighter", "no music", "bigger text", "different opening", also in Indonesian), or skip.
5. **Ready to post.** After OK, at each posting time the file and one caption per language go to the Content page, the day's ZIP and Telegram. **The app posts nothing**; you post.

**Library.** Upload photos (JPG, PNG, WebP), clips (MP4, MOV, WebM) and music (MP3, M4A, WAV), up to 300 MB each, with product line, shot type and a tick that you may use them. Each file is measured: size, length, sharpness, brightness, look-alikes. Exact duplicates are refused; blurry, too small or unconfirmed files are kept but never used. The app does not recognise what is in a picture: your tags tell the editor where to use it. HEIC photos are refused (choose "Most Compatible" on the iPhone).

**Telegram.** Create a bot with @BotFather, put `TELEGRAM_BOT_TOKEN=...` in `webapp/.env` (never in git), restart, then press "Make a pairing code" on the Schedule tab and send `/pair <code>` to the bot. The app asks Telegram for messages (long polling), so it needs no public address. Only the paired chat is answered. You get the daily idea, the final preview with the team's notes and buttons, and each file with its captions at its posting time. Send a photo, clip (bots can download up to 20 MB) or music to add it to the library. Commands: `/today`, `/brief`, `/edit`, `/ok`, `/change <what>`, `/skip`, `/library`. An OK in Telegram is recorded as `owner (Telegram)` and goes through the same governance as Today.

**Tools.** ffmpeg comes with the app (`ffmpeg-static`, or set `FFMPEG_PATH`); text is drawn with resvg using the computer's fonts; pictures are cropped with sharp (content-aware crop). Media lives next to the data file in `data/media/` (or `MEDIA_DIR`), never in git. Renders take about 1 to 2 minutes per day on a laptop and use roughly 50 to 100 MB of disk per day; clear old folders in `data/media/renders/` and `data/media/packages/` when you need the space.

**Checked:** unit tests for the lines, asset checks (calibrated on photos blurred on purpose), topic analysis, edit rules, safe zones in left-to-right and right-to-left languages, feedback parsing, the review checklists, the ZIP writer, a full day rendered with ffmpeg, and the Telegram bot (pairing, approval, change request, upload) against a stand-in API. In a browser, with test footage and a local stand-in for Telegram: uploads, duplicate refusal, a phone upload through the bot, brief, edit, change request, approval from Telegram, packages at their times, the ZIP. **Not checked:** the real Telegram service, real platform uploads (there are none), and how the edits look with real footage: the test footage is synthetic patterns, so judge the editing on your own clips. No language model is used anywhere in this pipeline.

## Leads bot: buyer conversations, follow-ups and freight on Telegram
A second Telegram bot, separate from the content bot: its own token (`TELEGRAM_LEADS_BOT_TOKEN`) and its own pairing (Customers page, "Make a pairing code", then `/pair <code>` to the Leads bot). The content bot is unchanged and takes no buyer or freight commands.

**Why.** The app only knows a conversation if both sides reach it. WhatsApp (the normal app) gives other software no way to read your chats, so you forward the buyer's message and paste what you sent. From both sides the app knows whose turn it is, where the deal stands and how interested the buyer is, and Follow-ups follow the conversation instead of a fixed clock.

**Commands**
* `/lead +961 3 123 456 <message>`: the first message from a buyer. The number decides who it is: the same number is always the same code (`B-004`), however they sign. A buyer the app knew by name only (same name, no number yet) keeps their profile and gets the number; the card says so. The country comes from the number's country code.
* `/in B-004 <message>`: the buyer wrote again. A message that asks for product, quantity or a container becomes a new inquiry on the same buyer; anything else is a reply.
* `/sent B-004 <message>`: what you sent. Paste it as sent (a draft with `[BLANKS]` such as `[PRICE PER TON]` is refused until they are filled).
* `/write B-004 <what you want to say>`: your words (English or Indonesian) put into the buyer's language, with the English meaning. Needs a language model.
* `/buyer B-004`, `/waiting` (buyers waiting for your answer), `/followups`, `/stop B-004`, `/resume B-004`, `/rate` (only while Bot Operasi is not set up; then rates go there).
* Reply (Telegram "reply") to a buyer card with text: the bot asks whether it is from the buyer, what you sent, or something to put in the buyer's language.
The same can be done on each buyer's page (Customers, then the buyer): "From the buyer", "I sent this", "Suggest a reply".

**What the app reads from the buyer's words.** Rules with a stated reason, in English, Indonesian, Arabic, French, Turkish and German phrasing: asks for a proforma, invoice or bank details (+3, ready to order); confirms the order (+3); asks for a sample (+2); talks about payment (+2); asks about lead time (+2); asks for specs or documents (+1); asks for a price (+1); finds the price too high (-2, negotiating); says later or after Ramadan (-2, paused for 30 days); found another supplier or not interested (-4, lost); asks not to be contacted (follow-ups stop at once). The latest instance of each signal counts for 45 days in the intent score, next to the inquiry's own points. The keyword lists will miss some wording; every signal is shown with its reason.

**Deal stage and whose turn.** Stages: asking, quoted (a price or terms you sent), negotiating, sample, ready to order, paused, lost, won. Each change says which message caused it. A weaker signal never moves a later stage back; a buyer who writes after a pause or a "no" re-opens the conversation.

**Follow-ups, aligned.** While it is your turn there is no nudge; the buyer is listed under "Waiting for your answer" (Follow-ups page and `/waiting`). After you wrote: a nudge after 3 days once a price is on the table, 7 days while the buyer is still asking. A paused buyer is checked on when the pause ends; one win-back 30 days after a clear no; never after "stop". Buyers without a logged conversation keep the earlier rules.

**Suggested replies in the buyer's language.** With a language model connected (`AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`), each buyer card shows the language, an English translation, a suggested reply in that language, its English meaning and what only you can decide (price, discount, payment, dates, quantity, certificates), left as `[BLANKS]`. Checks in code: a message that looks like prompt injection is never shown to the model; the phone number and buyer code are never sent; a number in the draft must come from your words or the buyer's messages; a price with a currency must come from your words; claims go through the marketing claims check. A draft that fails is held back and the card says why. Without a model the card says so and shows no draft. The buyer's messages are sent to the model provider you configure, so choose one whose data terms you accept.

**Phone numbers.** Stored encrypted (AES-256-GCM, key from `CONTACT_KEY` or `data/contact.key`), matched by a keyed hash, shown masked everywhere: lists, exports, audit log, Telegram. On the Customers page you set a passkey; entering it shows the full numbers in that browser tab for 5 minutes. Five wrong passkeys lock the reveal for 15 minutes; every reveal is in the audit log (without the numbers). Anyone with both the data file and the key can read the numbers, so keep `.env`, the key file and backups private.

**`/rate`: freight rates.** Paste the forwarder's message, one lane per line (`Hamburg 40ft USD 3,450 valid until 30 Nov`). Each line is sorted into lane, container, price, validity and carrier, the same reader as the Freight rates page; the reply lists what was stored, the new estimate per lane and any line it could not read. A quote already stored today is not stored twice.

**Suppliers** are edited on the Suppliers page (each row has Save; untick Active to stop using one). "Add a supplier" takes name, region, product lines, role, capacity, lead times, packing days, reliability and payment terms.

**Checked:** unit tests for signals in six languages, stage changes, whose turn, follow-up alignment, the reply checks (invented numbers and prices held back, injection never reaches the model), and both bots against a stand-in API. In a browser with a local stand-in for Telegram and for the model: separate pairing, the content bot without buyer commands, a Lebanese buyer's first message in Arabic, `/sent`, a price objection, reply-to-card translation, `/buyer`, the buyer page and the Follow-ups page. **Not checked:** the real Telegram service, a real language model (the stand-in returns fixed text, so draft quality is untested), and real buyer conversations.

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

## Messages in any language, and vague messages
With a language model connected, the reader role reads every buyer message once: its language, an English translation, whether it asks for goods, is a reply or is unclear, buying signals (only ids from the fixed list above, marked "read by the model"), and for a vague message one or two questions in the buyer's language. Questions with numbers or promises are dropped; a message with signs of prompt injection never reaches the model. The keyword rules still run first and alone without a model.

An inquiry that names no product, or neither a quantity nor a container, is labelled **Needs clarification**: the Leads bot card and the inquiry page show the questions to ask and product buttons, and no quote can be filed until product and quantity are known.

## Thinking the conversation through before a reply
Buyer conversations go back and forth: a buyer anchors low with an unproven local price, tests how far the price goes, checks quality or reliability, stalls, or is ready to order. Before any suggested reply, the Leads bot reads the whole conversation first (`src/lib/leads/think.ts`): the buyer's stance with his own words as evidence, his moves in order, the order specs he has actually given and what is still missing, the goal of your next message, what to avoid, and at most two questions. With a model connected the thinker role does this on top of the rules' reading; without one the rules do it. The draft must follow that read, and the card shows it ("My read"). `/read B-005` shows it any time.

Order and sample stay apart: what the buyer asks for the sample ("2 kg each of Premium and Platinum") is not taken as his order specs, and when you ask for shape, size, grade or packing, it means the order unless you say "sample". A draft that asks the sample's shape or size when you meant the order is held back.

## The sales playbook (how you answer buyers)
`src/lib/leads/playbook.ts` holds the rules learned from your corrections on real conversations: style (short WhatsApp messages, one or two questions, no em dashes, no greeting in a right-away follow-up), what not to assume (shape, size, grade, packing, port), and how to handle each situation: a low-ball claim, a price objection, a delivered-price question, quality and ash questions, samples, trust questions, several products, a buyer who says he will get back, a silent buyer. The Leads bot card shows the right part for the buyer's latest message (also without a model), and the reply drafts follow it.

Draft checks: insurance, "traveler", "carrier-approved", accusing another supplier, or a price under your floor hold a draft back; too many questions, an assumed port, a proforma nobody asked for or a greeting in a right-away follow-up are shown as warnings. What you log with `/sent` gets the same check.

Your prices, floors, freight and sample fee never go in git. Copy `playbook.facts.example.json` to `data/playbook/facts.json` and fill it in; it is used only to check drafts and is never shown to the model.

## When you say no, or change a draft
Every proposal can be approved, edited and approved, or rejected with a reason (price or terms, tone or length, wrong facts, not now, other) plus a few words. The same choices are on Today and on the Bot Operasi cards.

* **One redraft.** A rejected text proposal (quote reply, purchase order, outreach, reminder, follow-up, marketing draft) goes back to the agent that wrote it, once, with your reason. The writer model rewrites it under that agent's brief; code checks it like any draft (numbers only from the old draft or your reason, verified claims, the playbook's hard rules) and it comes back as a new proposal marked as a redraft. A redraft is never redrafted again. Nothing is redrafted for "not now", for a price reason without a new figure (prices are yours), or without a model; the rejected proposal says why ("Recently rejected" on Today).
* **Edit and approve.** Your version is what gets approved; the agent's version is kept next to it.
* **What you sent vs what was suggested.** When you log a reply with `/sent` or "I sent this", it is compared with the Leads bot's last suggestion for that buyer: sent as it was, changed, or your own reply.
* **Feedback log and learned rules** (`/feedback`, `/rules` in Bot Operasi). All of the above is logged per agent. When the same reason comes twice, or you delete the same word from two drafts, or you keep cutting drafts by a third, a rule is suggested with what it came from. It does nothing until you confirm it.
* **A brief per agent** (`src/lib/agents/briefs.ts`): job, inputs, goal, what wins when goals pull apart, always, never. Every model call an agent makes starts with its own brief, the rules you confirmed for it and up to three of your recent corrections. Numbers in rules and corrections are hidden before they reach a model, so a floor or a freight figure you typed never ends up in a prompt.
* **Old proposals.** After 7 days the briefing asks you to check them; after 21 days the morning routine closes them (recorded as the system, not as your feedback) so old facts are not approved by mistake.
* Rejecting an order proposal no longer marks the buyer as lost: a no to a proposal is not the buyer walking away.

## Lead registry: one lead, one ID
Every lead, inbound (a buyer who wrote to us) or outbound (an importer the Lead finder found), gets one record and one ID (LEAD-0001) that its inquiries, proposals, orders, invoices and shipments carry. Inbound leads are named your way: country, last four digits of the number, product ("Turkey 2399 Shisha").

* **Stages:** new, engaged, specs known, quoted, negotiating, sample, order, paid, shipped, repeat; and beside the line: quiet, lost, do not contact.
* **Forward by itself, from evidence**, each move kept with its reason: the buyer answers our message (engaged), product and quantity known (specs known), you sent a price or approved a quote (quoted), the buyer pushes on price (negotiating) or asks for a sample, an order is approved, the down payment is marked paid, the shipment sails, a second order (repeat). No message either way for 21 days: quiet. A quiet or lost lead reopens when the buyer writes again.
* **Backwards only with you:** marking a lead lost is a proposal on Today; so is merging two records that look like the same company (same name and country, or an outbound company that later writes on WhatsApp). Rejecting keeps things as they are.
* **Your note** sits next to the stage as you write it ("low-balling, don't chase").
* **Outbound status follows:** a Lead finder prospect that becomes a buyer moves to replied, quote request or won by itself.
* Page: **Lead registry** (filters by stage and origin, one lead's history and linked records, changes this week, records the registry could not link for you to link). Leads bot: `/status B-005` (or `2399`, or `LEAD-0003`) and `/note B-005 <text>`. The briefing lists stage changes since yesterday, and the week's on Mondays.
* Goal: every lead has one current, correct record that every agent uses. Measured by records not linked to a lead (0), duplicates waiting for you (0) and stage changes you had to correct by hand (10% or less).

## Ad results (Meta and Google Ads exports)
On the Marketing page, import the CSV you export from Ads Manager (with the Day breakdown, and age and gender if you like) or a Google Ads report (Campaign, Day, Cost, Impr., Clicks, Conversions). Rows for the same days replace older ones, so overlapping exports are safe. The data stays in the app's private data folder.

Each campaign shows spend, conversations and cost per conversation, and, joined with the Lead registry, how many of its buyers became leads, engaged, reached specs known or a quote, and the cost per qualified lead. A lead is credited to a campaign when the buyer's country is one the campaign targets (guessed from the campaign name, editable) and the first message came while it ran; approximate, because the ad platforms do not say which buyer clicked which ad. A week-by-week table, the age and gender cells with enough spend, and a Thompson-sampling budget split follow: ranked on qualified leads once at least five exist, on conversations before that. Read-only by design: you change budgets in Ads Manager yourself. A live connection (Meta Marketing API, Google Ads API, read-only) can feed the same rows later.

## Vessel tracker and B/L check
Two parts of Workstream 4 (Logistics and documents). Their design follows the port ecosystem group project (its OceanLine AIS feed and its document and customs checks); the code here is KCMAS's own, in TypeScript.

**B/L check.** Paste the forwarder's B/L draft on the order page, or send `/bl SO-2402` in Bot Operasi and paste it after. The Documents agent reads the labelled fields by rules (no model) and checks them against the order and the booking: consignee or notify party against the buyer, port of discharge and loading, vessel, net and gross weight (2% tolerance), container type and count, HS code (4402.20 or 4402.90 by category), description, freight prepaid or collect against the Incoterm, the on-board date against the latest shipment date, and a declared value against the order's own price per kg. A field the text does not show is "not found", never guessed. Everything right: a proposal to accept it, which marks the B/L as done and keeps its number. Anything wrong or missing: a correction request to the forwarder, which you can edit, approve and send yourself. A newer draft replaces the older proposal.

**Vessel tracker.** Once the B/L is out, link the vessel: `/track SO-2402 MV Baltic Star 563012345 BL-123` (order, vessel name, MMSI or IMO, B/L number), or the form on the order page. With `AISSTREAM_API_KEY` set, the app keeps one WebSocket to aisstream.io subscribed to exactly those MMSIs (no order, buyer or B/L number is sent) and closes it when nothing is tracked. It keeps the last known position and a thinned track, places the ship on a route of a few waypoints (`src/lib/agents/ports.ts`) and gives a rough ETA from distance and recent speed, always next to the carrier's ETA. Before Sri Lanka it cannot tell Suez from the Cape, so for Mediterranean and European ports it shows both. Milestones (departed, through Suez, round the Cape, past Hormuz, near, arrived) each become one proposal: the shipment status change, if any, and a short buyer update to edit and send yourself. A sailed shipment moves the lead to "shipped" in the registry. `/vessels` shows where they are, `/untrack SO-2402` stops one. A ship with no order here (an old or expired B/L, a demo) can be watched on its own: `/track MSC AMEERA III to Jeddah`, its MMSI or IMO pasted in Bot Operasi, a pasted B/L (the vessel, a printed IMO and the port of discharge are read from it), or the form on the Orders page. You get its position and a rough ETA, but no cards or buyer updates. A name or IMO is turned into the MMSI from the ship's own voyage broadcast: a second connection listens to all ships' voyage messages (name, IMO, MMSI, sent every few minutes) for up to 30 minutes, keeps only possible matches, and closes once the ship is found. An exact name or the IMO links it; a near name ("MSC AMEERA" for "MSC AMEERA III") is only offered, never linked by guess. This works while the ship is in range of land receivers; out at sea, send the MMSI from a public vessel site. IMO numbers are checked against their check digit. Division 7 notes a missing key, a feed that stays down, and a vessel silent for 48 hours.

Limits: AIS from land receivers thins out in the open ocean, so expect gaps on the Indian Ocean leg; the app then says "last seen" and when, and never guesses. aisstream has no uptime guarantee and no replay. AIS follows ships by MMSI: if the B/L only shows the IMO number, look the MMSI up once on a public vessel site. The route table covers the ports KCMAS sells to; another port gets position and speed but no ETA. Tested with sample messages in aisstream's format and a stand-in WebSocket; the first live run is on your machine with your key.

## Agent goals
Every agent has one goal, a priority for when goals pull apart, and two or three measures the app computes from its own data (`src/lib/agents/goal-defs.ts`, `goals.ts`). For example the Quote agent: win orders at the best margin above the floor; the floor beats winning the order; measured by quoted inquiries that became orders, FOB orders under the floor (must be 0) and how often you approve its proposals. The goal is in the agent's brief, so every model call knows what it is working toward. The Agent goals and feedback page shows each agent's scorecard, `/goals` in Bot Operasi gives the short version, and an agent off its goal appears in the morning briefing. With too little data a measure says "not enough data yet" instead of a number. The Lead reader's accuracy comes from the last `npm run eval:leads` run (percentages only, in `data/eval/summary.json`). Goals guide how an agent proposes; you still decide everything.

## Bot Operasi: the third bot
Its own token (`TELEGRAM_OPS_BOT_TOKEN`) and pairing (Settings page). By itself: the briefing at 08:30, the day report at 17:30, an approval card (Approve / Edit / Reject) for every new proposal, and Division 7 alerts. Reject asks why; Edit takes your corrected text and approves it. Commands: `/today`, `/approvals`, `/orders`, `/order SO-...`, `/cash`, `/suppliers`, `/rate`, `/rates <port>`, `/track`, `/vessels`, `/untrack`, `/bl`, `/health`, `/mute <hours>`, `/model on`, `/rules`, `/goals`, `/help`. Approving there is the owner's decision, recorded as "owner (Bot Operasi)"; a large order (3 or more 40ft) asks twice. While muted, cards wait; critical alerts still come.

## Division 7: Reliability and Security
Watches the system, not the business, every 10 minutes: 7.1 health (scheduler, bot loops, failed routines), 7.2 security (prompt injection, wrong pairing codes, blocked actions, missing keys), 7.3 integrity (audit chain, broken links between records, a daily copy of the data file to `data/backups`, 7 kept), 7.4 release (the result of `npm run guard`: tests, build into `.next-guard`, dependency audit), 7.5 model and cost (failure rate, latency, spend against `AI_DAILY_BUDGET_USD`, reviewer = writer). It alerts, explains and proposes; a repair runs only with your approval. The thinker model (`AI_MODEL_THINKER`, else the default model, else rules) diagnoses each new warning and picks a repair from a fixed list: start the scheduler again, restart a bot's polling loop, run the daily routines again, cancel open pairing codes, make a backup now, run the release guard again, or pause the language model (`/model on` in Bot Operasi ends the pause). The repair is a proposal (`system_fix`) on Today and a card in Bot Operasi; about a minute after approval the next check reports whether it worked. Code, secrets, deployments, data restores and the audit log are never repaired automatically. Findings are on the Assurance page and in `/api/health` (`ok` is false on a critical finding); a critical one also becomes a proposal on Today. The GitHub workflow `.github/workflows/guard.yml` runs tests and build on every push and weekly.

## Environment variables (`.env.example`)
* `APP_PASSWORD`: HTTP Basic auth for the whole app (user `admin`). Set it on any public deployment.
* `BRAVE_SEARCH_API_KEY`: turns on web discovery in the Lead finder (public search results only; LinkedIn pages are never scraped).
* `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` (key only if the provider needs one), optional `AI_REVIEW_MODEL`: any OpenAI-compatible endpoint, including a free local model (Ollama). Lets a language model read free-form RFQs, review translations and polish drafts. Without them everything runs on rules and templates. The model never decides prices, numbers or claims; guards in code check it on the way in and out.
* `AI_PRICE_IN_PER_M`, `AI_PRICE_OUT_PER_M`: optional price per million tokens, only to estimate cost on the Assurance page.
* `AI_MODEL_READER`, `AI_MODEL_WRITER`, `AI_MODEL_REVIEWER`, `AI_MODEL_THINKER`: a model per job (empty = `AI_MODEL`). A role can use another provider with `AI_BASE_URL_<ROLE>` and `AI_API_KEY_<ROLE>`. The routing table is on the Settings page.
* `AI_DAILY_BUDGET_USD`: optional daily model budget for Division 7.
* `DATA_FILE`: path of the JSON data file.
* `TELEGRAM_BOT_TOKEN`: the content bot. `TELEGRAM_LEADS_BOT_TOKEN`: the Leads bot (buyers, follow-ups). `TELEGRAM_OPS_BOT_TOKEN`: Bot Operasi (briefing, approvals, freight, alerts). Separate bots, separate pairing. Never in git.
* `AISSTREAM_API_KEY`: live AIS positions for the Vessel tracker (free at aisstream.io). Sent only to aisstream, never logged or shown. Without it the tracker keeps vessels and last positions but gets no new ones.
* `CONTACT_KEY`: encrypts buyer WhatsApp numbers (optional; otherwise `data/contact.key` is created). Keep it with your backups.

## Honest limits
* Agents propose; they do not send e-mail/WhatsApp/LinkedIn messages, buy ads, or move money. You copy the approved drafts.
* Lead discovery, GLEIF checks and website scans need internet access on the server. They are unit-tested with mocked responses; they were not exercised against the live services in the build sandbox (no outbound access there).
* LinkedIn: use Sales Navigator exports or paste. Automated scraping breaks LinkedIn's terms. B2B outreach must follow local rules (opt-out line is included; EU/GDPR: keep the source and a reason for storing each contact).
* GLEIF only covers entities that have an LEI; many small importers do not. "Not found" is a prompt to check the national company registry, not a red flag.
* Document checklists, HS codes and country requirements are starting points: confirm with your buyer, forwarder and customs broker.
* Single-user, single-file store. Add a database and per-user login before multiple people use it.
