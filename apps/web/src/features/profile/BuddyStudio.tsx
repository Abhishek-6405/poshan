import { useId, type Ref } from "react";
import { X } from "lucide-react";
import type { BuddyType, WorldState } from "@poshan/shared";
import { t } from "../../i18n/index.ts";
import { BuddyStudioCatalog } from "./BuddyStudioCatalog.tsx";
import type { PreviewControls } from "./buddy-studio-state.ts";
import type { OutfitPurchase } from "./buddy-studio-purchase.ts";


export function BuddyStudio({ titleId, closeRef, coins, onClose, world, unavailable, buddyType, preview, purchase }: {
  titleId: string;
  closeRef: Ref<HTMLButtonElement>;
  coins: number | null;
  world: WorldState | null;
  unavailable: boolean;
  buddyType: BuddyType;
  preview: PreviewControls;
  purchase: OutfitPurchase;
  onClose: () => void;
}) {
  const panelId = useId();

  return (
    <>
      <header className="buddy-studio-bar">
        <h2 id={titleId}>{t("Buddy Studio")}</h2>
        <span className="buddy-studio-coins">
          {coins === null ? t("Coin balance unavailable") : t("{{value1}} coins", { value1: coins })}
        </span>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={t("Close")}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <section className="buddy-studio-panel" aria-labelledby={panelId}>
        <h3 id={panelId}>{t("Try a new look")}</h3>
        <BuddyStudioCatalog world={world} unavailable={unavailable} buddyType={buddyType} headingId={panelId} preview={preview} purchase={purchase} />
      </section>
    </>
  );
}
