/** Reads the outside facts for studio.ts: the clock, running model calls and the edit. Server only. */
import { load } from "../store";
import { aiConfig, modelPausedUntil } from "../ai/gateway";
import { mediaEndpoint } from "../ai/media";
import { jobsNow } from "../command/jobs";
import { jobRunning, localDate, plannedOut } from "./day";
import { studioState, type StudioState } from "./studio";

export const studioNow = (now = new Date()): StudioState => studioState(load(), localDate(now), { now, plan: plannedOut(load(), now.getTime()), jobs: jobsNow(), edit: jobRunning(), canSee: !!mediaEndpoint("vision"), canWrite: !!aiConfig() && !modelPausedUntil() });
