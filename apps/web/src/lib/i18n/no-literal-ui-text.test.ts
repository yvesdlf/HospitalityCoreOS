import { describe, it } from "vitest";
import { RuleTester } from "eslint";
// @ts-expect-error: a plain-JS eslint rule with no type declarations.
import rule from "../../../eslint-rules/no-literal-ui-text.js";

/*
 * PLT-006. The rule is what keeps the staff portal translated, so it is
 * tested like any other control: the things it must refuse, and the things
 * it must let through, so it is not switched off for crying wolf.
 */
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("no-literal-ui-text", rule, {
  valid: [
    { code: `const a = <p>{t("portal.loading")}</p>;` },
    { code: `const a = <p>{count} · {t("x")}</p>;` },
    { code: `const a = <p>12 %</p>;` },
    { code: `const a = <input placeholder={t("x")} className="flex gap-2" />;` },
    { code: `const a = <p>{open ? t("a") : t("b")}</p>;` },
    { code: `const a = <p>{name}</p>;` },
    { code: `const a = <p>{\`\${a} · \${b}\`}</p>;` },
  ],
  invalid: [
    { code: `const a = <p>Loading…</p>;`, errors: [{ messageId: "text" }] },
    { code: `const a = <input placeholder="Choose" />;`, errors: [{ messageId: "attribute" }] },
    { code: `const a = <button aria-label={"Close"} />;`, errors: [{ messageId: "attribute" }] },
    { code: `const a = <p>{open ? "Clock out" : "Clock in"}</p>;`, errors: [{ messageId: "text" }, { messageId: "text" }] },
    { code: `const a = <p>{late && "Late"}</p>;`, errors: [{ messageId: "text" }] },
    { code: `const a = <p>{\`\${n} waiting\`}</p>;`, errors: [{ messageId: "text" }] },
    { code: `const a = <p>Hari ini</p>;`, errors: [{ messageId: "text" }] },
  ],
});
