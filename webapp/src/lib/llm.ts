// Optional language-model polish for drafts. Goes through the AI gateway (any OpenAI-compatible endpoint; none configured = unchanged draft).
// The model may only reword: every number in the draft must survive unchanged, otherwise the original draft is kept.
import { aiJson, obj, str } from "./ai/gateway";
import { withBrief } from "./agents/briefs";

const nums = (t: string) => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");

export async function polish(instruction: string, draft: string): Promise<{ text: string; usedLlm: boolean }> {
  const r = await aiJson<{ text: string }>("polish", {
    system: withBrief("Reply assistant", 'You edit business drafts for a charcoal exporter. Keep every number, price, date and factual claim exactly as given. Do not add claims, certifications or capacities. Reply with JSON {"text": the edited text}.'),
    user: `${instruction}\n\nDRAFT:\n${draft}`, validate: obj<{ text: string }>({ text: str(6000) }), fallback: { text: draft }, level: "normal",
  });
  if (!r.usedModel || nums(r.value.text) !== nums(draft)) return { text: draft, usedLlm: false };
  return { text: r.value.text, usedLlm: true };
}
