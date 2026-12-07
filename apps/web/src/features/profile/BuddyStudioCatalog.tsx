import { createContext, useContext, useLayoutEffect, useId, useRef, useState } from "react";
import { BUDDIES, type BuddySettings, type ShopItem, type WorldState } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { ItemArt } from "../world/WorldArt.tsx";
import { categories, defaultCategory, selectStudioItem, studioBuddies, studioItemLabel, studioItems, type Category, type Selection } from "./buddy-studio-catalog.ts";
import type { PreviewControls } from "./buddy-studio-state.ts";
import { outfitQuote, type OutfitPurchase, type OutfitQuote, type PurchaseFeedback } from "./buddy-studio-purchase.ts";
import { buddyDraftPayload, type BuddyDraftControls } from "./buddy-studio-selection.ts";
import { captureStudioFocus, focusStudioTarget, studioMutationMessage, type createStudioAnnouncements } from "./buddy-studio-shell.ts";

export const StudioAnnouncements = createContext<ReturnType<typeof createStudioAnnouncements> | null>(null);

export function studioPrimaryAction(category: Category, status: OutfitPurchase["status"], options: {
  selected?: Pick<ShopItem, "owned" | "equipped">;
  quote?: ReturnType<typeof outfitQuote>;
  confirmation?: OutfitQuote | null;
  buddyChanged?: boolean;
}) {
  if (status === "uncertain") return { kind: "refresh", disabled: false } as const;
  const disabled = status === "pending";
  if (category === "buddy") return { kind: "save", disabled: disabled || !options.buddyChanged } as const;
  if (options.selected?.owned) {
    return { kind: options.selected.equipped ? "unequip" : "equip", disabled } as const;
  }
  const { quote, confirmation } = options;
  if (!quote || quote.item.owned || quote.remaining < 0) return { kind: "none", disabled: true } as const;
  if (!disabled && confirmation?.itemId === quote.item.id && confirmation.price === quote.item.price) {
    return { kind: "confirm", disabled: false } as const;
  }
  return { kind: "buy", disabled } as const;
}

