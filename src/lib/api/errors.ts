// Structured backend error. Covers transport failures (no status) and
// JSON error bodies { message, code, details } — same shape as the
// customer BFF classifier.
export class ApiError extends Error {
  statusCode: number;
  code?: string;
  details?: unknown;

  constructor(statusCode: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    return new ApiError(res.status, body.message || `HTTP ${res.status}`, body.code, body.details);
  } catch {
    return new ApiError(res.status, `HTTP ${res.status}`);
  }
}
