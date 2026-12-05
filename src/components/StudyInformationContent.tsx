import Link from "next/link";

import { StudyQuestionForm } from "@/components/StudyQuestionForm";
import { panelClass } from "@/lib/humor-theme";

const linkClass =
  "font-semibold text-[var(--accent-strong)] underline underline-offset-4 hover:text-[var(--foreground)]";

function AccentBar() {
  return (
    <span
      aria-hidden
      className="mt-3 block h-[3px] w-24 rounded-full bg-[var(--accent)]"
    />
  );
}

export function StudyInformationContent({
  userEmail,
}: {
  userEmail?: string | null;
}) {
  return (
    <div className="space-y-5 pb-4">
      <section aria-labelledby="study-purpose-heading" className={panelClass}>
        <h1
          id="study-purpose-heading"
          className="text-[1.75rem] font-normal leading-tight sm:text-[2rem]"
        >
          About this study
        </h1>
        <AccentBar />
        <p className="mt-5 text-[17px] leading-8 text-[var(--muted)]">
          Humor Study is part of academic research at Columbia University.
          Participants view image-and-caption pairs and mark captions they find
          funny. The goal is to learn more about how people respond to humor;
          after completing a study, you can review a summary of your activity.
        </p>
        <p className="mt-4 text-[15px] leading-7 text-[var(--muted)]">
          Participation is voluntary. This overview is not a research consent
          form. See the{" "}
          <Link href="/terms" className={linkClass}>
            Terms of Use
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className={linkClass}>
            Privacy Policy
          </Link>{" "}
          for more information.
        </p>
      </section>
      <section aria-labelledby="study-faq-heading" className={panelClass}>
        <h2
          id="study-faq-heading"
          className="text-[1.375rem] font-bold sm:text-2xl"
        >
          Frequently asked questions
        </h2>
        <AccentBar />
        <div className="mt-5 space-y-3">
          <details className="rounded-xl border border-[var(--panel-border)] bg-[var(--surface-muted)] p-4">
            <summary className="cursor-pointer font-semibold">
              How do I take part in a study?
            </summary>
            <p className="mt-3 leading-7 text-[var(--muted)]">
              Public studies appear on the Active studies page with their
              availability status. Open an active study to review captions and
              like the ones you find funny.
            </p>
          </details>
          <details className="rounded-xl border border-[var(--panel-border)] bg-[var(--surface-muted)] p-4">
            <summary className="cursor-pointer font-semibold">
              Can I revisit a completed study?
            </summary>
            <p className="mt-3 leading-7 text-[var(--muted)]">
              Yes. Select a completed study to reopen its saved summary. Repeat
              versions of some studies may appear separately in the list.
            </p>
          </details>
          <details className="rounded-xl border border-[var(--panel-border)] bg-[var(--surface-muted)] p-4">
            <summary className="cursor-pointer font-semibold">
              How can I ask another question?
            </summary>
            <p className="mt-3 leading-7 text-[var(--muted)]">
              Write your question below. We&apos;ll prepare an email for you to
              review and send.
            </p>
          </details>
        </div>
        <div className="mt-8 border-t border-[var(--panel-border)] pt-6">
          <h3 className="text-lg font-semibold">Still have a question?</h3>
          <p className="mt-2 mb-4 text-[15px] leading-7 text-[var(--muted)]">
            Send a question to the study team.
          </p>
          <StudyQuestionForm userEmail={userEmail} />
        </div>
      </section>
    </div>
  );
}
