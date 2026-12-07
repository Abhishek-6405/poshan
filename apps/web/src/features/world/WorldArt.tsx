import { t } from "../../i18n/index.ts";
import type { ShopItem, GameFood } from "@poshan/shared";

export function ItemArt({ item }: { item: ShopItem }) {
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 40 40"
      role="img"
      aria-label={t(item.name)}
    >
      {item.slot === "outfit" ? (
        <>
          <path
            d="M12 8L20 12L28 8L34 16L30 18V34H10V18L6 16Z"
            fill={item.color}
          />
          <path d="M20 12V34" stroke="#2A1B0D" strokeWidth="2" />
        </>
      ) : item.slot === "hat" ? (
        <>
          <path d="M8 24Q7 7 22 7Q34 7 33 24Z" fill={item.color} />
          <path
            d="M5 26H37"
            stroke={item.color}
            strokeWidth="6"
            strokeLinecap="round"
          />
        </>
      ) : item.slot === "accessory" ? (
        <g fill={item.color} stroke="#24343B" strokeWidth="2">
          <path d="M4 13H17V23Q10 30 4 23ZM23 13H36V23Q29 30 23 23Z" />
          <path d="M17 16H23" />
        </g>
      ) : item.slot === "sofa" ? (
        <>
          <rect x="5" y="10" width="30" height="22" rx="5" fill={item.color} />
          <path
            d="M4 22V31H36V22M11 33V37M29 33V37"
            fill="none"
            stroke="#436E6D"
            strokeWidth="4"
          />
        </>
      ) : item.slot === "bed" ? (
        <>
          <rect x="3" y="14" width="34" height="19" rx="3" fill={item.color} />
          <rect x="5" y="16" width="10" height="11" rx="3" fill="#FAFAF2" />
          <path d="M4 32V38M36 32V38" stroke="#697587" strokeWidth="3" />
        </>
      ) : item.slot === "bookshelf" ? (
        <>
          <rect x="6" y="3" width="28" height="35" rx="2" fill={item.color} />
          <path
            d="M10 7V17M15 7V17M22 7V17M28 7V17M10 23V32M17 23V32M24 23V32"
            stroke="#F1D471"
            strokeWidth="3"
          />
          <path d="M7 20H33" stroke="#FFEEE4" strokeWidth="2" />
        </>
      ) : item.slot === "lamp" ? (
        <>
          <path d="M8 26C10 34 30 34 32 26Z" fill={item.color} />
          <path d="M20 24C15 18 18 12 20 8C22 12 25 18 20 24Z" fill="#FF8A3D" />
        </>
      ) : item.slot === "plant" ? (
        <>
          <rect x="12" y="24" width="16" height="12" rx="3" fill="#B8480B" />
          <path
            d="M14 24C12 14 18 8 20 6C22 8 28 14 26 24Z"
            fill={item.color}
          />
        </>
      ) : item.slot === "rug" ? (
        <>
          <circle cx="20" cy="20" r="15" fill={item.color} />
          <circle cx="20" cy="20" r="10" fill="#F6A93B" />
          <circle cx="20" cy="20" r="5" fill="#FFF7E8" />
        </>
      ) : (
        <>
          <rect
            x="4"
            y="5"
            width="32"
            height="30"
            rx="6"
            fill={item.color}
            stroke="#B9AA95"
          />
          <path d="M4 25H36M12 5V25M28 5V25" stroke="#B9AA95" />
        </>
      )}
    </svg>
  );
}

export function FoodArt({ food }: { food: Pick<GameFood, "name"> }) {
  const samosa = /samosa/i.test(food.name),
    dhokla = /dhokla|paneer/i.test(food.name),
    bread = /roti|paratha|bhakri|thepla/i.test(food.name);
  return (
    <svg
      width="120"
      height="96"
      viewBox="0 0 120 96"
      role="img"
      aria-label={t("{{value1}} illustration", { value1: food.name })}
    >
      <ellipse cx="60" cy="84" rx="46" ry="8" fill="#EDE6DA" />
      {samosa ? (
        <>
          <path
            d="M60 12L100 80H20Z"
            fill="#E7A44A"
            stroke="#C47F28"
            strokeWidth="3"
          />
          <path
            d="M40 64L60 30L80 64"
            fill="none"
            stroke="#F3C27A"
            strokeWidth="4"
          />
        </>
      ) : dhokla ? (
        <>
          {[
            [18, 44],
            [62, 44],
            [40, 16],
          ].map(([x, y]) => (
            <rect
              key={x}
              x={x}
              y={y}
              width="38"
              height="30"
              rx="6"
              fill={/paneer/i.test(food.name) ? "#F3E4B0" : "#F2D35A"}
            />
          ))}
        </>
      ) : bread ? (
        <>
          <ellipse
            cx="60"
            cy="58"
            rx="44"
            ry="24"
            fill="#E3C38A"
            stroke="#C9A367"
            strokeWidth="3"
          />
          <circle cx="42" cy="53" r="3" fill="#C9A367" />
          <circle cx="70" cy="65" r="4" fill="#C9A367" />
        </>
      ) : (
        <>
          <path d="M14 42H106C104 76 16 76 14 42Z" fill="#D5CDC0" />
          <ellipse cx="60" cy="42" rx="46" ry="10" fill="#E9E3D8" />
          <ellipse
            cx="60"
            cy="42"
            rx="40"
            ry="7"
            fill={
              /salad|cucumber|bhindi|capsicum/i.test(food.name)
                ? "#A6CF5E"
                : /rice|curd|milk/i.test(food.name)
                  ? "#FBF7EE"
                  : "#E9B53A"
            }
          />
        </>
      )}
    </svg>
  );
}
