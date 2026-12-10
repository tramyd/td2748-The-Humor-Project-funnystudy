import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tables } from "@/types/supabase";

export type StudyParticipation = Tables<"study_participations">;

export function isStudyCompleted(participation?: StudyParticipation | null) {
  return Boolean(participation?.started_at && participation.ended_at);
}

export async function fetchCompletedStudyHistory(
  supabase: SupabaseClient,
  profileId: string
) {
  const { data, error } = await supabase
    .from("study_participations")
    .select("study_id, ended_at, studies!inner(id, description)")
    .eq("profile_id", profileId)
    .not("ended_at", "is", null)
    .order("ended_at", { ascending: false });

  return { participations: data ?? [], error };
}

export async function fetchStudyParticipations(
  supabase: SupabaseClient,
  profileId: string,
  studyIds: number[]
) {
  if (studyIds.length === 0) return { participations: [], error: null };

  const { data, error } = await supabase
    .from("study_participations")
    .select("profile_id, study_id, started_at, ended_at, completion_stats, current_caption_mapping_id")
    .eq("profile_id", profileId)
    .in("study_id", studyIds);

  return { participations: (data ?? []) as StudyParticipation[], error };
}
