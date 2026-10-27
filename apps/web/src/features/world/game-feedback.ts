export type GameSound = "tap" | "pop" | "success";
const SOUND_PREFERENCE_KEY = "poshan-khel-sounds";

export function readGameSoundPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_PREFERENCE_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveGameSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREFERENCE_KEY, enabled ? "on" : "off");
  } catch {}
}
export function gameFeedback(sound: GameSound, enabled: boolean) {
  try {
    if (typeof navigator.vibrate === "function")
      navigator.vibrate(sound === "success" ? [15, 25, 15] : 8);
  } catch {}
  if (!enabled) return;
  const audio = new Audio(`/audio/khel-${sound}.wav`);
  audio.volume = 0.2;
  void audio.play().catch(() => {});
}
