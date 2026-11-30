/** Parts of the feedback model the browser also needs (no server imports here). */
import type { Proposal } from "./types";

export type RejectCode = "price" | "tone" | "facts" | "timing" | "other";
export const REJECT_CODES: { id: RejectCode; label: string; hint: string }[] = [
  { id: "price", label: "Price or terms", hint: "Wrong price, discount, payment or delivery terms" },
  { id: "tone", label: "Tone or length", hint: "Too long, too pushy, too formal, wrong greeting" },
  { id: "facts", label: "Wrong facts", hint: "Specs, product, buyer details or claims are wrong" },
  { id: "timing", label: "Not now", hint: "Right message, wrong moment" },
  { id: "other", label: "Other", hint: "Say why in a few words" },
];
export const codeLabel = (c?: RejectCode) => REJECT_CODES.find((x) => x.id === c)?.label ?? "No reason given";

/** Proposals whose whole content is a text the owner can edit. Orders, repairs and content packs have their own fields and flows. */
const EDITABLE = new Set(["send_quote", "send_po", "send_outreach", "send_reminder", "follow_up", "publish_content", "vessel_update", "bl_review"]);
export function editableText(p: Proposal): string | undefined {
  if (!EDITABLE.has(p.action.type) || !p.detail) return undefined;
  const d = p.action.data as Record<string, unknown> | undefined;
  if (p.action.type === "publish_content" && (d?.dayId || d?.productId || d?.blogDraftId)) return undefined;   // a blog draft is changed by rejecting it with a note
  if (p.action.type === "bl_review" && d?.accept) return undefined;                          // an accepted B/L has nothing to write   // content packs: "request changes" on the Content page
  return p.detail;
}

