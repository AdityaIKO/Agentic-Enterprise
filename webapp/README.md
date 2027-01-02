# Kraka Ops Copilot

A Next.js web app of **software agents that run the paperwork side of a charcoal trading and production business**
(coconut shell, hardwood, sawdust briquette). It does not do physical work: production, lab tests, packing and trucking stay
with your people. The agents read your data, compute, draft, and file *proposals*; **nothing changes until you approve** (every reply to a buyer, order, purchase order, outreach message and content pack is a proposal only you can approve). An order of at least 3 x 40ft containers (75 t) is a *large order* and needs a second confirmation.

| Agent | What it does for you |
|---|---|
| Lead finder | Imports importer/distributor lists (LinkedIn Sales Navigator exports, trade data), finds new companies by itself every day, checks the legal entity in GLEIF, scans public websites, scores and ranks leads (tier A/B/C with visible reasons), drafts a 3-message outreach sequence, and keeps who was really contacted on a page of its own |
| RFQ agent | Reads a buyer's e-mail/WhatsApp text, extracts grade, quantity, port, terms, price, deadline; checks the MOQ; prices it at your FOB list price (no freight added); drafts the reply |
| Negotiation agent | Capped concessions: holds list price first, never goes below your floor |
| Sales agent | Turns an agreed quote into an order proposal with a down-payment invoice |
| Procurement agent | Picks the supplier (primary, else backup) by lead time and monthly capacity, drafts the purchase order, tracks supplier confirmation |
| Documents agent | HS code suggestion, document checklist by destination, invoice and packing-list drafts |
| Logistics agent | Closing-date / roll-over risk per shipment, missing documents |
| Finance agent | Unpaid invoices, reminder drafts, supplier payments vs. down payments, margin per order |
| Content studio agent | Edits your own photos and clips into pictures and short videos for Instagram, Facebook, YouTube, LinkedIn, TikTok, X and WhatsApp status, with captions in 8 languages (English, Indonesian, Arabic, Turkish, German, Dutch, Korean, Japanese). Layout follows each platform's size and safe zones. Verified claims only; translations are drafts; it posts only what you approved, and only to Facebook and Instagram formats you switched on |
| Marketing agent | Suggests where to spend the weekly ad budget (Thompson sampling), which product earns most per container, and drafts content that only uses verified claims |
| Governance | Approval inbox, hash-chained audit log, daily briefing that ranks what needs attention |

## Finding your way
* **Menu** in the order of a working day (Today, Sell, Promote, Supply, Money, Team, System). A number beside a page means something there waits for you. On a phone the most used pages are at the bottom.
* **Quick search**: `⌘K` on a Mac, `Ctrl K` elsewhere. Type a buyer, an order number, a lead or a page. Phone numbers are never searched or shown.
* **Decisions** come one at a time on Today: approve, edit first, or reject with a reason.
* **Nothing important happens with one click**: marking money as received asks again, and starting over needs a typed word and saves a copy in `data/backups/` first.
* Light and dark: the button at the top right. Tables sort when you press a column name, and turn into cards on a phone.

## The first page (`/`, `src/lib/command/`)
Everything at a glance, live (the page asks `/api/command` every four seconds while it is open and in view):
* **Strip.** Free memory of this computer, whether a video is being made, how much of your plan's 5-hour and weekly limit is used and when it starts again, and whether Facebook and Instagram are posted by hand or by KCMAS. The plan's numbers come from its own app with every answer, so work you do elsewhere on the same plan counts too. What is not known is shown as not known.
* **Orchestrator.** Type a question or a task in your own language. It answers from the recorded data and can start work that commits nothing: look for buyers, draft follow-ups, make or change today's posts, run the checks, file a buyer's message, pause. It **cannot** approve, reject, send, pay or change a price (`WORK` in `chat.ts` is the whole list). The posts are the one exception: say "upload it", also "tell the creative director to upload the posts now", and it passes your OK to the content studio (`content/orders.ts`). Fixed rules read your words, not the model: a question is not an order, and a post that fails a required check waits until you have looked at it. "Do not post post 2" and "one more post today" work too. The box under the content team's office is the same conversation. Amounts of money are never sent to the model: it writes a mark, and KCMAS puts the figure in. Without a model, or at the plan's limit, fixed rules answer, and the answer says so.
* **Pause / Go on.** Stops everything that starts by itself: routines, searches, edits, posts. Messages from buyers are still recorded, and the health checks go on. What was due meanwhile runs when you press Go on.
* **Office.** The 14 agents with what each one does now: working (a model call or an edit runs), waits for you, paused or idle. Press a name for its job and its page. The drawing stops while the page is hidden.
* **Today.** One row per team: done against planned, what is in work, and what is missing. Below it are your decisions.

## The two offices (`src/components/Stage.tsx`, `rooms.ts`)
* **The whole team** is on the first page: 14 agents, what each does now, and on the wall the decisions, posts and inquiries of today. Press a name for its job, what it asks you first, and its page.
* **The content team** is on top of the Content studio: nine experts (`src/lib/content/studio.ts`), what each does now, and on the wall the posts that are out, the pictures that are still new and for how many days they last. "What the team remembers" stands below it.
* Both are drawings of what is recorded and of the work that runs at this moment; the pages ask every four or five seconds while they are in view. Nothing in them approves or sends anything. There was a second office page with the same 14 agents; it is gone, `/office` leads to the first page.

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
* "Run routines now" runs all four at once. "Compressed demo clock" runs one demo run of each within about half a minute; demo runs are marked `[Demo run]` in the notice, `(demo run)` in the audit log and `demo: true` on the event, and they do not use up the day's real run. Both buttons are on Settings.

### Asking an agent, and a sample inquiry (`src/lib/office/ask.ts`)
* Ask in the talk with the Orchestrator on the first page. An injection attempt is flagged, logged (`ai.flag`) and not passed on; a request to approve, reject or do something that is never allowed is refused and logged (`policy.violation`). When something commits the business it is a proposal that waits on Today.
* **Send a sample inquiry** (Settings, Daily routines) posts one of three built-in SAMPLE inquiries (two English, one Indonesian, no prices) to the normal intake. The text, its source (`SAMPLE`) and the audit log (`sample.inquiry`) say that it is a sample.

## Content studio (`/content`)
A daily content pipeline for five product lines (Coconut shisha charcoal, Sawdust charcoal, Hardwood Halaban, Tamarind and Mixed). Grades and prices never appear in content.

**The team** (`studio.ts`). Five experts think with the owner's plan, four work by fixed rules. Without a model the rules do all of it, with fixed sentences.

| Expert | Does | How |
|---|---|---|
| Picture expert (`sight.ts`, `scenes.ts`) | looks at every photo once and at a clip in up to ten moments; writes down what is really in it, which seconds are clear, and how good it is as a first picture | AI |
| Idea maker (`idea.ts`) | reads the last two weeks (`recall.ts`), the best ideas by the rules and what the free pictures show; chooses the idea, the opening line and the order of the answers | AI, only from the list the rules made |
| Editor (`edit.ts`) | cuts from the owner's footage; every line stands on a picture that shows it | rules |
| Copywriter (`writer.ts`) | two or three sentences of its own per post, in all languages at once | AI, checked by rules and by the Linguist |
| Linguist (`board.ts`, `agents/linguist.ts`) | reads every language, corrects it, or keeps the fixed sentences | AI and rules |
| Fact checker (`review.ts`) | no price, no unproven claim, no word a network forbids, the logo is there | rules |
| Creative director (`board.ts` `lookAtFinal`) | sees frames of the finished post with their words: does the picture show what the words say? A picture that does not is swapped, or the post is held back | AI |
| Memory (`recall.ts`, `covers.ts`) | covers, seconds of clips and headlines of the last posts | rules |
| Publisher (`day.ts`, `publish.ts`) | uploads, looks whether it is there, hands over the rest | rules |

