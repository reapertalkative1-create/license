/**
 * src/routes/dashboard.js
 * GET /api/dashboard
 */

import { withAuth } from '../middleware/auth.js';
import { ok } from '../utils/response.js';
import { getDashboardStats } from '../database/queries.js';

export const getDashboard = withAuth(async (_request, env) => {
  const stats = await getDashboardStats(env.DB);
  return ok(stats);
});
