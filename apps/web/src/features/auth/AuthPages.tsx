import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAuthStore } from "../../lib/api.ts";
import { EmailSchema, LEGAL_DOCUMENT_VERSION } from "@poshan/shared";

export function SignupPage() {
  useLocale();
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [ageGuardianConsent, setAgeGuardianConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await api.register({
        email,
        password,
        displayName: displayName.trim() || undefined,
        legalAccepted: true,
        legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
        ageGuardianConsent: true,
      });
      setSession(result.user, result.accessToken);
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Signup failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={t("Create your account")}
      subtitle={t("Join Poshan in under a minute.")}
    >
      <form className="flex w-full flex-col gap-4" onSubmit={onSubmit}>
        <Field
          label={t("Name")}
          type="text"
          value={displayName}
          onChange={setDisplayName}
          autoComplete="name"
          placeholder={t("What should we call you?")}
        />
        <Field
          label={t("Email")}
          id="signup-email"
          name="email"
          type="email"
          inputMode="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
        />
        <Field
          label={t("Password")}
          id="signup-password"
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          required
          hint={t("At least 8 characters")}
        />
        <label className="flex items-start gap-3 text-sm text-label-stone-700">
          <input
            className="mt-1 size-4 accent-amber-700"
            type="checkbox"
            required
            checked={legalAccepted}
            onChange={(event) => setLegalAccepted(event.target.checked)}
          />
          <span>
            {t("I agree to the")}{" "}
            <Link className="underline" to="/terms">
              {t("Terms")}
            </Link>{" "}
            {t("and")}{" "}
            <Link className="underline" to="/privacy">
              {t("Privacy Policy")}
            </Link>
            .
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm text-label-stone-700">
          <input
            className="mt-1 size-4 accent-amber-700"
            type="checkbox"
            required
            checked={ageGuardianConsent}
            onChange={(event) => setAgeGuardianConsent(event.target.checked)}
          />
          <span>
            {t(
              "I confirm I am 18 or older, or my parent or guardian agrees to my use of Poshan if I am under 18.",
            )}
          </span>
        </label>
        {error ? (
          <p className="text-sm text-label-red-700">{errorMessage(error)}</p>
        ) : null}
        <button
          type="submit"
          disabled={loading}
          className="mt-2 rounded-2xl bg-indicator-amber-600 px-4 py-3 text-base font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-60"
        >
          {loading ? t("Creating…") : t("Sign up")}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-label-stone-600">
        {t("Already have an account?")}{" "}
        <Link className="font-medium text-label-amber-800 underline" to="/login">
          {t("Log in")}
        </Link>
      </p>
      <LegalLinks />
    </AuthShell>
  );
}

export function LoginPage() {
  useLocale();
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const fields = new FormData(event.currentTarget);
    const email = EmailSchema.safeParse(fields.get("email"));
    const password = fields.get("password");
    if (!email.success) {
      setError("Enter a valid email address");
      return;
    }
    if (typeof password !== "string" || password.length === 0) {
      setError("Password is required");
      return;
    }

    submitting.current = true;
    setError(null);
    setLoading(true);
    try {
      const result = await api.login({ email: email.data, password });
      setSession(result.user, result.accessToken);
      navigate("/", { replace: true });
    } catch (err) {
      // The API client exposes the server message but discards the HTTP status.
      const rejectedCredentials =
        err instanceof Error &&
        (err.message === "Invalid email or password" ||
          err.message === "Request failed (401)");
      setError(rejectedCredentials
        ? "Invalid email or password"
        : "We couldn't log you in right now. Please try again.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={t("Welcome back")}
      subtitle={t("Log in to keep eating smarter.")}
    >
      <form className="flex w-full flex-col gap-4" onSubmit={onSubmit} noValidate>
        <Field
          label={t("Email")}
          id="login-email"
          name="email"
          type="email"
          inputMode="email"
          onChange={() => setError(null)}
          autoComplete="username"
          required
        />
        <Field
          label={t("Password")}
          id="login-password"
          name="password"
          type="password"
          onChange={() => setError(null)}
          autoComplete="current-password"
          required
        />
        {error ? (
          <p className="text-sm text-label-red-700" role="alert">{t(error)}</p>
        ) : null}
        <button
          type="submit"
          disabled={loading}
          className="mt-2 rounded-2xl bg-indicator-amber-600 px-4 py-3 text-base font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-60"
        >
          {loading ? t("Logging in…") : t("Log in")}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-label-stone-600">
        {t("New here?")}{" "}
        <Link className="font-medium text-label-amber-800 underline" to="/signup">
          {t("Create an account")}
        </Link>
      </p>
      <LegalLinks />
    </AuthShell>
  );
}

function LegalLinks() {
  useLocale();
  return (
    <p className="mt-4 text-center text-xs text-label-stone-500">
      <Link className="underline" to="/privacy">
        {t("Privacy Policy")}
      </Link>
      {" · "}
      <Link className="underline" to="/terms">
        {t("Terms")}
      </Link>
    </p>
  );
}

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  useLocale();
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-3xl bg-surface/80 p-8 shadow-sm ring-1 ring-line-amber-100 backdrop-blur">
        <p className="text-sm font-semibold tracking-wide text-label-amber-700 uppercase">
          {t("Poshan")}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-label-stone-900">
          {title}
        </h1>
        <p className="mt-2 text-label-stone-600">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}

function Field({
  label,
  id,
  name,
  type,
  inputMode,
  value,
  onChange,
  autoComplete,
  required,
  placeholder,
  hint,
}: {
  label: string;
  id?: string;
  name?: string;
  type: string;
  inputMode?: "email";
  value?: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  useLocale();
  return (
    <label className="flex flex-col gap-1.5 text-left">
      <span className="text-sm font-medium text-label-stone-700">{label}</span>
      <input
        className="min-w-0 rounded-2xl border border-control-border bg-control px-4 py-3 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        id={id}
        name={name}
        type={type}
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required={required}
        placeholder={placeholder}
      />
      {hint ? <span className="text-xs text-label-stone-500">{hint}</span> : null}
    </label>
  );
}
