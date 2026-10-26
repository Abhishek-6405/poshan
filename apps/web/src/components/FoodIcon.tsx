import {
  foodIcon,
  INDIAN_FOOD_ICONS,
  type IndianFoodIconId,
} from "@poshan/shared";
import { IndianFoodArtwork } from "./IndianFoodArtwork.tsx";

export function FoodIcon({
  food,
  size = 40,
  label,
}: {
  food: Parameters<typeof foodIcon>[0];
  size?: number;
  label?: string;
}) {
  const icon = foodIcon(food);
  const isIndianDrawing = INDIAN_FOOD_ICONS.includes(icon as IndianFoodIconId);
  if (!isIndianDrawing)
    return (
      <img
        data-food-icon={icon}
        data-food-art="fluent-3d"
        src={`/food-icons/${icon}.png`}
        alt={label ?? ""}
        aria-hidden={label ? undefined : true}
        width={size}
        height={size}
        className="shrink-0 object-contain"
        style={{ width: size, height: size }}
      />
    );
  return (
    <svg
      data-food-icon={icon}
      data-food-art="indian"
      viewBox="0 0 160 110"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <IndianFoodArtwork icon={icon as IndianFoodIconId} />
    </svg>
  );
}
