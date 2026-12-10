import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { shuffleStudyCaptionIds, STUDY_CAPTION_BATCH_SIZE } from "@/lib/study-caption-order";
import {
  mapStudyVoteToCaptionVote,
  type StudyVoteValue,
} from "@/lib/caption-votes";
import { findStudyResumeIndex } from "@/lib/study-resume";
import type { Tables } from "@/types/supabase";

const INITIAL_ACTIVE_STUDY_CAPTION_COUNT = 60;

type StudyCaptionMappingRow = {
  id: number;
  caption_id: string | null;
};

export type ActiveStudyCaption = {
  id: string;
  content: string | null;
  created_datetime_utc: string | null;
  image_id: string | null;
  like_count: number | null;
  study_caption_mapping_id: number | null;
  images:
    | {
        url: string | null;
      }
    | {
        url: string | null;
      }[]
    | null;
};

type StudyCaptionRow = Omit<ActiveStudyCaption, "study_caption_mapping_id">;

type StudyCaptionMappingWithCaptionRow = StudyCaptionMappingRow & {
  captions: StudyCaptionRow | StudyCaptionRow[] | null;
};

type StudyCaptionVoteRow = Pick<
  Tables<"study_caption_vote_events">,
  "id" | "study_caption_mapping_id" | "vote_value"
>;

type CaptionSaveRow = {
  caption_id: string;
};

export type StudyRow = {
  description: string | null;
  end_datetime_utc: string | null;
  id: number;
  is_private: boolean | null;
  slug: string | null;
  start_datetime_utc: string | null;
};

export type StudyCardSummary = {
  captionCount: number;
  estimatedMinutes: number;
  viewedCaptionCount: number;
};

export type ViewerActiveStudyCaption = ActiveStudyCaption & {
  is_disliked: boolean;
  is_liked: boolean;
  is_saved: boolean;
};

export type NumericStudyLookupResult =
  | { error: null; status: "active"; study: StudyRow }
  | { error: null; status: "expired"; study: StudyRow }
  | { error: null; status: "missing"; study: null }
  | { error: PostgrestError; status: "error"; study: null };

type StudyCaptionScope = {
  includePrivateStudies?: boolean;
  studyId?: number | null;
};

function normalizeStudyId(studyId: number | null | undefined) {
  return typeof studyId === "number" &&
    Number.isSafeInteger(studyId) &&
    studyId > 0
    ? studyId
    : null;
}

function isStudyInActiveDateRange(study: StudyRow, now: Date) {
  const nowTime = now.getTime();
  const startTime = study.start_datetime_utc
    ? new Date(study.start_datetime_utc).getTime()
    : null;
  const endTime = study.end_datetime_utc
    ? new Date(study.end_datetime_utc).getTime()
    : null;

  return (
    (startTime === null || startTime <= nowTime) &&
    (endTime === null || endTime >= nowTime)
  );
}

export async function resolveNumericStudy(
  supabase: SupabaseClient,
  studyId: number,
  now = new Date()
): Promise<NumericStudyLookupResult> {
  const normalizedStudyId = normalizeStudyId(studyId);

  if (normalizedStudyId === null) {
    return { error: null, status: "missing", study: null };
  }

  const { data, error } = await supabase
    .from("studies")
    .select("id, slug, description, is_private, start_datetime_utc, end_datetime_utc")
    .eq("id", normalizedStudyId)
    .maybeSingle();

  if (error) {
    return { error, status: "error", study: null };
  }

  const study = data as StudyRow | null;

  if (!study) {
    return { error: null, status: "missing", study: null };
  }

  if (!isStudyInActiveDateRange(study, now)) {
    return { error: null, status: "expired", study };
  }

  return { error: null, status: "active", study };
}

export async function fetchPublicActiveStudyIdentities(
  supabase: SupabaseClient,
  now = new Date()
): Promise<{ error: PostgrestError | null; studies: StudyRow[] }> {
  const nowIso = now.toISOString();
  const { data, error } = await supabase
    .from("studies")
    .select("id, slug, description, is_private, start_datetime_utc, end_datetime_utc")
    .or(`start_datetime_utc.lte.${nowIso},start_datetime_utc.is.null`)
    .or(`end_datetime_utc.gte.${nowIso},end_datetime_utc.is.null`)
    .eq("is_private", false)
    .order("id", { ascending: true });

  if (error) {
    return { error, studies: [] };
  }

  return { error: null, studies: (data ?? []) as StudyRow[] };
}

