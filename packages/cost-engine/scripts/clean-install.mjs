// The acceptance for CST-001 is "clean install works", which nothing inside
// the workspace can show: pnpm links the source, so a package that only works
// because the monorepo is next to it looks fine here. This packs the package
// the way it would be published, installs the tarball into an empty folder
// with npm, and runs the example there against what was installed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, copyFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "pipe" }).toString();

run("pnpm", ["build"], here);
const out = mkdtempSync(join(tmpdir(), "cost-engine-pack-"));
run("pnpm", ["pack", "--pack-destination", out], here);
const tarball = readdirSync(out).find((f) => f.endsWith(".tgz"));
if (!tarball) throw new Error("pnpm pack produced no tarball");

const app = mkdtempSync(join(tmpdir(), "cost-engine-clean-"));
writeFileSync(join(app, "package.json"), JSON.stringify({ name: "clean", private: true, type: "module" }));
run("npm", ["install", "--no-audit", "--no-fund", join(out, tarball)], app);
copyFileSync(join(here, "examples", "cost-a-dish.mjs"), join(app, "cost-a-dish.mjs"));
process.stdout.write(run("node", ["cost-a-dish.mjs"], app));
console.log(`clean install ok: ${tarball} into ${app}`);
