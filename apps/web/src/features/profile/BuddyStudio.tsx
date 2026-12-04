import { useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import type { BuddyType } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { lockStudioScroll } from "./buddy-studio-shell.ts";

export function BuddyStudio({ buddyType, buddyName, stage, coins, opener, onClose }: {
  buddyType: BuddyType;
  buddyName: string;
  stage: number;
  coins: number | null;
  opener: HTMLButtonElement;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const panelId = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const unlock = lockStudioScroll(window);
    element.showModal();
    close.current?.focus({ preventScroll: true });
    return () => {
      element.close();
      unlock();
      if (opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  return (
    <dialog ref={dialog} className="buddy-studio" role="dialog" aria-modal="true" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="buddy-studio-layout">
        <header className="buddy-studio-bar">
          <h2 id={titleId}>{t("Buddy Studio")}</h2>
          <span className="buddy-studio-coins">
            {coins === null ? t("Coin balance unavailable") : t("{{value1}} coins", { value1: coins })}
          </span>
          <button ref={close} type="button" onClick={onClose} aria-label={t("Close")}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="buddy-studio-stage">
          <BuddyAvatar type={buddyType} name={buddyName} size={180} />
          <p>{t("{{value1}} · Stage {{value2}}", { value1: buddyName, value2: stage })}</p>
        </div>
        <section className="buddy-studio-panel" aria-labelledby={panelId}>
          <h3 id={panelId}>{t("Try a new look")}</h3>
          <div className="buddy-studio-panel-content" />
        </section>
      </div>
    </dialog>
  );
}
