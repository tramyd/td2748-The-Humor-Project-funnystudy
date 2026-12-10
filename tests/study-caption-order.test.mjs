import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function loadTypeScriptModule(relativePath) {
  const sourcePath = new URL(relativePath, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    require,
    loadedModule,
    loadedModule.exports
  );
  return loadedModule.exports;
}

const { shuffleStudyCaptionIds } = loadTypeScriptModule(
  "../src/lib/study-caption-order.ts"
);
const { findStudyResumeIndex } = loadTypeScriptModule(
  "../src/lib/study-resume.ts"
);

test("a participant's seeded study order stays stable when captions are added", () => {
  const captions = ["caption-a", "caption-b", "caption-c", "caption-d"];
  const order = shuffleStudyCaptionIds(captions, "participant:study");
  const repeatedOrder = shuffleStudyCaptionIds(captions, "participant:study");
  const expandedOrder = shuffleStudyCaptionIds(
    [...captions, "caption-e"],
    "participant:study"
  );

  assert.deepEqual(repeatedOrder, order);
  assert.deepEqual(
    expandedOrder.filter((caption) => captions.includes(caption)),
    order
  );
  assert.deepEqual([...order].sort(), [...captions].sort());
});

test("study resumes at the saved question or first unanswered question", () => {
  const captions = [
    { study_caption_mapping_id: 1, is_liked: true, is_disliked: false },
    { study_caption_mapping_id: 2, is_liked: false, is_disliked: false },
    { study_caption_mapping_id: 3, is_liked: true, is_disliked: false },
  ];

  assert.equal(findStudyResumeIndex(captions, 3), 2);
  assert.equal(findStudyResumeIndex(captions, null), 1);
  assert.equal(findStudyResumeIndex(captions, 99), 1);
  assert.equal(
    findStudyResumeIndex(
      captions.map((caption) => ({ ...caption, is_disliked: true })),
      null
    ),
    -1
  );
});
