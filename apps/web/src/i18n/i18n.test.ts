import { describe, expect, it } from "vitest";
import i18n, { detectLanguage } from "./index";
import en from "./locales/en.json";
import id from "./locales/id.json";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("catalogs", () => {
  it("English and Bahasa Indonesia have the same keys", () => {
    expect(keys(id).sort()).toEqual(keys(en).sort());
  });

  it("no value is empty", () => {
    for (const cat of [en, id]) {
      for (const k of keys(cat)) expect(i18n.t(k, { lng: cat === en ? "en" : "id" })).not.toBe("");
    }
  });

  it("translates into Bahasa Indonesia", () => {
    expect(i18n.t("language.label", { lng: "id" })).toBe("Bahasa");
    expect(i18n.t("language.label", { lng: "en" })).toBe("Language");
  });
});

describe("detectLanguage", () => {
  it("prefers a saved choice", () => expect(detectLanguage("id", ["en-GB"])).toBe("id"));
  it("ignores an unknown saved value", () => expect(detectLanguage("fr", ["id-ID"])).toBe("id"));
  it("reads the browser language", () => expect(detectLanguage(null, ["id-ID", "en"])).toBe("id"));
  it("accepts the legacy Indonesian code", () => expect(detectLanguage(null, ["in"])).toBe("id"));
  it("falls back to English", () => expect(detectLanguage(null, ["fr-FR"])).toBe("en"));
});
