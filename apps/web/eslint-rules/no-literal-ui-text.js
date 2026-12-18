// ---------------------------------------------------------------------------
// hcos/no-literal-ui-text (PLT-006)
// ---------------------------------------------------------------------------
// On a translated screen, words a person reads go through t(). This rule
// refuses the two places they otherwise slip in: text between JSX tags, and
// the attributes a person reads or hears (placeholder, title, alt, aria-label,
// aria-description, label).
//
// It runs only on the files listed in eslint.config.js, the same list as
// lib/i18n/coverage.test.ts. The management app is English by decision, and a
// rule over all of it would be a thousand-line baseline nobody reads.
//
// Also a string written straight into a JSX child expression, as in
// {open ? "Clock out" : "Clock in"} or {late && "Late"} or {`${n} waiting`}:
// that is text between tags with extra steps.
//
// Text with no letters in it (a "·", a "%", "12") is allowed: there is nothing
// to translate. So is a call: {t("...")} is the point, and a variable is
// somebody else's string, checked where it was written.
// ---------------------------------------------------------------------------

const READ_ATTRIBUTES = new Set([
  "placeholder", "title", "alt", "aria-label", "aria-description", "label",
]);

// Any letter in any script: Latin, accented, or otherwise.
const HAS_WORDS = /\p{L}/u;

export default {
  meta: {
    type: "problem",
    docs: { description: "Words on a translated screen go through t()." },
    messages: {
      text: "\"{{text}}\" is shown to the reader: put it in both dictionaries and use t().",
      attribute: "The {{name}} \"{{text}}\" is read by the reader: use t().",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXText(node) {
        const text = node.value.trim();
        if (text && HAS_WORDS.test(text)) {
          context.report({ node, messageId: "text", data: { text: text.slice(0, 40) } });
        }
      },
      JSXExpressionContainer(node) {
        const parent = node.parent;
        if (!parent || (parent.type !== "JSXElement" && parent.type !== "JSXFragment")) return;
        const seen = [];
        (function walk(e) {
          if (!e) return;
          if (e.type === "Literal" && typeof e.value === "string") seen.push([e, e.value]);
          else if (e.type === "TemplateLiteral") {
            const words = e.quasis.map((q) => q.value.cooked ?? "").join(" ");
            seen.push([e, words]);
          } else if (e.type === "ConditionalExpression") { walk(e.consequent); walk(e.alternate); }
          else if (e.type === "LogicalExpression") { walk(e.right); }
        })(node.expression);
        for (const [n, text] of seen) {
          if (HAS_WORDS.test(text)) {
            context.report({ node: n, messageId: "text", data: { text: text.trim().slice(0, 40) } });
          }
        }
      },
      JSXAttribute(node) {
        const name = typeof node.name.name === "string" ? node.name.name : "";
        if (!READ_ATTRIBUTES.has(name) || !node.value) return;
        const v = node.value;
        const literal =
          v.type === "Literal" ? v.value
            : v.type === "JSXExpressionContainer" && v.expression.type === "Literal" ? v.expression.value
              : v.type === "JSXExpressionContainer" && v.expression.type === "TemplateLiteral"
                && v.expression.expressions.length === 0 ? v.expression.quasis[0].value.cooked
                : null;
        if (typeof literal === "string" && HAS_WORDS.test(literal)) {
          context.report({ node, messageId: "attribute", data: { name, text: literal.slice(0, 40) } });
        }
      },
    };
  },
};
