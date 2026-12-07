// Writes a CycloneDX 1.5 SBOM of the production dependencies to sbom.cdx.json.
// Run before each production deploy: `pnpm sbom`. Uses only pnpm's own dependency list.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
const [tree] = JSON.parse(
  execSync("pnpm list --prod --depth Infinity --json", { cwd: appDir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }),
);

const purl = (name, version) => `pkg:npm/${name.startsWith("@") ? `%40${name.slice(1)}` : name}@${version}`;
const components = new Map(); // purl -> component
const dependsOn = new Map(); // purl -> Set<purl>

function walk(deps, parentRef) {
  for (const [name, info] of Object.entries(deps ?? {})) {
    if (!info.version || info.version.startsWith("link:") || info.version.startsWith("file:")) continue;
    const ref = purl(name, info.version);
    dependsOn.get(parentRef)?.add(ref);
    if (components.has(ref)) continue;
    components.set(ref, { type: "library", "bom-ref": ref, name, version: info.version, purl: ref });
    dependsOn.set(ref, new Set());
    walk(info.dependencies, ref);
  }
}

const rootRef = `pkg:npm/${pkg.name}@${pkg.version}`;
dependsOn.set(rootRef, new Set());
walk(tree.dependencies, rootRef);

const sorted = [...components.values()].sort((a, b) => a["bom-ref"].localeCompare(b["bom-ref"]));
const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    tools: [{ name: "scripts/sbom.mjs (pnpm list)" }],
    component: { type: "application", "bom-ref": rootRef, name: "Stale Doc Sentinel", version: pkg.version },
  },
  components: sorted,
  dependencies: [...dependsOn].map(([ref, set]) => ({ ref, dependsOn: [...set].sort() })),
};

writeFileSync(join(appDir, "sbom.cdx.json"), `${JSON.stringify(bom, null, 2)}\n`);
console.log(`sbom.cdx.json: ${sorted.length} components`);
