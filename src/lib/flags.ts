import { CONFIDENCE_THRESHOLD, type PrismFlags } from "@/lib/intelligence";

export type FlagBadge = {
  label: string;
  variant: "destructive" | "warning" | "default" | "soft";
};

export const REVIEW_BADGE: FlagBadge = { label: "Suggested check-in (review)", variant: "soft" };

/**
 * Turns Prism probabilities into badges. Only answers at or above the threshold
 * are stated outright; weaker signals become one soft "review" suggestion.
 * Nothing here sends alerts.
 */
export function flagBadges(flags: PrismFlags): FlagBadge[] {
  const badges: FlagBadge[] = [];
  let review = false;

  const { urgency, mood, needs_followup: followUp } = flags;
  if (urgency.label !== "routine") {
    if (urgency.probability >= CONFIDENCE_THRESHOLD) {
      badges.push(
        urgency.label === "urgent_care"
          ? { label: "May need care now", variant: "destructive" }
          : { label: "Check in soon", variant: "warning" },
      );
    } else {
      review = true;
    }
  }

  if (followUp >= CONFIDENCE_THRESHOLD) badges.push({ label: "Follow up", variant: "warning" });
  else if (followUp >= 0.5) review = true;

  if (mood.probability >= CONFIDENCE_THRESHOLD) {
    badges.push({ label: `Mood: ${mood.label}`, variant: "default" });
  } else if (mood.level <= 1) {
    review = true;
  }

  return review ? [...badges, REVIEW_BADGE] : badges;
}
