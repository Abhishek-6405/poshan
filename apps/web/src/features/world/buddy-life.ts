export type BuddyAction =
  | "idle"
  | "wave"
  | "walk"
  | "sit"
  | "dance"
  | "stretch"
  | "sleep"
  | "eat"
  | "drink"
  | "giggle"
  | "jump"
  | "high-five"
  | "water-plant"
  | "read"
  | "window";
export type RoomSpot =
  "centre" | "sofa" | "plant" | "window" | "bookshelf" | "bed" | "door";
export type Daylight = "morning" | "day" | "evening" | "night";
export type LifeEvent = {
  key: string;
  at: string;
  action: "eat" | "drink" | "walk";
};
export type LifeChoice = {
  action: BuddyAction;
  spot: RoomSpot;
  eventKey?: string;
};

export const ROOM_CALENDAR = {
  festivals: [
    { kind: "diwali", start: "2026-11-06", end: "2026-11-11" },
    { kind: "holi", start: "2026-03-03", end: "2026-03-04" },
    { kind: "ganpati", start: "2026-09-14", end: "2026-09-24" },
    { kind: "navratri", start: "2026-10-11", end: "2026-10-20" },
    { kind: "holi", start: "2027-03-21", end: "2027-03-23" },
    { kind: "ganpati", start: "2027-09-04", end: "2027-09-14" },
    { kind: "navratri", start: "2027-09-30", end: "2027-10-09" },
    { kind: "diwali", start: "2027-10-27", end: "2027-10-31" },
  ],
  monsoonMonths: [6, 7, 8, 9],
} as const;

export function deviceDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function daylightAt(date: Date): Daylight {
  const hour = date.getHours();
  return hour < 6 || hour >= 22
    ? "night"
    : hour < 11
      ? "morning"
      : hour < 18
        ? "day"
        : "evening";
}
export function plantStage(streak: number): number {
  return streak >= 30
    ? 4
    : streak >= 14
      ? 3
      : streak >= 7
        ? 2
        : streak >= 3
          ? 1
          : 0;
}
export function roomSeason(date: Date) {
  const today = deviceDate(date);
  return {
    festival:
      ROOM_CALENDAR.festivals.find(
        (entry) => entry.start <= today && entry.end >= today,
      )?.kind ?? null,
    rain: ROOM_CALENDAR.monsoonMonths.some(
      (month) => month === date.getMonth() + 1,
    ),
  };
}
export function chooseBuddyLife(input: {
  now: Date;
  opening?: boolean;
  events?: LifeEvent[];
  seen?: ReadonlySet<string>;
  random?: number;
}): LifeChoice {
  if (input.opening) return { action: "wave", spot: "centre" };
  if (daylightAt(input.now) === "night")
    return { action: "sleep", spot: "bed" };
  const event = input.events
    ?.filter(
      (entry) =>
        !input.seen?.has(entry.key) &&
        deviceDate(new Date(entry.at)) === deviceDate(input.now) &&
        Date.parse(entry.at) <= input.now.getTime(),
    )
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at))[0];
  if (event)
    return {
      action: event.action,
      spot: event.action === "walk" ? "door" : "sofa",
      eventKey: event.key,
    };
  const activities: LifeChoice[] = [
    { action: "sit", spot: "sofa" },
    { action: "water-plant", spot: "plant" },
    { action: "read", spot: "bookshelf" },
    { action: "window", spot: "window" },
    { action: "stretch", spot: "centre" },
    { action: "dance", spot: "centre" },
    { action: "idle", spot: "centre" },
  ];
  if (daylightAt(input.now) === "morning" && (input.random ?? 0) === 0)
    return { action: "stretch", spot: "centre" };
  return activities[
    Math.min(
      activities.length - 1,
      Math.max(0, Math.floor((input.random ?? 0.5) * activities.length)),
    )
  ];
}
