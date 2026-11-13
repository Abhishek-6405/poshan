import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Heart,
  LogOut,
  UserMinus,
  Users,
} from "lucide-react";
import { PARIVAAR_CHEERS, type ParivaarGroup } from "@poshan/shared";
import { Button, Card } from "../../components/ui.tsx";
import { api, useAuthStore } from "../../lib/api.ts";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CHEER_TEXT = new Map(
  PARIVAAR_CHEERS.map((cheer) => [cheer.code, cheer.text]),
);

export function ParivaarPage() {
  useLocale();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteFromLink = searchParams.get("code") ?? "";
  const [groups, setGroups] = useState<ParivaarGroup[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [createName, setCreateName] = useState("");
  const [joinCode, setJoinCode] = useState(inviteFromLink);
  const [cheerTarget, setCheerTarget] = useState("");
  const [cheerKind, setCheerKind] = useState<
    (typeof PARIVAAR_CHEERS)[number]["code"]
  >(PARIVAAR_CHEERS[0].code);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const result = await api.getParivaars();
    setGroups(result.groups);
    setSelectedId((current) =>
      result.groups.some((group) => group.id === current)
        ? current
        : (result.groups[0]?.id ?? ""),
    );
  }

  useEffect(() => {
    let active = true;
    api
      .getParivaars()
      .then((result) => {
        if (!active) return;
        setGroups(result.groups);
        setSelectedId(result.groups[0]?.id ?? "");
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : t("Could not load Parivaar."),
          );
      });
    return () => {
      active = false;
    };
  }, []);

  const group = useMemo(
    () => groups.find((item) => item.id === selectedId) ?? null,
    [groups, selectedId],
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : t("That action could not be completed."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function createGroup() {
    if (!createName.trim()) return;
    await run(async () => {
      const created = await api.createParivaar(createName.trim());
      setGroups((current) => [...current, created]);
      setSelectedId(created.id);
      setCreateName("");
      setNotice(
        t(
          "Your Parivaar is ready. Share the invite code with someone you trust.",
        ),
      );
    });
  }

  async function joinGroup() {
    if (!joinCode.trim()) return;
    await run(async () => {
      const joined = await api.joinParivaar(joinCode.trim());
      setGroups((current) =>
        current.some((item) => item.id === joined.id)
          ? current
          : [...current, joined],
      );
      setSelectedId(joined.id);
      setJoinCode("");
      setSearchParams({}, { replace: true });
      setNotice(t("You joined the Parivaar."));
    });
  }

  async function copyInvite() {
    if (!group) return;
    const inviteLink = `${window.location.origin}/parivaar?code=${encodeURIComponent(group.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setNotice(t("Invite link copied."));
    } catch {
      setNotice(t("Invite code: {{value1}}", { value1: group.inviteCode }));
    }
  }

  async function vote(questCode: string) {
    if (!group) return;
    await run(async () => {
      const updated = await api.voteParivaarQuest(group.id, questCode);
      setGroups((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setNotice(t("Your vote is saved for next week."));
    });
  }

  async function sendCheer(toUserId: string) {
    if (!group) return;
    await run(async () => {
      await api.sendParivaarCheer(group.id, toUserId, cheerKind);
      setCheerTarget("");
      await refresh();
      setNotice(t("Cheer sent."));
    });
  }

  async function leaveGroup() {
    if (!group) return;
    await run(async () => {
      await api.leaveParivaar(group.id);
      await refresh();
      setNotice(t("You left the Parivaar."));
    });
  }

  async function removeMember(userId: string) {
    if (!group) return;
    await run(async () => {
      await api.removeParivaarMember(group.id, userId);
      await refresh();
      setNotice(t("Member removed."));
    });
  }

  return (
    <main className="app-page">
      <header className="flex items-center gap-3">
        <Link to="/" className="icon-button" aria-label={t("Back home")}>
          <ArrowLeft size={22} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">
            {t("Parivaar · ")}
            {group?.members.length ?? 0} {t(" members")}
          </p>
          <h1 className="truncate text-3xl font-extrabold">
            {group?.name ?? t("Your people, cheering you on")}
          </h1>
        </div>
        {group && (
          <Button onClick={() => void copyInvite()}>
            <Copy size={17} /> {t(" Invite")}
          </Button>
        )}
      </header>
      {group && (
        <p className="-mt-3 text-sm text-muted">
          {t("Invite code: ")}
          <strong className="select-all tracking-wider text-ink">
            {group.inviteCode}
          </strong>
        </p>
      )}

      {groups.length > 1 && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("Choose a Parivaar")}
          <select
            className="min-h-11 rounded-xl border border-control-border bg-control px-3"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {!group ? (
        <>
          <Card className="bg-mint-wash!">
            <div className="flex items-center gap-3">
              <Users size={30} />
              <h2 className="text-xl font-bold">
                {t("A small team for steady habits")}
              </h2>
            </div>
            <p className="mt-2">
              {t(
                "Share check-ins and kind encouragement. Personal health details stay private.",
              )}
            </p>
          </Card>
          <Card>
            <h2 className="text-xl font-bold">{t("Create a Parivaar")}</h2>
            <form
              className="mt-3 flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void createGroup();
              }}
            >
              <label className="text-sm font-semibold" htmlFor="parivaar-name">
                {t("Parivaar name")}
              </label>
              <input
                id="parivaar-name"
                className="min-h-11 rounded-xl border border-control-border bg-control px-3"
                maxLength={40}
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
              />
              <Button disabled={busy || !createName.trim()}>
                {t("Create")}
              </Button>
            </form>
          </Card>
          <Card>
            <h2 className="text-xl font-bold">{t("Join with an invite")}</h2>
            <form
              className="mt-3 flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void joinGroup();
              }}
            >
              <label className="text-sm font-semibold" htmlFor="invite-code">
                {t("Invite code")}
              </label>
              <input
                id="invite-code"
                className="min-h-11 rounded-xl border border-control-border bg-control px-3 uppercase"
                value={joinCode}
                onChange={(event) =>
                  setJoinCode(event.target.value.toUpperCase())
                }
              />
              <Button variant="outline" disabled={busy || !joinCode.trim()}>
                {t("Join")}
              </Button>
            </form>
          </Card>
        </>
      ) : (
        <>
          <section className="rounded-[26px] bg-community-surface p-5 text-community-foreground">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold tracking-wide">
                {t("TEAM QUEST · THIS WEEK")}
              </p>
              <span className="rounded-full bg-surface px-3 py-1 text-sm font-bold text-protein">
                +{group.quest.rewardCoins} {t(" coins each")}
              </span>
            </div>
            <h2 className="mt-3 font-heading text-2xl font-bold">
              {t(group.quest.title)}
            </h2>
            <div className="mt-4 space-y-3">
              {group.members.map((member) => (
                <div
                  key={member.userId}
                  className="rounded-2xl bg-community-overlay/10 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold">{member.displayName}</p>
                      <p className="text-sm text-community-foreground/80">
                        {member.buddyName} · {member.currentStreak}
                        {t("-day streak · ")}
                        {member.checkInDays}
                        {t("/7 check-ins")}
                      </p>
                    </div>
                    {group.quest.completed && (
                      <Check size={20} aria-label={t("Team quest complete")} />
                    )}
                  </div>
                  <div
                    className="mt-3 grid grid-cols-7 gap-1.5"
                    aria-label={t("{{value1}} team quest ticks", {
                      value1: member.displayName,
                    })}
                  >
                    {member.questTicks.map((done, index) => (
                      <span
                        key={index}
                        aria-label={`${WEEKDAYS[index]} ${done ? "done" : t("not done")}`}
                        className={`flex aspect-square items-center justify-center rounded-lg ${done ? "bg-community-tick text-community-tick-foreground" : "border border-dashed border-community-tick-edge"}`}
                      >
                        {done && <Check size={16} />}
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-7 text-center text-[11px] text-community-foreground/75">
                    {WEEKDAYS.map((day) => (
                      <span key={t(day)}>{t(day)}</span>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-community-foreground/80">
                      {t("Check-ins")}
                    </span>
                    {member.checkInTicks.map((done, index) => (
                      <span
                        key={index}
                        aria-label={t("{{value1}} check-in {{value2}}", {
                          value1: WEEKDAYS[index],
                          value2: done ? "yes" : "no",
                        })}
                        className={`size-3 rounded-full ${done ? "bg-community-tick" : "bg-community-overlay/25"}`}
                      />
                    ))}
                    {member.userId !== group.ownerId && group.isOwner && (
                      <button
                        className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-full bg-community-overlay/15 px-3 text-xs font-bold"
                        onClick={() => void removeMember(member.userId)}
                      >
                        <UserMinus size={14} /> {t(" Remove")}
                      </button>
                    )}
                  </div>
                  {member.userId !== currentUserId && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        className="inline-flex min-h-9 items-center gap-1 rounded-full bg-control px-3 text-sm font-bold text-ink"
                        onClick={() =>
                          setCheerTarget(
                            cheerTarget === member.userId ? "" : member.userId,
                          )
                        }
                      >
                        <Heart size={15} /> {t(" Send cheer")}
                      </button>
                      {cheerTarget === member.userId && (
                        <>
                          <select
                            aria-label={t("Cheer for {{value1}}", {
                              value1: member.displayName,
                            })}
                            className="min-h-9 rounded-lg border border-community-line/40 bg-control px-2 text-sm text-ink"
                            value={cheerKind}
                            onChange={(event) =>
                              setCheerKind(
                                event.target.value as typeof cheerKind,
                              )
                            }
                          >
                            {PARIVAAR_CHEERS.map((cheer) => (
                              <option key={cheer.code} value={cheer.code}>
                                {t(cheer.text)}
                              </option>
                            ))}
                          </select>
                          <button
                            className="min-h-9 rounded-full bg-inverse px-3 text-sm font-bold text-inverse-foreground"
                            disabled={busy}
                            onClick={() => void sendCheer(member.userId)}
                          >
                            {t("Send")}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {group.quest.completed && (
              <p className="mt-3 font-semibold">
                {t("Team quest complete! Everyone earned coins and XP.")}
              </p>
            )}
          </section>

          <Card className="bg-tint-sky-50!">
            <p className="font-semibold text-label-sky-900">
              {t(
                "Weight, body measurements, calories, macros, goals and foods eaten are never shared with your Parivaar.",
              )}
            </p>
          </Card>

          <Card>
            <p className="text-xs font-bold uppercase text-muted">
              {t("Next team quest")}
            </p>
            <h2 className="mt-1 text-xl font-bold">
              {t("Starts Monday · vote with a tap")}
            </h2>
            <div className="mt-3 space-y-2">
              {group.nextQuests.map((quest) => (
                <button
                  key={quest.code}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3 text-left ${group.myNextQuestVote === quest.code ? "border-protein bg-mint-wash" : "border-control-border bg-control"}`}
                  aria-pressed={group.myNextQuestVote === quest.code}
                  disabled={busy}
                  onClick={() => void vote(quest.code)}
                >
                  <span className="font-semibold">{t(quest.title)}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {quest.votes} {t(" votes")}
                  </span>
                </button>
              ))}
            </div>
          </Card>

          {group.recentCheers.length > 0 && (
            <Card>
              <h2 className="text-lg font-bold">{t("Recent cheers")}</h2>
              <div className="mt-2 space-y-2">
                {group.recentCheers.map((cheer, index) => (
                  <p key={`${cheer.createdAt}-${index}`} className="text-sm">
                    {t("{{value1}} cheered {{value2}}: “{{value3}}”", {
                      value1: cheer.fromName,
                      value2: cheer.toName,
                      value3: t(CHEER_TEXT.get(cheer.kind)),
                    })}
                  </p>
                ))}
              </div>
            </Card>
          )}
          <div className="flex justify-end">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void leaveGroup()}
            >
              <LogOut size={17} /> {t(" Leave Parivaar")}
            </Button>
          </div>
        </>
      )}
      {notice && (
        <p role="status" className="text-sm text-protein">
          {t(notice)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-label-red-700">
          {errorMessage(error)}
        </p>
      )}
    </main>
  );
}
