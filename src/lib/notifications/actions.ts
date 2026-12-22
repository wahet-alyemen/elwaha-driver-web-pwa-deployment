"use server";

import { ApiError } from "@/lib/api/errors";
import { authFetchJson } from "@/lib/api/api-client";
import { withSessionRetry } from "@/lib/auth/refresh";
import { getLocale } from "@/lib/auth/actions";
import { listMine } from "@/lib/delivery/service";
import type { ActionResult } from "@/lib/auth/actions";

// ── Inbox + pulse shapes (backend GET /api/notifications) ────────────

export interface InboxItem {
  id: string;
  kind: string;
  urgency: string;
  distribution: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  objectType: string | null;
  objectId: string | null;
  branchId: string | null;
  readAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface NotificationPulse {
  unread: number;
  /**
   * Open tickets the driver can act on right now: assigned but not picked
   * up AND the kitchen marked the order ready (pickup = proof-of-read =
   * ack). Assigned-but-still-preparing tickets are excluded — there is
   * nothing to do until the ready push arrives.
   */
  unackedIds: string[];
}

// Foreground pulse: unread badge count + unacknowledged URGENT ticket ids in
// one round trip. Null on auth loss (caller keeps old state; SessionKeeper
// owns the login redirect). Never throws for backend outages.
export async function getNotificationPulseAction(): Promise<NotificationPulse | null> {
  try {
    const [count, feed] = await Promise.all([
      withSessionRetry(() => authFetchJson<{ count: number }>("/notifications/unread-count")),
      withSessionRetry(() => listMine()),
    ]);
    return {
      unread: count.count,
      unackedIds: feed.open
        .filter((t) => !t.startedAt && t.order?.status === "READY_FOR_PICKUP")
        .map((t) => t.id),
    };
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) return null;
    return { unread: 0, unackedIds: [] };
  }
}

export async function getInboxAction(): Promise<InboxItem[]> {
  const rows = await withSessionRetry(() =>
    authFetchJson<{ items: InboxItem[] }>("/notifications?limit=30"),
  );
  return rows.items;
}

export async function markNotificationReadAction(id: string): Promise<void> {
  try {
    await withSessionRetry(() =>
      authFetchJson(`/notifications/${id}/read`, { method: "PATCH" }),
    );
  } catch {
    // Read state is best-effort; the row stays until the next successful tap.
  }
}

export async function markAllNotificationsReadAction(): Promise<void> {
  try {
    await withSessionRetry(() =>
      authFetchJson("/notifications/read-all", { method: "PATCH" }),
    );
  } catch {
    // Same best-effort contract as single-read.
  }
}

// ── Push subscription (driver opts in per device) ────────────────────

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function getVapidKeyAction(): Promise<ActionResult & { publicKey?: string }> {
  try {
    const res = await withSessionRetry(() =>
      authFetchJson<{ publicKey: string }>("/notifications/push/vapid-key"),
    );
    return { ok: true, publicKey: res.publicKey };
  } catch (e) {
    if (e instanceof ApiError) {
      return { ok: false, message: e.message, code: e.code ?? "UNKNOWN" };
    }
    return { ok: false, code: "UNKNOWN" };
  }
}

// Locale comes from the PWA cookie server-side, so push text matches the
// driver's language without trusting a client-supplied value.
export async function subscribePushAction(
  input: PushSubscriptionInput,
): Promise<ActionResult> {
  try {
    const locale = await getLocale();
    await withSessionRetry(() =>
      authFetchJson("/notifications/push/subscriptions", {
        method: "POST",
        body: JSON.stringify({ ...input, locale }),
      }),
    );
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) {
      return { ok: false, message: e.message, code: e.code ?? "UNKNOWN" };
    }
    return { ok: false, code: "UNKNOWN" };
  }
}
