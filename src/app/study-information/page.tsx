import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { signOut } from "@/app/profile-actions";
import { AccountMenu } from "@/components/AccountMenu";
import { HomeTabs } from "@/components/HomeTabs";
import { StudyInformationContent } from "@/components/StudyInformationContent";
import {
  buildDemographicsPath,
  hasPendingDemographicQuestions,
} from "@/lib/demographics";
import {
  DEMOGRAPHIC_SKIPS_COOKIE,
  readDemographicSkips,
} from "@/lib/demographic-skips";
import { humorThemeStyle } from "@/lib/humor-theme";
import {
  buildNotificationPreferencesPath,
  fetchNotificationPreferences,
  NOTIFICATION_SKIPS_COOKIE,
  readNotificationSkips,
} from "@/lib/notification-preferences";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Study information | Humor Study" };

type Profile = {
  first_name: string | null;
  last_name: string | null;
};

export default async function StudyInformationPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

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
    redirect(buildNotificationPreferencesPath("/study-information"));
  }

  const skippedQuestionIds = readDemographicSkips(
    cookieStore.get(DEMOGRAPHIC_SKIPS_COOKIE)?.value,
    user.id,
  );
  if (
    await hasPendingDemographicQuestions(supabase, user.id, skippedQuestionIds)
  ) {
    redirect(
      buildDemographicsPath({ next: "/study-information", skippedQuestionIds }),
    );
  }

  const { data: profileData } = await supabase
    .from("profiles")
    .select("first_name, last_name")
    .eq("id", user.id)
    .single();
  const profile = profileData as Profile | null;

  if (!profile?.first_name || !profile?.last_name) {
    redirect("/");
  }

  const displayName = [profile.first_name, profile.last_name].join(" ").trim();

  return (
    <div
      style={humorThemeStyle}
      className="crackd-page relative flex h-[100svh] min-h-[100svh] flex-col overflow-hidden px-4 pt-8 pb-24 text-[var(--foreground)] sm:px-6 sm:pt-12"
    >
      <HomeTabs current="information" />
      <main className="mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain p-1">
        <StudyInformationContent userEmail={user.email} />
      </main>
      <AccountMenu
        displayName={displayName}
        email={user.email}
        signOutAction={signOut}
      />
    </div>
  );
}
