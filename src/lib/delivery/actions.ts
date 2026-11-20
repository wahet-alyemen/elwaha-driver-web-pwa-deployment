"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api/errors";
import type { ActionResult } from "@/lib/auth/actions";
import { deliverTicket, failTicket, pickupTicket, stopSharing } from "./service";
import { connectionStatus, issueLink } from "./service";
import type { ConnectionStatus } from "./service";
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
    await pickupTicket(assignmentId);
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
    await deliverTicket(assignmentId, proofFrom(formData));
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
    await failTicket(
      assignmentId,
      failureReason,
      failureNote ? failureNote : undefined,
      proofFrom(formData),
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
    await stopSharing();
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
  configUrl?: string;
}

// D6: issues a fresh OwnTracks config link (bumps trackingTokenVersion).
// 409 NO_ACTIVE_WINDOW surfaces as { ok:false } — callers hide the
// button when no Started ticket exists, so this is a race guard only.
export async function connectAction(): Promise<ConnectResult> {
  try {
    const link = await issueLink();
    return { ok: true, configUrl: link.configUrl };
  } catch (e) {
    return toResult(e, "NO_ACTIVE_WINDOW");
  }
}

// D7 poll step: liveness since the given ISO instant. Null on auth loss
// (caller redirects to login); never throws for backend outages.
export async function pollStatusAction(
  sinceIso: string,
): Promise<(ConnectionStatus & { at: string }) | null> {
  try {
    const s = await connectionStatus(sinceIso);
    return { ...s, at: new Date().toISOString() };
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) return null;
    return { connected: false, lastAcceptedAt: null, at: new Date().toISOString() };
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
