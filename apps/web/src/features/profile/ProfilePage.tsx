import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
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

export function ProfilePage() {
  const me = useAuthStore((s) => s.me);
  const navigate = useNavigate();
  const [dash, setDash] = useState<DashboardToday | null>(null);
  const [stats, setStats] = useState({ daysLogged: 0, badges: 0 });
  const [picking, setPicking] = useState(false);
  const [buddy, setBuddy] = useState<BuddySettings>({
    buddyType: me?.companion?.buddyType ?? "MANGO",
    buddyName: me?.companion?.buddyName ?? "Mango ji",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api
      .getDashboard()
      .then(setDash)
      .catch(() => {});
    api
      .getProfileStats()
      .then(setStats)
      .catch(() => {});
  }, []);
  async function saveBuddy() {
    setBusy(true);
    try {
      await api.updateBuddy(buddy);
      await loadMe();
      setPicking(false);
      setDash(await api.getDashboard());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save buddy");
    } finally {
      setBusy(false);
    }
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
      setError(err instanceof Error ? err.message : "Could not download data");
    }
  }
  async function deleteAccount() {
    if (
      !window.confirm(
        "Delete your account and all your health data? This cannot be undone.",
      )
    )
      return;
    try {
      await api.deleteAccount();
      useAuthStore.getState().clearSession();
      navigate("/signup", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account");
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
  if (picking)
    return (
      <main className="app-page">
        <button
          className="text-left min-h-11"
          onClick={() => setPicking(false)}
        >
          Back
        </button>
        <BuddyPicker value={buddy} onChange={setBuddy} />
        <Button
          disabled={busy || !buddy.buddyName.trim()}
          onClick={() => void saveBuddy()}
        >
          Meet {buddy.buddyName}
        </Button>
        {error && <p role="alert">{error}</p>}
      </main>
    );
  return (
    <main className="app-page">
      <section className="rounded-[28px] bg-mango-wash p-5 text-center">
        <Link
          to="/buddy"
          aria-label={`Visit ${companion?.buddyName ?? "your buddy"}'s home`}
          title={`Visit ${companion?.buddyName ?? "your buddy"}'s home`}
          className="relative mx-auto flex size-28 cursor-pointer items-center justify-center rounded-full bg-white"
        >
          <BuddyAvatar
            type={companion?.buddyType}
            name={companion?.buddyName}
            size={84}
          />
          <span className="absolute -right-1 bottom-1 rounded-full bg-ink px-2 text-sm font-bold text-mango-wash">
            Lv {companion?.stage ?? 1}
          </span>
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold">
          {me.user.displayName}
        </h1>
        <p className="text-muted">
          Buddy: {companion?.buddyName} · Stage {companion?.stage ?? 1}
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            { label: "days logged", value: stats.daysLogged },
            { label: "day streak", value: dash?.streak.current ?? 0 },
            { label: "badges", value: stats.badges },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-white p-2">
              <strong className="block font-heading text-xl">
                {stat.value}
              </strong>
              <span className="text-sm text-muted">{stat.label}</span>
            </div>
          ))}
        </div>
      </section>
      <GoalCard me={me} />
      <Card title="About me">
        <dl>
          {[
            {
              label: "Age",
              value: me.profile?.dateOfBirth
                ? ageFromDateOfBirth(me.profile.dateOfBirth)
                : "—",
            },
            { label: "Height", value: `${me.profile?.heightCm ?? "—"} cm` },
            {
              label: "Diet",
              value: labelFor(DIET_OPTIONS, me.profile?.dietType),
            },
            {
              label: "Activity",
              value: labelFor(ACTIVITY_OPTIONS, me.profile?.activityLevel),
            },
            {
              label: "My usual katori size",
              value: `${me.profile?.katoriSize.toLowerCase() ?? "medium"}, ${KATORI_GRAMS[me.profile?.katoriSize ?? "MEDIUM"]} g`,
            },
          ].map((row) => (
            <div key={row.label} className="settings-row">
              <dt className="text-muted">{row.label}</dt>
              <dd className="font-bold text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-mango-deep">
            Edit my details
          </summary>
          <ProfileForm me={me} />
        </details>
      </Card>
      <SettingsCard me={me} />
      <Card title="Privacy">
        <Link to="/privacy" className="settings-row">
          <span>Privacy Policy</span>
          <ChevronRight size={18} />
        </Link>
        <Link to="/terms" className="settings-row">
          <span>Terms</span>
          <ChevronRight size={18} />
        </Link>
        <button className="settings-row" onClick={() => void download()}>
          <span>Download my data</span>
          <Download size={18} />
        </button>
        <button
          className="settings-row text-red-800"
          onClick={() => void deleteAccount()}
        >
          <span>Delete account</span>
          <Trash2 size={18} />
        </button>
      </Card>
      <Card title="Settings">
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
          <span>Change my buddy</span>
          <span className="flex items-center gap-1 text-muted">
            {companion?.buddyName}
            <ChevronRight size={18} />
          </span>
        </button>
        <Link to="/meal-plan" className="settings-row">
          Weekly meal plan <ChevronRight size={18} />
        </Link>
        <Link to="/insights" className="settings-row">
          Vitamins, steps and water <ChevronRight size={18} />
        </Link>
        <Link to="/festival" className="settings-row">
          Festival and fasting modes <ChevronRight size={18} />
        </Link>
        <Link to="/stories" className="settings-row">
          My stories <ChevronRight size={18} />
        </Link>
        <Link to="/about-food-data" className="settings-row">
          About our food data <ChevronRight size={18} />
        </Link>
        <div className="settings-row">
          <span>Connected apps: coming in the mobile app</span>
        </div>
        {["Reminders", "Parivaar and privacy"].map((label) => (
          <div className="settings-row" key={label}>
            <span>{label}</span>
            <span className="rounded-full bg-stone-100 px-2 text-sm text-muted">
              Soon
            </span>
          </div>
        ))}
      </Card>
      <p className="rounded-[20px] bg-stone-100 p-4 text-sm text-muted">
        {MEDICAL_DISCLAIMER}
      </p>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <Button variant="outline" onClick={() => void logout()}>
        <span className="flex items-center justify-center gap-2">
          <LogOut size={18} />
          Log out
        </span>
      </Button>
    </main>
  );
}

function SettingsCard({ me }: { me: MeResponse }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(body: { language?: Language }) {
    setSaving(true);
    setError(null);
    try {
      await api.updateSettings(body);
      await loadMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Language">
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
                : "English"}
          </Chip>
        ))}
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  );
}

