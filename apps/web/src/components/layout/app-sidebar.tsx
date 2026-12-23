import { useAuthStore } from "@/stores/auth-store";
import { useModuleStore, hiddenPaths } from "@/stores/module-store";
import { useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Receipt,
  Scale,
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  CalendarCheck,
  Siren,
  Package,
  ChefHat,
  Layers,
  ShieldAlert,
  WifiOff,
  CopyCheck,
  FolderOpen,
  Truck,
  Warehouse,
  ShoppingCart,
  Users,
  ShieldCheck,
  SprayCan, ListChecks,
  Wrench,
  BedDouble,
  Factory,
  ChartNoAxesCombined,
  Settings,
  ShieldUser,
  Inbox,
  House,
  DoorOpen,
  ClipboardList,
  BarChart3,
  BookOpenText,
  ScanSearch,
  FileText,
  BookCheck,
} from "lucide-react";
import { Sidebar, SidebarRail } from "@/components/ui/sidebar";
import { HcosMark } from "@/components/brand/hcos-mark";
import { cn } from "@/lib/utils";
import { useUnreadStore } from "@/stores/unread-store";

/*
 * Grouped by what somebody is doing, not by when the section was built.
 *
 * Twenty items in one flat list is past what anybody scans; by the end it was
 * ordered by the date each section shipped, which is the one ordering no user
 * has a reason to know. The six groups are the questions people actually
 * arrive with: what is happening today, what we cook, what we buy, what we
 * run, who works here, and how the place is set up.
 *
 * Deliberately not collapsible. A collapsed group hides where something is
 * from the person who least knows where it is, and the whole list still fits
 * on a laptop screen.
 *
 * These are labels and destinations only. What a person may actually open is
 * the access grid's business, and hiding a link is not authorisation — the
 * database refuses the write regardless.
 */