export async function fetchStudyCardSummaries(
  supabase: SupabaseClient,
  profileId: string,
  studyIds: readonly number[]
): Promise<{
  error: PostgrestError | null;
  summaries: Record<number, StudyCardSummary>;
}> {
  if (studyIds.length === 0) {
    return { error: null, summaries: {} };
  }

  const PAGE_SIZE = 1000;
  const mappingIdsByStudy = new Map<number, Set<number>>();
  const captionIdsByStudy = new Map<number, Set<string>>();
  const captionIdByMappingId = new Map<number, string>();

  studyIds.forEach((studyId) => {
    mappingIdsByStudy.set(studyId, new Set<number>());
    captionIdsByStudy.set(studyId, new Set<string>());
  });

  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("study_caption_mappings")
      .select("id, caption_id, study_id")
      .in("study_id", studyIds)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      return { error, summaries: {} };
    }

    const rows = (data ?? []) as Array<{
      id: number;
      caption_id: string;
      study_id: number;
    }>;

    rows.forEach((row) => {
      mappingIdsByStudy.get(row.study_id)?.add(row.id);
      if (typeof row.caption_id === "string" && row.caption_id.length > 0) {
        captionIdsByStudy.get(row.study_id)?.add(row.caption_id);
        captionIdByMappingId.set(row.id, row.caption_id);
      }
    });

    if (rows.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  const viewedMappingIdsByStudy = new Map<number, Set<number>>();
  studyIds.forEach((studyId) => {
    viewedMappingIdsByStudy.set(studyId, new Set<number>());
  });

  for (const [studyId, mappingIds] of mappingIdsByStudy) {
    const mappingIdList = Array.from(mappingIds);
    for (let offset = 0; offset < mappingIdList.length; offset += 500) {
      const chunk = mappingIdList.slice(offset, offset + 500);
      if (chunk.length === 0) continue;

      const [voteResult, navigationResult] = await Promise.all([
        supabase
          .from("study_caption_vote_events")
          .select("study_caption_mapping_id")
          .eq("profile_id", profileId)
          .in("study_caption_mapping_id", chunk),
        supabase
          .from("study_caption_navigation_events")
          .select("study_caption_mapping_id")
          .eq("profile_id", profileId)
          .in("study_caption_mapping_id", chunk),
      ]);

      if (voteResult.error) return { error: voteResult.error, summaries: {} };
      if (navigationResult.error) {
        return { error: navigationResult.error, summaries: {} };
      }

      [...(voteResult.data ?? []), ...(navigationResult.data ?? [])].forEach(
        (row) => {
          if (
            typeof row.study_caption_mapping_id === "number" &&
            mappingIds.has(row.study_caption_mapping_id)
          ) {
            viewedMappingIdsByStudy.get(studyId)?.add(row.study_caption_mapping_id);
          }
        }
      );
    }
  }

  const summaries: Record<number, StudyCardSummary> = {};
  studyIds.forEach((studyId) => {
    const captionCount = captionIdsByStudy.get(studyId)?.size ?? 0;
    const viewedCaptionIds = new Set<string>();
    viewedMappingIdsByStudy.get(studyId)?.forEach((mappingId) => {
      const captionId = captionIdByMappingId.get(mappingId);
      if (captionId) viewedCaptionIds.add(captionId);
    });
    const viewedCaptionCount = viewedCaptionIds.size;

    summaries[studyId] = {
      captionCount,
      estimatedMinutes: Math.max(1, Math.ceil((captionCount * 8) / 60)),
      viewedCaptionCount: Math.min(viewedCaptionCount, captionCount),
    };
  });

  return { error: null, summaries };
}

export async function fetchMostRecentStudyCaptionMappingId(
  supabase: SupabaseClient,
  profileId: string,
  studyId: number
): Promise<{ error: PostgrestError | null; mappingId: number | null }> {
  const [voteResult, navigationResult] = await Promise.all([
    supabase
      .from("study_caption_vote_events")
      .select("study_caption_mapping_id, created_datetime_utc, study_caption_mappings!inner(study_id)")
      .eq("profile_id", profileId)
      .eq("study_caption_mappings.study_id", studyId)
      .order("created_datetime_utc", { ascending: false })
      .range(0, 0),
    supabase
      .from("study_caption_navigation_events")
      .select("study_caption_mapping_id, created_datetime_utc, study_caption_mappings!inner(study_id)")
      .eq("profile_id", profileId)
      .eq("study_caption_mappings.study_id", studyId)
      .order("created_datetime_utc", { ascending: false })
      .range(0, 0),
  ]);

  if (voteResult.error) {
    return { error: voteResult.error, mappingId: null };
  }
  if (navigationResult.error) {
    return { error: navigationResult.error, mappingId: null };
  }

  const recentEvents = [
    ...(voteResult.data ?? []).map((event) => ({
      createdAt: event.created_datetime_utc,
      mappingId: event.study_caption_mapping_id,
    })),
    ...(navigationResult.data ?? []).map((event) => ({
      createdAt: event.created_datetime_utc,
      mappingId: event.study_caption_mapping_id,
    })),
  ].filter(
    (event): event is { createdAt: string; mappingId: number } =>
      typeof event.mappingId === "number"
  );
  const mostRecentEvent = recentEvents.reduce<
    (typeof recentEvents)[number] | null
  >(
    (latest, event) =>
      !latest || event.createdAt > latest.createdAt ? event : latest,
    null
  );

  return { error: null, mappingId: mostRecentEvent?.mappingId ?? null };
}