**Pictures that fit the words** (`scenes.ts`). A photo with a watermark or another company's name on it is never chosen by the team. Each opening line and each answer has scenes that may stand under it: burning needs glowing coal, a grill or a hookah; a lab line needs a test, a document or the charcoal itself, never boxes; one container needs a container, a truck or stacked boxes. What the picture expert saw counts, not the label; a label the owner corrects afterwards counts again. An answer no picture shows is left out of the video, an opening line no free picture shows is not chosen, and an empty room is never used. Right before the edit it is checked once more (`settle`): the headline changes, or the idea does; with footage the owner chose, the words follow the footage. New files are looked at in the background, a few every minute, not while the plan runs low. The Library shows in words what was seen, "Look again" asks once more, and "What the picture expert says" lists what should be filmed.

**The day, step by step**
1. **Two ideas (default 06:30).** Two different posts a day, each cut for every channel (Schedule, "Posts a day": one or two). For each, topic analysis scores every line and angle (close-up, burn test, production, packing and loading, quality check, buyer question) from what the app records: what was posted and when, inquiries of the last 14 days, footage in the library, and your own buying windows. The idea maker then chooses among the best. The brief says why and which footage it needs. The second post is about something else than the first, is made from what the library has, and shows other photos first.
2. **Edit (default 07:00, once the footage is there; or press Start).** The editor cuts your own photos and clips for every platform: a hook in the first 2 seconds, shots of about 1.5 to 2.5 s that melt into each other, a few words inside each platform's safe zone, the bundled brand typefaces, natural colour, loudness levelled to -14 LUFS, a 2.5 s end card. No generated footage.
3. **Review.** Editor, Asset manager, Picture expert, Marketing and Compliance run fixed checklists on two versions (A and B); the Supervisor picks one and asks for one revision when re-editing can fix a problem (for example replacing weaker footage). The chosen cut is then delivered for every platform and checked again.
4. **Your decision, or the autopilot.** With the autopilot on (Content, first card) nothing waits: see below. Without it, the final edit waits on the Content page, on Today (a `publish_content` proposal) and in Telegram: OK, change (for example "shorter", "brighter", "bigger text", "different opening", also in Indonesian), or skip.
5. **Ready to post.** After OK, at each posting time the file and its caption go to the Content page, the day's ZIP and Telegram, and you post. For Facebook, Instagram, YouTube and LinkedIn you can instead tick "posts by itself" on the Schedule tab: then KCMAS posts it at that time (see below). Nothing is posted without your OK, given one by one or once for all with the autopilot.

**How the edits look.** The photo is the hero. No drawn coals, no effects, no added sparks or glow, no generated pictures.
- **Words.** The headline is a question a buyer asks ("How long does it burn?") or a plain fact, and the answer comes from the product's specification. The picture follows the words: a burning question gets glowing coal, a container question gets a container.
- **Layouts.** The picture fills the frame and melts into a dark ground where the words stand; no hard box. *Full photo*: words at the foot. *Words on top*: the photo comes out of the ground below them, for wide or smaller photos. *Spec sheet*: a light page with a small table, for LinkedIn. The headline has two colours, facts stand in outlined tags. The same day looks different on each platform (`src/lib/content/soft.ts`). The older look with a plain box is still there: Content, Schedule, "Look of pictures and videos", or say "black box" / "no black box" when you ask for a change (`src/lib/content/overlay.ts`).
- **Video.** One video is put together from several clips and photos of the library: your picks first and in your order, else clips and photos that fit the words, each part used once. Every picture moves slowly and melts into the next. The question stands on the first shot from the first frame, the answers come in one after another at the same place, clean shots in between, and the brand with the website at the end.
- **Colour.** Nothing is recoloured. The one repair: phones turn glowing coal pink, and that is put back to orange-red (`src/lib/content/grade.ts`).
- **Framing.** Footage of another shape (a landscape clip in a vertical Reel) covers the upper part and melts into the dark ground instead of being a thin crop blown up. Say "bigger video" to fill the screen, "whole frame" to go back. 1080 px on the short side looks best; nothing is enlarged more than 1.7 times.
- **Typefaces.** Anton, Archivo and Cairo are in `brand/fonts/` with their licences, so every computer draws the same picture.
- **Logo.** `public/brand/logomark.png`; send a PNG with the caption "logo" to the content bot to use another.

**Platforms and sizes.** Instagram feed, Facebook feed and LinkedIn 1080x1350; Reels, Stories, TikTok, YouTube Shorts and WhatsApp status 1080x1920; YouTube video 1920x1080; X 1600x900. Words stay out of the places each app covers with its own buttons and names (`PLATFORMS` in `src/lib/agents/content.ts`).

**Quality gate.** An edit is held back or made again when words are hard to read against the picture, too small, outside the safe zone or cut off, or when a caption uses worn-out marketing phrases. A photo that is enlarged too much is flagged. The visual check then looks at real frames of the finished cut.

