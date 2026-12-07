import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { setLanguage } from "../../i18n/index.ts";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Download, LogOut, Trash2 } from "lucide-react";
import {
  UpdateProfileRequestSchema,
  ageFromDateOfBirth,
  parseDateOfBirth,
  type ActivityLevel,
  type DietType,
  type GoalType,
  type Language,
  type MeResponse,
  type Sex,
  type BuddySettings,
  type DashboardToday,
  type KatoriSize,
  KATORI_GRAMS,
  KatoriSizeSchema,
} from "@poshan/shared";
import { BuddyPicker } from "../../components/BuddyPicker.tsx";
import { Button, Card as Panel, Chip } from "../../components/ui.tsx";
import { api, loadMe, useAuthStore } from "../../lib/api.ts";
import {
  ACTIVITY_OPTIONS,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  LANGUAGE_OPTIONS,
  MEDICAL_DISCLAIMER,
  SEX_OPTIONS,
  labelFor,
} from "../../lib/labels.ts";
import { TargetGrid } from "../onboarding/OnboardingPage.tsx";
import { setThemePreference, useThemePreference } from "../../lib/theme.ts";
import { useWorld } from "../../lib/world.ts";
import { useToastStore } from "../../lib/toast.ts";
import { MeHeader } from "./MeHeader.tsx";
import { createOutfitPurchase, type PurchaseStatus } from "./buddy-studio-purchase.ts";
import { confirmedStageClothes } from "./buddy-studio-state.ts";
import { buddyDraftPayload } from "./buddy-studio-selection.ts";
import { planStudioNavigation } from "./buddy-studio-navigation.ts";
import { StudioAnnouncements } from "./BuddyStudioCatalog.tsx";
import { createStudioAnnouncements } from "./buddy-studio-shell.ts";

