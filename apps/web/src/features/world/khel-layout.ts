import type { GameFood } from "@poshan/shared";

export function gameCategory(
  food: GameFood,
): "Grains" | "Protein" | "Vegetables" | "Extras" {
  if (
    /rice|biryani|roti|paratha|bhakri|thepla|poha|upma|idli|dosa|khichdi|naan|puri|chapati|pulao|pongal|rotli|rotla/i.test(
      food.name,
    )
  )
    return "Grains";
  if (food.vegetable) return "Vegetables";
  if (
    /dal|rajma|chole|paneer|curd|milk|egg|chicken|fish|sprouts|sambar/i.test(
      food.name,
    )
  )
    return "Protein";
  return "Extras";
}

export function thaliSlot(food: GameFood, foods: GameFood[]) {
  const zone = (entry: GameFood) => {
    if (gameCategory(entry) === "Grains") return "centre";
    if (/milk|lassi|buttermilk|chai|coffee|juice/i.test(entry.name))
      return "side";
    if (
      /dal|rajma|chole|paneer|curd|raita|sambar|curry|gravy|sabzi|bhindi|gobi|kheer|sweet|halwa|jamun|ladoo|shrikhand|payasam/i.test(
        entry.name,
      )
    )
      return "bowl";
    if (/salad|cucumber|carrot|onion|lemon/i.test(entry.name)) return "side";
    return entry.vegetable || gameCategory(entry) === "Protein"
      ? "bowl"
      : "side";
  };
  const group = zone(food);
  const index = foods
    .filter((entry) => zone(entry) === group)
    .findIndex((entry) => entry.id === food.id);
  const slots =
    group === "centre"
      ? [
          [42, 55],
          [57, 60],
          [49, 70],
        ]
      : group === "bowl"
        ? [
            [24, 31],
            [50, 22],
            [75, 30],
            [81, 65],
            [20, 66],
          ]
        : [
            [33, 82],
            [50, 85],
            [67, 82],
          ];
  const [left, top] = slots[Math.max(0, index) % slots.length];
  return {
    left: `${left + Math.floor(index / slots.length) * 2}%`,
    top: `${top + Math.floor(index / slots.length) * 4}%`,
  };
}
