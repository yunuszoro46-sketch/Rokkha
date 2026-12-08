// The Command centre's shared picture and actions (backend: /ops/*, see
// Backend/docs/FRONTEND_API_GUIDE.md section J). Field names mirror the backend JSON.

import { AccountUser, call, callAllowNotModified } from "./auth";
import type { RoadRoute } from "./routing";
import { decimateRoute } from "@/lib/opsGeo";

export type Capability = "boat" | "medical" | "food_water" | "evacuation";
export type TeamStatus = "available" | "en_route" | "on_site" | "returning";
export type ViewerKind = "member" | "moderator" | "demo_moderator";
export type Need = string;
export type Priority = "critical" | "urgent" | "standard";
export type AreaState = "red" | "amber" | "green" | "over" | "none";

export interface LngLatPoint {
  lng: number;
  lat: number;
}

export interface OrderTarget {
  kind: "sos" | "demo_person" | "area" | "point";
  ref?: string | null;
  lng?: number | null;
  lat?: number | null;
  label?: string | null;
}

export interface TeamOrder {
  target: OrderTarget;
  route: [number, number][];
  distance_m: number;
  eta_s: number;
  started_at: string;
  by: { id: string; name: string } | null;
  leg: "out" | "back";
  estimated: boolean;
  /** Sent to support an SOS another team holds. */
  as_support?: boolean;
}

export interface OpsTeam {
  id: string;
  name: string;
  organization: string;
  color: string | null;
  capabilities: Capability[];
  base: LngLatPoint | null;
  status: TeamStatus | string;
  position: LngLatPoint | null;
  progress: number | null;
  eta_at: string | null;
  order: TeamOrder | null;
  demo: boolean;
  rev?: number;
  members?: number;
  created_at?: string;
}

export interface OpsPerson {
  id: string;
  kind: "sos" | "demo";
  lng: number;
  lat: number;
  approximate: boolean;
  priority: Priority;
  status: string;
  needs: Need[];
  people: number;
  vulnerable: string[];
  area_pcode: string | null;
  team_id: string | null;
  demo: boolean;
  // Only for viewers with rights (absent or null otherwise).
  name?: string | null;
  phone?: string | null;
  place?: string | null;
  note?: string | null;
  reference?: string | null;
}

export interface OpsArea {
  pcode: string;
  name: string;
  district_pcode: string | null;
  need: number;
  help: number;
  waiting: number;
  /** People a team is already on the way to or with. */
  being_helped?: number;
  /** The district's flood level and chance, the same the flood map shows. */
  flood_level?: import("@/lib/levels").FloodLevel;
  flood_chance?: number | null;
  by_need: Record<string, number>;
  state: AreaState;
  teams_on_site: string[];
  teams_coming: string[];
  demo: boolean;
  center: LngLatPoint;
}

export interface OpsSuggestion {
  area_pcode: string;
  team_id: string;
  distance_m: number;
  eta_min: number;
  reason_en: string;
  reason_bn: string;
  demo: boolean;
}

export interface RealDemo {
  real: number;
  demo: number;
}

export interface OpsCounts {
  teams_active: RealDemo;
  under_served: RealDemo;
  /** Requests still open (one request may be for several people). */
  open_requests: RealDemo;
  /** People no team is helping yet: what "people waiting" shows. */
  people_waiting: RealDemo;
}

export interface OpsState {
  version: string;
  viewer: { kind: ViewerKind; team_id: string | null };
  teams: OpsTeam[];
  people: OpsPerson[];
  areas: OpsArea[];
  suggestions: OpsSuggestion[];
  demo_world: boolean;
  counts: OpsCounts;
}

export interface PublicState {
  version: string;
  teams: { id: string; name: string; color: string | null; status: string; position: LngLatPoint | null; demo: boolean }[];
  areas: { pcode: string; name: string; state: AreaState; waiting: number; by_need: Record<string, number>; demo: boolean }[];
  counts: OpsCounts;
}

