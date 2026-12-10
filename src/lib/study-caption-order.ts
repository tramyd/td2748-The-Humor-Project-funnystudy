export const STUDY_CAPTION_BATCH_SIZE = 200;

function hashString(value: string) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }

  return hash >>> 0;
}

export function shuffleStudyCaptionIds(
  captionIds: readonly string[],
  seed?: string
) {
  if (seed !== undefined) {
    return [...captionIds].sort((left, right) => {
      const scoreDifference =
        hashString(`${seed}:${left}`) - hashString(`${seed}:${right}`);
      return scoreDifference || left.localeCompare(right);
    });
  }

  const shuffled = [...captionIds];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}
