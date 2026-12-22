"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api/errors";
import { authFetchJson } from "@/lib/api/api-client";
import { withSessionRetry } from "@/lib/auth/refresh";
import type { SessionUser } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/auth/actions";
import {
  deliverTicket,
  failTicket,
  pickupTicket,
  resetLink,
  stopSharing,
} from "./service";
import { connectionStatus, getSetup, issueLink } from "./service";
import type { ConnectionStatus, LinkPayload, SetupPayload } from "./service";
import type { ClientHints } from "./client-hints";
import type { ProofInput } from "./types";

function toResult(e: unknown, fallbackCode: string): ActionResult {
  if (e instanceof ApiError) {
    return { ok: false, message: e.message, code: e.code ?? fallbackCode };
  }
  return { ok: false, code: "UNKNOWN" };
}

function proofFrom(formData: FormData): ProofInput | undefined {
  const lat = formData.get("proofLat");
  const lng = formData.get("proofLng");
  const accuracy = formData.get("proofAccuracy");
  if (lat == null || lng == null || lat === "" || lng === "") return undefined;
  return {
    lat: Number(lat),
    lng: Number(lng),
    accuracy: accuracy ? Number(accuracy) : undefined,
  };
}

export async function pickupAction(
  assignmentId: string,
): Promise<ActionResult & { ticketId?: string }> {
  try {
    await withSessionRetry(() => pickupTicket(assignmentId));
    revalidatePath("/");
    revalidatePath(`/tasks/${assignmentId}`);
    return { ok: true, ticketId: assignmentId };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}

export async function deliverAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const assignmentId = String(formData.get("assignmentId") ?? "");
  if (!assignmentId) return { ok: false, code: "ASSIGNMENT_NOT_FOUND" };
  try {
    await withSessionRetry(() => deliverTicket(assignmentId, proofFrom(formData)));
    revalidatePath("/");
    revalidatePath(`/tasks/${assignmentId}`);
    return { ok: true };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}

export async function failAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const assignmentId = String(formData.get("assignmentId") ?? "");
  const failureReason = String(formData.get("failureReason") ?? "");
  const failureNote = String(formData.get("failureNote") ?? "").trim();
  if (!assignmentId) return { ok: false, code: "ASSIGNMENT_NOT_FOUND" };
  try {
    await withSessionRetry(() =>
      failTicket(
        assignmentId,
        failureReason,
        failureNote ? failureNote : undefined,
        proofFrom(formData),
      ),
    );
    revalidatePath("/");
    revalidatePath(`/tasks/${assignmentId}`);
    return { ok: true };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}

export async function stopSharingAction(): Promise<ActionResult> {
  try {
    await withSessionRetry(() => stopSharing());
    await clearTrackState();
    revalidatePath("/");
    revalidatePath("/tracking");
    return { ok: true };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}

// Full setup nuke: backend bumps version + clears all tracking stamps.
export async function resetLinkAction(): Promise<ActionResult> {
  try {
    await withSessionRetry(() => resetLink());
    await clearTrackState();
    revalidatePath("/");
    revalidatePath("/tracking");
    return { ok: true };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}

// ── Tracking connect (D6/D7, Chunk 3) ────────────────────────────

export interface ConnectResult extends ActionResult {
  /** Generic provider payload — render primaryAction/storeLinks/steps. */
  payload?: LinkPayload;
}

// D6: issues a fresh provider config link (bumps trackingTokenVersion).
// 409 NO_ACTIVE_WINDOW surfaces as { ok:false } — callers render the button
// disabled when no Started ticket exists, so this is a race guard only.
export async function connectAction(
  hints?: ClientHints,
): Promise<ConnectResult> {
  try {
    const payload = await withSessionRetry(() => issueLink(hints));
    return { ok: true, payload };
  } catch (e) {
    return toResult(e, "NO_ACTIVE_WINDOW");
  }
}

// Guide payload for the tracking page (no token minted, no bump). Never
// throws: backend outages fall back to no provider steps (static guide).
export async function getSetupAction(
  provider?: string,
): Promise<SetupPayload | null> {
  try {
    return await withSessionRetry(() => getSetup(provider));
  } catch {
    return null;
  }
}

// D7 poll step: liveness + phone heartbeat, baseline on the server clock.
// Null on auth loss (caller redirects to login); never throws for backend
// outages.
export async function pollStatusAction(): Promise<
  (ConnectionStatus & { at: string }) | null
> {
  try {
    const s = await withSessionRetry(() => connectionStatus());
    return { ...s, at: new Date().toISOString() };
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) return null;
    return {
      state: "not_connected",
      stopped: false,
      connected: false,
      lastAcceptedAt: null,
      lastAttemptAt: null,
      lastAttemptAccuracy: null,
      trackingTokenVersion: 0,
      lastLinkIssuedAt: null,
      firstContactAt: null,
      firstContactAccuracy: null,
      contactCeiling: 80,
      at: new Date().toISOString(),
    };
  }
}

// ── Session keeper ping (PWA idle-proofing) ────────────────────────
// Silent, cheap, and cookie-safe: the request passes through the edge proxy,
// so an expiring access token is rotated BEFORE it dies while the installed
// app sits open/asleep. "expired" only when the refresh family itself is
// rejected — the caller then routes to login. Never throws for outages.
export async function pingSessionAction(): Promise<"ok" | "expired" | "unreachable"> {
  try {
    // Goes through withSessionRetry: a 401 here (access rejected by the
    // backend even though its exp looked fresh, e.g. clock skew) rotates once
    // and retries. Only a 401 that survives the rotation means logged out.
    await withSessionRetry(() => authFetchJson<SessionUser>("/auth/me"));
    return "ok";
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) return "expired";
    return "unreachable";
  }
}

// ── Last-known tracking state (phone-light home row) ────────────
// The poller writes its verdict to an httpOnly cookie; the home RSC
// reads it — no extra request per home visit (decision 4).
export interface TrackStateCookie {
  live: boolean;
  at: string;
}

const TRACK_COOKIE = "waha_driver_track";

export async function setTrackState(live: boolean): Promise<void> {
  const { cookies } = await import("next/headers");
  (await cookies()).set(
    TRACK_COOKIE,
    JSON.stringify({ live, at: new Date().toISOString() } satisfies TrackStateCookie),
    { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 30 },
  );
}

export async function clearTrackState(): Promise<void> {
  const { cookies } = await import("next/headers");
  (await cookies()).delete(TRACK_COOKIE);
}

export async function getTrackState(): Promise<TrackStateCookie | null> {
  const { cookies } = await import("next/headers");
  const raw = (await cookies()).get(TRACK_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TrackStateCookie;
    if (typeof parsed.live !== "boolean" || typeof parsed.at !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}
