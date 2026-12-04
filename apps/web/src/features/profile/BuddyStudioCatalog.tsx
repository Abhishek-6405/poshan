import { useEffect, useId, useRef, useState } from "react";
import { BUDDIES, type BuddySettings, type WorldState } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { ItemArt } from "../world/WorldArt.tsx";
import { categories, defaultCategory, selectStudioItem, studioBuddies, studioItemLabel, studioItems, type Category, type Selection } from "./buddy-studio-catalog.ts";
import type { PreviewControls } from "./buddy-studio-state.ts";
import { outfitQuote, type OutfitPurchase, type OutfitQuote, type PurchaseFeedback } from "./buddy-studio-purchase.ts";
import { buddyDraftPayload, type BuddyDraftControls } from "./buddy-studio-selection.ts";

export function BuddyStudioCatalog({ world, unavailable, buddy, headingId, preview, purchase }: {
  world: WorldState | null; unavailable: boolean; buddy: BuddyDraftControls; headingId: string;
  preview: PreviewControls;
  purchase: OutfitPurchase;
}) {
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [category, setCategory] = useState<Category>(defaultCategory);
  const [selection, setSelection] = useState<Selection>({});
  const [confirmation, setConfirmation] = useState<OutfitQuote | null>(null);
  const [feedback, setFeedback] = useState<PurchaseFeedback>();
  const feedbackVersion = useRef(0);
  const equipmentVersion = useRef<number | undefined>(undefined);
  const buddySubmitted = useRef<BuddySettings | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const labels = { outfit: t("Outfit"), buddy: t("Buddy") };
  const choose = (value: string) => setSelection((previous) => selectStudioItem(previous, category, value));
  const catalogue = category === "buddy" ? null : studioItems(world, unavailable);
  const hasPreview = preview.applied.outfit !== undefined;
  const focusActiveTab = () => tabs.current[categories.indexOf(category)]?.focus({ preventScroll: true });
  const quote = selection.outfit ? outfitQuote(world, selection.outfit) : undefined;
  const selected = catalogue?.items.find((item) => item.id === selection.outfit);
  const buddyForm = buddyDraftPayload(buddy.draft, buddy.confirmed);
  const showingConfirmation = confirmation !== null && quote?.item.id === confirmation.itemId &&
    quote.item.price === confirmation.price && !quote.item.owned;
  const canBuy = Boolean(quote && !quote.item.owned && quote.remaining >= 0 && !showingConfirmation);
  useEffect(() => () => { feedbackVersion.current += 1; }, []);
  useEffect(() => {
    if (showingConfirmation) cancelButton.current?.focus();
  }, [showingConfirmation]);

  function clearPurchaseSelection() {
    feedbackVersion.current += 1;
    setConfirmation(null);
    setFeedback(undefined);
    setSelection((current) => ({ ...current, outfit: undefined }));
  }

  async function finishMutation(operation: () => Promise<PurchaseFeedback | undefined>) {
    const version = feedbackVersion.current;
    const result = await operation();
    if (!result || version !== feedbackVersion.current) return;
    if (result === "buddy-saved" && buddySubmitted.current) {
      buddy.onSaved(buddySubmitted.current);
      buddySubmitted.current = null;
    }
    if ((result === "equipped" || result === "unequipped") && equipmentVersion.current === version) {
      equipmentVersion.current = undefined;
      preview.onReset();
    }
    setFeedback(result);
  }

  const feedbackLabels = {
    owned: t("Outfit is now owned."),
    insufficient: t("You need a few more coins. You can still preview this outfit."),
    unavailable: t("This outfit is unavailable right now."),
    changed: t("The price changed. Review the new price before trying again."),
    failed: t("This outfit is still unowned. You can try again."),
    uncertain: t("Studio change status is uncertain. Refresh to check before trying again."),
    equipped: t("Outfit equipped."),
    unequipped: t("Outfit unequipped."),
    "equipment-unconfirmed": t("The outfit change was not confirmed. Your current equipment is shown."),
    "buddy-saved": t("Buddy saved."),
    "buddy-unconfirmed": t("Could not save buddy"),
  };

  function changeCategory(next: Category) {
    setConfirmation(null);
    setCategory(next);
    buddy.onTab(next === "buddy");
  }

  function editBuddy(change: () => void) {
    feedbackVersion.current += 1;
    setFeedback(undefined);
    change();
  }

  return (
    <>
      <div className="buddy-catalog-tabs" role="tablist" aria-labelledby={headingId}>
        {categories.map((tab, index) => (
          <button key={tab} type="button" role="tab" ref={(node) => { tabs.current[index] = node; }}
            id={`${id}-tab-${tab}`} aria-controls={`${id}-panel-${tab}`}
            aria-selected={category === tab} tabIndex={category === tab ? 0 : -1}
            onClick={() => changeCategory(tab)}
            onKeyDown={(event) => {
              const last = categories.length - 1;
              const next = event.key === "Home" ? 0 : event.key === "End" ? last :
                event.key === "ArrowRight" ? (index + 1) % categories.length :
                event.key === "ArrowLeft" ? (index + last) % categories.length : null;
              if (next === null) return;
              event.preventDefault();
              changeCategory(categories[next]);
              tabs.current[next]?.focus();
            }}>
            {labels[tab]}
          </button>
        ))}
      </div>
      {categories.map((tab) => (
        <div key={tab} id={`${id}-panel-${tab}`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`}
          className="buddy-studio-panel-content" hidden={category !== tab}>
          {category === tab && (purchase.status === "uncertain" || hasPreview || (tab === "outfit" &&
            (selected?.owned || canBuy || (preview.available && preview.clothes.outfit !== undefined)))) && (
            <div className="buddy-preview-actions">
              {purchase.status === "uncertain" ? (
                <button type="button" onClick={() => { focusActiveTab(); void finishMutation(purchase.refresh); }}>
                  {t("Refresh Studio status")}
                </button>
              ) : tab === "outfit" && (selected?.owned ? (
                <button className="buddy-outfit-primary" type="button" disabled={purchase.status !== "idle"} onClick={() => {
                  focusActiveTab();
                  setFeedback(undefined);
                  equipmentVersion.current = feedbackVersion.current;
                  void finishMutation(() => purchase.equip(selected.id, !selected.equipped));
                }}>{selected.equipped ? t("Unequip") : t("Equip")}</button>
              ) : canBuy && quote && (
                <button className="buddy-outfit-primary" type="button" disabled={purchase.status !== "idle"} onClick={() => {
                  setFeedback(undefined);
                  setConfirmation({ itemId: quote.item.id, price: quote.item.price });
                }}>{t("Buy outfit")}</button>
              ))}
              {tab !== "buddy" && preview.available && preview.clothes.outfit !== undefined && (
                <button type="button" onClick={() => { focusActiveTab(); clearPurchaseSelection(); preview.onSelect(null); }}>
                  {t("Try without this item")}
                </button>
              )}
              {hasPreview && <button type="button" onClick={() => { focusActiveTab(); clearPurchaseSelection(); preview.onReset(); }}>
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
          {category === tab && (
            <>
              <p className="buddy-catalog-note" role="status">
                {purchase.status === "pending" ? t("Updating Studio…") :
                  purchase.status === "uncertain" ? feedbackLabels.uncertain :
                    feedback ? feedbackLabels[feedback] : null}
              </p>
            </>
          )}
          {category === tab && (tab === "buddy" ? (
            <>
              <form className="buddy-studio-name" onSubmit={(event) => {
                event.preventDefault();
                const payload = buddyForm.payload;
                if (!payload || !buddyForm.changes || purchase.status !== "idle") return;
                setFeedback(undefined);
                buddySubmitted.current = buddy.draft;
                focusActiveTab();
                void finishMutation(() => purchase.saveBuddy(payload));
              }}>
                <label htmlFor={`${id}-buddy-name`}>{t("Give your buddy a name")}</label>
                <input id={`${id}-buddy-name`} value={buddy.draft.buddyName} maxLength={40}
                  aria-invalid={!buddyForm.valid} aria-describedby={`${id}-buddy-draft`}
                  onChange={(event) => editBuddy(() => buddy.onName(event.target.value))} />
                <button className="buddy-outfit-primary" type="submit" disabled={!buddyForm.changes || purchase.status !== "idle"}>
                  {t("Save buddy")}
                </button>
                <p id={`${id}-buddy-draft`} className="buddy-catalog-note" role="status">
                  {!buddyForm.valid ? t("Enter a buddy name between 1 and 40 characters.") :
                    buddyForm.changes ? t("Unsaved buddy changes") : null}
                </p>
              </form>
              <div className="buddy-catalog-grid">
              {studioBuddies(buddy.confirmed.buddyType).map(({ type, current }) => (
                <button className="buddy-catalog-card" type="button" key={type}
                  aria-pressed={buddy.draft.buddyType === type} onClick={() => editBuddy(() => buddy.onSelect(type))}>
                  <span className="buddy-catalog-art" aria-hidden="true"><BuddyAvatar type={type} size={44} /></span>
                  <strong>{t(BUDDIES[type].label)}</strong>
                  {current && <small>{t("Current buddy")}</small>}
                  {!current && buddy.draft.buddyType === type && <small>{t("Selected buddy")}</small>}
                </button>
              ))}
              </div>
            </>
          ) : catalogue?.status === "ready" ? (
            <>
              {tab === "outfit" && preview.available && <p className="buddy-catalog-note">{t("Outfit previews change the colour of your buddy’s existing top.")}</p>}
              {selection.outfit && !quote && <p className="buddy-catalog-note">{t("Coin balance unavailable")}</p>}
              {quote && !quote.item.owned && purchase.status === "idle" && (
                quote.remaining < 0 ? (
                  <p className="buddy-catalog-note">{t("You need {{amount}} more coins. You can still preview this outfit.", { amount: -quote.remaining })}</p>
                ) : showingConfirmation ? (
                  <section className="buddy-purchase-confirmation" aria-label={t("Confirm outfit purchase")}>
                    <p>{t("Buy {{colour}} for {{price}} coins?", { colour: t(studioItemLabel(quote.item)), price: quote.item.price })}</p>
                    <p>{t("Current balance {{balance}} coins. Estimated balance after purchase {{remaining}} coins.", { balance: quote.balance, remaining: quote.remaining })}</p>
                    <div className="buddy-preview-actions">
                      <button ref={cancelButton} type="button" onClick={() => { focusActiveTab(); setConfirmation(null); }}>{t("Cancel")}</button>
                      <button type="button" onClick={() => {
                        focusActiveTab();
                        setConfirmation(null);
                        void finishMutation(() => purchase.submit(confirmation));
                      }}>{t("Confirm purchase")}</button>
                    </div>
                  </section>
                ) : null
              )}
              <div className="buddy-catalog-grid">
                {catalogue.items.map((item) => (
                  <button className="buddy-catalog-card" type="button" key={item.id}
                    aria-pressed={selection.outfit === item.id}
                    onClick={() => {
                      clearPurchaseSelection();
                      choose(item.id);
                      if (item.equipped) preview.onReset();
                      else if (preview.available) preview.onSelect(item.id);
                    }}>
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
