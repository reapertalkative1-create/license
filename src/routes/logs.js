/**
 * src/routes/logs.js
 * GET /api/logs
 */

import { withAuth } from '../middleware/auth.js';
import { ok } from '../utils/response.js';
import { listLogs, countLogs } from '../database/queries.js';
import { parsePagination } from '../utils/validation.js';

export const getLogs = withAuth(async (request, env) => {
  const url       = new URL(request.url);
  const { page, limit, offset } = parsePagination(url);
  const licenseId = url.searchParams.get('license_id')
    ? parseInt(url.searchParams.get('license_id'), 10) : null;

  const [rows, total] = await Promise.all([
    listLogs(env.DB, { licenseId, limit, offset }),
    countLogs(env.DB, licenseId),
  ]);

  return ok({ logs: rows, total, page, limit, pages: Math.ceil(total / limit) });
});
