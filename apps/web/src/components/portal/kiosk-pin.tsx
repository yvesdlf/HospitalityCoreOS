// The person sets their own kiosk PIN (0270). The hash is the database's;
// this only sends the digits.
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setKioskPin } from "@/data/people";
import { useT } from "@/stores/locale-store";

export function KioskPinForm({ employeeId }: { employeeId: string }) {
  const t = useT();
  const [pin, setPin] = useState("");
  return (
    <div className="space-y-2 text-sm" data-testid="kiosk-pin">
      <p className="font-medium">{t("portal.kiosk.title")}</p>
      <p className="text-muted-foreground">{t("portal.kiosk.help")}</p>
      <div className="flex gap-2">
        <Input aria-label={t("portal.kiosk.title")} type="password" inputMode="numeric" maxLength={6} value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="w-28" />
        <Button size="sm" variant="outline" disabled={pin.length < 4}
          onClick={async () => {
            try { await setKioskPin(employeeId, pin); setPin(""); toast.success(t("portal.kiosk.saved")); }
            catch (err) { toast.error(err instanceof Error ? err.message : String(err)); }
          }}>{t("portal.kiosk.save")}</Button>
      </div>
    </div>
  );
}