interface NavItem {
  title: string;
  to: string;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  label: string;
  /** The group's own icon on the rail. */
  icon: typeof LayoutDashboard;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: "Today",
    icon: House,
    items: [
      { title: "Dashboard", to: "/", icon: LayoutDashboard },
      { title: "My day", to: "/my-day", icon: CalendarCheck },
      { title: "Messages", to: "/messages", icon: Inbox },
    ],
  },
  {
    label: "Culinary",
    icon: ChefHat,
    items: [
      { title: "Recipes", to: "/recipes", icon: ChefHat },
      { title: "Sub Recipes", to: "/sub-recipes", icon: Layers },
      { title: "Products", to: "/products", icon: Package },
      { title: "Collections", to: "/collections", icon: FolderOpen },
      { title: "Allergen Matrix", to: "/allergen-matrix", icon: ShieldAlert },
      { title: "Allergens Offline", to: "/allergens/offline", icon: WifiOff },
      { title: "Menus", to: "/menus", icon: BookOpen },
      { title: "Menu Engineering", to: "/menu-engineering", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Supply",
    icon: ShoppingCart,
    items: [
      { title: "Purchasing", to: "/purchasing", icon: ShoppingCart },
      { title: "Suppliers", to: "/suppliers", icon: Truck },
      { title: "Documents", to: "/documents", icon: FileText },
      { title: "Inventory", to: "/inventory", icon: Warehouse },
      { title: "Stocktake", to: "/stocktake", icon: ClipboardCheck },
      { title: "Sales", to: "/sales", icon: Receipt },
      // Last in Supply, because it reads from every section above it.
      { title: "Reports", to: "/reports", icon: BarChart3 },
      { title: "Food Cost", to: "/food-cost", icon: Scale },
      { title: "Traceability", to: "/traceability", icon: ShieldCheck },
    ],
  },
  {
    label: "Operations",
    icon: ClipboardList,
    items: [
      /*
       * First in Operations, because it is the one screen in this group that
       * everybody uses and nobody is assigned to: a porter reporting a tap
       * does not think of themselves as doing maintenance.
       */
      { title: "Requests", to: "/requests", icon: DoorOpen },
      { title: "Handover", to: "/handover", icon: ClipboardList },
      { title: "Daily log", to: "/daily-log", icon: BookOpenText },
      { title: "Production", to: "/production", icon: Factory },
      { title: "Station", to: "/station", icon: ChefHat },
      { title: "Hygiene", to: "/hygiene", icon: SprayCan },
      { title: "Incidents", to: "/incidents", icon: Siren },
      { title: "Checklists", to: "/checklists", icon: ListChecks },
      { title: "Verifier", to: "/verifier", icon: ScanSearch },
      { title: "Maintenance", to: "/maintenance", icon: Wrench },
      { title: "Housekeeping", to: "/housekeeping", icon: BedDouble },
      { title: "Procedures", to: "/procedures", icon: BookCheck },
    ],
  },
  {
    label: "People",
    icon: Users,
    items: [
      { title: "Human Resources", to: "/human-resources", icon: Users },
    ],
  },
  {
    label: "System",
    icon: Settings,
    items: [
      // Duplicates is a job rather than a place — it belongs next to the data
      // it cleans up, and sits here until Products grows a home for it.
      { title: "Duplicates", to: "/duplicates", icon: CopyCheck },
      { title: "Administration", to: "/administration", icon: ShieldUser },
      { title: "Settings", to: "/settings", icon: Settings },
    ],
  },
];

/*
 * Layout B, as yves picked it on 2026-12-10 (PLT-004): an icon rail of the six
 * groups, and beside it a panel listing the pages of the group you are in.
 *
 * The rail item is a link to the group's first page, not a toggle that only
 * swaps the panel: a click that changes what is listed but not where you are
 * leaves the panel describing a place you are not, and the browser's back
 * button would not undo it. Collapsing the sidebar (the header's trigger, or
 * Ctrl/Cmd+B) leaves the rail, so every group stays one click away.
 *
 * Rail targets are 44 px square, the touch minimum (Design Bible §12).
 */
function groupOf(pathname: string): NavGroup {
  const matches = (to: string) =>
    to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
  return navGroups.find((g) => g.items.some((i) => matches(i.to))) ?? navGroups[0];
}

export function AppSidebar() {
  const location = useLocation();
  const current = groupOf(location.pathname);
  const unread = useUnreadStore((s) => s.count);
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const housekeeping = useModuleStore((s) => s.housekeeping);
  const loadModules = useModuleStore((s) => s.load);
  useEffect(() => { void loadModules(orgId); }, [loadModules, orgId]);
  const hidden = hiddenPaths({ housekeeping });
  const refreshUnread = useUnreadStore((s) => s.refresh);
  // On every navigation as well as on a timer: opening a page is the moment
  // somebody looks at the badge.
  useEffect(() => { void refreshUnread(); }, [refreshUnread, location.pathname]);
  useEffect(() => {
    const t = setInterval(() => void refreshUnread(), 60_000);
    return () => clearInterval(t);
  }, [refreshUnread]);

  function isActive(to: string) {
    if (to === "/") return location.pathname === "/";
    return location.pathname === to || location.pathname.startsWith(to + "/");
  }

  return (
    <Sidebar collapsible="icon">
      <nav aria-label="Main" className="flex h-full min-h-0">
        <div className="flex w-16 shrink-0 flex-col items-center gap-1.5 border-r border-sidebar-border py-3">
          <NavLink to="/" aria-label="Hospitality Core OS, home" title="Hospitality Core OS"
            className="mb-3 rounded-xl focus-visible:outline-2 focus-visible:outline-sidebar-ring">
            <HcosMark className="size-10" />
          </NavLink>
          {navGroups.map((g) => {
            const on = g === current;
            return (
              <NavLink
                key={g.label}
                to={g.items[0].to}
                aria-label={g.items.some((i) => i.to === "/messages") && unread > 0 ? `${g.label}, ${unread} unread` : g.label}
                title={g.label}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "flex size-11 items-center justify-center rounded-xl text-sidebar-muted transition-colors",
                  "hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  "focus-visible:outline-2 focus-visible:outline-sidebar-ring",
                  on && "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground",
                  "relative",
                )}
              >
                <g.icon className="size-5" aria-hidden />
                {g.items.some((i) => i.to === "/messages") && unread > 0 && (
                  <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-status-danger" />
                )}
              </NavLink>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto px-3 py-4 group-data-[collapsible=icon]:hidden">
          {/* A label, not a heading: every page owns its single h1. */}
          <p className="px-2 pb-3 text-lg font-semibold">{current.label}</p>
          <ul className="space-y-0.5">
            {current.items.filter((i) => !hidden.includes(i.to)).map((item) => (
              <li key={item.title}>
                <NavLink
                  to={item.to}
                  aria-current={isActive(item.to) ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm text-sidebar-muted transition-colors",
                    "hover:bg-sidebar-accent hover:text-sidebar-foreground",
                    "focus-visible:outline-2 focus-visible:outline-sidebar-ring",
                    isActive(item.to) && "bg-sidebar-accent font-medium text-sidebar-foreground",
                  )}
                >
                  <item.icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{item.title}</span>
                  {item.to === "/messages" && unread > 0 && (
                    <span data-testid="unread-badge"
                      aria-label={`${unread} unread`}
                      className="ml-auto rounded-full bg-primary px-1.5 text-xs font-medium tabular-nums text-primary-foreground">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>
      <SidebarRail />
    </Sidebar>
  );
}