export function ProfilePage() {
  useLocale();
  const theme = useThemePreference();
  const { world, error: worldError, setWorld, getSnapshot } = useWorld();
  const purchaseMounted = useRef(false);
  const studioOpen = useRef(false);
  const meAnnouncement = useRef<HTMLSpanElement>(null);
  const [announcements] = useState(() =>
    createStudioAnnouncements(() => studioOpen.current, () => meAnnouncement.current));
  const dashboardRequest = useRef(0);
  const [dash, setDash] = useState<DashboardToday | null>(null);
  async function refreshBuddyDashboard() {
    const request = ++dashboardRequest.current;
    const next = await api.getDashboard();
    if (purchaseMounted.current && dashboardRequest.current === request) setDash(next);
  }
  const [purchaseStatus, setPurchaseStatus] = useState<PurchaseStatus>("idle");
  const [purchase] = useState(() => {
    const owner = useAuthStore.getState().user?.id;
    const currentAccount = () => {
      const auth = useAuthStore.getState();
      if (!owner || auth.user?.id !== owner) throw new Error("Profile session changed");
      return auth;
    };
    return createOutfitPurchase({
      snapshot: getSnapshot,
      adopt: setWorld,
      buy: (id) => api.buyWorldItem(id),
      equip: (id, equipped) => api.equipWorldItem(id, equipped),
      read: () => api.getWorld(),
      buddy: {
        current: () => {
          const auth = useAuthStore.getState();
          return auth.user?.id === owner ? auth.me?.companion ?? null : null;
        },
        save: async (settings) => {
          currentAccount();
          return (await api.updateBuddy(settings)).companion;
        },
        read: async () => {
          currentAccount();
          const me = await loadMe();
          if (me.user.id !== owner) throw new Error("Profile session changed");
          return me.companion;
        },
        adopt: (companion) => {
          const auth = currentAccount();
          if (auth.me) auth.setMe({ ...auth.me, companion });
        },
      },
      status: (status) => { if (purchaseMounted.current) setPurchaseStatus(status); },
      onConfirmed: (result) => {
        if (result === "buddy-saved" && purchaseMounted.current) void refreshBuddyDashboard().catch(() => {});
      },
    });
  });
  useEffect(() => {
    purchaseMounted.current = true;
    return () => { purchaseMounted.current = false; };
  }, []);
  const [studioOpener, setStudioOpener] = useState<HTMLButtonElement | null>(null);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (state.user?.id !== previous.user?.id) announcements.reset();
    });
    return () => {
      unsubscribe();
      announcements.reset();
    };
  }, [announcements]);
  useEffect(() => {
    if (!studioOpener) announcements.flush();
  }, [announcements, studioOpener, picking]);
  const me = useAuthStore((s) => s.me);
  const navigate = useNavigate();
  const location = useLocation();
  const changeLook = useRef<HTMLButtonElement>(null);
  const handledStudioKey = useRef<string | null>(null);
  const openStudio = useCallback((opener: HTMLButtonElement) => {
    if (studioOpen.current) return;
    studioOpen.current = true;
    setStudioOpener(opener);
  }, []);
  const [stats, setStats] = useState({ daysLogged: 0, badges: 0 });
  const [buddy, setBuddy] = useState<BuddySettings>({
    buddyType: me?.companion?.buddyType ?? "MANGO",
    buddyName: me?.companion?.buddyName ?? t("Mango ji"),
  });
  const [error, setError] = useState("");
  const studioReady = Boolean(me?.onboardingCompleted && (me.companion ?? dash?.companion)) && !picking;
  useEffect(() => {
    const opener = changeLook.current;
    const plan = planStudioNavigation(location, {
      ready: studioReady,
      openerAvailable: Boolean(opener?.isConnected),
      alreadyOpen: studioOpen.current,
      handledKey: handledStudioKey.current,
    });
    if (!plan) return;
    handledStudioKey.current = location.key;
    if (plan.open && opener) openStudio(opener);
    void navigate(plan.to, plan.options);
  }, [location, navigate, openStudio, studioReady]);
  useEffect(() => {
    void refreshBuddyDashboard().catch(() => {});
    api
      .getProfileStats()
      .then(setStats)
      .catch(() => {});
  }, []);
  async function saveBuddy(refresh = false) {
    setError("");
    const result = await (refresh ? purchase.refresh() : purchase.saveBuddy(buddy));
    if (!purchaseMounted.current) return;
    if (result === "buddy-saved") {
      useToastStore.getState().show({ message: t("Buddy saved.") });
      setPicking(false);
    }
    if (result === "buddy-unconfirmed") setError(t("Could not save buddy"));
  }
  async function download() {
    try {
      const data = await api.exportData();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "poshan-data.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not download data"),
      );
    }
  }
  async function deleteAccount() {
    if (
      !window.confirm(
        t(
          "Delete your account and all your health data? This cannot be undone.",
        ),
      )
    )
      return;
    try {
      await api.deleteAccount();
      useAuthStore.getState().clearSession();
      navigate("/signup", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not delete account"),
      );
    }
  }
  async function logout() {
    try {
      await api.logout();
    } finally {
      useAuthStore.getState().clearSession();
      navigate("/login", { replace: true });
    }
  }
  if (!me) return null;
  const companion = dash?.companion ?? me.companion;
  const buddyName = me.companion?.buddyName ?? companion?.buddyName ?? t("Mango ji");
  const buddyType = me.companion?.buddyType ?? companion?.buddyType ?? "MANGO";
  const stage = companion?.stage ?? 1;
  const settingsDraft = buddyDraftPayload(buddy, { buddyType, buddyName });
  if (picking)
    return (
      <main className="app-page">
        <span ref={meAnnouncement} className="sr-only" role="status" aria-atomic="true" />
        <button
          className="text-left min-h-11"
          onClick={() => setPicking(false)}
        >
          {t("Back")}
        </button>
        <BuddyPicker value={buddy} onChange={setBuddy} />
        <Button
          disabled={purchaseStatus !== "idle" || !settingsDraft.changes}
          onClick={() => void saveBuddy()}
        >
          {t("Meet {{value1}}", { value1: buddy.buddyName })}
        </Button>
        {purchaseStatus === "pending" && <p role="status">{t("Saving buddy…")}</p>}
        {purchaseStatus === "uncertain" && <Button onClick={() => void saveBuddy(true)}>{t("Refresh Studio status")}</Button>}
        {error && <p role="alert">{errorMessage(error)}</p>}
      </main>
    );
  return (
    <main className="app-page">
      <span ref={meAnnouncement} className="sr-only" role="status" aria-atomic="true" />
      <StudioAnnouncements.Provider value={announcements}>
        <MeHeader
          name={me.user.displayName}
          buddyName={buddyName}
          buddyType={buddyType}
          stage={stage}
          changeLookRef={changeLook}
          onChangeLook={openStudio}
          studioOpener={studioOpener}
          onCloseStudio={() => { studioOpen.current = false; setStudioOpener(null); }}
          streak={dash?.streak.current ?? 0}
          coins={world?.balance ?? null}
          world={world}
          purchase={{ ...purchase, status: purchaseStatus }}
          catalogueUnavailable={Boolean(worldError)}
          clothes={confirmedStageClothes(world)}
        />
      </StudioAnnouncements.Provider>
      <Card title={t("Progress")}>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            { label: t("days logged"), value: stats.daysLogged },
            { label: t("day streak"), value: dash?.streak.current ?? 0 },
            { label: t("badges"), value: stats.badges },
          ].map((stat) => (
            <div key={stat.label} className="min-w-0 rounded-2xl bg-mango-wash p-2">
              <dt className="break-words text-sm text-ink">{stat.label}</dt>
              <dd className="font-heading text-xl font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <GoalCard me={me} />
      <Card title={t("About me")}>
        <dl>
          {[
            {
              label: t("Age"),
              value: me.profile?.dateOfBirth
                ? ageFromDateOfBirth(me.profile.dateOfBirth)
                : "—",
            },
            { label: t("Height"), value: `${me.profile?.heightCm ?? "—"} cm` },
            {
              label: t("Diet"),
              value: labelFor(DIET_OPTIONS, me.profile?.dietType),
            },
            {
              label: t("Activity"),
              value: labelFor(ACTIVITY_OPTIONS, me.profile?.activityLevel),
            },
            {
              label: t("My usual katori size"),
              value: `${t(me.profile?.katoriSize.toLowerCase() ?? "medium")}, ${KATORI_GRAMS[me.profile?.katoriSize ?? "MEDIUM"]} g`,
            },
          ].map((row) => (
            <div key={t(row.label)} className="settings-row">
              <dt className="text-muted">{t(row.label)}</dt>
              <dd className="font-bold text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-mango-deep">
            {t("Edit my details")}
          </summary>
          <ProfileForm me={me} />
        </details>
      </Card>
      <SettingsCard me={me} />
      <Card title={t("Privacy")}>
        <Link to="/privacy" className="settings-row">
          <span>{t("Privacy Policy")}</span>
          <ChevronRight size={18} />
        </Link>
        <Link to="/terms" className="settings-row">
          <span>{t("Terms")}</span>
          <ChevronRight size={18} />
        </Link>
        <button className="settings-row" onClick={() => void download()}>
          <span>{t("Download my data")}</span>
          <Download size={18} />
        </button>
        <button
          className="settings-row text-label-red-800"
          onClick={() => void deleteAccount()}
        >
          <span>{t("Delete account")}</span>
          <Trash2 size={18} />
        </button>
      </Card>
      <Card title={t("Settings")} id="me-settings">
        <div className="settings-row flex-wrap py-2">
          <span id="theme-label">{t("Theme")}</span>
          <div role="radiogroup" aria-labelledby="theme-label" className="theme-options flex gap-1 rounded-full border border-control-border p-1">
            {([
              { value: "light", label: t("Light") },
              { value: "dark", label: t("Dark") },
              { value: "system", label: t("System") },
            ] as const).map((option) => (
              <label key={option.value} className="relative cursor-pointer">
                <input
                  className="peer sr-only outline-none"
                  type="radio"
                  name="theme"
                  value={option.value}
                  checked={theme === option.value}
                  onChange={() => setThemePreference(option.value)}
                />
                <span className="flex min-h-11 items-center rounded-full px-3 text-sm text-ink peer-checked:bg-inverse peer-checked:text-cream peer-focus-visible:outline-3 peer-focus-visible:outline-focus peer-focus-visible:outline-offset-2">
                  {option.label}
                </span>
              </label>
            ))}
          </div>
        </div>
        <button
          className="settings-row"
          onClick={() => {
            setBuddy({
              buddyType: me.companion?.buddyType ?? "MANGO",
              buddyName: me.companion?.buddyName ?? "Mango ji",
            });
            setPicking(true);
          }}
        >
          <span>{t("Change my buddy")}</span>
          <span className="flex items-center gap-1 text-muted">
            {companion?.buddyName}
            <ChevronRight size={18} />
          </span>
        </button>
        <Link to="/meal-plan" className="settings-row">
          {t("Weekly meal plan ")}
          <ChevronRight size={18} />
        </Link>
        <Link to="/insights" className="settings-row">
          {t("Vitamins, steps and water ")}
          <ChevronRight size={18} />
        </Link>
        <Link to="/festival" className="settings-row">
          {t("Festival and fasting modes ")}
          <ChevronRight size={18} />
        </Link>
        <Link to="/stories" className="settings-row">
          {t("My stories ")}
          <ChevronRight size={18} />
        </Link>
        <Link to="/my-foods" className="settings-row">
          {t("My foods")}
        </Link>
        <Link to="/about-food-data" className="settings-row">
          {t("About our food data ")}
          <ChevronRight size={18} />
        </Link>
        <div className="settings-row">
          <span>{t("Connected apps: coming in the mobile app")}</span>
        </div>
        {["Reminders", "Parivaar and privacy"].map((label) => (
          <div className="settings-row" key={label}>
            <span>{label}</span>
            <span className="rounded-full bg-tint-stone-100 px-2 text-sm text-muted">
              {t("Soon")}
            </span>
          </div>
        ))}
      </Card>
      <p className="rounded-[20px] bg-tint-stone-100 p-4 text-sm text-muted">
        {t(MEDICAL_DISCLAIMER)}
      </p>
      {error && (
        <p role="alert" className="text-label-red-700">
          {errorMessage(error)}
        </p>
      )}
      <Button variant="outline" onClick={() => void logout()}>
        <span className="flex items-center justify-center gap-2">
          <LogOut size={18} />
          {t("Log out")}
        </span>
      </Button>
    </main>
  );
}

function SettingsCard({ me }: { me: MeResponse }) {
  useLocale();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(body: { language?: Language }) {
    const previousLanguage = me.settings.language;
    if (body.language) setLanguage(body.language);
    setSaving(true);
    setError(null);
    try {
      await api.updateSettings(body);
      await loadMe();
    } catch (err) {
      setLanguage(previousLanguage);
      setError(
        err instanceof Error ? err.message : t("Could not save settings"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title={t("Language")}>
      <div className="grid grid-cols-3 gap-2">
        {LANGUAGE_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            disabled={saving}
            selected={me.settings.language === option.value}
            onClick={() => void save({ language: option.value })}
          >
            {option.value === "HI"
              ? "हिन्दी"
              : option.value === "MR"
                ? "मराठी"
                : t("English")}
          </Chip>
        ))}
      </div>
      {error ? <ErrorText>{errorMessage(error)}</ErrorText> : null}
    </Card>
  );
}

function GoalCard({ me }: { me: MeResponse }) {
  useLocale();
  const [goalType, setGoalType] = useState<GoalType>(
    me.activeGoal?.type ?? "MAINTENANCE",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dob = me.profile?.dateOfBirth ?? null;
  const age = dob && parseDateOfBirth(dob) ? ageFromDateOfBirth(dob) : null;
  const options = GOAL_OPTIONS.map((o) => ({
    ...o,
    disabled: o.value === "FAT_LOSS" && (age === null || age < 18),
  }));

  async function onSave() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.createGoal({ type: goalType });
      setMessage(result.plan.explanation);
      await loadMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not update goal"));
    } finally {
      setSaving(false);
    }
  }

  const target = me.currentTarget;
  return (
    <Card title={t("My goal")}>
      <p className="text-label-stone-700">
        {t("Current goal:")}{" "}
        <strong>
          {me.activeGoal
            ? labelFor(GOAL_OPTIONS, me.activeGoal.type)
            : t("Not set")}
        </strong>
      </p>
      {target ? (
        <TargetGrid
          compact
          calories={target.caloriesKcal}
          protein={target.proteinG}
          carbs={target.carbsG}
          fat={target.fatG}
        />
      ) : null}
      <p className="text-sm text-muted">
        {t("Updated every Monday from your logs and trend weight.")}
      </p>
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-mango-deep">
          {t("Change goal")}
        </summary>
        <SelectField<GoalType>
          label={t("New goal")}
          value={goalType}
          options={options}
          onChange={setGoalType}
        />
        {age !== null && age < 18 ? (
          <p className="text-sm text-label-stone-500">
            {t("Fat loss goals are available from age 18.")}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={saving || goalType === me.activeGoal?.type}
          className="min-h-12 rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-50"
        >
          {saving ? t("Updating…") : t("Update goal")}
        </button>
        {message ? (
          <p className="text-sm text-label-emerald-800">{t(message)}</p>
        ) : null}
        {error ? <ErrorText>{errorMessage(error)}</ErrorText> : null}
      </details>
    </Card>
  );
}

function ProfileForm({ me }: { me: MeResponse }) {
  useLocale();
  const p = me.profile;
  const [displayName, setDisplayName] = useState(p?.displayName ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(p?.dateOfBirth ?? "");
  const [sex, setSex] = useState<Sex | "">(p?.sex ?? "");
  const [heightCm, setHeightCm] = useState(p?.heightCm?.toString() ?? "");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | "">(
    p?.activityLevel ?? "",
  );
  const [dietType, setDietType] = useState<DietType | "">(p?.dietType ?? "");
  const [katoriSize, setKatoriSize] = useState<KatoriSize>(
    p?.katoriSize ?? "MEDIUM",
  );
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus(null);
    const parsed = UpdateProfileRequestSchema.safeParse({
      displayName,
      dateOfBirth: dateOfBirth || undefined,
      sex: sex || undefined,
      heightCm: heightCm ? Number(heightCm) : undefined,
      activityLevel: activityLevel || undefined,
      dietType: dietType || undefined,
      katoriSize,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? t("Please check your details"),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.updateProfile(parsed.data);
      await loadMe();
      setStatus(t("Saved"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not save profile"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        <InputField
          label={t("Name")}
          value={displayName}
          onChange={setDisplayName}
        />
        <InputField
          label={t("Date of birth")}
          type="date"
          value={dateOfBirth}
          onChange={setDateOfBirth}
        />
        <SelectField<Sex>
          label={t("Sex")}
          value={sex}
          options={SEX_OPTIONS}
          onChange={setSex}
          placeholder
        />
        <InputField
          label={t("Height (cm)")}
          type="number"
          value={heightCm}
          onChange={setHeightCm}
        />
        <SelectField<ActivityLevel>
          label={t("Activity level")}
          value={activityLevel}
          options={ACTIVITY_OPTIONS}
          onChange={setActivityLevel}
          placeholder
        />
        <SelectField<DietType>
          label={t("Diet")}
          value={dietType}
          options={DIET_OPTIONS}
          onChange={setDietType}
          placeholder
        />
        <SelectField<KatoriSize>
          label={t("My usual katori size")}
          value={katoriSize}
          options={KatoriSizeSchema.options.map((size) => ({
            value: size,
            label: `${t(size.toLowerCase())} (${KATORI_GRAMS[size]} g)`,
          }))}
          onChange={setKatoriSize}
        />
        <p className="text-xs text-label-stone-500">
          {t(
            "Changing these does not change this week&apos;s targets. Update your goal to recalculate.",
          )}
        </p>
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 font-semibold text-label-stone-800 transition hover:bg-tint-stone-50 disabled:opacity-50"
        >
          {saving ? t("Saving…") : t("Save details")}
        </button>
        {status ? (
          <p className="text-sm text-label-emerald-800">{t(status)}</p>
        ) : null}
        {error ? <ErrorText>{errorMessage(error)}</ErrorText> : null}
      </form>
    </div>
  );
}

function Card({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  useLocale();
  return (
    <Panel className="flex flex-col gap-3" id={id} tabIndex={id ? -1 : undefined}>
      <h2 className="text-lg font-semibold text-label-stone-900">{title}</h2>
      {children}
    </Panel>
  );
}

function ErrorText({ children }: { children: ReactNode }) {
  useLocale();
  return (
    <p className="text-sm text-label-red-700" role="alert">
      {children}
    </p>
  );
}

function InputField({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  useLocale();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-label-stone-700">{label}</span>
      <input
        aria-label={label}
        className="min-h-11 rounded-2xl border border-control-border bg-control px-4 py-2.5 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  placeholder,
}: {
  label: string;
  value: T | "";
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: boolean;
}) {
  useLocale();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-label-stone-700">{label}</span>
      <select
        aria-label={label}
        className="min-h-11 rounded-2xl border border-control-border bg-control px-4 py-2.5 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {placeholder ? (
          <option value="" disabled>
            {t("Choose…")}
          </option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {t(o.label)}
          </option>
        ))}
      </select>
    </label>
  );
}
