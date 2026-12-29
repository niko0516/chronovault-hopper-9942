import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const REQUIRED_PATHS = [
  "README.md",
  "LICENSE",
  "PROVENANCE.md",
  "MANIFEST_UNIQUENESS.json",
  "01_prompt/prompt_v1.md",
  "01_prompt/prompt_v2_evolution.md",
  "01_prompt/prompt_v3_evolution.md",
  "01_prompt/REQUIREMENT_TRACEABILITY.md",
  "02_inputs/hud_and_level_wireframe.svg",
  "02_inputs/levels_9942.json",
  "02_inputs/physics_tuning.json",
  "03_reference_app/package.json",
  "03_reference_app/package-lock.json",
  "03_reference_app/tsconfig.json",
  "03_reference_app/vite.config.ts",
  "03_reference_app/index.html",
  "03_reference_app/README.md",
  "03_reference_app/src/main.ts",
  "03_reference_app/src/style.css",
  "03_reference_app/src/engine/types.ts",
  "03_reference_app/src/engine/prng.ts",
  "03_reference_app/src/engine/data.ts",
  "03_reference_app/src/engine/physics.ts",
  "03_reference_app/src/engine/replay.ts",
  "03_reference_app/src/audio/synth.ts",
  "03_reference_app/src/render/canvasRenderer.ts",
  "03_reference_app/tests/run_tests.mjs",
  "03_reference_app/tests/physics.test.mjs",
  "04_rubric/rubric.json",
  "04_rubric/rubric.md",
  "04_rubric/verify_structure.mjs",
  "04_rubric/verify_provenance.mjs",
  "04_rubric/verify.mjs",
];

// Generated runtime verification outputs intentionally excluded from source SHA-256 manifest
// so re-running verify.mjs / verify_provenance.mjs / verify_structure.mjs in any order stays 100% green.
const GENERATED_EXCLUSIONS = new Set([
  "MANIFEST_UNIQUENESS.json",
  "04_rubric/structure_report.json",
  "04_rubric/verify_report.json",
  "04_rubric/provenance_report.json",
]);

function sha256File(absPath) {
  return crypto.createHash("sha256").update(fs.readFileSync(absPath)).digest("hex");
}

const missing = REQUIRED_PATHS.filter((rel) => !fs.existsSync(path.join(rootDir, rel)));
const checks = [];
checks.push({
  id: "S-01",
  name: "All four required sections (01_prompt, 02_inputs, 03_reference_app, 04_rubric) and root compliance files exist",
  passed: missing.length === 0,
  missing,
});

let manifestOk = false;
let hashMismatches = [];
let manifestOrderOk = false;
let manifestEntryCount = 0;
let generatedContamination = [];

const manifestPath = path.join(rootDir, "MANIFEST_UNIQUENESS.json");
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifestOrderOk = manifest.orderId === 9942 && manifest.seed === 9942 && /平台跳跃/.test(manifest.scene || "");
  const files = manifest.files || {};
  manifestEntryCount = Object.keys(files).length;
  for (const [rel, expectedHash] of Object.entries(files)) {
    if (GENERATED_EXCLUSIONS.has(rel) || rel.startsWith("04_rubric/screenshots/")) {
      generatedContamination.push(rel);
      continue;
    }
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) {
      hashMismatches.push({ file: rel, reason: "missing" });
    } else {
      const actual = sha256File(abs);
      if (actual !== expectedHash) {
        hashMismatches.push({ file: rel, reason: "sha256_mismatch", expected: expectedHash, actual });
      }
    }
  }
  manifestOk =
    manifestOrderOk &&
    manifestEntryCount >= 32 &&
    hashMismatches.length === 0 &&
    generatedContamination.length === 0;
}

checks.push({
  id: "S-02",
  name: "MANIFEST_UNIQUENESS.json is bound exclusively to order #9942 with 100% deterministic source SHA-256 integrity",
  passed: manifestOk,
  manifestOrderOk,
  manifestEntryCount,
  hashMismatches,
  generatedContamination,
});

const allPassed = checks.every((c) => c.passed);
const report = {
  orderId: 9942,
  checkedAtUtc: new Date().toISOString(),
  passed: allPassed,
  checks,
};

fs.writeFileSync(path.join(__dirname, "structure_report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(
  "STRUCTURE_VERIFY:",
  JSON.stringify({
    passed: allPassed,
    missingCount: missing.length,
    manifestEntries: manifestEntryCount,
    hashMismatches: hashMismatches.length,
    generatedContamination: generatedContamination.length,
  })
);
if (!allPassed) {
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
}
