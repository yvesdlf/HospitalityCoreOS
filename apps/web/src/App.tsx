import { useTranslation } from "react-i18next";

export default function App() {
  const { t } = useTranslation();
  return (
    <main className="min-h-screen grid place-items-center bg-canvas-base text-text-primary">
      <h1 className="text-2xl font-semibold">{t("app.name")}</h1>
    </main>
  );
}
