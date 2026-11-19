"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api/errors";
import type { ActionResult } from "@/lib/auth/actions";
import { deliverTicket, failTicket, pickupTicket, stopSharing } from "./service";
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
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return toResult(e, "UNKNOWN");
  }
}
