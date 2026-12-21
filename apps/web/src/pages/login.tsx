// ---------------------------------------------------------------------------
// Sign-in (PLT-005), option A as yves picked it on 2026-12-10
// ---------------------------------------------------------------------------
// A split screen: what the product is on the left, the form on the right.
// The left panel uses the navigation surface, which is dark in both themes,
// so the page reads as the same place in light and dark; the form side
// follows the theme.
//
// The field labels and the "Sign in" button keep their exact names: every
// end-to-end test signs in through them.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { toast } from "sonner";
import { Fingerprint, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HcosMark } from "@/components/brand/hcos-mark";
import { useAuthStore } from "@/stores/auth-store";
import { supabase } from "@/lib/supabase";
import { passkeysSupported } from "@/data/mfa";

type Mode = "signin" | "signup";

export function LoginPage() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgName, setOrgName] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const sendSignInLink = useAuthStore((s) => s.sendSignInLink);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Email and password are required");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        await signIn(email.trim(), password);
      } else {
        const confirm = await signUp(email.trim(), password, orgName.trim() || undefined);
        if (confirm) {
          setMode("signin");
          toast.success("Check your email", {
            description: `We sent a link to ${email.trim()}. Follow it to confirm your address, then sign in.`,
            duration: 15000,
          });
        } else {
          toast.success("Account created", { description: "A new venue has been set up for you." });
        }
      }
    } catch (err) {
      toast.error(mode === "signin" ? "Could not sign in" : "Could not sign up", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  /*
   * "Forgot password" and "email me a link" are the same request: a link that
   * signs you in once. Choosing a new password afterwards is a settings
   * screen this page does not have yet, so it is not promised here.
   */
  async function handleLink(forgot: boolean) {
    if (!email.trim()) {
      toast.error("Enter your email first", {
        description: "The link is sent to the address in the Email field.",
      });
      return;
    }
    setBusy(true);
    try {
      await sendSignInLink(email.trim());
      toast.success("Check your email", {
        description: forgot
          ? "We sent a link that signs you in without your password."
          : "We sent you a link that signs you in.",
      });
    } catch (err) {
      toast.error("Could not send the link", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  const signingIn = mode === "signin";

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <section
        className="relative hidden flex-col overflow-hidden border-r border-sidebar-border bg-sidebar p-14 text-sidebar-foreground lg:flex"
        aria-label="About Hospitality Core OS"
      >
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden
          style={{
            background:
              "radial-gradient(60% 50% at 30% 70%, color-mix(in srgb, var(--action-primary) 22%, transparent), transparent 70%), radial-gradient(40% 40% at 80% 20%, color-mix(in srgb, var(--color-module-ai) 14%, transparent), transparent 70%)",
          }}
        />
        <div className="relative flex items-center gap-3">
          <HcosMark className="size-10" />
          <span className="text-lg font-semibold">Hospitality Core OS</span>
        </div>
        <div className="flex-1" />
        <div className="relative max-w-md">
          <p className="text-4xl font-semibold leading-tight tracking-tight">
            Every cost, every service, every department: one view of the whole operation.
          </p>
          <p className="mt-4 text-base leading-relaxed text-sidebar-muted">
            Complete financial oversight and a live pulse on recipes,
            purchasing, stock, hygiene, rooms and rota, for restaurants and
            hotels.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm">
          {/* The mark and name, for screens too narrow for the left panel. */}
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <HcosMark />
            <span className="font-semibold">Hospitality Core OS</span>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight">
            {signingIn ? "Sign in" : "Create an account"}
          </h1>
          <p className="mt-1.5 mb-7 text-muted-foreground">
            {signingIn
              ? "Welcome back. Use your work email."
              : "We will set up a new venue for you."}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@yourvenue.com"
                className="h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={signingIn ? "current-password" : "new-password"}
                className="h-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {/* After the field, not beside its label: in tab order it must
                  not come between Email and Password. */}
              {signingIn && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    className="text-sm text-status-info underline-offset-4 hover:underline"
                    onClick={() => void handleLink(true)}
                    disabled={busy}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>

            {!signingIn && (
              <div className="space-y-1.5">
                <Label htmlFor="org">Venue name (optional)</Label>
                <Input
                  id="org"
                  placeholder="e.g. Warung Nusantara"
                  className="h-11"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                />
              </div>
            )}

            <Button type="submit" className="h-11 w-full" disabled={busy}>
              {busy && <Loader2 className="mr-1 size-4 animate-spin" />}
              {signingIn ? "Sign in" : "Create account"}
            </Button>
          </form>

          {signingIn && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>
              {/* IAM-010: after the first sign-in with a password and a code,
                  a person can add their face or fingerprint and sign in with
                  that alone. The browser asks which passkey; no email needed. */}
              {passkeysSupported() && (
                <Button
                  type="button"
                  variant="outline"
                  className="mb-3 h-11 w-full"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void supabase?.auth.signInWithPasskey()
                      .then(({ error }) => {
                        if (error) toast.error("Could not sign in with face or fingerprint", {
                          description: error.code === "email_not_confirmed" ? "Confirm your email first." : error.message,
                        });
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  <Fingerprint className="mr-1 size-4" aria-hidden="true" />
                  Sign in with face or fingerprint
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                disabled={busy}
                onClick={() => void handleLink(false)}
              >
                Email me a sign-in link
              </Button>
              {/* IAM-009. Shown only where the venue's Apple keys are configured
                  on the hosted project: a button that fails is worse than none. */}
              {import.meta.env.VITE_AUTH_APPLE === "on" && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 h-11 w-full"
                  disabled={busy}
                  onClick={() => {
                    void supabase?.auth.signInWithOAuth({ provider: "apple", options: { redirectTo: window.location.origin } })
                      .then(({ error }) => { if (error) toast.error("Apple sign-in failed", { description: error.message }); });
                  }}
                >
                  Continue with Apple
                </Button>
              )}
            </>
          )}

          <p className="mt-7 text-center text-sm text-muted-foreground">
            {signingIn ? (
              <>
                New venue?{" "}
                <button type="button" className="text-foreground underline underline-offset-4"
                  onClick={() => setMode("signup")}>
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button type="button" className="text-foreground underline underline-offset-4"
                  onClick={() => setMode("signin")}>
                  Sign in
                </button>
              </>
            )}
          </p>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Staff and supplier portals use the link your venue sent you.
          </p>
        </div>
      </section>
    </div>
  );
}
