import { useId, useRef, useState } from "react";
import { BUDDIES, type BuddyType, type WorldState } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { ItemArt } from "../world/WorldArt.tsx";
import { categories, selectStudioItem, studioBuddies, studioItems, type Category, type Selection } from "./buddy-studio-catalog.ts";

export function BuddyStudioCatalog({ world, unavailable, buddyType, headingId }: {
  world: WorldState | null; unavailable: boolean; buddyType: BuddyType; headingId: string;
}) {
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [category, setCategory] = useState<Category>("outfit");
  const [selection, setSelection] = useState<Selection>({});
  const labels = { outfit: t("Outfit"), hat: t("Hat"), accessory: t("Accessory"), buddy: t("Buddy") };
  const choose = (value: string) => setSelection((previous) => selectStudioItem(previous, category, value));
  const catalogue = category === "buddy" ? null : studioItems(world, unavailable, category);

  return (
    <>
      <div className="buddy-catalog-tabs" role="tablist" aria-labelledby={headingId}>
        {categories.map((tab, index) => (
          <button key={tab} type="button" role="tab" ref={(node) => { tabs.current[index] = node; }}
            id={`${id}-tab-${tab}`} aria-controls={`${id}-panel-${tab}`}
            aria-selected={category === tab} tabIndex={category === tab ? 0 : -1}
            onClick={() => setCategory(tab)}
            onKeyDown={(event) => {
              const last = categories.length - 1;
              const next = event.key === "Home" ? 0 : event.key === "End" ? last :
                event.key === "ArrowRight" ? (index + 1) % categories.length :
                event.key === "ArrowLeft" ? (index + last) % categories.length : null;
              if (next === null) return;
              event.preventDefault();
              setCategory(categories[next]);
              tabs.current[next]?.focus();
            }}>
            {labels[tab]}
          </button>
        ))}
      </div>
      {categories.map((tab) => (
        <div key={tab} id={`${id}-panel-${tab}`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`}
          className="buddy-studio-panel-content" hidden={category !== tab}>
          {category === tab && (tab === "buddy" ? (
            <div className="buddy-catalog-grid">
              {studioBuddies(buddyType).map(({ type, current }) => (
                <button className="buddy-catalog-card" type="button" key={type}
                  aria-pressed={selection.buddy === type} onClick={() => choose(type)}>
                  <span className="buddy-catalog-art" aria-hidden="true"><BuddyAvatar type={type} size={44} /></span>
                  <strong>{t(BUDDIES[type].label)}</strong>
                  {current && <small>{t("Current buddy")}</small>}
                </button>
              ))}
            </div>
          ) : catalogue?.status === "ready" ? (
            <>
              {tab === "outfit" && <p className="buddy-catalog-note">{t("Colour preview shows the item colour on your buddy’s existing top. Try-on is coming later.")}</p>}
              <div className="buddy-catalog-grid">
                {catalogue.items.map((item) => (
                  <button className="buddy-catalog-card" type="button" key={item.id}
                    aria-pressed={selection[tab] === item.id} onClick={() => choose(item.id)}>
                    <span className="buddy-catalog-art" aria-hidden="true"><ItemArt item={item} /></span>
                    <strong>{t(item.name)}</strong>
                    <small>{item.owned ? t("Owned") : t("{{value1}} coins", { value1: item.price })}</small>
                    {item.equipped && <small>{t("Equipped")}</small>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p role="status" className="buddy-catalog-note">{catalogue?.status === "loading" ? t("Loading…") :
              catalogue?.status === "unavailable" ? t("Catalogue unavailable") : t("No items available")}</p>
          ))}
        </div>
      ))}
    </>
  );
}
