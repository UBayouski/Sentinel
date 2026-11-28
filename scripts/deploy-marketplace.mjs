// Deploys the Marketplace copy of Sentinel: the same code under a second app ID, declared as a
// multi-product app (Jira required, Confluence optional) with paid licensing.
//
// Why a copy: a multi-product app can only be listed as paid, a licensed production app can't be
// installed until its listing is approved, and a listed app can't be shared through the developer
// console. Keeping the listing on its own app ID keeps the judges' install link and installs intact.
//
// Usage (from sentinel/):
//   node scripts/deploy-marketplace.mjs [forge deploy args, e.g. -e production]
//   node scripts/deploy-marketplace.mjs --forge variables set -e production KEY value
//   node scripts/deploy-marketplace.mjs --print   (show the rewritten manifest only)
// The app ID comes from MARKETPLACE_APP_ID or apps/sentinel/marketplace.app-id (just the UUID).
// manifest.yml is rewritten for the deploy and always restored afterwards.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "sentinel");
const manifestPath = join(appDir, "manifest.yml");
const idFile = join(appDir, "marketplace.app-id");

const appId = (process.env.MARKETPLACE_APP_ID ?? (existsSync(idFile) ? readFileSync(idFile, "utf8") : "")).trim();
if (!/^[0-9a-f-]{36}$/i.test(appId)) {
  console.error("Set MARKETPLACE_APP_ID or write the UUID to apps/sentinel/marketplace.app-id.");
  process.exit(1);
}

const original = readFileSync(manifestPath, "utf8");
const idLine = /^(\s*)id: ari:cloud:ecosystem::app\/[0-9a-f-]{36}\s*$/m;
if (!idLine.test(original) || !/^app:\s*$/m.test(original)) {
  console.error("manifest.yml: couldn't find the app block or its id line.");
  process.exit(1);
}
if (/^\s+(compatibility|licensing):/m.test(original)) {
  console.error("manifest.yml already has compatibility or licensing; this script adds them itself.");
  process.exit(1);
}

const marketplace = original
  .replace(idLine, `$1id: ari:cloud:ecosystem::app/${appId}`)
  .replace(
    /^app:\s*$/m,
    ["app:", "  compatibility:", "    jira:", "      required: true", "    confluence:", "      required: false",
     "  licensing:", "    enabled: true"].join("\n"),
  );

const args = process.argv.slice(2);
if (args.includes("--print")) {
  console.log(marketplace); // preview the rewritten manifest without deploying
  process.exit(0);
}
writeFileSync(manifestPath, marketplace);
let status = 1;
try {
  // `--forge <command...>` runs any other forge command against the copy (e.g. variables set).
  const forgeArgs = args[0] === "--forge" ? args.slice(1) : ["deploy", "--non-interactive", ...args];
  console.log(`forge ${forgeArgs[0]} for the Marketplace copy (app ${appId})...`);
  status = spawnSync("forge", forgeArgs, { cwd: appDir, stdio: "inherit", shell: true }).status ?? 1;
} finally {
  writeFileSync(manifestPath, original);
  console.log("manifest.yml restored.");
}
process.exit(status);
