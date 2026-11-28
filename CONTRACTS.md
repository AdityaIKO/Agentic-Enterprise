# KCMAS shared contracts

Frozen on Monday 30 November 2026. Owner: workstream 6.

Six people build in one codebase. These six contracts are the rules everyone builds against, so nobody breaks someone else's work. They describe how the code already works; nothing here asks you to change existing code.

`webapp/src/lib/contracts.ts` lists what is frozen, and `webapp/src/lib/contracts.test.ts` checks the code against it on every push and pull request. If you break a contract, CI turns red and your branch is not merged.

## 1. Lead ID

- Every buyer has one lead record with one ID, in the form `LEAD-0001`. The Lead registry (`agents/registry.ts`) creates it; nothing else does.
- Anything about a buyer carries `leadId`: inquiries, orders, proposals, your new records. Link to the lead, never to a buyer's name or phone number.
- Buyer names and numbers never go into the repo, slides or screenshots. Phone numbers are stored encrypted.

## 2. Proposals

- Anything that commits the business (a price, an order, a message, a post, a payment, a repair) is a proposal: `propose(s, { agent, title, summary, detail, level, action: { type, data } })`. Only the owner's decision executes it (`governance.ts`).
- A new action type goes into the approval list in `tiers.ts` and into `ACTIONS_APPROVAL` in `contracts.ts`, in the same pull request. Give it a `case` in `governance.ts`, or list it in `RECORD_ONLY` if approving it only records the owner's decision.
- Never remove or rename an action type. Hard-blocked types (paying suppliers, moving money, editing the audit log) stay blocked.
- An unknown type is treated as needing approval. That is the safe default, not a reason to skip the list.
- The only message KCMAS sends without a proposal is the automatic first WhatsApp reply, in wording the owner approved once.

## 3. Events

- Agents tell each other what happened through typed events on the bus (`agents/bus.ts`), for example `quote.proposed` or `proposal.decided`.
- Names are `domain.past_tense_verb` in lower case. Add new types to `EventType` and to `EVENTS` in `contracts.ts`; never change an existing one.
- Handlers read, update memory and raise notices. Anything that commits the business is still a proposal.

## 4. Briefs and goals

- Every agent that proposes or calls a model has a brief in `agents/briefs.ts` (job, inputs, always, never) and a goal in `agents/goal-defs.ts` with two or three measures.
- Every measure is computed from the app's data in `agents/goals.ts` and shows on the scorecard. A measure that cannot be computed yet says so; it does not show a made-up number.

## 5. The store

- Never rename or remove a store field. Every field added after the freeze is optional (`field?:`).
- New data goes under your workstream's own top-level key, so six people never edit the same lines:

  | Workstream | Key |
  |---|---|
  | 1 Content automation | `content` |
  | 2 Conversations and sales | `sales` |
  | 3 Ads and lead generation | `ads` |
  | 4 Logistics and documents | `logistics` |
  | 5 Pricing and sourcing | `pricing` |
  | 6 Platform, finance and reliability | `platform` |

  Fields that already exist stay where they are.
- Real data stays in `webapp/data/`, which git ignores. Keys stay in `webapp/.env`, also ignored.

## 6. Models

- Every model call goes through the gateway (`ai/gateway.ts`, `aiJson`) with the agent's brief (`withBrief`), a JSON schema (`validate`) and a rules fallback that works with no model at all.
- No file calls a model endpoint directly, except the gateway and `ai/media.ts` (voice notes and pictures).
- Code checks every number a model writes. A model never states a price, a quantity or a date the owner did not give.

## How we work

- **Branches.** One per workstream: `ws1-content`, `ws2-sales`, `ws3-ads`, `ws4-logistics`, `ws5-pricing`, `ws6-platform`. Branch from `content-studio`.
- **Merging.** Open a pull request into `content-studio`. Workstream 6 merges it when CI is green. A red check is never merged.
- **Before you ask for a merge,** run `npm run guard` in `webapp/` (tests, build, dependency audit).
- **Commits.** Under your own name, small, each saying what changed and why.
- **Data.** Build on sample data that is clearly marked as sample. If you need the real leads for your evaluation, ask workstream 6 for an anonymised export; the data file is never shared.
- **Never commit** keys, tokens, real prices, freight figures, buyer names or phone numbers.
- **Model keys.** One shared key per provider, shared privately, with a spending cap. Free tiers (Gemini, Groq) on sample data only: Gemini's free tier may use what you send to improve Google's products.

## Changing a contract after the freeze

Ask workstream 6 first. A change that adds to a list (a new action type, event or optional store field) only needs the lists in `contracts.ts` updated in your pull request. A change that removes or renames anything needs everyone's agreement in the weekly meeting, because it breaks someone else's code.