function GoalCard({ me }: { me: MeResponse }) {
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
      setError(err instanceof Error ? err.message : "Could not update goal");
    } finally {
      setSaving(false);
    }
  }

  const target = me.currentTarget;
  return (
    <Card title="My goal">
      <p className="text-stone-700">
        Current goal:{" "}
        <strong>
          {me.activeGoal
            ? labelFor(GOAL_OPTIONS, me.activeGoal.type)
            : "Not set"}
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
        Updated every Monday from your logs and trend weight.
      </p>
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-mango-deep">
          Change goal
        </summary>
        <SelectField<GoalType>
          label="New goal"
          value={goalType}
          options={options}
          onChange={setGoalType}
        />
        {age !== null && age < 18 ? (
          <p className="text-sm text-stone-500">
            Fat loss goals are available from age 18.
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={saving || goalType === me.activeGoal?.type}
          className="min-h-12 rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
        >
          {saving ? "Updating…" : "Update goal"}
        </button>
        {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </details>
    </Card>
  );
}

function ProfileForm({ me }: { me: MeResponse }) {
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
      setError(parsed.error.issues[0]?.message ?? "Please check your details");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.updateProfile(parsed.data);
      await loadMe();
      setStatus("Saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        <InputField
          label="Name"
          value={displayName}
          onChange={setDisplayName}
        />
        <InputField
          label="Date of birth"
          type="date"
          value={dateOfBirth}
          onChange={setDateOfBirth}
        />
        <SelectField<Sex>
          label="Sex"
          value={sex}
          options={SEX_OPTIONS}
          onChange={setSex}
          placeholder
        />
        <InputField
          label="Height (cm)"
          type="number"
          value={heightCm}
          onChange={setHeightCm}
        />
        <SelectField<ActivityLevel>
          label="Activity level"
          value={activityLevel}
          options={ACTIVITY_OPTIONS}
          onChange={setActivityLevel}
          placeholder
        />
        <SelectField<DietType>
          label="Diet"
          value={dietType}
          options={DIET_OPTIONS}
          onChange={setDietType}
          placeholder
        />
        <SelectField<KatoriSize>
          label="My usual katori size"
          value={katoriSize}
          options={KatoriSizeSchema.options.map((size) => ({
            value: size,
            label: `${size[0]}${size.slice(1).toLowerCase()} (${KATORI_GRAMS[size]} g)`,
          }))}
          onChange={setKatoriSize}
        />
        <p className="text-xs text-stone-500">
          Changing these does not change this week&apos;s targets. Update your
          goal to recalculate.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save details"}
        </button>
        {status ? <p className="text-sm text-emerald-800">{status}</p> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </form>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-stone-900">{title}</h2>
      {children}
    </Panel>
  );
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm text-red-700" role="alert">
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
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <input
        aria-label={label}
        className="min-h-11 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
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
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <select
        aria-label={label}
        className="min-h-11 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {placeholder ? (
          <option value="" disabled>
            Choose…
          </option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
