/**
 * Gentle-mode habit tips, matched to the user's diet type.
 */

import type { DietType } from "./profile";

/** Protein foods to suggest for each diet (Jain: no root vegetables or eggs; vegan: no dairy). */
export const PROTEIN_IDEAS: Record<DietType | "UNKNOWN", string[]> = {
  VEGETARIAN: ["dal", "paneer", "curd", "chana", "sprouts"],
  EGGETARIAN: ["dal", "paneer", "curd", "eggs", "chana"],
  NON_VEGETARIAN: ["dal", "curd", "eggs", "chicken", "fish"],
  JAIN: ["dal", "paneer", "curd", "chana", "moong"],
  VEGAN: ["dal", "chana", "tofu", "soya chunks", "peanuts"],
  UNKNOWN: ["dal", "chana", "rajma", "sprouts"],
};

function listIdeas(ideas: string[]): string {
  return ideas.length > 1
    ? `${ideas.slice(0, -1).join(", ")} or ${ideas[ideas.length - 1]}`
    : (ideas[0] ?? "");
}

export function getGentleHabits(dietType: DietType | null | undefined): string[] {
  const ideas = PROTEIN_IDEAS[dietType ?? "UNKNOWN"];
  const vegetables =
    dietType === "JAIN"
      ? "Add one colourful vegetable (like bhindi, lauki or capsicum) or a fruit to lunch and dinner"
      : "Add one colourful vegetable or fruit to lunch and dinner";
  return [
    `Add a protein food (${listIdeas(ideas)}) to each meal`,
    vegetables,
    "Sip water through the day",
    "Log what you eat — no judging, just noticing",
  ];
}