async function fetchSavedCaptionIdsForProfile(
  supabase: SupabaseClient,
  profileId: string,
  captionIds: readonly string[]
): Promise<{ savedCaptionIds: Set<string>; error: PostgrestError | null }> {
  if (!captionIds.length) {
    return { savedCaptionIds: new Set<string>(), error: null };
  }

  const { data, error } = await supabase
    .from("caption_saves")
    .select("caption_id")
    .eq("profile_id", profileId)
    .in("caption_id", captionIds);

  if (error) {
    return { savedCaptionIds: new Set<string>(), error };
  }

  return {
    savedCaptionIds: new Set(
      ((data ?? []) as CaptionSaveRow[]).map((row) => row.caption_id)
    ),
    error: null,
  };
}

async function fetchStudyCaptionVoteChoicesForProfile(
  supabase: SupabaseClient,
  profileId: string,
  mappingIds: readonly number[]
): Promise<{ voteChoices: Map<number, StudyVoteValue>; error: PostgrestError | null }> {
  if (!mappingIds.length) {
    return { voteChoices: new Map<number, StudyVoteValue>(), error: null };
  }

  const PAGE_SIZE = 1000;
  const voteChoices = new Map<number, StudyVoteValue>();
  const uniqueMappingIds = Array.from(new Set(mappingIds));
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("study_caption_vote_events")
      .select("id, study_caption_mapping_id, vote_value")
      .eq("profile_id", profileId)
      .in("study_caption_mapping_id", uniqueMappingIds)
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      return { voteChoices: new Map<number, StudyVoteValue>(), error };
    }

    const rows = (data ?? []) as StudyCaptionVoteRow[];
    rows.forEach((row) => {
      if (
        row.study_caption_mapping_id !== null &&
        !voteChoices.has(row.study_caption_mapping_id)
      ) {
        voteChoices.set(row.study_caption_mapping_id, row.vote_value);
      }
    });

    if (rows.length < PAGE_SIZE || voteChoices.size === uniqueMappingIds.length) {
      break;
    }

    from += PAGE_SIZE;
  }

  return { voteChoices, error: null };
}

export async function fetchActiveStudyCaptionTotalCount(
  supabase: SupabaseClient,
  _profileId: string,
  now = new Date(),
  scope: StudyCaptionScope = {}
): Promise<{ count: number; error: PostgrestError | null }> {
  const { ids: activeCaptionIds, error: activeCaptionIdsError } =
    await fetchActiveStudyCaptionIds(supabase, now, scope);

  if (activeCaptionIdsError) {
    return { count: 0, error: activeCaptionIdsError };
  }

  if (!activeCaptionIds.length) {
    return { count: 0, error: null };
  }
  return {
    count: activeCaptionIds.length,
    error: null,
  };
}

