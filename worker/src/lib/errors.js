// LUNULA — единый конверт ошибок API.

const STATUS = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
};

export class ApiError extends Error {
  /**
   * @param {keyof typeof STATUS} code
   * @param {string} message
   * @param {number} [status]
   * @param {Record<string,string>} [headers]
   */
  constructor(code, message, status, headers) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status ?? STATUS[code] ?? 500;
    this.headers = headers ?? null;
  }
}

/** @param {unknown} error */
export function toApiError(error) {
  if (error instanceof ApiError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/UNIQUE|constraint failed/i.test(message)) {
    return new ApiError("CONFLICT", "Это время уже занято. Выберите другой слот.");
  }
  return new ApiError("INTERNAL", "Внутренняя ошибка. Попробуйте ещё раз.");
}

/** @param {ApiError} error */
export function errorPayload(error) {
  return { error: { code: error.code, message: error.message } };
}