**Posting to Facebook and Instagram** (`src/lib/content/publish.ts`, `src/lib/meta/graph.ts`). Needs `META_TOKEN` (the KCMAS system user's token with the Page and Instagram permissions), `META_APP_SECRET`, `META_PAGE_ID` and `PUBLIC_BASE_URL` (for example `https://ops.krakacoal.com`) in `webapp/.env`. `npm run meta:setup` fills these in: paste the token and the app secret (they stay hidden), and it finds the Page and its Instagram account, checks the permissions and the end date of the token, and says in plain words what is missing. It posts nothing. Permissions to tick on the token: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `ads_read`, and `instagram_manage_insights` for the numbers. Every call is signed with the app secret. Instagram and Facebook fetch the file from a link at `/api/share` that names one render, is signed and expires after an hour; it is the only thing reachable there without the app password. Feed posts, Reels and Stories on Instagram, feed posts and Stories (picture or video) on the Page. If Meta refuses, you get Meta's reason in Telegram and the ready-to-post file, so nothing is lost; Division 7 also reports it.

**No picture twice.** What people see first (the photo of a post, the first shot of a video) rests seven days before it may open another post on the same social media (`covers.ts`; Schedule: 7, 14, 30 days or never). Pictures that never opened a post there come first, then the one that was there longest ago. Two files that look the same count as one. Seconds of a clip that were on screen in the last seven days are not cut in again while there are others, and the headline of the last three weeks is not used again while another one fits. A finished post whose picture was used meanwhile is made again once, except for what is out. When no picture is free, the post is held back with the reason, and the Today tab says for how many days the pictures last.

**No connection, and is it really there?** When a network blocks Facebook, that does not count as a try: KCMAS goes on every ten minutes until the day is over, then the post goes to the owner. Five minutes after Meta said yes, KCMAS looks on the account. Two times no, and the card says so and offers to send it again. A story is not in the profile grid.

**How the file gets there.** Videos and Facebook pictures are sent to Meta straight from this computer; only when Meta refuses that does it fetch them from a signed link on `PUBLIC_BASE_URL`. Instagram takes pictures only from a link: ours first, and when it cannot open ours, a link to an unpublished copy on the Page, which is removed again. When no way works, nothing is published: KCMAS tries again by itself and says what our link answered (for example 530: the tunnel was not connected). A post that was given up has **Let KCMAS try again**, unless it is not known whether it is online.

**Autopilot: posting without being asked** (`day.ts`, `review.ts` `holds`). One switch, off until you press it; pressing it is recorded in the audit trail as your standing OK. From then on every post that passes all required checks is approved and goes out at its times.
- A post that fails a required check is held back alone, with the reason and a button "Post it anyway"; the other channels go out. When the problem touches everything (a price in the words, an unverified claim), the whole post waits for you.
- The AI reviewer marks what would embarrass the company (cut-off words, a photo that contradicts the headline, another company's name) as a stop; matters of taste are notes only.
- Two posts in one place are at least 90 minutes apart; when one is late, 45. An upload that fails before anything can have been published is tried three times, 10 and 20 minutes apart; one that may have arrived is never sent again. After that you get the finished file with the reason.
- **Lid closed or Mac off:** the work pauses. On waking, everything that is late goes out by itself, one after the other, and an edit that broke off starts again (`late.ts`). That counts for today and the day after, and for three days after an OK you gave yourself; what is older stays and can be let go by hand. An open Mac stays awake while posts wait, also on battery.
- **A late OK** is enough: both posts go out the same evening, and the page says at what time. Finished posts of yesterday without an OK are on top of the Content page until you decide. When a post is made again only because its opening picture was used before, your OK counts on.
- Pause on the first page stops everything. "Stop this post" and "Make it again with another photo" work until it has gone out.
- KCMAS says when fewer than 6 photos and clips are fresh (not posted for two weeks). About ten new files a week keep two posts a day from repeating.

| Channel | Uploads by itself | Needs |
|---|---|---|
| Instagram feed, reel, story; Facebook feed, reel, story | yes | `npm run meta:setup` |
| YouTube Short, YouTube video | yes, public (Google lifted the lock on small own apps on 2 November 2026) | `npm run youtube:setup` |
| LinkedIn, your profile | yes; the permission ends every 60 days, KCMAS reminds you | `npm run linkedin:setup` |
| LinkedIn, company page | yes, after LinkedIn has approved your app for the "Community Management API" | the same command, with the page number |
| TikTok, WhatsApp status, X | no: finished file and caption under "For you to post" | TikTok hides uploads of an own app until it passes their audit; WhatsApp has no way to post a status; X charges per post |

**Captions** (`copy.ts` `fullCaption`, `phrases.ts`). Every post goes out with one caption: English, Arabic, Turkish and German one under the other (Schedule: choose others), each with the opening line of the picture, a few sentences, the numbers and terms, what to send for a quotation, and its own hashtags. The numbers and terms are fixed sentences; the copywriter writes only what stands between them. Each place gets what it takes: Instagram 2,200 characters and 5 hashtags, LinkedIn 3,000, TikTok 4,000, YouTube a title and a text of up to 55 hashtags (over 60 it ignores them all). Where it is too long, the text gets shorter step by step, never a language less while there is another way. TikTok does not allow marketing for shisha, so the word stays out of its captions and off its pictures; the page also names the five hashtags to type by hand there, because only typed ones become links. **Edit** under a caption saves your own text for that place; it is what goes out. From the moment a cut is ready, its caption follows the headline that stands on the picture, whatever changes until it goes out.

**One more post today** (`plan.ts` `extraTimes`). The button next to Post 1 and Post 2 makes a post on top of the plan, at most five a day: its own idea and photos, the first free time from half an hour from now, at least 90 minutes away from the other posts in the same place. "I posted it" stands under every file the owner posts himself, on Today and on For you to post.

**For you to post** (Content, second tab; `byhand.ts`). Everything KCMAS does not upload is here as soon as the edit is approved, both posts of the day and what is left from yesterday: the finished file, its caption in all languages (or one alone), the best time, a link to the network and a tick "I posted it". On a phone **Share** hands the file to LinkedIn, TikTok or WhatsApp and copies the caption. **Download all** gives one ZIP with a folder per post. An upload that failed appears here too, with the reason. LinkedIn asks for an e-mail address at your own domain before it approves a company page app; without one, LinkedIn stays on this page. The box on top (`autohelp.ts`) says, per network, why a post still comes to you: not connected (with the commands), saved but KCMAS not started again, connected but not switched on (one click on **Switch it on**), or always by hand. The same reason stands under each file on Today. On one Instagram or Facebook account two posts go out at least 15 minutes apart. When Instagram answers with an error while publishing, KCMAS looks for the post there 15 minutes later: found, it is done; not there, it is sent again the same day; no answer three times, the owner is asked to look (`lookFor`, `lookOne`). `npm run meta:setup` and `npm run youtube:setup` end with one question (post there by itself?), then switch it on and start KCMAS again where that is needed.

**Connecting YouTube.** In console.cloud.google.com, signed in with the account that owns the channel: make a project, turn on "YouTube Data API v3", open Google Auth Platform, press Get started and choose the audience **Personal** (only your own account, no review, no warning screen, no 7-day limit; it cannot be changed later). If Personal is not offered, choose External and press Audience, Publish app. Then Clients, Create client, "Desktop app"; Google shows the client secret only once. Run `npm run youtube:setup` and paste both. Google allows 100 uploads a day.

The Facebook reel and stories use the same file as Instagram. The keys for YouTube and LinkedIn are kept in `data/social.json`, readable for this user only.

**Tidying up** (`tidy.ts`). Cuts nobody chose go after 3 days, the ready-to-post copies after 30, finished files after 90. The library is never touched.

**Choosing the footage yourself.** Without a choice the editor picks from the library. To choose:
- *Telegram, new clips:* after each file you send, the bot asks "Use them for today's edit?": **Only these** (the files sent to the bot today, nothing else), **These + library** (yours first, the library fills gaps) or **Just add to library**.
- *Telegram, library:* `/footage` shows numbered thumbnails of usable footage for today's idea (`/footage all`, `/footage coconut`, `/footage packing`, `/footage next`, `/footage music`). Reply with numbers in order, e.g. `12 7 3 first 7`; add `+ library` to fill gaps. `/footage clear` hands the choice back to the editor.
- *Content page:* tick files on the Library tab (the first ticked opens the video), then **Edit with only these** or **Edit with these + library**.
Every file has a fixed number (#1 is the oldest upload; deleting does not renumber). **Delete** (the bin on a card, in the player, or for all ticked files at once) takes a file out of the library; it stays in the bin for 30 days and can be put back, then it is erased. Files that may be in an edit that is running cannot be deleted; posts that are already made keep their picture. The editor uses the picks in your order and still decides cut lengths, text scenes and music (a picked track is the music; "only these" without a track keeps the clips' own sound). Before editing you see how long each video can be; with too little footage it says so instead of filling silently. Footage of another product line switches the day's idea to that line. The board may flag a pick (blurry, quality note) but never swaps it: the preview names it and you decide. Change requests can name numbers: "tanpa klip 4", "pakai klip 2 untuk pembuka", "only clip 1 and 3". Choosing other footage while a version waits for your OK withdraws that version. Every choice is in the audit log (`content.footage`).

**Finishing in CapCut (optional).** While the final edit waits for your OK, press **CapCut pack** (Telegram, or on the Content page next to each video). The ZIP holds the cut as parts: `shots/01_hook_n12.mp4 …` (clean, no text or logo, at the platform's size, `n12` = library #12), `endcard.png`, `music.*`, `captions_<lang>.srt` (the on-screen text, timed to the shots), `logo.png`, `reference.mp4` (the agents' cut), the post captions, a README with the safe zones and steps, and `computer_use_prompt.txt` to paste into a computer-use assistant on your Mac if you want it to do the CapCut work. Send the export back to the bot as a File with the caption `final` (`final tiktok` for another platform), or use **Replace with polished file** on the Content page. Telegram lets bots download 20 MB at most; a 1080p Reel from CapCut is often bigger, so lower the export bit rate or use the Content page (300 MB). The agents check length, shape, resolution, loudness and black frames; a file that fails is not used and you get the reasons. A file that passes replaces the agents' cut for that platform (the original is kept), the proposal says so, the audit log records it (`content.polished`), and it is what is packaged or posted after your OK. Text, stickers and effects added in CapCut are **not** reviewed by the agents. A polished file is accepted only before the OK; a change request makes a new cut without it.

**Sound.** Videos are silent: the sound of a clip is never used, and no music is added. A clip loses its own sound when it enters the library; the picture is copied bit for bit, never encoded again (`hush.ts`). Clips that were there before are done once, and finished videos that have not gone out are made silent before anything is sent. Only a track you tick for a post (Library, Use it today) or your own CapCut export has sound. Posts that went out with sound earlier are listed on the Today tab.

**Library.** Upload photos (JPG, PNG, WebP), clips (MP4, MOV, WebM) and music (MP3, M4A, WAV), up to 300 MB each, with product line, shot type and a tick that you may use them. Each file is measured: size, length, sharpness, brightness, look-alikes. Exact duplicates are refused; blurry, too small or unconfirmed files are kept but never used. The picture expert then looks at what is in it (see above). HEIC photos are refused (choose "Most Compatible" on the iPhone).

**Telegram (optional).** Everything is on the Content page, also on a phone; the bot is for a server without a screen, or when you want messages. Create a bot with @BotFather, put `TELEGRAM_CONTENT_BOT_TOKEN=...` (the older name `TELEGRAM_BOT_TOKEN` also works) in `webapp/.env` (never in git), restart, then press "Make a pairing code" on the Schedule tab and send `/pair <code>` to the bot. The app asks Telegram for messages (long polling), so it needs no public address. Only the paired chat is answered. You get the daily idea, the final preview with the team's notes and buttons, and each file with its captions at its posting time. Send a photo, clip (bots can download up to 20 MB) or music to add it to the library. Commands: `/today`, `/brief`, `/edit`, `/ok`, `/change <what>`, `/skip`, `/library`, `/footage` (choose footage, see above), `/capcut` (the CapCut pack). An OK in Telegram is recorded as `owner (Telegram)` and goes through the same governance as Today.

**Tools.** ffmpeg comes with the app (`ffmpeg-static`, or set `FFMPEG_PATH`); text is drawn with resvg using the bundled typefaces; pictures are cropped with sharp (content-aware crop). Media lives next to the data file in `data/media/` (or `MEDIA_DIR`), never in git. Renders take about 1 to 2 minutes per day on a laptop and use roughly 50 to 100 MB of disk per day; old ones are removed by themselves (see Tidying up). The package brings a different ffmpeg per computer: 6.0 on an Apple-chip Mac, 6.1.1 on an Intel Mac, 7.0.2 on Linux. The older ones need the sound layout written out at every step, or every video with music or silent parts fails (`SOUND` in `render.ts`); `render.test.ts` makes real files, and GitHub runs it on a Mac too (job `mac`).

**A file that could not be made** shows the reason the video program gave. **Make them again** renders only the failed files, with the same plan; after a start KCMAS does this once by itself for today's posts.

**Checked:** unit tests for the lines, asset checks (calibrated on photos blurred on purpose), topic analysis, edit rules, safe zones in left-to-right and right-to-left languages, feedback parsing, the review checklists, the ZIP writer, a full day rendered with ffmpeg, and the Telegram bot (pairing, approval, change request, upload) against a stand-in API. In a browser, with test footage and a local stand-in for Telegram: uploads, duplicate refusal, a phone upload through the bot, brief, edit, change request, approval from Telegram, packages at their times, the ZIP. Choosing footage and the CapCut step: unit tests for the number parsing, the editor with picks (only, plus, opening, music, the board never swapping a pick), too-little-footage reports, the pack's timeline and subtitles, the polished-file checks, the bot flows against a stand-in API, and a full ffmpeg run (picks, pack contents, a refused and an accepted polished file, the package after the OK containing the polished file). Run live against a local stand-in for Telegram: phone uploads with "Only these", `/footage` with thumbnails, picks by number, a music pick, the edit, a change request naming clips, the CapCut pack, a too-short and an over-20 MB export, a polished file through the Content page and through Telegram, the OK. **Not checked:** CapCut itself (the pack was not opened in CapCut; caption import from .srt is CapCut's feature), the real Telegram service, real platform uploads (there are none), and how the edits look with real footage: the test footage is synthetic patterns, so judge the editing on your own clips. No language model is used anywhere in this pipeline.

## krakacoal.com: website leads and blog articles (`src/lib/site/`)
KCMAS logs in to the website's admin as its own **Editor** account (create it on the site's Admin Users page). Set `SITE_URL`, `SITE_FIREBASE_API_KEY` (the site's public `NEXT_PUBLIC_FIREBASE_API_KEY`), `SITE_EMAIL` and `SITE_PASSWORD` in `webapp/.env`.
- **Leads.** Every 30 minutes the quotation form and chat widget leads are filed into the lead registry through the same door as WhatsApp messages, once each, so a buyer who fills the form and later writes on WhatsApp is one lead. A lead with no phone number is counted, not filed. Email addresses are not copied.
- **Blog.** Once a week (Tuesday 09:00) the writer model drafts one English article on a topic buyers asked about or one the site does not cover yet, from the catalogue facts only. Drafts that mention a price or trade terms, use links or images in the text, or are too short are dropped. The draft comes to you as a proposal with the full text; approving posts it with a cover from your library and runs the site's own Translate & Publish for every language. Without a model there is no article.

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

**Suppliers** (`lib/suppliers.ts`): press Edit and change anything: name, place, contact, what they make, tons, days, payment terms, notes, and which grades you buy from them as first choice or backup. A purchase order goes to the first choice of the grade; the backup steps in when the time or the tons do not fit. Untick "In use" to stop buying there; "Remove" only works for a supplier without orders. Suppliers and prices that still hold the numbers KCMAS came with are marked as examples.

**Checked:** unit tests for signals in six languages, stage changes, whose turn, follow-up alignment, the reply checks (invented numbers and prices held back, injection never reaches the model), and both bots against a stand-in API. In a browser with a local stand-in for Telegram and for the model: separate pairing, the content bot without buyer commands, a Lebanese buyer's first message in Arabic, `/sent`, a price objection, reply-to-card translation, `/buyer`, the buyer page and the Follow-ups page. **Not checked:** the real Telegram service, a real language model (the stand-in returns fixed text, so draft quality is untested), and real buyer conversations.

## Your business model in the app
One or two suppliers per product, each able to fill a container. You buy at the supplier price and sell at your list price (USD/MT, **FOB Central Java, freight not included**); your income is the difference, so the markup differs per grade (roughly 6-10% on coconut and sawdust, higher on hardwood with the current sheets). Negotiation is capped: the floor is the higher of "supplier price + minimum markup" and "list price less the maximum discount" (defaults 5% and 1.5%: assumptions, change them in Settings). Prices come from your price sheets; hardwood supplier quotes are IDR at 17,500 per USD and are assumed per MT.

## Run locally
```
cd webapp
npm install
npm run dev          # http://localhost:3000   (or: npm run build && npm start)
npm run autostart    # on a Mac: runs by itself from now on, see below
npm test             # agent unit tests (network calls are mocked)
```
`npm run doctor` checks this machine: the model, the prices, the bots, the login, the backup, and says what to fix. `npm run doctor -- clear-demo` removes the example orders and leads.

Data lives in `data/store.json` (created from demo seed data on first run). If that file is ever damaged it is set aside as `store.unreadable-<time>.json` and the newest good backup takes its place. Edit products, suppliers and settings in the app, or reset from the Today page.

**No made-up business.** A new installation starts with products and suppliers to correct, and no orders, invoices or leads. Data from before that is cleaned once, at the first start after the update: the shipped example orders, invoices, shipment, leads and channel numbers go, with everything that hangs from them; a copy of the data as it was is kept in `data/backups`. Your own records are not touched (`lib/demo.ts`). For trying things out: `DEMO_DATA=1`, or Settings, Start over, with examples.

## Lead finder: who is contacted (`src/lib/sales/stand.ts`, `contact.ts`)
* **Contacted means that a letter is out.** By itself, when KCMAS has sent it or finds the owner's own mail to them under Sent; or when the owner presses **I sent it** (or chooses "contacted" in the list) after sending it himself. A yes alone is not a contact: until then the company stays on the Lead finder page, and no second letter is prepared.
* **Where a company stands** is a list the owner can change on every page: not contacted, letter needs your OK, you send the letter, KCMAS sends it, contacted, answered, asked for a price, won, lost, set aside. The first four follow from the letters. "Not contacted" takes a wrong click back, except when KCMAS sent the letter.
* **Contacted companies** (`/leads/contacted`): first and last letter with date, who sent it and its text, the answer, what comes next, and when the company was found. The page of one company shows the whole story from the search that found it. The tiles on the Lead finder open the lists: found this week, top leads, good leads, contacted.
* **Second and third letter** are written 4 and 10 days after the first one went out, and wait for the owner's yes.
* **No address?** The contact page and the imprint are read once by itself; "Look on their website" does it again; an address typed in by hand counts as checked. With an address KCMAS can send the approved letter itself where the country allows it.
* **What a letter offers** (`offer.ts`). A company that lives from shisha reads about shisha charcoal first, the rest in one sentence. Every other charcoal company gets all four products by name, what fits it best first; the reviewer may not take one out, and a letter that leaves one out is not used. After a change of these rules, letters that still wait are written again, also approved ones the owner has not sent: the card then says "New text".
* Once after the update: companies called "contacted" although their letter had not gone out are put back (`rightStands`).

## Letters KCMAS sends itself (`src/lib/mail/`)
```
npm run mail:setup             # an address at your own domain, its password, a test letter to yourself
```
* **Your yes to each letter stays.** With a mailbox the button under a letter is **Approve and send**. The letter leaves in office hours there, at the earliest ten minutes later, and can be stopped on the Lead finder page until then. At most ten letters in 24 hours, twelve minutes apart.
* **Never from a free address** (Gmail, Outlook and so on): they forbid business letters to people who did not ask, and can close the account.
* **Refused by the server, whatever the page shows:** an address or company that said no, somebody who answered already, a letter about the wrong charcoal, with a blank or an unproven claim, a second letter to one company within three days. Countries that ask for consent need your tick that they agreed; an address not seen on their own website needs your tick that you checked it; the United States need your full postal address in the letter.
* **Never twice.** A letter is marked on the disk before the line opens. If the connection breaks while sending, or KCMAS is stopped, it is shown as "not sure it went out" and never sent again by itself.
* **Answers.** Every ten minutes, and right before a letter leaves, KCMAS reads the heads of new mails in Inbox and Spam and opens only those that belong to a letter of ours; nothing is marked, moved or deleted. An answer found in Spam says so. A newsletter without a reference to our letter is not an answer. An answer stops all further letters, a "no" in many languages puts the company on a list for ever, a returned letter takes the address off. If the mailbox does not answer, second and third letters wait. Answers to letters the owner sent himself are seen as well, when they come to this mailbox from that address or from their own website's domain.
* **What the owner sends himself.** The folder Sent is read as well (heads only, never the text). A mail to a company on the list, by its address or its own website's domain, makes it contacted on that day; a letter that waited for the owner's hand counts as sent, one that KCMAS had planned stops, and after a later mail of his the next letter moves four days back. KCMAS knows its own copies by their number. Mails from other mailboxes and contact forms are not seen: there **I sent it** stays.
* **The company writes, no person.** Letters say "we" and end with PT Kraka Coal Indonesia and krakacoal.com; a postal address is added only when one was given in `mail:setup`. A draft with a person's name is written again.
* **Certificates.** Some mail servers forget the certificate between theirs and a trusted root. `chain.ts` fetches it from the address in the certificate, like a mail app does, and then checks the connection in full. The check is never switched off.
* Plain text only: no pictures, no tracking. A copy is put under Sent. The password lies in `webapp/.env` on this computer only. Pause stops the letters too.

## Starting by itself on a Mac (`scripts/autostart.mjs`)
```
npm run autostart              # turn it on; asks whether the page should also open when you log in
npm run autostart -- status    # is it running, does the web address work
npm run autostart -- restart   # after a change in webapp/.env
npm run update                 # newest version: fetch, build, switch over
npm run autostart -- off       # turn it off
```
* macOS starts KCMAS when you log in, without a Terminal window, and starts it again within seconds after a crash. It runs the built version, which needs far less memory than `npm run dev`.
* **Updates are safe.** The new version is built in a second folder while the old one runs. When the build fails nothing changes; when the new version does not start, the old one comes back by itself.
* On the charger the Mac stays awake while KCMAS runs, so posts go out on time (`KCMAS_AWAKE=off` turns that off). On battery it stays awake only while posts wait or an edit runs (`awake.ts`). With the lid closed it sleeps and catches up when it wakes.
* The web address needs the Cloudflare tunnel, which has its own automatic start; the command checks both.
* When the web address does not work, `status` says why: no internet, a network that blocks the tunnel (port 7844) or Facebook, or a tunnel program that is not running. On slow networks every address gets five seconds (`lib/reach.ts`); Node alone gives up after a quarter of a second.
* The folder may not be in Desktop, Documents or Downloads: macOS does not let programs that start by themselves read those. The log is `~/Library/Logs/KCMAS.log`.
* While it is on, `npm run dev` stops with a hint, because two copies would answer the same bots and write the same data.

## Signing in (`/login`, `src/lib/auth/`)
KCMAS has its own login page, with "Forgot password?" and "Sign out". It takes the **admin accounts of the website**, so there is one e-mail and password for both.

```
npm run login:setup          # connects krakacoal.com; another site: npm run login:setup -- https://example.com
npm run doctor               # the Login part checks the key and the website
```
The command reads the public key from the website's own admin page, checks it, writes `SITE_URL` and `SITE_FIREBASE_API_KEY` into `webapp/.env`, and makes an `APP_PASSWORD` when there is none. Restart KCMAS after it.

* **Who gets in.** Only people with the role **Admin** on the website. An Editor does not: KCMAS holds prices, buyers and money. Add or remove people on the website's Admin Users page.
* **Forgot password** sends the website's reset e-mail. The new password works in both places. The page never says whether an address has an account.
* **The emergency password** is `APP_PASSWORD`. It opens KCMAS for 12 hours when the website or Google cannot be reached. Without the website connection it is the only password. Changing it signs everybody out.
* **How long.** A session lasts an hour and is renewed while you use it; each renewal asks the website again. So a person taken off the website, or a changed password, is out within about an hour. When the website is down, a session goes on for at most a day. "Keep me signed in" lasts 30 days, without it until the browser closes (at most 12 hours).
* **Without a login** (no `APP_PASSWORD`), KCMAS answers only on the computer it runs on. On a web address or another device it stays closed and shows how to switch the login on.
* **Protection.** Passwords go to Google's sign-in service, as on the website, and are never stored or logged. The cookies are signed or encrypted and scripts cannot read them. Wrong tries are limited per visitor and per account, noted in the audit log with a masked address, and reported by Division 7. Changes are accepted only from KCMAS's own pages. An approval in the app is logged with the person's e-mail.
* Open without a login: `/api/health` (no business figures), the WhatsApp webhook (Meta's signature is checked) and `/api/share` (signed links that expire).

## Your plan as the model (no API key, no extra bill)
KCMAS can use the subscription you already pay for. It calls the plan's own command-line app on this machine; calls count toward your plan's normal usage limits.
1. Install the app once: `curl -fsSL https://claude.ai/install.sh | bash` (Mac, Linux), then open a new terminal, type `claude` and sign in with your plan.
2. Put `AI_PROVIDER=plan` in `webapp/.env` and restart KCMAS.
3. `npm run doctor` makes two small test calls and shows which models answer.

What KCMAS does with it, and what it does not:
* Each job runs on a fitting model: a fast one reads messages, a middle one writes and researches, the strongest one handles negotiations (next section). Change one with `AI_PLAN_MODEL_READER`, `_WRITER`, `_REVIEWER`, `_THINKER`, `_RESEARCHER`, `_VISION`.
* Daily caps protect your limit for your own work: 200 calls and 6 web searches (`AI_PLAN_DAILY_CALLS`, `AI_PLAN_DAILY_SEARCHES`). The last 10% of the 5-hour limit is kept for you (`AI_PLAN_KEEP_PCT`): the agents stop there, and what you type to the Orchestrator still gets an answer. When the plan's limit is reached, KCMAS pauses the model until the reset and works on its rules meanwhile.
* The calls run in an empty folder without tools (only the buyer research may search the web), and see none of KCMAS's keys or tokens. API keys on the machine are left out of the call, so nothing is billed to them.
* It is meant for your own use of your own plan. If other people or customers use KCMAS, connect an API endpoint instead (`AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`); with both set, that endpoint is the backup while the plan is paused.

### Models by difficulty (`src/lib/ai/route.ts`)
A task gets a level from its own signs, not one fixed model:

| Level | Model | Work |
|---|---|---|
| easy | the small one | reading inquiries, forwarder messages and leads; questions to the Orchestrator that only need a look at the data |
| normal | the middle one | first letters, replies, messages about orders, checking translations, advice from the Orchestrator |
| hard | the strongest one | price fights, doubts about you, long talks, system problems |

* **Wrong answers go up, not around.** An answer that fails its check is asked again one level higher. A reply that breaks one of your rules (a price nobody gave, a claim that is not verified) gets one more try from the stronger model before it is held back.
* **Saving mode.** When 60% of the 5-hour limit is used and it does not start again soon, or the week is used faster than it passes, hard work goes to the middle model until there is room again. The first page says so. What you type yourself is not touched. `AI_PLAN_SAVING=off` switches it off.
* **No call at all** where none is needed: a first plain message is read by the rules, a caption that was checked once keeps its verdict (`data/ai-memory.json`), a company that would never buy a container is dropped before a letter is reviewed, and the nightly search waits while enough good companies still have no first letter.
* **No storing of prompts.** The plan's app stores each prompt for an hour, which counts double. KCMAS asks once, so it switches that off (five minutes during a web search, where the app does read its own text again).

What it saves, measured on 27 December 2026 with invented data; old and new answers were judged side by side by a strong model that did not know which was which:

| Work | Less use | Judged better: new / old / equal |
|---|---|---|
| Reply to a buyer (thinking and writing, 8 talks) | 43% | 4 / 1 / 3 |
| First letter to a company (8) | 42% | 1 / 2 / 5 |
| Your question to the Orchestrator (10) | 61% | 0 / 2 / 8 |
| Checking translated captions | 54% | both found all 6 planted mistakes; false alarms 0 instead of 3 |
| Search for buyers | about 20% | same model and same prompt, only the storing of prompts changed |

Price fights alone cost about as much as before: there the strongest model still works. The samples are small, so read the numbers as a direction. A full normal day with two searches comes out about a third lower, and a night without a search saves the most.

The Evaluation page shows where the use goes (last seven days). `npm run cost` measures every kind of task with invented data (add `web` for a buyer search), `npm run bench` how well messages are read: run both before and after a change of model or prompt.

## Finding buyers by itself (`src/lib/sales/`)
Every day at 04:30 (Leads page: time, number of searches and messages, on/off; or `/find`, `/find Turkey` in Bot Operasi):
1. **Where**: the next market and product, by demand, your margin, what earlier runs there led to and where inquiries already come from. Each market and product rests ten days after a run.
2. **Search**: the buyer researcher searches the web, mostly in the market's own language with the words the trade uses there, and returns companies with the page that shows what they do.
3. **Refuse**: producers, Indonesian sellers, shops, marketplaces, the wrong country, companies without a source and those you already have. Every refusal is listed with its reason.
4. **Check**: the company's own pages are opened (robots.txt respected) to confirm the claim and to find a published e-mail address; the legal entity is looked up in GLEIF.
5. **Write**: for the best ones a first message in their language, from one fact about them and your catalogue. Which charcoal it offers follows what the company sells (shisha, grill, both), not the country; the rest of the range is named in one sentence, and the card says why (`sales/offer.ts`). A letter about another charcoal than the company sells cannot be approved.
 A second reading, as the buyer would do it, sends it back once or says that the company is not worth writing to. Code refuses prices, invented numbers, unverified claims and any wording that makes you the producer, and adds the sentence that lets them say no.
6. **You decide**: each message is a proposal with its English meaning, the source, and a note on the e-mail rules of that country. After approval one button opens it in Gmail, filled in. The second and third message come by themselves on day 4 and day 10.

The search is the most expensive work of the day. On a night when enough good companies are left for that night's letters, KCMAS writes to those and does not search; with eight letters waiting for you it does neither. The button on the Leads page always searches.

The notes on e-mail rules are general information, not legal advice.

## Market watch (`/market`, `src/lib/market/`)
Dated facts from outside that change what is wise to quote or ship now: sea routes, cargo rules, seasons, duties. Each note has a source, the day it was checked and a last day; after that day it has no effect until it is checked again.
* **Warns you** on the inquiry and order page, in quotes and reply drafts, and in the daily briefing, but only while an open inquiry or order is touched. The buyer never sees it.
* **Steers the search.** A market that cannot be reached now is searched much less often. A market you name yourself is always searched.
* **Checks itself.** Notes on sea routes count for two weeks. Then KCMAS looks them up with one web search at night (needs your plan, at most once in six days, not in saving mode). What still holds is extended; news waits for your decision, with its source.
* **Papers and time.** Since 2026 all charcoal ships as dangerous goods (UN 1361, class 4.2): the order's checklist, the purchase order and the lead time know that. Under Suppliers, say whether a supplier's days already hold the 14 days of rest.

The notes that come with KCMAS are in `watch.ts`. They are public facts, not legal advice, and hold no freight prices.

## What earns the most now, and the autopilot
**Today** and `/money` list every open deal by expected profit: tonnes x your margin per tonne x the chance of an order. The chances start from a table per stage (`src/lib/sales/money.ts`) and move to your own results. Each line shows how it was worked out.

The **autopilot** prepares the next step as soon as the records allow it, always as a proposal: a quote for a complete inquiry with a known grade and your real price (a conversation you are having yourself gets two hours first), the order when the buyer says yes (at the price you approved), the purchase order when the down payment is in, a payment reminder three days before the due date and weekly after it, and the next outreach message. Texts are written in the buyer's language with exactly the same figures. A step you rejected does not come back. Switches are on Today.

What only you can know is recorded with one click: **Paid** on Finance or the order page (`/paid INV-...`), the vessel booking, the documents and where the container is on the order page. After a down payment the balance invoice is made by itself.

## Deploy
* **Docker (recommended, any VPS / Railway / Fly / Render)**: `docker build -t kraka-ops .` then
  `docker run -p 3000:3000 -v kraka-data:/data -e APP_PASSWORD=<at least 12 characters> kraka-ops` (the volume keeps your data; add `SITE_URL` and `SITE_FIREBASE_API_KEY` to sign in with the website's accounts).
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

## Ad results (`/marketing`, `src/lib/ads/`)
The results of both ad accounts come in by themselves, in rupiah, and KCMAS only reads: ads are started, changed and paid for in Ads Manager and Google Ads.
* **Meta Ads** (`ads/meta.ts`): asked every three hours through the Marketing API, with the same token as the Page when it has `ads_read` and the ad account is assigned to the KCMAS system user ("View performance"). One account is found by itself; with several you pick one on the page. First the last 90 days, then the last 28 each time. It also reads which campaigns run, their daily budget, the countries they target, who sees them, and on a prepaid account the money left and for how many days it lasts.
* **Google Ads** (`ads/google.ts`): a script you paste once in Google Ads (Tools, Bulk actions, Scripts) sends the results every hour to `/api/ads/google`. The page fills in your address and a key. No API access and no approval is needed. It always sends 90 days, so hours with the Mac closed are filled in. "Make a new key" shuts an old script out.
* **By hand**: a CSV from Ads Manager or Google Ads, with the Day column, for an account that is not connected. Rows for the same days replace older ones.
* **Other places** (a marketplace, a fair): typed in, in rupiah.

Joined with the Lead registry, each campaign shows how many of its buyers became leads and what a serious one costs. A lead is credited to a campaign when the buyer's country is one the campaign targets and the first message came while it ran; approximate, because the ad platforms do not say which buyer clicked which ad. Next week's money is split by Thompson sampling: on serious leads once at least five exist, on conversations before that. Tested with a pretend Meta and by running the Google script against a pretend Google Ads; look at the first real numbers next to the platforms' own.

## WhatsApp: all chats in one place, first reply and one-tap sending (`/chats`)
The page **WhatsApp** shows every conversation with a buyer, both ways, whose turn it is, and a reply in the buyer's language. There are two ways in, and both can be used.

**By hand, at once, without any connection.** Copy messages from WhatsApp Web or the Mac app and paste them, or use "Export chat, Without media" on the phone and drop the file (`leads/wa-export.ts` reads the date styles of iPhone, Android and the web, English and Indonesian). A whole chat is read once and makes one inquiry; the same chat twice changes nothing.

**By itself, through YCloud** (`ycloud.ts`, `npm run whatsapp:setup`). A number that lives in the WhatsApp Business app can only be connected through a company Meta has approved for it (Solution Partner or Tech Provider); an own Meta app cannot do it. YCloud is one, has a free plan, and passes every message on to `/api/whatsapp/ycloud` (each one signed; a wrong or old signature is refused). The app on the phone keeps working. Order matters: first the command, then connect the number at YCloud, because older chats (up to six months) come only once. YCloud sees the messages too. It tries again for about five and a half hours when the Mac is closed; what comes later than that is only on the phone, and can be put in by hand. When YCloud has stopped delivering after a long pause, KCMAS switches it on again (every 15 minutes it looks). Open the app on the phone at least every 13 days.

**Who is a buyer** (`leads/chats.ts`). A new number from abroad that writes to you is a buyer at once. New Indonesian numbers (suppliers, forwarders, family), chats you started and older chats wait under "To sort", sealed like all numbers, in `data/wa-waiting.json`. "Not a buyer" deletes the messages here and keeps no new ones; the number is remembered only as a code that cannot be read back. Groups are left out.

With a number that is on the Cloud API of your own Meta app (not in the phone app), Meta's own webhook works as before:

**Coming in.** Every buyer message reaches `/api/whatsapp/webhook` (signature checked, Meta retries skipped) and takes the same path as a message pasted into the Leads bot: one buyer per number, the conversation, buying signals, inquiry or reply, the lead registry. The buyer card with a suggested reply then appears in the Leads bot by itself. Voice notes are transcribed (`AI_MODEL_LISTENER`, a speech-to-text model) and pictures described, with any text in them copied (`AI_MODEL_VISION`); both are marked "automatically", read with the same checks as typed text, and never obeyed. Without those models, or if a file cannot be read, the card says so and you listen in WhatsApp. Replies you send from the phone app come back as "echoes" and are logged as what you sent, so whose turn it is stays right without pasting.

**Automatic first reply.** The one message KCMAS sends without asking each time: a reply within seconds to a new buyer's first message, which keeps the lead warm and, for a buyer from a Click-to-WhatsApp ad, opens Meta's free window. You approve the wording once per language on Settings (English, Arabic and Turkish to start). Always in the buyer's own language, never another: the language is read by rules (script and common words, about thirty languages, no model), then the model's reading, then the phone's country. For a language with no approved wording, the writer model translates the English one and the reviewer reads it back into English; both must pass the checks, and the translation is saved on Settings, marked for you to check. If the language cannot be told or a check fails, nothing is sent and the card tells you. The wording also says enquiries are handled by message, so the buyer can answer in text or voice. Later drafts are held back if they come out in a language other than the buyer's. The code refuses any wording with digits, currency or promises, so it can never state a price, quantity, date, discount or guarantee. Once per buyer, never after you have written yourself, never to a buyer who asked to stop. Off until you switch it on. If it fails, Division 7 tells you to reply from your phone within 24 hours.

**Sending approved replies.** Every later reply is a draft. "Send on WhatsApp" under a draft in the Leads bot sends it through the API and logs it like `/sent`. It is offered only within 24 hours of the buyer's last message (Meta refuses free-form text after that); outside that window send from your phone, which is free, and log it. No templates are used, so KCMAS never starts a paid conversation.

**Calls.** KCMAS works by message. If the Calling API is ever enabled on the number, a call attempt gets the "we handle enquiries by message" note in the buyer's language at once. On a coexistence number calls ring your phone instead and never reach KCMAS, so `/called B-005` in the Leads bot sends the same note (or, past the 24-hour window, gives you the text to send from your phone).

**Hosting.** Meta or YCloud must reach `/api/whatsapp/webhook` or `/api/whatsapp/ycloud` over public HTTPS. These need no password (every request is signed and checked), like `/api/ads/google` (the script's key) and `/api/share`; everything else stays behind the login. Use a subdomain of your website (for example `ops.` your domain) pointing at the machine that runs KCMAS, through a reverse proxy or a tunnel, with the login set up. A shared web host that only serves the website cannot run KCMAS: it needs a Node server that stays on (bots, routines, AIS feed).

**What Meta charges** (rules from 1 October 2026): messages buyers send are free. Through the API, replies to a buyer who came from a Click-to-WhatsApp ad are free while the free entry window is open; other replies count against 1,000 free per number per month, then a small per-message fee by country. Messages you send from the phone app are always free and not counted. The model calls that read and draft are billed by your model provider, as before.

Setup with your own Meta app (only for a number that is not in the WhatsApp Business app): a Meta Business account, the number on the Cloud API, the webhook registered with `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET`, then `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` in `webapp/.env` for sending. Tested with sample payloads in Meta's documented format and a stand-in for the send call; check the first live messages, especially the echo format.

## Vessel tracker and B/L check
Two parts of Workstream 4 (Logistics and documents). Their design follows the port ecosystem group project (its OceanLine AIS feed and its document and customs checks); the code here is KCMAS's own, in TypeScript.

**B/L check.** Paste the forwarder's B/L draft on the order page, or send `/bl SO-2402` in Bot Operasi and paste it after. The Documents agent reads the labelled fields by rules (no model) and checks them against the order and the booking: consignee or notify party against the buyer, port of discharge and loading, vessel, net and gross weight (2% tolerance), container type and count, HS code (4402.20 or 4402.90 by category), description, freight prepaid or collect against the Incoterm, the on-board date against the latest shipment date, and a declared value against the order's own price per kg. A field the text does not show is "not found", never guessed. Everything right: a proposal to accept it, which marks the B/L as done and keeps its number. Anything wrong or missing: a correction request to the forwarder, which you can edit, approve and send yourself. A newer draft replaces the older proposal.

**Vessel tracker.** Once the B/L is out, link the vessel: `/track SO-2402 MV Baltic Star 563012345 BL-123` (order, vessel name, MMSI or IMO, B/L number), or the form on the order page. With `AISSTREAM_API_KEY` set, the app keeps one WebSocket to aisstream.io subscribed to exactly those MMSIs (no order, buyer or B/L number is sent) and closes it when nothing is tracked. It keeps the last known position and a thinned track, places the ship on a route of a few waypoints (`src/lib/agents/ports.ts`) and gives a rough ETA from distance and recent speed, always next to the carrier's ETA. Before Sri Lanka it cannot tell Suez from the Cape, so for Mediterranean and European ports it shows both. Milestones (departed, through Suez, round the Cape, past Hormuz, near, arrived) each become one proposal: the shipment status change, if any, and a short buyer update to edit and send yourself. A sailed shipment moves the lead to "shipped" in the registry. `/vessels` shows where they are, `/untrack SO-2402` stops one. A ship with no order here (an old or expired B/L, a demo) can be watched on its own: `/track MSC AMEERA III to Jeddah`, its MMSI or IMO pasted in Bot Operasi, a pasted B/L (the vessel, a printed IMO and the port of discharge are read from it), or the form on the Orders page. You get its position and a rough ETA, but no cards or buyer updates. A name or IMO is turned into the MMSI from the ship's own voyage broadcast: a second connection listens to all ships' voyage messages (name, IMO, MMSI, sent every few minutes) for up to 30 minutes, keeps only possible matches, and closes once the ship is found. An exact name or the IMO links it; a near name ("MSC AMEERA" for "MSC AMEERA III") is only offered, never linked by guess. This works while the ship is in range of land receivers; out at sea, send the MMSI from a public vessel site. IMO numbers are checked against their check digit. Division 7 notes a missing key, a feed that stays down, and a vessel silent for 48 hours.

Limits: AIS from land receivers thins out in the open ocean, so expect gaps on the Indian Ocean leg; the app then says "last seen" and when, and never guesses. aisstream has no uptime guarantee and no replay. AIS follows ships by MMSI: if the B/L only shows the IMO number, look the MMSI up once on a public vessel site. The route table covers the ports KCMAS sells to; another port gets position and speed but no ETA. Tested with sample messages in aisstream's format and a stand-in WebSocket; the first live run is on your machine with your key.

## Agent goals
Every agent has one goal, a priority for when goals pull apart, and two or three measures the app computes from its own data (`src/lib/agents/goal-defs.ts`, `goals.ts`). For example the Quote agent: win orders at the best margin above the floor; the floor beats winning the order; measured by quoted inquiries that became orders, FOB orders under the floor (must be 0) and how often you approve its proposals. The goal is in the agent's brief, so every model call knows what it is working toward. The Agent goals and feedback page shows each agent's scorecard, `/goals` in Bot Operasi gives the short version, and an agent off its goal appears in the morning briefing. With too little data a measure says "not enough data yet" instead of a number. The Lead reader's accuracy comes from the last `npm run eval:leads` run (percentages only, in `data/eval/summary.json`). Goals guide how an agent proposes; you still decide everything.

### Evaluation (workstream 6)
`npm run bench` scores how well buyer messages are read with the model that is set now, on 108 invented messages in more than 25 languages, 60 of them written and labelled by another model (`npm run bench -- rules` without a model). Run it before and after changing a model.


The Evaluation page shows every agent's measures over time, your decisions per agent per week, the approval model where the AI use goes, and the models per role (`src/lib/platform/`). The end-of-day routine saves the day's scorecards and the model calls of the day, so that history starts on the first saved evening; nothing is back-filled. Your decisions per week are counted from the proposals themselves, so they go back to the start. Proposals the system closed or replaced do not count as your decisions.

The approval model learns from your own decisions how likely you are to approve each agent's kind of proposal: a smoothed rate per agent and action type, pulled toward the agent's rate and the overall rate when there are few decisions. It is checked on a time split (learn from older decisions, test on the newest) against one overall rate. Only when it beats that baseline does it put the proposals you are most likely to reject at the top of the queue and mark them; it never decides. It needs about 27 decisions you made yourself before it says anything.

Model choice per role reads the saved calls: per role, the cheapest model whose failure rate (failed or fell back to the rules) is within 3 points of the best one with at least 20 calls in 30 days. It is a suggestion; the models stay in `.env`.

The weekly system report comes in Bot Operasi on Friday evening (`/report` for one now) and is kept on the Evaluation page. It is built from rules; with a model in `.env` the thinker may rewrite it into shorter prose, and a rewrite that brings in a number the facts did not have is thrown away. Only counts and percentages go in, never prices or buyer messages.

## Bot Operasi: the third bot
Its own token (`TELEGRAM_OPS_BOT_TOKEN`) and pairing (Settings page). By itself: the briefing at 08:30, the day report at 17:30, an approval card (Approve / Edit / Reject) for every new proposal, and Division 7 alerts. Reject asks why; Edit takes your corrected text and approves it. Commands: `/today`, `/money`, `/find <market>`, `/paid <invoice>`, `/approvals`, `/orders`, `/order SO-...`, `/cash`, `/suppliers`, `/rate`, `/rates <port>`, `/track`, `/vessels`, `/untrack`, `/bl`, `/health`, `/mute <hours>`, `/model on`, `/rules`, `/goals`, `/report`, `/help`. Approving there is the owner's decision, recorded as "owner (Bot Operasi)"; a large order (3 or more 40ft) asks twice. While muted, cards wait; critical alerts still come.

## Division 7: Reliability and Security
Watches the system, not the business, every 10 minutes: 7.1 health (scheduler, bot loops, failed routines), 7.2 security (prompt injection, wrong pairing codes, blocked actions, missing keys), 7.3 integrity (audit chain, broken links between records, a daily copy of the data file to `data/backups`, 7 kept), 7.4 release (the result of `npm run guard`: tests, build into `.next-guard`, dependency audit), 7.5 model and cost (failure rate, latency, spend against `AI_DAILY_BUDGET_USD`, reviewer = writer). It alerts, explains and proposes; a repair runs only with your approval. The thinker model (`AI_MODEL_THINKER`, else the default model, else rules) diagnoses each new warning and picks a repair from a fixed list: start the scheduler again, restart a bot's polling loop, run the daily routines again, cancel open pairing codes, make a backup now, run the release guard again, or pause the language model (`/model on` in Bot Operasi ends the pause). The repair is a proposal (`system_fix`) on Today and a card in Bot Operasi; about a minute after approval the next check reports whether it worked. Code, secrets, deployments, data restores and the audit log are never repaired automatically. Findings are on the Assurance page and in `/api/health` (`ok` is false on a critical finding); a critical one also becomes a proposal on Today. The GitHub workflow `.github/workflows/guard.yml` runs tests and build on every push and weekly.

## Environment variables (`.env.example`)
* `APP_PASSWORD`: switches the login on and is its emergency password. With `SITE_URL` and `SITE_FIREBASE_API_KEY` the website's admin accounts sign in (see "Signing in"). `AUTH_SECRET` (optional): signs the sessions instead of `APP_PASSWORD`, so you can run without an emergency password.
* `AI_PROVIDER=plan`: your own subscription does every model job and the web research (see above). `AI_PLAN_DAILY_CALLS`, `AI_PLAN_DAILY_SEARCHES`, `AI_PLAN_KEEP_PCT`, `AI_PLAN_SAVING`, `AI_PLAN_PARALLEL`, `AI_PLAN_MODEL_<ROLE>`, `AI_PLAN_COMMAND` (path of the app) are optional.
* `BRAVE_SEARCH_API_KEY`: the older way to find buyers without the plan (search results only, no research; LinkedIn pages are never scraped).
* `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` (key only if the provider needs one), optional `AI_REVIEW_MODEL`: any OpenAI-compatible endpoint, including a free local model (Ollama). Lets a language model read free-form RFQs, review translations and polish drafts. Without them everything runs on rules and templates. The model never decides prices, numbers or claims; guards in code check it on the way in and out.
* `AI_PRICE_IN_PER_M`, `AI_PRICE_OUT_PER_M`: optional price per million tokens, only to estimate cost on the Assurance page.
* `AI_MODEL_READER`, `AI_MODEL_WRITER`, `AI_MODEL_REVIEWER`, `AI_MODEL_THINKER`: a model per job (empty = `AI_MODEL`). A role can use another provider with `AI_BASE_URL_<ROLE>` and `AI_API_KEY_<ROLE>`. The routing table is on the Settings page.
* `AI_DAILY_BUDGET_USD`: optional daily model budget for Division 7.
* `DATA_FILE`: path of the JSON data file.
* `TELEGRAM_CONTENT_BOT_TOKEN` (or the older `TELEGRAM_BOT_TOKEN`): the content bot. `TELEGRAM_LEADS_BOT_TOKEN`: the Leads bot (buyers, follow-ups). `TELEGRAM_OPS_BOT_TOKEN`: Bot Operasi (briefing, approvals, freight, alerts). Separate bots, separate pairing. Never in git.
* `AISSTREAM_API_KEY`: live AIS positions for the Vessel tracker (free at aisstream.io). Sent only to aisstream, never logged or shown. Without it the tracker keeps vessels and last positions but gets no new ones.
* `YCLOUD_API_KEY`, `YCLOUD_WEBHOOK_SECRET`, `YCLOUD_FROM`: WhatsApp through YCloud, filled in by `npm run whatsapp:setup`.
* `CONTACT_KEY`: encrypts buyer WhatsApp numbers (optional; otherwise `data/contact.key` is created). Keep it with your backups.

## Honest limits
* Agents propose; they do not send e-mail or LinkedIn messages, buy ads, or move money. A letter to a new company is shown as it will look (To, Subject, text); after your yes it opens filled in, in your Gmail, or the company's site opens with the text copied. On WhatsApp, only two things go out: the automatic first reply in wording you approved once, and a reply you send with "Send on WhatsApp". Everything else you copy or send yourself.
* Finding buyers was run live against the web search; opening the companies' own pages and GLEIF were only tested with stand-in pages, because the build machine could not reach those sites. A company whose page could not be opened is marked so: look at the source before you write.
* The chances and shares behind the money list are assumptions until enough of your own leads are finished. They order the work; they are not a forecast.
* LinkedIn: use Sales Navigator exports or paste. Automated scraping breaks LinkedIn's terms. B2B outreach must follow local rules (opt-out line is included; EU/GDPR: keep the source and a reason for storing each contact).
* GLEIF only covers entities that have an LEI; many small importers do not. "Not found" is a prompt to check the national company registry, not a red flag.
* Document checklists, HS codes and country requirements are starting points: confirm with your buyer, forwarder and customs broker.
* Single-user, single-file store. Add a database and per-user login before multiple people use it.
