type ResumeCaption = {
  is_disliked: boolean;
  is_liked: boolean;
  study_caption_mapping_id: number | null;
};

export function findStudyResumeIndex(
  captions: readonly ResumeCaption[],
  mappingId: number | null
) {
  if (mappingId !== null) {
    const savedIndex = captions.findIndex(
      (caption) => caption.study_caption_mapping_id === mappingId
    );
    if (savedIndex >= 0) {
      return savedIndex;
    }
  }

  return captions.findIndex((caption) => !caption.is_liked && !caption.is_disliked);
}
