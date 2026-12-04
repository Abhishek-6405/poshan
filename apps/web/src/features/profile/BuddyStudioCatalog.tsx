import { useId, useRef, useState } from "react";
import { BUDDIES, type BuddyType, type WorldState } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { ItemArt } from "../world/WorldArt.tsx";
import { categories, defaultCategory, selectStudioItem, studioBuddies, studioItemLabel, studioItems, type Category, type Selection } from "./buddy-studio-catalog.ts";
import type { PreviewControls } from "./buddy-studio-state.ts";

export function BuddyStudioCatalog({ world, unavailable, buddyType, headingId, preview }: {
  world: WorldState | null; unavailable: boolean; buddyType: BuddyType; headingId: string;
  preview: PreviewControls;
}) {
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [category, setCategory] = useState<Category>(defaultCategory);
  const [selection, setSelection] = useState<Selection>({});
  const labels = { outfit: t("Outfit"), buddy: t("Buddy") };
  const choose = (value: string) => setSelection((previous) => selectStudioItem(previous, category, value));
  const catalogue = category === "buddy" ? null : studioItems(world, unavailable);
  const hasPreview = preview.applied.outfit !== undefined;
  const focusActiveTab = () => tabs.current[categories.indexOf(category)]?.focus({ preventScroll: true });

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
          {category === tab && (hasPreview || (tab !== "buddy" && preview.available && preview.clothes.outfit !== undefined)) && (
            <div className="buddy-preview-actions">
              {tab !== "buddy" && preview.available && preview.clothes.outfit !== undefined && (
                <button type="button" onClick={() => { focusActiveTab(); preview.onSelect(null); }}>
                  {t("Try without this item")}
                </button>
              )}
              {hasPreview && <button type="button" onClick={() => { focusActiveTab(); preview.onReset(); }}>
                {t("Reset preview")}
              </button>}
            </div>
          )}
          {category === tab && tab !== "buddy" && (
            <p className="buddy-catalog-note" role="status">
              {!preview.available ? t("Outfit previews are unavailable for this buddy or device.") :
                preview.applied.outfit === null ? t("Temporarily removed") :
                preview.applied.outfit !== undefined ? t("Previewing") : null}
            </p>
          )}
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
              {tab === "outfit" && preview.available && <p className="buddy-catalog-note">{t("Outfit previews change the colour of your buddy’s existing top.")}</p>}
              <div className="buddy-catalog-grid">
                {catalogue.items.map((item) => (
                  <button className="buddy-catalog-card" type="button" key={item.id}
                    aria-pressed={preview.available ? preview.applied.outfit === item.id : selection[tab] === item.id}
                    onClick={() => preview.available ? preview.onSelect(item.id) : choose(item.id)}>
                    <span className="buddy-catalog-art" aria-hidden="true"><ItemArt item={item} /></span>
                    <strong>{t(studioItemLabel(item))}</strong>
                    <small>{item.owned ? t("Owned") : t("{{value1}} coins", { value1: item.price })}</small>
                    {item.equipped && <small>{t("Equipped")}</small>}
                    {preview.applied.outfit === item.id && <small className="buddy-preview-label">{t("Previewing")}</small>}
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