export interface ChatMessage {
  id: string;
  channel: string;
  text: string;
  at: string;
  sender: { name: string; team_name: string | null; role_label: "Moderator" | "Team" };
  auto: boolean;
}

export interface PendingAccount {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

export type TeamStatusChoice = "on_site" | "done" | "returning" | "available";

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

function sinceQuery(since?: string): string {
  return since ? `?since=${encodeURIComponent(since)}` : "";
}

/** The shared picture; "unchanged" when `since` is still the current version (HTTP 304). */
export function getOpsState(since?: string): Promise<OpsState | "unchanged"> {
  return callAllowNotModified<OpsState>(`/ops/state${sinceQuery(since)}`);
}

/** The public aggregates (no login). */
export function getPublicState(since?: string): Promise<PublicState | "unchanged"> {
  return callAllowNotModified<PublicState>(`/ops/public${sinceQuery(since)}`, {}, false);
}

/** `asSupport` (SOS targets only): join an SOS another team already has as support; the primary team keeps it. */
export function sendTeam(teamId: string, target: OrderTarget, route?: RoadRoute, asSupport = false): Promise<OpsTeam> {
  const body: Record<string, unknown> = { target };
  if (asSupport) body.as_support = true;
  const coords = route ? decimateRoute(route.coords) : [];
  if (route && coords.length >= 2) {
    body.route = coords;
    body.distance_m = Math.round(route.km * 1000);
    body.eta_s = Math.round(route.min * 60);
  }
  return call<OpsTeam>(`/ops/teams/${encodeURIComponent(teamId)}/order`, post(body));
}

export function recallTeam(teamId: string): Promise<OpsTeam> {
  return call<OpsTeam>(`/ops/teams/${encodeURIComponent(teamId)}/recall`, post({}));
}

export function setMyStatus(
  status: TeamStatusChoice,
  location?: LngLatPoint,
  outcome?: { people_helped: number; note?: string }
): Promise<OpsTeam> {
  const body: Record<string, unknown> = { status };
  if (location) body.location = location;
  if (outcome) body.outcome = outcome;
  return call<OpsTeam>("/ops/teams/me/status", post(body));
}

export function patchTeam(
  teamId: string,
  changes: { color?: string; capabilities?: Capability[]; base?: LngLatPoint }
): Promise<OpsTeam> {
  return call<OpsTeam>(`/ops/teams/${encodeURIComponent(teamId)}`, { method: "PATCH", body: JSON.stringify(changes) });
}

export async function listPending(): Promise<PendingAccount[]> {
  const res = await call<{ accounts: PendingAccount[] }>("/ops/accounts/pending");
  return res.accounts;
}

export function approveAccount(
  id: string,
  choice: { teamId: string } | { newTeam: { name: string; organization: string } }
): Promise<AccountUser> {
  const body = "teamId" in choice ? { team_id: choice.teamId } : { new_team: choice.newTeam };
  return call<AccountUser>(`/ops/accounts/${encodeURIComponent(id)}/approve`, post(body));
}

export function rejectAccount(id: string): Promise<AccountUser> {
  return call<AccountUser>(`/ops/accounts/${encodeURIComponent(id)}/reject`, post({}));
}

export function setDemoWorld(enabled: boolean): Promise<{ enabled: boolean }> {
  return call<{ enabled: boolean }>("/ops/demo-world", { method: "PUT", body: JSON.stringify({ enabled }) });
}

export async function getChat(channel: string, after?: string): Promise<ChatMessage[]> {
  const query = `?channel=${encodeURIComponent(channel)}${after ? `&after=${encodeURIComponent(after)}` : ""}`;
  const res = await call<{ messages: ChatMessage[] }>(`/ops/chat${query}`);
  return res.messages;
}

export function postChat(channel: string, text: string): Promise<ChatMessage> {
  return call<ChatMessage>("/ops/chat", post({ channel, text }));
}
