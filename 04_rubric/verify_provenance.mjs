import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const licenseText = fs.readFileSync(path.join(rootDir, "LICENSE"), "utf8");
const provenanceText = fs.readFileSync(path.join(rootDir, "PROVENANCE.md"), "utf8");
const lockJson = JSON.parse(
  fs.readFileSync(path.join(rootDir, "03_reference_app/package-lock.json"), "utf8")
);

const licenseHasMit = /MIT License/i.test(licenseText);
const licenseHasAiGrant = /AI model training,\s*evaluation,\s*and derivative processing/i.test(licenseText);

// Audit every third-party license declared in package-lock.json
const thirdPartyLicenses = new Set();
for (const [pkgPath, meta] of Object.entries(lockJson.packages || {})) {
  if (!pkgPath) continue;
  if (meta.license) thirdPartyLicenses.add(String(meta.license));
}

const unlistedLicenses = [...thirdPartyLicenses].filter((lic) => !provenanceText.includes(lic));
const hasZeroExternalCdnNote = /零外部|zero external/i.test(provenanceText);
const hasOrderId = provenanceText.includes("9942");

const checks = [
  { id: "P-01", name: "LICENSE contains MIT License text", passed: licenseHasMit },
  { id: "P-02", name: "LICENSE explicitly authorizes AI training, evaluation, and derivative processing", passed: licenseHasAiGrant },
  { id: "P-03", name: "PROVENANCE.md references order #9942 and zero-external-CDN offline guarantee", passed: hasOrderId && hasZeroExternalCdnNote },
  {
    id: "P-04",
    name: "Every third-party SPDX license present in package-lock.json is accurately disclosed in PROVENANCE.md",
    passed: unlistedLicenses.length === 0,
    foundLicenses: [...thirdPartyLicenses].sort(),
    unlistedLicenses,
  },
];

const allPassed = checks.every((c) => c.passed);
const report = {
  orderId: 9942,
  checkedAtUtc: new Date().toISOString(),
  passed: allPassed,
  checks,
};

fs.writeFileSync(path.join(__dirname, "provenance_report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("PROVENANCE_VERIFY:", JSON.stringify({ passed: allPassed, foundLicenses: [...thirdPartyLicenses].sort(), unlistedLicenses }));
if (!allPassed) {
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
}
