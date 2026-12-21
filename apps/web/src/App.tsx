import { useEffect, useState, lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { DashboardPage } from "@/pages/dashboard";
import { ProductsPage } from "@/pages/products/products-page";
import { RecipesPage } from "@/pages/recipes/recipes-page";
import { SubRecipesPage } from "@/pages/sub-recipes/sub-recipes-page";
import { NotFoundPage } from "@/pages/not-found";
import { LoginPage } from "@/pages/login";
import { useAuthStore, useIsAuthenticated } from "@/stores/auth-store";
import { fetchMyProfile, type MyProfile } from "@/data/repository";
import { isSupabaseConfigured } from "@/lib/supabase";
import { mfaState, type MfaState } from "@/data/mfa";
import { ChallengeScreen, PasskeyOfferScreen, RequiredEnrolmentScreen, passkeyOfferPending } from "@/components/auth/two-step";

/*
 * Secondary routes load on demand.
 *
 * The whole app was one 1 MB chunk, so opening the dashboard downloaded the
 * allergen matrix, the print sheets, the ZIP writer and every editor. The four
 * list pages stay eager — they are what a user lands on, and splitting those
 * trades a spinner for bytes needed immediately.
 */
// Eager, unlike the rest: see the page for why.
import { OfflineAllergensPage } from "@/pages/allergens/offline-allergens-page";
const AllergenMatrixPage = lazy(() => import("@/pages/allergen-matrix").then((x) => ({ default: x.AllergenMatrixPage })));
const SupplierProfilePage = lazy(() => import("@/pages/supplier-profile-page").then((x) => ({ default: x.SupplierProfilePage })));
const SopsPage = lazy(() => import("@/pages/sops").then((x) => ({ default: x.SopsPage })));
const DocumentsPage = lazy(() => import("@/pages/documents").then((x) => ({ default: x.DocumentsPage })));
const SuppliersPage = lazy(() => import("@/pages/suppliers").then((x) => ({ default: x.SuppliersPage })));
const IncidentsPage = lazy(() => import("@/pages/incidents").then((x) => ({ default: x.IncidentsPage })));
const MyDayPage = lazy(() => import("@/pages/my-day").then((x) => ({ default: x.MyDayPage })));
const MessagesPage = lazy(() => import("@/pages/messages").then((x) => ({ default: x.MessagesPage })));
const StaffPortalPage = lazy(() => import("@/pages/portal").then((x) => ({ default: x.StaffPortalPage })));
const StocktakePage = lazy(() => import("@/pages/stocktake").then((x) => ({ default: x.StocktakePage })));
const MenusPage = lazy(() => import("@/pages/menus").then((x) => ({ default: x.MenusPage })));
const FoodCostPage = lazy(() => import("@/pages/food-cost").then((x) => ({ default: x.FoodCostPage })));
const SalesPage = lazy(() => import("@/pages/sales").then((x) => ({ default: x.SalesPage })));
const ReportsPage = lazy(() => import("@/pages/reports").then((x) => ({ default: x.ReportsPage })));
const AdministrationPage = lazy(() => import("@/pages/administration").then((x) => ({ default: x.AdministrationPage })));
const SettingsPage = lazy(() => import("@/pages/settings").then((x) => ({ default: x.SettingsPage })));
const HygienePage = lazy(() => import("@/pages/hygiene").then((x) => ({ default: x.HygienePage })));
const ChecklistsPage = lazy(() => import("@/pages/checklists").then((x) => ({ default: x.ChecklistsPage })));
const HandoverPage = lazy(() => import("@/pages/handover").then((x) => ({ default: x.HandoverPage })));
const DailyLogPage = lazy(() => import("@/pages/daily-log").then((x) => ({ default: x.DailyLogPage })));
const RequestsPage = lazy(() => import("@/pages/requests").then((x) => ({ default: x.RequestsPage })));
const MaintenancePage = lazy(() => import("@/pages/maintenance").then((x) => ({ default: x.MaintenancePage })));
const AssetPage = lazy(() => import("@/pages/maintenance-assets/asset-page").then((x) => ({ default: x.AssetPage })));
const AssetLabelsPage = lazy(() => import("@/pages/maintenance-assets/asset-labels-page").then((x) => ({ default: x.AssetLabelsPage })));
const HousekeepingPage = lazy(() => import("@/pages/housekeeping").then((x) => ({ default: x.HousekeepingPage })));
const PeoplePage = lazy(() => import("@/pages/people").then((x) => ({ default: x.PeoplePage })));
const PurchasingPage = lazy(() => import("@/pages/purchasing").then((x) => ({ default: x.PurchasingPage })));
const TraceabilityPage = lazy(() => import("@/pages/traceability").then((x) => ({ default: x.TraceabilityPage })));
const MenuEngineeringPage = lazy(() => import("@/pages/menu-engineering").then((x) => ({ default: x.MenuEngineeringPage })));
const KioskPage = lazy(() => import("@/pages/kiosk").then((x) => ({ default: x.KioskPage })));
const StationPage = lazy(() => import("@/pages/station").then((x) => ({ default: x.StationPage })));
const ProductionPage = lazy(() => import("@/pages/production").then((x) => ({ default: x.ProductionPage })));
const InventoryPage = lazy(() => import("@/pages/inventory").then((x) => ({ default: x.InventoryPage })));
const DuplicatesPage = lazy(() => import("@/pages/duplicates").then((x) => ({ default: x.DuplicatesPage })));
const CollectionsPage = lazy(() => import("@/pages/collections").then((x) => ({ default: x.CollectionsPage })));
const CollectionPrintPage = lazy(() => import("@/pages/collection-print-page").then((x) => ({ default: x.CollectionPrintPage })));
const VerifierPage = lazy(() => import("@/pages/verifier").then((x) => ({ default: x.VerifierPage })));
const DailyLogPrintPage = lazy(() => import("@/pages/daily-log-print-page").then((x) => ({ default: x.DailyLogPrintPage })));
const LabelPrintPage = lazy(() => import("@/pages/label-print-page").then((x) => ({ default: x.LabelPrintPage })));
const RecipePrintPage = lazy(() => import("@/pages/recipes/recipe-print-page").then((x) => ({ default: x.RecipePrintPage })));
const SubRecipePrintPage = lazy(() => import("@/pages/sub-recipes/sub-recipe-print-page").then((x) => ({ default: x.SubRecipePrintPage })));
const ProductDetailPage = lazy(() => import("@/pages/products/product-detail-page").then((x) => ({ default: x.ProductDetailPage })));
const RecipeComparePage = lazy(() => import("@/pages/recipes/recipe-compare-page").then((x) => ({ default: x.RecipeComparePage })));
const RecipeDetailPage = lazy(() => import("@/pages/recipes/recipe-detail-page").then((x) => ({ default: x.RecipeDetailPage })));
const SubRecipeDetailPage = lazy(() => import("@/pages/sub-recipes/sub-recipe-detail-page").then((x) => ({ default: x.SubRecipeDetailPage })));


export function App() {
  const initialize = useAuthStore((s) => s.initialize);
  const loading = useAuthStore((s) => s.loading);
  const organizations = useAuthStore((s) => s.organizations);
  const session = useAuthStore((s) => s.session);
  const authenticated = useIsAuthenticated();
  const activeOrgId = useAuthStore((s) => s.activeOrg?.id ?? null);

  /*
   * The second step (IAM-009). Asked after every sign-in and venue switch:
   * somebody with an authenticator app is asked for its code, and an owner or
   * admin whose venue now requires one and who has none is sent to set it up.
   * The database holds the rule (0204); if this check fails, the app opens
   * and the database still refuses what it must.
   */
  const [mfa, setMfa] = useState<MfaState | undefined>(isSupabaseConfigured ? undefined : "ok");
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (!session) { setMfa(undefined); return; }
    let cancelled = false;
    void mfaState(activeOrgId)
      .then((s) => { if (!cancelled) setMfa(s); })
      .catch(() => { if (!cancelled) setMfa("ok"); });
    return () => { cancelled = true; };
  }, [session, activeOrgId]);

  /*
   * Which application is this?
   *
   * Somebody on the payroll who is not a member of the venue is a member of
   * staff, and they get the portal. Everybody else gets the management app.
   *
   * Deliberately not a role check. A head chef is both — on the payroll and
   * running the kitchen — and they should see the management app, because
   * that is what their membership is for. The portal is for the accounts that
   * have nothing else, which is exactly the accounts with no membership.
   *
   * `undefined` means "not yet asked", and is why this waits rather than
   * flashing the wrong application for a moment on every sign-in.
   */
  const [profile, setProfile] = useState<MyProfile | null | undefined>(
    isSupabaseConfigured ? undefined : null,
  );

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (!session) { setProfile(null); return; }
    let cancelled = false;
    void fetchMyProfile()
      .then((p) => { if (!cancelled) setProfile(p); })
      // A failure here must not lock somebody out of the app they do have.
      .catch(() => { if (!cancelled) setProfile(null); });
    return () => { cancelled = true; };
  }, [session]);

  const isStaffOnly = Boolean(profile) && organizations.length === 0;

  // Restoring a session is a round trip. Rendering the sign-in page first would
  // flash it in front of an already-signed-in user on every refresh.
  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!authenticated) {
    return <LoginPage />;
  }

  if (mfa === "challenge") return <ChallengeScreen />;
  if (mfa === "enrol") return <RequiredEnrolmentScreen />;
  if (mfa === "ok" && session && passkeyOfferPending()) return <PasskeyOfferScreen />;

  // Waiting on the answer, not on the data behind it.
  if (profile === undefined || mfa === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isStaffOnly && profile) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-svh items-center justify-center">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        }
      >
        <StaffPortalPage profile={profile} />
      </Suspense>
    );
  }

  return (
    // Every lazy route needs a boundary to suspend into. Without one React
    // throws and the page renders blank — which is how this first shipped,
    // and is worse than the bundle size it was meant to fix.
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
          <span className="sr-only">Loading</span>
        </div>
      }
    >
      <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/products/new" element={<ProductDetailPage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/recipes" element={<RecipesPage />} />
        <Route path="/recipes/new" element={<RecipeDetailPage />} />
        <Route path="/recipes/compare" element={<RecipeComparePage />} />
        <Route path="/recipes/:id" element={<RecipeDetailPage />} />
        <Route path="/recipes/:id/print" element={<RecipePrintPage />} />
        <Route path="/sub-recipes" element={<SubRecipesPage />} />
        <Route path="/sub-recipes/new" element={<SubRecipeDetailPage />} />
        <Route path="/sub-recipes/:id" element={<SubRecipeDetailPage />} />
        <Route path="/sub-recipes/:id/print" element={<SubRecipePrintPage />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/collections/:id/print" element={<CollectionPrintPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/stocktake" element={<StocktakePage />} />
        <Route path="/sales" element={<SalesPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        {/* A label is a physical sticker, so it gets its own print view: the
            browser dialog is the only thing here that reaches a printer. */}
        <Route path="/production/:id/label" element={<LabelPrintPage />} />
        <Route path="/food-cost" element={<FoodCostPage />} />
        <Route path="/production" element={<ProductionPage />} />
        <Route path="/station" element={<StationPage />} />
        <Route path="/kiosk" element={<KioskPage />} />
        <Route path="/menus" element={<MenusPage />} />
        <Route path="/menu-engineering" element={<MenuEngineeringPage />} />
        <Route path="/traceability" element={<TraceabilityPage />} />
        <Route path="/purchasing" element={<PurchasingPage />} />
        <Route path="/human-resources" element={<PeoplePage />} />
        {/* The section was called People until it grew a staff portal.
            Old links and bookmarks still work. */}
        <Route path="/people" element={<Navigate to="/human-resources" replace />} />
        <Route path="/hygiene" element={<HygienePage />} />
        <Route path="/checklists" element={<ChecklistsPage />} />
        <Route path="/requests" element={<RequestsPage />} />
        <Route path="/handover" element={<HandoverPage />} />
        <Route path="/daily-log" element={<DailyLogPage />} />
        <Route path="/daily-log/print" element={<DailyLogPrintPage />} />
        <Route path="/verifier" element={<VerifierPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/maintenance/assets/labels" element={<AssetLabelsPage />} />
        <Route path="/maintenance/assets/:id" element={<AssetPage />} />
        <Route path="/housekeeping" element={<HousekeepingPage />} />
        <Route path="/administration" element={<AdministrationPage />} />
        {profile && (
          <Route path="/my" element={<StaffPortalPage profile={profile} />} />
        )}
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/my-day" element={<MyDayPage />} />
        <Route path="/incidents" element={<IncidentsPage />} />
        <Route path="/duplicates" element={<DuplicatesPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/procedures" element={<SopsPage />} />
        <Route path="/suppliers" element={<SuppliersPage />} />
        <Route path="/suppliers/:id" element={<SupplierProfilePage />} />
        <Route path="/allergen-matrix" element={<AllergenMatrixPage />} />
        <Route path="/allergens/offline" element={<OfflineAllergensPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      </Routes>
    </Suspense>
  );
}
