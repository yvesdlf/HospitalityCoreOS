import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { AppHeader } from "./app-header";
import { Outlet, useLocation } from "react-router-dom";
import { useCatalogueRefresh } from "@/hooks/use-catalogue-refresh";
import { useCatalogueLive } from "@/hooks/use-catalogue-live";
import { Assistant } from "@/components/ai/assistant";
import { MockDataBanner } from "./mock-data-banner";
import { DemoVenueBanner } from "./demo-venue-banner";
import { CatalogueUnavailableBanner } from "./catalogue-unavailable-banner";
import { ErrorBoundary } from "./error-boundary";
import { useAuthStore } from "@/stores/auth-store";

export function AppShell() {
  const { pathname } = useLocation();
  // Mounted once, at the shell, so every page benefits without each one
  // remembering to ask.
  useCatalogueRefresh();
  // And the live half: the focus refresh is what catches up when somebody
  // comes back to the tab, this is what keeps them current while they stay.
  useCatalogueLive();
  /*
   * Switching venue remounts the page and the assistant (IAM-007). The stores
   * re-read themselves on a switch, but a page's own state does not: a list
   * fetched on mount, a half-typed form, an open tab, an assistant
   * conversation about the last venue's recipes. Without the key they stay on
   * screen, under the new venue's name, until something else reloads them.
   */
  const venueKey = useAuthStore((s) => s.activeOrg?.id ?? "no-venue");

  return (
    // Rail (4rem) plus the group's panel; collapsed, the rail alone.
    <SidebarProvider
      style={{ "--sidebar-width": "17rem", "--sidebar-width-icon": "4rem" } as React.CSSProperties}
    >
      <AppSidebar />
      <SidebarInset>
        {/* Above the header, so it is on every screen and cannot be
            scrolled away. Renders nothing when a database is configured. */}
        <MockDataBanner />
        <DemoVenueBanner />
        <CatalogueUnavailableBanner />
        <AppHeader />
        {/* SidebarInset renders the <main> landmark; this is only the
            scroll container, so it must not be another one. */}
        <div className="flex-1 overflow-auto p-6">
          {/* Reset by the route: a page that throws keeps the shell, and
              going anywhere else clears the error without remounting a
              page that never crashed. */}
          <ErrorBoundary key={`page-${venueKey}`} where="page" resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
          {/* Every page. The panel knows which one from the route. */}
          <Assistant key={`assistant-${venueKey}`} />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
