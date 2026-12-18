// The kiosk PIN is given by HR once onboarding is done (0270); the person
// cannot set or see it here, only be told where it comes from.
import { useT } from "@/stores/locale-store";

export function KioskPinNote() {
  const t = useT();
  return (
    <div className="space-y-1 text-sm" data-testid="kiosk-pin">
      <p className="font-medium">{t("portal.kiosk.title")}</p>
      <p className="text-muted-foreground">{t("portal.kiosk.help")}</p>
    </div>
  );
}