export async function fetchActiveStudyCaptionIds(
  supabase: SupabaseClient,
  now = new Date(),
  scope: StudyCaptionScope = {}
): Promise<{ ids: string[]; error: PostgrestError | null }> {
  const PAGE_SIZE = 1000;
  const nowIso = now.toISOString();
  const normalizedStudyId = normalizeStudyId(scope.studyId);
  const ids = new Set<string>();
  let from = 0;
  let error: PostgrestError | null = null;

  while (true) {
    let query = supabase
      .from("study_caption_mappings")
      .select("id, caption_id, studies!inner(id), captions!inner(id)")
      .or(`start_datetime_utc.lte.${nowIso},start_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .or(`end_datetime_utc.gte.${nowIso},end_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .order("id", { ascending: true });

    if (!scope.includePrivateStudies) {
      query = query.eq("studies.is_private", false);
    }

    if (normalizedStudyId !== null) {
      query = query.eq("study_id", normalizedStudyId);
    }

    const { data, error: pageError } = await query
      .range(from, from + PAGE_SIZE - 1);

    if (pageError) {
      error = pageError;
      break;
    }

    const rows = (data ?? []) as StudyCaptionMappingRow[];
    rows.forEach((row) => {
      if (typeof row.caption_id === "string" && row.caption_id.length > 0) {
        ids.add(row.caption_id);
      }
    });

    if (rows.length < PAGE_SIZE) {
      break;
    }

    from += PAGE_SIZE;
  }

  return { ids: Array.from(ids), error };
}

export async function fetchActiveStudyCaptions(
  supabase: SupabaseClient,
  now = new Date(),
  scope: StudyCaptionScope = {}
): Promise<{ captions: ActiveStudyCaption[]; error: PostgrestError | null }> {
  const PAGE_SIZE = 1000;
  const nowIso = now.toISOString();
  const normalizedStudyId = normalizeStudyId(scope.studyId);
  const captionsById = new Map<string, ActiveStudyCaption>();
  let from = 0;
  let error: PostgrestError | null = null;

  while (true) {
    let query = supabase
      .from("study_caption_mappings")
      .select(
        "id, caption_id, studies!inner(id), captions!inner(id, content, created_datetime_utc, image_id, like_count, images(url))"
      )
      .or(`start_datetime_utc.lte.${nowIso},start_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .or(`end_datetime_utc.gte.${nowIso},end_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .order("id", { ascending: true });

    if (!scope.includePrivateStudies) {
      query = query.eq("studies.is_private", false);
    }

    if (normalizedStudyId !== null) {
      query = query.eq("study_id", normalizedStudyId);
    }

    const { data, error: pageError } = await query
      .range(from, from + PAGE_SIZE - 1);

    if (pageError) {
      error = pageError;
      break;
    }

    const rows = (data ?? []) as StudyCaptionMappingWithCaptionRow[];
    rows.forEach((row) => {
      const caption = Array.isArray(row.captions) ? row.captions[0] : row.captions;
      if (!caption?.id) {
        return;
      }

      captionsById.set(caption.id, {
        ...caption,
        study_caption_mapping_id: row.id,
      });
    });

    if (rows.length < PAGE_SIZE) {
      break;
    }

    from += PAGE_SIZE;
  }

  return { captions: Array.from(captionsById.values()), error };
}

export async function fetchActiveStudyCaptionPage(
  supabase: SupabaseClient,
  profileId: string,
  {
    now = new Date(),
    captionIds,
    includePrivateStudies = false,
    studyId = null,
  }: {
    includePrivateStudies?: boolean;
    now?: Date;
    captionIds: readonly string[];
    studyId?: number | null;
  }
): Promise<{
  captions: ViewerActiveStudyCaption[];
  error: PostgrestError | null;
}> {
  const nowIso = now.toISOString();
  const normalizedStudyId = normalizeStudyId(studyId);
  if (!captionIds.length) {
    return { captions: [], error: null };
  }

  const captionsById = new Map<string, ActiveStudyCaption>();
  const mappingPageSize = 1000;
  for (let offset = 0; ; offset += mappingPageSize) {
    let query = supabase
      .from("study_caption_mappings")
      .select(
        "id, caption_id, studies!inner(id), captions!inner(id, content, created_datetime_utc, image_id, like_count, images(url))"
      )
      .in("caption_id", captionIds)
      .or(`start_datetime_utc.lte.${nowIso},start_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .or(`end_datetime_utc.gte.${nowIso},end_datetime_utc.is.null`, {
        referencedTable: "studies",
      })
      .order("caption_id", { ascending: true })
      .order("id", { ascending: true });

    if (!includePrivateStudies) {
      query = query.eq("studies.is_private", false);
    }

    if (normalizedStudyId !== null) {
      query = query.eq("study_id", normalizedStudyId);
    }

    const { data, error } = await query.range(offset, offset + mappingPageSize - 1);

    if (error) {
      return { captions: [], error };
    }

    const rows = (data ?? []) as StudyCaptionMappingWithCaptionRow[];

    rows.forEach((row) => {
      const caption = Array.isArray(row.captions) ? row.captions[0] : row.captions;
      if (!caption?.id || captionsById.has(caption.id)) {
        return;
      }

      captionsById.set(caption.id, {
        ...caption,
        study_caption_mapping_id: row.id,
      });
    });

    if (rows.length < mappingPageSize) {
      break;
    }
  }

  // IN queries return database order; restore the order assigned at study entry.
  const candidateCaptions = Array.from(new Set(captionIds)).flatMap((id) => {
    const caption = captionsById.get(id);
    return caption ? [caption] : [];
  });
  const candidateMappingIds = candidateCaptions.flatMap((caption) =>
    typeof caption.study_caption_mapping_id === "number"
      ? [caption.study_caption_mapping_id]
      : []
  );

  if (!candidateMappingIds.length) {
    return {
      captions: [],
      error: null,
    };
  }

  const [
    { voteChoices, error: voteChoicesError },
    { savedCaptionIds, error: savedCaptionIdsError },
  ] = await Promise.all([
    fetchStudyCaptionVoteChoicesForProfile(supabase, profileId, candidateMappingIds),
    fetchSavedCaptionIdsForProfile(
      supabase,
      profileId,
      candidateCaptions.map((caption) => caption.id)
    ),
  ]);

  if (voteChoicesError) {
    return { captions: [], error: voteChoicesError };
  }

  if (savedCaptionIdsError) {
    return { captions: [], error: savedCaptionIdsError };
  }

  return {
    captions: candidateCaptions.map((caption) => {
      const savedVote =
        typeof caption.study_caption_mapping_id === "number"
          ? voteChoices.get(caption.study_caption_mapping_id)
          : undefined;
      const legacyVoteValue = savedVote
        ? mapStudyVoteToCaptionVote(savedVote)
        : null;

      return {
        ...caption,
        is_liked: legacyVoteValue === 1,
        is_disliked: legacyVoteValue === -1,
        is_saved: savedCaptionIds.has(caption.id),
      };
    }),
    error: null,
  };
}

export async function fetchInitialActiveStudyCaptions(
  supabase: SupabaseClient,
  profileId: string,
  {
    includePrivateStudies = false,
    minimumCount = INITIAL_ACTIVE_STUDY_CAPTION_COUNT,
    now = new Date(),
    resumeAtFirstUnvoted = false,
    resumeMappingId = null,
    shuffleSeed,
    studyId = null,
  }: {
    includePrivateStudies?: boolean;
    minimumCount?: number;
    now?: Date;
    resumeAtFirstUnvoted?: boolean;
    resumeMappingId?: number | null;
    shuffleSeed?: string;
    studyId?: number | null;
  } = {}
): Promise<{
  captionOrder: string[];
  captions: ViewerActiveStudyCaption[];
  error: PostgrestError | null;
  nextOffset: number | null;
}> {
  const normalizedMinimumCount =
    Number.isSafeInteger(minimumCount) && minimumCount > 0
      ? minimumCount
      : INITIAL_ACTIVE_STUDY_CAPTION_COUNT;
  const { ids, error } = await fetchActiveStudyCaptionIds(supabase, now, {
    includePrivateStudies,
    studyId,
  });
  if (error) {
    return { captionOrder: [], captions: [], error, nextOffset: null };
  }

  // Keep each participant's order stable so an in-progress study can resume.
  const captionOrder = shuffleStudyCaptionIds(ids, shuffleSeed);
  const captions: ViewerActiveStudyCaption[] = [];
  let nextOffset: number | null = captionOrder.length ? 0 : null;
  const shouldFindResumePoint = resumeAtFirstUnvoted || resumeMappingId !== null;

  const hasResumePoint = () => {
    if (resumeMappingId !== null) {
      return captions.some(
        (caption) => caption.study_caption_mapping_id === resumeMappingId
      );
    }

    return resumeAtFirstUnvoted && findStudyResumeIndex(captions, null) >= 0;
  };

  while (
    nextOffset !== null &&
    (captions.length < normalizedMinimumCount ||
      (shouldFindResumePoint && !hasResumePoint()))
  ) {
    const remainingMinimumCount = normalizedMinimumCount - captions.length;
    const batchSize =
      remainingMinimumCount > 0
        ? Math.min(STUDY_CAPTION_BATCH_SIZE, remainingMinimumCount)
        : STUDY_CAPTION_BATCH_SIZE;
    const batchIds = captionOrder.slice(
      nextOffset,
      nextOffset + batchSize
    );
    const page = await fetchActiveStudyCaptionPage(supabase, profileId, {
      captionIds: batchIds,
      includePrivateStudies,
      now,
      studyId,
    });

    if (page.error) {
      return {
        captionOrder: [],
        captions: [],
        error: page.error,
        nextOffset: null,
      };
    }

    captions.push(...page.captions);
    const consumedCount: number = nextOffset + batchIds.length;
    nextOffset = consumedCount < captionOrder.length ? consumedCount : null;
  }

  return {
    captionOrder,
    captions,
    error: null,
    nextOffset,
  };
}
