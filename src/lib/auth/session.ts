import { authFetchJson } from "@/lib/api/api-client";
import { ApiError } from "@/lib/api/errors";

export interface SessionUser {
  id: string;
  firstName: string | null;
  lastName: string | null;
  isStaff: boolean;
}

// Null when no session (401 even after refresh). Throws ApiError otherwise.
export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    return await authFetchJson<SessionUser>("/auth/me");
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 401) return null;
    throw e;
  }
}
