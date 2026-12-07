import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import id from "./locales/id.json";

export const languages = ["en", "id"] as const;
export type Language = (typeof languages)[number];
const STORAGE_KEY = "hcos.language";

/** Saved choice first, then the browser's language, then English. */
export function detectLanguage(
  saved: string | null = safeStorage()?.getItem(STORAGE_KEY) ?? null,
  browser: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages,
): Language {
  if (saved && (languages as readonly string[]).includes(saved)) return saved as Language;
  for (const tag of browser) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "id" || base === "in") return "id"; // "in" is the legacy code for Indonesian
    if (base === "en") return "en";
  }
  return "en";
}

export function setLanguage(lang: Language): Promise<unknown> {
  safeStorage()?.setItem(STORAGE_KEY, lang);
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  return i18n.changeLanguage(lang);
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export const resources = { en: { translation: en }, id: { translation: id } } as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});
if (typeof document !== "undefined") document.documentElement.lang = i18n.language;

export default i18n;
