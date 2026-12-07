// Fails when a direct dependency is not listed in docs/DEPENDENCIES.md.
import { existsSync, readdirSync, readFileSync } from "node:fs";

const manifests = ["package.json"];
for (const dir of ["apps", "packages"]) {
  for (const name of readdirSync(dir)) {
    const file = `${dir}/${name}/package.json`;
    if (existsSync(file)) manifests.push(file);
  }
}
const register = readFileSync("docs/DEPENDENCIES.md", "utf8");
const listed = new Set(
  [...register.matchAll(/^\|\s*([^|\s]+)\s*\|/gm)].map((m) => m[1]),
);

const missing = [];
for (const file of manifests) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (name.startsWith("@hcos/") || name.startsWith("@ccos/")) continue; // workspace packages
    if (!listed.has(name)) missing.push(`${name} (${file})`);
  }
}

if (missing.length) {
  console.error("Missing from docs/DEPENDENCIES.md:\n  " + missing.join("\n  "));
  process.exit(1);
}
console.log(`Dependency register OK (${listed.size} entries).`);
