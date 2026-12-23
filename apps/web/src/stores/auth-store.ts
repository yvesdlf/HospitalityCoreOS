// ---------------------------------------------------------------------------
// Authentication and organization context
// ---------------------------------------------------------------------------
// RLS scopes every row to the caller's organization, so without a session the
// app can read nothing at all. This store owns the session and the memberships
// it grants, and re-hydrates the data stores whenever the identity changes.
//
// When Supabase is unconfigured the app runs on the mock catalogue and this
// store reports a synthetic "signed in" state, so the sign-in wall never
// blocks a database-free checkout.
// ---------------------------------------------------------------------------

import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { hydrateFromSupabase, markCatalogueUnavailable } from "@/stores/persistence";
import { useAccessStore } from "@/stores/access-store";
import { useVenueStore } from "@/stores/venue-store";
import { clearAllergenSnapshots, setSnapshotOwner } from "@/lib/allergen-snapshot-storage";
import { clearBoardSnapshots } from "@/lib/board-snapshot-storage";
import { forgetCountSheets } from "@/stores/count-queue-store";

export type OrgRole = "OWNER" | "ADMIN" | "CHEF" | "VIEWER";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  role: OrgRole;
}

interface AuthState {
  session: Session | null;
  organizations: Organization[];
  /** Rows are written into this organization; see auth_default_org_id(). */
  activeOrg: Organization | null;
  loading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  /**
   * Work in a different venue.
   *
   * The choice is stored in the database rather than here, because
   * `auth_default_org_id()` is what `set_org_id()` stamps new rows with — a
   * switcher that only changed this store would leave every write landing in
   * the venue the database picked, and nothing on screen would say so.
   */
  switchVenue: (orgId: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves true when the account must confirm its email before signing in. */
  signUp: (email: string, password: string, orgName?: string) => Promise<boolean>;
  /** One-time sign-in link to an existing account; never creates one. */
  sendSignInLink: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

/** VIEWER is read-only — the same rule the RLS policies enforce server-side. */
export function canWrite(role: OrgRole | undefined): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "CHEF";
}

/**
 * The venues this person belongs to.
 *
 * `.eq("user_id", …)` is the whole point of this function and it was missing.
 * The read policy on `organization_members` is `organization_id in
 * auth_org_ids()` — every member of a venue can see their colleagues, which
 * is deliberate and is what makes the staff directory work. So a query that
 * did not filter by user returned **one row per colleague**, each joined to
 * the same venue, and the store ended up holding that venue once per member
 * of it.
 *
 * What that looked like: `VenuePicker` renders when `organizations.length >=
 * 2`, so the switcher appeared for anybody in a venue with two or more staff
 * and listed their single venue once per colleague, with duplicate React
 * keys. The component's own header says it is "shown only to somebody who
 * belongs to more than one".
 *
 * `client` is a parameter so the test can hand in a fake and assert on the
 * filter rather than on the shape of the result — the symptom is a duplicate
 * list, but the defect is a query that asks for too much, and only one of
 * those is worth pinning.
 */
export async function loadOrganizations(
  userId: string,
  client: typeof supabase = supabase,
): Promise<Organization[]> {
  if (!client) return [];
  const { data, error } = await client
    .from("organization_members")
    .select("role, created_at, organizations(id, name, slug)")
    .eq("user_id", userId)
    .order("created_at");
  if (error) throw new Error(error.message);

  return (data ?? [])
    .filter((row: any) => row.organizations)
    .map((row: any) => ({
      id: row.organizations.id,
      name: row.organizations.name,
      slug: row.organizations.slug,
      role: row.role as OrgRole,
    }));
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  organizations: [],
  activeOrg: null,
  loading: true,
  error: null,

  switchVenue: async (orgId) => {
    if (!isSupabaseConfigured) return;
    const { organizations, activeOrg } = get();
    if (activeOrg?.id === orgId) return;

    // The database decides, and returns what is now in force — which is not
    // always what was asked for, since it refuses a venue you have left.
    const { data: nowActive, error } = await supabase!.rpc("set_active_org", {
      p_org: orgId,
    });
    if (error) throw new Error(error.message);

    set({
      activeOrg:
        organizations.find((o) => o.id === nowActive) ?? get().activeOrg,
    });
    const switchedTo = get().activeOrg;
    const userId = get().session?.user.id;
    setSnapshotOwner(switchedTo && userId ? { orgId: switchedTo.id, userId } : null);

    /*
     * Everything on screen belongs to the venue that was active a moment
     * ago. Re-read it all rather than clearing selectively: row-level
     * security scopes every table, so there is no part of the catalogue,
     * the access grid or the venue settings that survives a switch.
     */
    await Promise.all([
      hydrateFromSupabase(),
      useAccessStore.getState().load(),
      useVenueStore.getState().load(),
    ]);
  },

  initialize: async () => {
    if (!isSupabaseConfigured) {
      // No database: the mock catalogue is already loaded, so present the app
      // as usable rather than showing a sign-in wall with nothing behind it.
      set({ loading: false });
      return;
    }

    const { data } = await supabase!.auth.getSession();
    await applySession(data.session, set);

    supabase!.auth.onAuthStateChange((event, session) => {
      // Kept for the browser suites' failure report: which auth events fired
      // and when. Ten entries, nothing personal.
      const w = window as unknown as { __hcosAuthEvents?: string[] };
      w.__hcosAuthEvents = [...(w.__hcosAuthEvents ?? []), `${new Date().toISOString().slice(11, 19)} ${event}`].slice(-10);
      // A token refresh for the person already signed in changes the token
      // and nothing else. Re-running the whole load for it re-read every
      // membership, the catalogue, the access grid and the venue settings,
      // and handed every screen a new session and venue object, so anything
      // keyed on them (the set-up steps on the dashboard) fetched again.
      // supabase-js also repeats SIGNED_IN for the same person, when the tab
      // regains focus or the session is recovered (seen twice in a second on
      // a plain sign-in), which is the same case.
      const { session: current, activeOrg } = useAuthStore.getState();
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && session && activeOrg
          && current?.user.id === session.user.id) {
        set({ session });
        return;
      }
      // Sign-in, sign-out, a different person: re-running the load keeps
      // memberships correct if the identity changed.
      void applySession(session, set);
    });
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null });
    const { error } = await supabase!.auth.signInWithPassword({ email, password });
    if (error) {
      set({ loading: false, error: error.message });
      throw new Error(error.message);
    }
    // onAuthStateChange finishes the work.
  },

  signUp: async (email, password, orgName) => {
    set({ loading: true, error: null });
    const { data, error } = await supabase!.auth.signUp({
      email,
      password,
      // Read by the handle_new_user() trigger when naming the organization.
      // The confirmation link comes back to wherever the person signed up.
      options: { data: orgName ? { organization_name: orgName } : {}, emailRedirectTo: window.location.origin },
    });
    if (error) {
      set({ loading: false, error: error.message });
      throw new Error(error.message);
    }
    // With confirmation on (yves, 2026-12-20) there is no session until the
    // link in the email is followed.
    set({ loading: false });
    return !data.session;
  },

  sendSignInLink: async (email) => {
    // shouldCreateUser false: a link is a way back into an account, not a
    // second way to open one. Sign-up names a venue; a link cannot.
    const { error } = await supabase!.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    if (error) throw new Error(error.message);
  },

  signOut: async () => {
    await supabase!.auth.signOut();
    // A shared tablet: the next person to sign in must not find this one's
    // venue's allergen answers waiting for them.
    setSnapshotOwner(null);
    clearAllergenSnapshots();
    clearBoardSnapshots();
    await forgetCountSheets();
    set({ session: null, organizations: [], activeOrg: null, error: null });
  },
}));

