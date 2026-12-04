import { BuddySettingsSchema, defaultBuddyName, type BuddySettings, type BuddyType } from "@poshan/shared";

export type BuddyDraftControls = {
  confirmed: BuddySettings;
  draft: BuddySettings;
  onTab: (open: boolean) => void;
  onSelect: (type: BuddyType) => void;
  onName: (name: string) => void;
  onSaved: (submitted: BuddySettings) => void;
};

export function sameBuddy(first: BuddySettings | null | undefined, second: BuddySettings): boolean {
  return first?.buddyType === second.buddyType && first.buddyName === second.buddyName;
}

export function selectBuddyDraft(current: BuddySettings, confirmed: BuddySettings, type: BuddyType): BuddySettings {
  if (current.buddyType === type) return current;
  return type === confirmed.buddyType ? confirmed : { buddyType: type, buddyName: defaultBuddyName(type) };
}

export function buddyDraftPayload(draft: BuddySettings, confirmed: BuddySettings) {
  const parsed = BuddySettingsSchema.safeParse(draft);
  return { valid: parsed.success, changes: parsed.success && !sameBuddy(confirmed, parsed.data),
    payload: parsed.success ? parsed.data : undefined };
}