export function BuddyStudioCatalog({ world, unavailable, buddy, headingId, preview, purchase }: {
  world: WorldState | null; unavailable: boolean; buddy: BuddyDraftControls; headingId: string;
  preview: PreviewControls;
  purchase: OutfitPurchase;
}) {
  const id = useId();
  const announcements = useContext(StudioAnnouncements);
  const resultRegion = useRef<HTMLSpanElement>(null);
  const mutationRunning = useRef(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [category, setCategory] = useState<Category>(defaultCategory);
  const [selection, setSelection] = useState<Selection>({});
  const [confirmation, setConfirmation] = useState<OutfitQuote | null>(null);
  const [feedback, setFeedback] = useState<PurchaseFeedback>();
  const feedbackVersion = useRef(0);
  const equipmentVersion = useRef<number | undefined>(undefined);
  const buddySubmitted = useRef<BuddySettings | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const outfitAction = useRef<HTMLButtonElement>(null);
  const focusReturn = useRef<{ waitForResult: boolean; ticket: ReturnType<typeof captureStudioFocus> } | null>(null);
  const mounted = useRef(false);
  const labels = { outfit: t("Outfit"), buddy: t("Buddy") };
  const choose = (value: string) => setSelection((previous) => selectStudioItem(previous, category, value));
  const catalogue = category === "buddy" ? null : studioItems(world, unavailable);
  const hasPreview = preview.applied.outfit !== undefined;
  const focusActiveTab = () => tabs.current[categories.indexOf(category)]?.focus({ preventScroll: true });
  const quote = selection.outfit ? outfitQuote(world, selection.outfit) : undefined;
  const selected = catalogue?.items.find((item) => item.id === selection.outfit);
  const buddyForm = buddyDraftPayload(buddy.draft, buddy.confirmed);
  const action = studioPrimaryAction(category, purchase.status, { selected, quote, confirmation, buddyChanged: buddyForm.changes });
  const showingConfirmation = action.kind === "confirm";
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      focusReturn.current?.ticket.cancel();
      focusReturn.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (showingConfirmation) focusStudioTarget(cancelButton.current, false);
  }, [showingConfirmation]);
  useLayoutEffect(() => {
    const returning = focusReturn.current;
    if (!returning || showingConfirmation || (returning.waitForResult && (purchase.status === "pending" || !feedback))) return;
    focusReturn.current = null;
    returning.ticket.moveTo(outfitAction.current);
  }, [showingConfirmation, feedback, purchase.status, action.kind]);

  function returnToOutfitAction(waitForResult: boolean) {
    focusReturn.current?.ticket.cancel();
    focusReturn.current = null;
    const tab = tabs.current[categories.indexOf("outfit")];
    if (tab && focusStudioTarget(tab)) {
      focusReturn.current = { waitForResult, ticket: captureStudioFocus(tab) };
    }
  }

  function clearPurchaseSelection() {
    focusReturn.current?.ticket.cancel();
    focusReturn.current = null;
    feedbackVersion.current += 1;
    setConfirmation(null);
    setFeedback(undefined);
    setSelection((current) => ({ ...current, outfit: undefined }));
  }

  async function finishMutation(operation: () => Promise<PurchaseFeedback | undefined>) {
    if (mutationRunning.current) return;
    mutationRunning.current = true;
    const version = feedbackVersion.current;
    const announce = announcements?.begin(resultRegion.current);
    const result = await operation().finally(() => { mutationRunning.current = false; });
    if (!result) return;
    announce?.(feedbackLabels[result]);
    if (!mounted.current) return;
    if (version === feedbackVersion.current) {
      if (result === "buddy-saved" && buddySubmitted.current) {
        buddy.onSaved(buddySubmitted.current);
        buddySubmitted.current = null;
      }
      if ((result === "equipped" || result === "unequipped") && equipmentVersion.current === version) {
        equipmentVersion.current = undefined;
        preview.onReset();
      }
    }
    setFeedback(result);
  }

  const feedbackLabels = {
    pending: t("Updating Studio…"),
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
  const mutationMessage = studioMutationMessage(purchase.status, feedback, feedbackLabels);
  const outfitLabel = {
    equip: t("Equip"), unequip: t("Unequip"), buy: t("Buy outfit"), refresh: t("Refresh Studio status"),
  };

  function activateOutfitAction() {
    if (action.disabled) return;
    setFeedback(undefined);
    if ((action.kind === "equip" || action.kind === "unequip") && selected) {
      equipmentVersion.current = feedbackVersion.current;
      void finishMutation(() => purchase.equip(selected.id, !selected.equipped));
    } else if (action.kind === "buy" && quote) {
      setConfirmation({ itemId: quote.item.id, price: quote.item.price });
    } else if (action.kind === "refresh") {
      // Refresh can remove this button while there is no actionable selection.
      if (!selected?.owned && (!quote || quote.item.owned || quote.remaining < 0)) focusActiveTab();
      void finishMutation(purchase.refresh);
    }
  }

  function changeCategory(next: Category) {
    if (next !== category) {
      focusReturn.current?.ticket.cancel();
      focusReturn.current = null;
    }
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
      <span className="sr-only" role="status" aria-atomic="false">
        <span>{purchase.status === "pending" ? feedbackLabels.pending : ""}</span>
        <span ref={resultRegion} />
      </span>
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
          {category === tab && (
            <>
              <div className="buddy-catalog-actions">
                {tab === "buddy" ? (
                  <form className="buddy-studio-name" onSubmit={(event) => {
                    event.preventDefault();
                    const payload = buddyForm.payload;
                    if (!payload || action.kind !== "save" || action.disabled) return;
                    setFeedback(undefined);
                    buddySubmitted.current = buddy.draft;
                    focusActiveTab();
                    void finishMutation(() => purchase.saveBuddy(payload));
                  }}>
                    <label htmlFor={`${id}-buddy-name`}>{t("Give your buddy a name")}</label>
                    <input id={`${id}-buddy-name`} value={buddy.draft.buddyName} maxLength={40}
                      aria-invalid={!buddyForm.valid} aria-describedby={`${id}-buddy-draft`}
                      onChange={(event) => editBuddy(() => buddy.onName(event.target.value))} />
                    {action.kind === "save" && <button className="buddy-outfit-primary" type="submit" disabled={action.disabled}>
                      {t("Save buddy")}
                    </button>}
                    <p id={`${id}-buddy-draft`} className="buddy-catalog-note" role="status">
                      {!buddyForm.valid ? t("Enter a buddy name between 1 and 40 characters.") :
                        buddyForm.changes ? t("Unsaved buddy changes") : null}
                    </p>
                  </form>
                ) : showingConfirmation && quote && confirmation ? (
                  <section className="buddy-purchase-confirmation" aria-label={t("Confirm outfit purchase")}>
                    <p>{t("Buy the {{colour}} outfit? Price: {{cost}}.", {
                      colour: t(studioItemLabel(quote.item)),
                      cost: t("coinAmount", { count: quote.item.price }),
                    })}</p>
                    <p>{t("Current balance: {{balance}}. Estimated balance after purchase: {{remaining}}.", {
                      balance: t("coinAmount", { count: quote.balance }),
                      remaining: t("coinAmount", { count: quote.remaining }),
                    })}</p>
                    <div className="buddy-preview-actions">
                      <button ref={cancelButton} type="button" onClick={() => { returnToOutfitAction(false); setConfirmation(null); }}>{t("Cancel")}</button>
                      <button className="buddy-outfit-primary" type="button" onClick={() => {
                        returnToOutfitAction(true);
                        setConfirmation(null);
                        void finishMutation(() => purchase.submit(confirmation));
                      }}>{t("Confirm purchase")}</button>
                    </div>
                  </section>
                ) : (
                  <>
                    <div className="buddy-preview-actions">
                      {(action.kind === "equip" || action.kind === "unequip" || action.kind === "buy" || action.kind === "refresh") && (
                        <button ref={outfitAction} className="buddy-outfit-primary" type="button"
                          aria-disabled={action.disabled || undefined} onClick={activateOutfitAction}>
                          {outfitLabel[action.kind]}
                        </button>
                      )}
                      {hasPreview && <button type="button" onClick={() => { focusActiveTab(); clearPurchaseSelection(); preview.onReset(); }}>
                        {t("Reset preview")}
                      </button>}
                      {preview.available && preview.clothes.outfit !== undefined && (
                        <button type="button" onClick={() => { focusActiveTab(); clearPurchaseSelection(); preview.onSelect(null); }}>
                          {t("Try without this item")}
                        </button>
                      )}
                    </div>
                    <p className="buddy-catalog-note" role="status">
                      {!preview.available ? t("Outfit previews are unavailable for this buddy or device.") :
                        preview.applied.outfit === null ? t("Temporarily removed") :
                        preview.applied.outfit !== undefined ? t("Previewing") : null}
                    </p>
                    {selected && !quote && !selected.owned && <p className="buddy-catalog-note">{t("Coin balance unavailable")}</p>}
                    {quote && !quote.item.owned && quote.remaining < 0 && purchase.status === "idle" && (
                      <p className="buddy-catalog-note">{t("Still needed: {{shortfall}}. You can still preview this outfit.", {
                        shortfall: t("coinAmount", { count: -quote.remaining }),
                      })}</p>
                    )}
                  </>
                )}
                {tab === "buddy" && (action.kind === "refresh" || hasPreview) && (
                  <div className="buddy-preview-actions">
                    {action.kind === "refresh" && <button className="buddy-outfit-primary" type="button"
                      onClick={() => { focusActiveTab(); void finishMutation(purchase.refresh); }}>{t("Refresh Studio status")}</button>}
                    {hasPreview && <button type="button" onClick={() => { focusActiveTab(); clearPurchaseSelection(); preview.onReset(); }}>
                      {t("Reset preview")}
                    </button>}
                  </div>
                )}
                <p className="buddy-catalog-note" aria-hidden="true">{mutationMessage}</p>
              </div>
              <div className="buddy-catalog-scroll">
                {tab === "buddy" ? (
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
                ) : catalogue?.status === "ready" ? (
                  <>
                    {preview.available && <p className="buddy-catalog-note">{t("Outfit previews change the colour of your buddy’s existing top.")}</p>}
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
                          <small>{item.owned ? t("Owned") : t("coinAmount", { count: item.price })}</small>
                          {item.equipped && <small>{t("Equipped")}</small>}
                          {preview.applied.outfit === item.id && <small className="buddy-preview-label">{t("Previewing")}</small>}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p role="status" className="buddy-catalog-note">{catalogue?.status === "loading" ? t("Loading…") :
                    catalogue?.status === "unavailable" ? t("Catalogue unavailable") : t("No items available")}</p>
                )}
              </div>
            </>
          )}
        </div>
      ))}
    </>
  );
}
