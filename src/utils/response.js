/**
 * src/utils/response.js
 * Tiện ích tạo Response chuẩn hóa
 */

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function ok(data = null, message = 'Success') {
  return json({ ok: true, message, data });
}

export function created(data = null, message = 'Created') {
  return json({ ok: true, message, data }, 201);
}

export function badRequest(message = 'Bad request', errors = null) {
  return json({ ok: false, message, errors }, 400);
}

export function unauthorized(message = 'Unauthorized') {
  return json({ ok: false, message }, 401);
}

export function forbidden(message = 'Forbidden') {
  return json({ ok: false, message }, 403);
}

export function notFound(message = 'Not found') {
  return json({ ok: false, message }, 404);
}

export function conflict(message = 'Conflict') {
  return json({ ok: false, message }, 409);
}

export function tooMany(message = 'Too many requests') {
  return json({ ok: false, message }, 429);
}

export function serverError(message = 'Internal server error') {
  return json({ ok: false, message }, 500);
}

/** Redirect với cookie set */
export function redirectTo(location, headers = {}) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, ...headers },
  });
}
