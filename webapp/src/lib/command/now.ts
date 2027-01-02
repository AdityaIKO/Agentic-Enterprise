/** Reads the outside facts for state.ts: the clock, the machine, the plan and the running jobs. */
import { load } from "../store";
import { aiConfig, aiLog, endpointFor, modelPausedUntil, PLAN_ENDPOINT } from "../ai/gateway";
import { savingNow } from "../ai/route";
import { planCaps, planLimits, planPaused, planUsage } from "../ai/plan";
import { metaConfig } from "../meta/graph";
import { jobRunning, plannedOut } from "../content/day";
import { connections } from "../content/social";
import { canProspect, prospectingNow } from "../sales/run";
import { jobsNow } from "./jobs";
import { memory } from "./machine";
import { commandState, type Around, type CommandState } from "./state";

export async function around(now = new Date()): Promise<Around> {
  const cfg = aiConfig(), on = !!cfg && endpointFor(cfg, "writer").baseUrl === PLAN_ENDPOINT, held = modelPausedUntil(), p = on ? planPaused() : null, meta = metaConfig();
  return { now, posts: plannedOut(load(), now.getTime()), memory: await memory(), jobs: jobsNow(), edit: jobRunning(), searching: prospectingNow(), canSearch: canProspect(), metaReady: !!(meta?.pageId && process.env.PUBLIC_BASE_URL), nets: connections(),
    plan: { on, limits: on ? planLimits() : null, saving: on && savingNow(), paused: p ?? (held ? { until: held, why: "paused by you" } : null), calls: on ? planUsage().calls : aiLog().length, cap: planCaps().calls, model: cfg && !on ? endpointFor(cfg, "writer").model : null } };
}
export const commandNow = async (): Promise<CommandState> => commandState(load(), await around());
