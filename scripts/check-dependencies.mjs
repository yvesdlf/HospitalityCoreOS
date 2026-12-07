// Fails when a direct dependency is not listed in docs/DEPENDENCIES.md.
import { readFileSync } from "node:fs";

const manifests = ["package.json", "apps/web/package.json", "packages/shared/package.json", "packages/tokens/package.json"];
const register = readFileSync("docs/DEPENDENCIES.md", "utf8");
const listed = new Set(
  [...register.matchAll(/^\|\s*([^|\s]+)\s*\|/gm)].map((m) => m[1]),
);

const missing = [];
for (const file of manifests) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (name.startsWith("@hcos/")) continue; // workspace packages
    if (!listed.has(name)) missing.push(`${name} (${file})`);
  }
}

if (missing.length) {
  console.error("Missing from docs/DEPENDENCIES.md:\n  " + missing.join("\n  "));
  process.exit(1);
}
console.log(`Dependency register OK (${listed.size} entries).`);
