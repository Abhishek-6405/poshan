import { t } from "../../i18n/index.ts";
import type { ShopItem, GameFood } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { useAuthStore } from "../../lib/api.ts";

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

export function BuddyRoom({ items }: { items: ShopItem[] }) {
  const buddy = useAuthStore((state) => state.me?.companion);
  const inSlot = (slot: ShopItem["slot"]) =>
    items.find((item) => item.slot === slot && item.equipped);
  const wall = inSlot("wall"),
    floor = inSlot("floor"),
    plant = inSlot("plant"),
    lamp = inSlot("lamp"),
    rug = inSlot("rug"),
    outfit = inSlot("outfit");
  return (
    <svg
      viewBox="0 0 350 270"
      className="w-full"
      role="img"
      aria-label={t("{{value1}}'s room{{value2}}", {
        value1: buddy?.buddyName,
        value2: items
          .filter((item) => item.equipped)
          .map((item) => `, ${item.name}`)
          .join(""),
      })}
    >
      <rect width="350" height="190" fill={wall?.color ?? "#FCE3C4"} />
      <rect y="190" width="350" height="80" fill={floor?.color ?? "#E9C9A0"} />
      <rect y="186" width="350" height="8" fill="#D8B083" />
      <rect
        x="36"
        y="34"
        width="96"
        height="84"
        rx="10"
        fill="#BFE2F2"
        stroke="white"
        strokeWidth="6"
      />
      <path d="M84 34V118M36 76H132" stroke="white" strokeWidth="5" />
      <circle cx="112" cy="54" r="10" fill="#FFE08A" />
      <rect x="206" y="44" width="110" height="10" rx="4" fill="#B8864F" />
      <rect x="216" y="22" width="18" height="22" rx="3" fill="#2F8F6F" />
      <rect x="240" y="16" width="16" height="28" rx="3" fill="#E8841F" />
      {rug ? (
        <>
          <ellipse cx="175" cy="232" rx="118" ry="24" fill={rug.color} />
          <ellipse cx="175" cy="232" rx="86" ry="16" fill="#F6A93B" />
          <ellipse cx="175" cy="232" rx="50" ry="9" fill="#FFF7E8" />
        </>
      ) : (
        <ellipse cx="175" cy="235" rx="70" ry="14" fill="#D8B083" />
      )}
      {plant && (
        <>
          <rect x="262" y="150" width="44" height="46" rx="8" fill="#B8480B" />
          <path
            d="M270 150C266 120 276 104 284 96C292 104 302 120 298 150Z"
            fill={plant.color}
          />
          <path d="M284 150V100" stroke="#2F7A4F" strokeWidth="3" />
        </>
      )}
      {lamp && (
        <>
          <ellipse cx="60" cy="196" rx="20" ry="8" fill={lamp.color} />
          <path d="M44 190C48 176 72 176 76 190Z" fill="#E3B230" />
          <path
            d="M60 176C54 168 58 160 60 154C62 160 66 168 60 176Z"
            fill="#FF8A3D"
          />
        </>
      )}
      <g transform="translate(115 104)">
        <BuddyAvatar
          type={buddy?.buddyType}
          name={buddy?.buddyName}
          size={120}
        />
        {outfit && (
          <path
            d="M20 98Q60 112 104 98L100 112Q60 128 24 112Z"
            fill={outfit.color}
          />
        )}
      </g>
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
