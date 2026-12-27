/** Which model does which work. A task gets a level from its own signs (how long the talk is, whether it is a negotiation), not a fixed model:
 *    easy    the small model: reading, simple questions
 *    normal  the middle one with little thinking: letters, replies, checks
 *    hard    the strongest one: negotiations and long talks
 *  An answer that fails its check is asked again one level higher, not twice of the same model. When the plan runs low, hard work is done one level lower until
 *  the limit starts again; what the owner asks himself is not touched. The levels were chosen by comparing old and new answers blind (README, "Models by
 *  difficulty"); measure again with "npm run cost" and "npm run bench" after a change. */
import { planLimits, type Effort, type PlanLimits } from "./plan";

export type Level = "easy" | "normal" | "hard";
type Role = "reader" | "writer" | "thinker";
export const STEPS: Record<Level, { role: Role; effort: Effort }> = { easy: { role: "reader", effort: "low" }, normal: { role: "writer", effort: "low" }, hard: { role: "thinker", effort: "medium" } };
const UP: Record<Level, Level> = { easy: "normal", normal: "hard", hard: "hard" };

/** Is the plan running low? The 5-hour limit is 60% used with a good while to go, or the week is used faster than it passes. AI_PLAN_SAVING=off turns this off. */
export function savingNow(l: PlanLimits | null = planLimits(), now = Date.now()): boolean {
  if (/^(off|0|no|false)$/i.test((process.env.AI_PLAN_SAVING ?? "").trim())) return false;
  const h = l?.fiveHour, w = l?.week, left = (x: { resetsAt: string }) => Date.parse(x.resetsAt) - now;
  if (h?.resetsAt && h.used >= 0.6 && left(h) > 45 * 60000) return true;
  return !!w?.resetsAt && w.used >= 0.4 && w.used > 1 - left(w) / (7 * 86400000) + 0.15;
}
/** The level a call really runs at: attempt 0 as planned (lower when saving), a repeat one higher. */
export function levelFor(level: Level, attempt: number, o: { owner?: boolean; saving?: boolean } = {}): Level {
  const start = level === "hard" && !o.owner && (o.saving ?? savingNow()) ? "normal" : level; return attempt ? UP[start] : start;
}

/** A question to the Orchestrator that only needs a look at the data is easy; one that asks for a reason, advice or a plan is not. */
export const questionLevel = (text: string): Level => (text.length > 160 || (text.match(/[?？]/g) ?? []).length > 1 || /\b(why|how|should|best|plan|compare|strategy|explain|what if|advice|suggest|improve|risk|first|kenapa|mengapa|bagaimana|gimana|sebaiknya|strategi|rencana|bandingkan|saran|jelaskan|risiko|dulu|prioritas|warum|wie|soll|neden|nasıl)\b|لماذا|كيف/iu.test(text) ? "normal" : "easy");
