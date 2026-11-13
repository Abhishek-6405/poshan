import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { t, useLocale } from "../../i18n/index.ts";

function LegalLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  useLocale();
  return (
    <main className="app-page" lang="en">
      <p lang={document.documentElement.lang} className="text-sm text-muted">
        {t("The legal text on this page is in English.")}
      </p>
      <Link
        to="/signup"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold"
      >
        <ArrowLeft size={18} aria-hidden="true" /> Back
      </Link>
      <p className="text-sm font-bold text-label-red-800">
        Draft - pending legal review
      </p>
      <h1 className="text-3xl font-extrabold">{title}</h1>
      <div className="space-y-6 text-sm leading-6 text-label-stone-700">
        {children}
      </div>
    </main>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy">
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Information we collect
        </h2>
        <p>
          We collect account details such as your name, email address, and
          password; your date of birth and profile choices; and, if you use the
          app, weight, food and meal logs, recipes, steps, water, and related
          wellness information. If you use meal photo scan, the selected photo
          is sent for recognition.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">Why we use it</h2>
        <p>
          We use this information to provide your account, food logging, meal
          plans, progress and wellness features, keep the service safe, and
          respond to support requests. We do not sell personal data.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Meal photos and service providers
        </h2>
        <p>
          When you request meal photo recognition, that photo is sent to our AI
          service provider only to identify foods and estimate portions. Poshan
          does not keep the original photo after the recognition request is
          processed. Our hosting, security, and recognition providers process
          only the information needed to provide those services.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          What Parivaar can see
        </h2>
        <p>
          Parivaar members may see the profile name and buddy information you
          share, habit check-ins, streaks, and cheers. They do not see your food
          logs, weight, calories, nutrition details, or health information.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          How long we keep information
        </h2>
        <p>
          We keep account and wellness information while your account is active.
          You can delete your account in Profile. Deletion removes your personal
          records from the active service; legally required records and backup
          retention periods will be finalized before this draft is published.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Your choices and rights
        </h2>
        <p>
          You can view and correct profile information in the app, download a
          copy of your data from Profile, and request deletion by deleting your
          account. You may also contact us with questions or requests about your
          information.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Children and guardian consent
        </h2>
        <p>
          People under 18 may use the service only with a parent or legal
          guardian’s agreement. We ask the account holder to confirm this during
          signup and use age information to apply age-appropriate safety rules.
          A parent or guardian may contact us about a child’s account or data.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Grievances and contact
        </h2>
        <p>
          For privacy questions or grievances, contact our privacy officer at{" "}
          <a className="underline" href="mailto:privacy@example.com">
            privacy@example.com
          </a>{" "}
          (placeholder pending legal review).
        </p>
      </section>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Terms of Service">
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          General wellness only
        </h2>
        <p>
          Poshan provides general wellness and food-tracking information. It is
          not medical advice, diagnosis, or treatment. Consult a qualified
          doctor for medical conditions, pregnancy, eating disorders, or before
          making significant changes to diet or activity.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Food and nutrition information
        </h2>
        <p>
          Food values, portions, recognition, and meal plans may be estimates or
          incomplete. Check important information and use your own judgment. Do
          not rely on the app for clinical nutrition or urgent health decisions.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">Fair use</h2>
        <p>
          Use your own account and provide information you are allowed to share.
          Do not misuse the service, interfere with its security or operation,
          submit unlawful content, or access another person’s account or
          information without permission. Be respectful in shared Parivaar
          spaces.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">
          Accounts and ending access
        </h2>
        <p>
          You are responsible for keeping your account credentials secure. You
          may delete your account at any time from Profile. We may restrict or
          terminate access for misuse, security risks, or material violations of
          these terms, subject to applicable law.
        </p>
      </section>
      <section>
        <h2 className="text-lg font-bold text-label-stone-900">Updates</h2>
        <p>
          These are draft terms pending legal review. We will publish the final
          terms and effective date before relying on them.
        </p>
      </section>
    </LegalLayout>
  );
}
