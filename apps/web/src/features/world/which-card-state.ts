export function cardState({
  cardId,
  correctId,
  pickedId,
  answered,
}: {
  cardId: string;
  correctId?: string | null;
  pickedId?: string | null;
  answered: boolean;
}): { state: "idle" | "correct" | "incorrect"; picked: boolean } {
  return {
    state: answered
      ? correctId == null || cardId === correctId
        ? "correct"
        : "incorrect"
      : "idle",
    picked: cardId === pickedId,
  };
}
