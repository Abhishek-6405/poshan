import { foodName, t } from "../../i18n/index.ts";
import type { FoodStory } from "@poshan/shared";
export async function drawStoryCard(story: FoodStory): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("Could not prepare the story image."));
  context.fillStyle = "#B8480B";
  context.fillRect(0, 0, 1080, 1350);
  context.fillStyle = "#FFF7E8";
  context.font = "700 42px Mukta";
  context.fillText(t("POSHAN · FOOD STORY"), 72, 100);
  context.font = "700 34px Mukta";
  context.fillText(t(story.periodLabel).toUpperCase(), 72, 178);
  context.font = "800 160px 'Baloo 2'";
  context.fillText(String(story.differentFoods), 72, 365);
  context.font = "700 52px 'Baloo 2'";
  context.fillText(t("different foods on your plate"), 72, 430);
  const tiles = [
    [
      "Top protein",
      foodName({
        name: story.topProteinFood ?? t("A varied plate"),
        nameHi: story.topProteinFoodHi,
        nameMr: story.topProteinFoodMr,
      }),
    ],
    ["Longest streak", `${story.longestStreakDays} days`],
    [
      "Favourite meal",
      foodName({
        name: story.favouriteMeal ?? t("A new favourite awaits"),
        nameHi: story.favouriteMealHi,
        nameMr: story.favouriteMealMr,
      }),
    ],
    ["Khel wins", String(story.khelWins)],
  ];
  tiles.forEach(([label, value], index) => {
    const left = 72 + (index % 2) * 486;
    const top = 505 + Math.floor(index / 2) * 202;
    context.fillStyle = "#FFF7E8";
    context.beginPath();
    context.roundRect(left, top, 446, 166, 32);
    context.fill();
    context.fillStyle = "#6B5A48";
    context.font = "600 30px Mukta";
    context.fillText(t(label), left + 28, top + 54);
    context.fillStyle = "#2A1B0D";
    let fontSize = 46;
    context.font = `800 ${fontSize}px 'Baloo 2'`;
    while (context.measureText(value).width > 390 && fontSize > 14) {
      fontSize -= 2;
      context.font = `800 ${fontSize}px 'Baloo 2'`;
    }
    context.fillText(t(value), left + 28, top + 116);
  });
  context.fillStyle = "#2A1B0D";
  context.beginPath();
  context.roundRect(72, 950, 936, 210, 34);
  context.fill();
  context.fillStyle = "#FFF7E8";
  context.font = "700 40px 'Baloo 2'";
  context.fillText(
    t("{{value1}} grew with you", { value1: story.buddyName }),
    112,
    1035,
    850,
  );
  context.font = "500 34px Mukta";
  context.fillText(t(story.buddyStageName), 112, 1092, 850);
  context.fillStyle = "#FFE4BC";
  context.font = "500 28px Mukta";
  context.fillText(t("A little consistency adds up."), 72, 1250);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error(t("Could not create the story image."))),
      "image/png",
    ),
  );
}
