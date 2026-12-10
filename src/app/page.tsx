import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

import { AccountMenu } from "@/components/AccountMenu";
import { HomeTabs } from "@/components/HomeTabs";
import { SubmitButton } from "@/components/SubmitButton";
import { ThemeMenu } from "@/components/theme/ThemeMenu";
import {
  buildDemographicsPath,
  hasPendingDemographicQuestions,
} from "@/lib/demographics";
import {
  DEMOGRAPHIC_SKIPS_COOKIE,
  readDemographicSkips,
} from "@/lib/demographic-skips";
import { eyebrowClass, panelClass } from "@/lib/humor-theme";
import {
  buildNotificationPreferencesPath,
  fetchNotificationPreferences,
  NOTIFICATION_SKIPS_COOKIE,
  readNotificationSkips,
} from "@/lib/notification-preferences";
import {
  fetchPublicActiveStudyIdentities,
  fetchStudyCardSummaries,
} from "@/lib/studies";
import { createClient } from "@/lib/supabase/server";
import {
  fetchStudyParticipations,
  isStudyCompleted,
} from "@/lib/study-participation";
import type { TablesUpdate } from "@/types/supabase";

type Profile = {
  first_name: string | null;
  last_name: string | null;
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function Home({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  const resolvedParams = (await searchParams) ?? {};
  const messageRaw = resolvedParams.message;
  const message = Array.isArray(messageRaw) ? messageRaw[0] : messageRaw;

  const supabase = await createClient();
  const studyNow = new Date();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const cookieStore = await cookies();
  const skippedNotifications = readNotificationSkips(
    cookieStore.get(NOTIFICATION_SKIPS_COOKIE)?.value,
    user.id,
  );
  if (
    (
      await fetchNotificationPreferences(
        supabase,
        user.id,
        skippedNotifications,
      )
    ).pending.length
  ) {
    redirect(buildNotificationPreferencesPath("/"));
  }

  const skippedQuestionIds = readDemographicSkips(
    cookieStore.get(DEMOGRAPHIC_SKIPS_COOKIE)?.value,
    user.id,
  );

  if (
    await hasPendingDemographicQuestions(supabase, user.id, skippedQuestionIds)
  ) {
    redirect(buildDemographicsPath({ next: "/", skippedQuestionIds }));
  }

  const [
    { data: profileData },
    { studies: activeStudyIdentities, error: activeStudyIdentitiesError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("first_name, last_name")
      .eq("id", user.id)
      .single(),
    fetchPublicActiveStudyIdentities(supabase, studyNow),
  ]);

  const profile = profileData as Profile | null;

  const fullName = [profile?.first_name, profile?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  const displayName = fullName || user.email || "your account";

  if (!profile?.first_name || !profile?.last_name) {
    return (
      <CompleteProfileForm
        userEmail={user.email}
        initialFirst={profile?.first_name ?? ""}
        initialLast={profile?.last_name ?? ""}
        message={message}
      />
    );
  }

  if (activeStudyIdentitiesError) {
    console.error(
      "[Home] load active study identities failed",
      activeStudyIdentitiesError,
    );
  }

  const activeStudyIds = activeStudyIdentities.map((study) => study.id);
  const [
    { participations, error: participationError },
    { summaries: studyCardSummaries, error: studyCardSummariesError },
  ] = await Promise.all([
    fetchStudyParticipations(supabase, user.id, activeStudyIds),
    fetchStudyCardSummaries(supabase, user.id, activeStudyIds),
  ]);
  const participationByStudy = new Map(
    participations.map((row) => [row.study_id, row]),
  );
  if (participationError) {
    console.error("[Home] load study participation failed", participationError);
  }
  if (studyCardSummariesError) {
    console.error("[Home] load study card summaries failed", studyCardSummariesError);
  }

  return (
    <div
      id="home-root"
      className="crackd-page relative flex h-[100svh] min-h-[100svh] flex-col overflow-hidden px-4 pt-8 pb-24 text-[var(--foreground)] sm:px-6 sm:pt-12"
    >
      <HomeTabs current="studies" />
      <main
        id="home-content"
        className="relative mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain p-1"
      >
        {activeStudyIdentitiesError ? (
          <div className={`${panelClass} text-center`}>
            <h1 className="text-2xl font-bold text-[var(--error-text)]">
              We couldn&apos;t load studies
            </h1>
            <p className="mt-3 text-[17px] text-[var(--muted)]">
              Please refresh and try again.
            </p>
          </div>
        ) : (
          <div className="space-y-5 pb-4">
            {participationError ? (
              <p
                role="alert"
                className="rounded-xl bg-[var(--error-bg)] px-4 py-3 text-sm text-[var(--error-text)]"
              >
                We couldn&apos;t load your study completion status. Please
                refresh to try again.
              </p>
            ) : null}
            <section
              aria-labelledby="public-studies-heading"
              className="space-y-4"
            >
              <header className={panelClass}>
                <p className={eyebrowClass}>Humor Study</p>
                <h1
                  id="public-studies-heading"
                  className="mt-3 text-[1.75rem] font-normal leading-tight sm:text-[2rem]"
                >
                  Active studies
                </h1>
                <span
                  aria-hidden
                  className="mt-3 block h-[3px] w-24 rounded-full bg-[var(--accent)]"
                />
                <p className="mt-5 text-[17px] leading-8 text-[var(--muted)]">
                  Choose a study to participate.
                </p>
              </header>
              {activeStudyIdentities.length ? (
                <ul className="space-y-3">
                  {activeStudyIdentities.map((study) => {
                    const participation = participationByStudy.get(study.id);
                    const completed = isStudyCompleted(participation);
                    const summary = studyCardSummaries[study.id];
                    const captionCount = summary?.captionCount ?? 0;
                    const viewedCaptionCount = summary?.viewedCaptionCount ?? 0;
                    const progressPercent =
                      captionCount > 0
                        ? Math.round((viewedCaptionCount / captionCount) * 100)
                        : 0;
                    const remainingCount = Math.max(
                      0,
                      captionCount - viewedCaptionCount,
                    );
                    const remainingMinutes =
                      remainingCount > 0
                        ? Math.max(1, Math.ceil((remainingCount * 8) / 60))
                        : 0;
                    const resumeCaptionNumber =
                      captionCount > 0
                        ? Math.min(captionCount, viewedCaptionCount + 1)
                        : null;
                    const inProgress = Boolean(
                      participation?.started_at && !participation.ended_at,
                    );
                    const statusLabel = completed
                      ? "Completed"
                      : inProgress
                        ? "In progress"
                        : "Active";
                    const cardClassName =
                      "flex items-center justify-between gap-4 rounded-xl border border-[var(--panel-border)] bg-white/[0.03] p-5 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)]";
                    const contents = (
                      <>
                        <span className="min-w-0">
                          <span className="block text-lg font-semibold">
                            Study {study.id}
                          </span>
                          <p className="mt-1.5 line-clamp-2 text-sm leading-5 text-[var(--muted)]">
                            {study.description?.trim() ||
                              "View caption and image pairs and choose whether each one is funny."}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="inline-block rounded-full border border-[var(--panel-border)] bg-[rgba(60,110,170,0.18)] px-3 py-0.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                              {statusLabel}
                            </span>
                            {captionCount > 0 ? (
                              <>
                                <span className="text-xs text-[var(--soft)]">
                                  {captionCount.toLocaleString("en-US")} captions
                                </span>
                                <span className="text-xs text-[var(--soft)]">
                                  About {summary?.estimatedMinutes ?? 1} min
                                </span>
                              </>
                            ) : null}
                          </div>
                          {inProgress ? (
                            <div className="mt-3">
                              <p className="text-xs font-semibold text-[var(--accent-strong)]">
                                {resumeCaptionNumber
                                  ? `Resume at caption ${resumeCaptionNumber}`
                                  : "Resume study"}
                                {" · "}
                                {progressPercent}% complete
                                {remainingMinutes > 0
                                  ? ` · About ${remainingMinutes} min remaining`
                                  : ""}
                              </p>
                              <div
                                role="progressbar"
                                aria-label={`Study ${study.id} progress`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={progressPercent}
                                className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]"
                              >
                                <div
                                  className="h-full rounded-full bg-[var(--accent)]"
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                            </div>
                          ) : null}
                        </span>
                        <ArrowRightIcon
                          aria-hidden
                          className="h-5 w-5 shrink-0 text-[var(--accent)]"
                        />
                      </>
                    );
                    return (
                      <li key={study.id}>
                        <Link
                          href={`/study/${study.id}`}
                          prefetch={false}
                          className={`${cardClassName} hover:border-[var(--accent)] hover:bg-[var(--surface-muted)]`}
                        >
                          {contents}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p
                  className={`${panelClass} text-[17px] leading-8 text-[var(--muted)]`}
                >
                  No active studies right now. You can manage optional new-study
                  notifications in{" "}
                  <Link
                    href="/settings"
                    className="font-semibold text-[var(--accent-strong)] underline underline-offset-4 hover:text-[var(--foreground)]"
                  >
                    Settings
                  </Link>
                  .
                </p>
              )}
            </section>
          </div>
        )}
      </main>
      <AccountMenu
        displayName={displayName}
        email={user.email}
        signOutAction={signOut}
      />
    </div>
  );
}

function CompleteProfileForm({
  userEmail,
  initialFirst,
  initialLast,
  message,
}: {
  userEmail: string | undefined | null;
  initialFirst: string;
  initialLast: string;
  message?: string | null;
}) {
  return (
    <div
      id="profile-complete-root"
      className="relative flex h-[100svh] min-h-[100svh] items-start justify-center overflow-hidden px-4 py-10 text-[var(--foreground)] sm:items-center sm:px-6 sm:py-16"
    >
      <div
        id="profile-complete-card"
        className="relative w-full max-w-2xl rounded-3xl border border-[var(--panel-border)] bg-[var(--card-surface)] p-8 shadow-[var(--panel-shadow)] backdrop-blur-sm sm:p-10 max-h-[calc(100svh-4rem)] overflow-y-auto sm:max-h-none"
      >
        <div
          id="profile-card-topline"
          className="absolute inset-x-0 top-0 h-1 bg-[var(--accent)]"
        />
        <div id="profile-card-body" className="space-y-7 relative">
          <header className="space-y-2">
            <p className={eyebrowClass}>Welcome</p>
            <h1 className="text-[1.75rem] font-normal leading-tight sm:text-[2rem]">
              Tell us who you are
            </h1>
            <span
              aria-hidden
              className="block h-[3px] w-24 rounded-full bg-[var(--accent)]"
            />
            <p className="pt-3 text-[17px] leading-8 text-[var(--muted)]">
              We need your first and last name before you can enter. You&apos;re
              signed in as {userEmail ?? "your account"}.
            </p>
            {message ? (
              <p className="rounded-xl bg-[color-mix(in_srgb,_var(--accent)_12%,_transparent)] px-4 py-3 text-sm font-medium text-[var(--foreground)] ring-1 ring-[color-mix(in_srgb,_var(--accent)_35%,_transparent)]">
                {message}
              </p>
            ) : null}
          </header>

          <form
            id="profile-name-form"
            action={updateProfileName}
            className="space-y-4"
          >
            <div id="profile-name-grid" className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-[var(--foreground)]">
                First name
                <input
                  name="first_name"
                  defaultValue={initialFirst}
                  required
                  minLength={2}
                  className="mt-2 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-4 py-3 text-base text-[var(--foreground)] shadow-inner outline-none ring-1 ring-[var(--input-border)] transition focus:ring-2 focus:ring-[var(--input-ring)]"
                  placeholder="Jane"
                />
              </label>
              <label className="block text-sm font-semibold text-[var(--foreground)]">
                Last name
                <input
                  name="last_name"
                  defaultValue={initialLast}
                  required
                  minLength={2}
                  className="mt-2 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-4 py-3 text-base text-[var(--foreground)] shadow-inner outline-none ring-1 ring-[var(--input-border)] transition focus:ring-2 focus:ring-[var(--input-ring)]"
                  placeholder="Doe"
                />
              </label>
            </div>
            <div
              id="profile-action-row"
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end"
            >
              <SubmitButton
                formAction={updateProfileName}
                pendingLabel="Saving…"
                className="w-full rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] shadow-lg shadow-[0_15px_40px_-20px_rgba(127,180,234,0.55)] transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)] sm:w-auto"
              >
                Save and continue
              </SubmitButton>
              <SubmitButton
                pendingLabel="Signing out…"
                formAction={signOut}
                formNoValidate
                className="w-full rounded-xl border border-[var(--panel-border)] bg-[var(--surface-muted)] px-5 py-3 text-sm font-semibold text-[var(--foreground)] shadow-inner shadow-black/40 transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--panel-border)] sm:w-auto"
              >
                Log out
              </SubmitButton>
            </div>
          </form>
        </div>
      </div>
      <ThemeMenu />
    </div>
  );
}

async function signOut() {
  "use server";

  const supabase = await createClient({ allowCookieWrite: true });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

async function updateProfileName(formData: FormData) {
  "use server";

  const supabase = await createClient({ allowCookieWrite: true });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const first = formData.get("first_name")?.toString().trim() ?? "";
  const last = formData.get("last_name")?.toString().trim() ?? "";

  if (first.length < 2 || last.length < 2) {
    redirect(
      "/?message=" +
        encodeURIComponent("Please enter a valid first and last name."),
    );
  }

  const updatePayload: TablesUpdate<"profiles"> = {
    first_name: first,
    last_name: last,
    modified_by_user_id: user.id,
  };
  const { error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id);

  if (error) {
    redirect(
      "/?message=" +
        encodeURIComponent("We could not save your name. Please try again."),
    );
  }

  redirect("/");
}