/** Shared by initialize() and the auth listener. */
async function applySession(
  session: Session | null,
  set: (partial: Partial<AuthState>) => void,
): Promise<void> {
  if (!session) {
    set({ session: null, organizations: [], activeOrg: null, loading: false });
    useAccessStore.getState().clear();
    useVenueStore.getState().clear();
    return;
  }
  try {
    const organizations = await loadOrganizations(session.user.id);
    /*
     * Ask the database which organisation it will write to rather than
     * guessing. `organizations[0]` is the oldest membership, which is the
     * personal organisation created at sign-up for anybody who was invited —
     * so the header named one venue while every row was written to another.
     * auth_default_org_id() is the function the triggers actually use.
     */
    let activeOrg = organizations[0] ?? null;
    const { data: defaultOrgId } = await supabase!.rpc("auth_default_org_id");
    if (defaultOrgId) {
      activeOrg = organizations.find((o) => o.id === defaultOrgId) ?? activeOrg;
    }
    setSnapshotOwner(activeOrg ? { orgId: activeOrg.id, userId: session.user.id } : null);
    set({
      session,
      organizations,
      activeOrg,
      loading: false,
      error: null,
    });
    // Only now can RLS return rows, so this is the right moment to load data.
    await Promise.all([
      hydrateFromSupabase(),
      useAccessStore.getState().load(),
      useVenueStore.getState().load(),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    set({ session, loading: false, error: message });
    // The catalogue load is never reached from here, and without this its
    // status stayed "loading": every list said "No recipes yet", which with
    // no connection is the wrong thing to tell somebody.
    markCatalogueUnavailable(message);
  }
}

/** True when the app should render its normal UI rather than the sign-in page. */
export function useIsAuthenticated(): boolean {
  const session = useAuthStore((s) => s.session);
  return !isSupabaseConfigured || Boolean(session);
}
