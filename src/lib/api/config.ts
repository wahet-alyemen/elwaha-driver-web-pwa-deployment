// Server-only backend base URL. Never import from client components —
// tokens and the backend address stay on the server (phone-light rule).
export const API_BASE_URL =
  process.env.API_URL || "http://localhost:3001/api";
