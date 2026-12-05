// LUNULA — единая ошибка API с HTTP-статусом и машинным кодом.
export class ApiError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function badRequest(message) {
  return new ApiError("VALIDATION", message, 400);
}

export function unauthorized(message = "Откройте приложение внутри Telegram.") {
  return new ApiError("UNAUTHORIZED", message, 401);
}

export function notFound(message = "Не найдено.") {
  return new ApiError("NOT_FOUND", message, 404);
}

export function conflict(message = "Это время уже занято.") {
  return new ApiError("CONFLICT", message, 409);
}
