import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: fileURLToPath(new URL("../..", import.meta.url)) });

async function messages(code: string) {
  const [result] = await eslint.lintText(code, { filePath: "src/Fixture.tsx" });
  return result.messages.filter((m) => m.ruleId === "no-restricted-syntax");
}

describe("hard-coded string lint rule", () => {
  it("blocks text written straight into JSX", async () => {
    expect(await messages("export const A = () => <p>Hello</p>;")).toHaveLength(1);
  });
  it("blocks literal labels in user-visible attributes", async () => {
    expect(await messages('export const A = () => <img alt="Logo" src="x.png" />;')).toHaveLength(1);
  });
  it("allows translated text", async () => {
    expect(await messages('export const A = ({ t }: { t: (k: string) => string }) => <p>{t("app.name")}</p>;')).toHaveLength(0);
  });
});
