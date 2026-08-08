/**
 * src/database/queries.js
 * Các helper query D1 dùng chung
 */

// ── Licenses ─────────────────────────────────────────────────────────────

export async function getLicenseById(db, id) {
  return db.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first();
}

export async function getLicenseByKey(db, key) {
  return db.prepare('SELECT * FROM licenses WHERE license_key = ?').bind(key).first();
}

export async function countLicenses(db, filters = {}) {
  let sql    = 'SELECT COUNT(*) as total FROM licenses WHERE 1=1';
  const args = [];
  if (filters.status) { sql += ' AND status = ?'; args.push(filters.status); }
  if (filters.plan)   { sql += ' AND plan = ?';   args.push(filters.plan); }
  if (filters.search) {
    sql += ' AND (license_key LIKE ? OR customer_name LIKE ? OR email LIKE ?)';
    const s = `%${filters.search}%`;
    args.push(s, s, s);
  }
  const row = await db.prepare(sql).bind(...args).first();
  return row?.total ?? 0;
}

export async function listLicenses(db, { filters = {}, sort = 'created_at',
  order = 'DESC', limit = 20, offset = 0 }) {
  let sql    = `SELECT l.*,
    (SELECT COUNT(*) FROM devices WHERE license_id = l.id) AS device_count
    FROM licenses l WHERE 1=1`;
  const args = [];
  if (filters.status) { sql += ' AND l.status = ?'; args.push(filters.status); }
  if (filters.plan)   { sql += ' AND l.plan = ?';   args.push(filters.plan); }
  if (filters.search) {
    sql += ' AND (l.license_key LIKE ? OR l.customer_name LIKE ? OR l.email LIKE ?)';
    const s = `%${filters.search}%`;
    args.push(s, s, s);
  }
  sql += ` ORDER BY l.${sort} ${order} LIMIT ? OFFSET ?`;
  args.push(limit, offset);
  const res = await db.prepare(sql).bind(...args).all();
  return res.results ?? [];
}

// ── Devices ──────────────────────────────────────────────────────────────

export async function getDevicesByLicenseId(db, licenseId) {
  const res = await db.prepare(
    'SELECT * FROM devices WHERE license_id = ? ORDER BY last_seen DESC'
  ).bind(licenseId).all();
  return res.results ?? [];
}

export async function countDevicesByLicenseId(db, licenseId) {
  const row = await db.prepare(
    'SELECT COUNT(*) AS total FROM devices WHERE license_id = ?'
  ).bind(licenseId).first();
  return row?.total ?? 0;
}

export async function upsertDevice(db, licenseId, machineId, info = {}) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db.prepare(`
    INSERT INTO devices (license_id, machine_id, hostname, os_info, app_version,
      ip_address, country, first_seen, last_seen)
    VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(license_id, machine_id) DO UPDATE SET
      last_seen   = excluded.last_seen,
      ip_address  = excluded.ip_address,
      country     = excluded.country,
      hostname    = COALESCE(NULLIF(excluded.hostname,''), hostname),
      app_version = COALESCE(NULLIF(excluded.app_version,''), app_version)
  `).bind(licenseId, machineId,
    info.hostname    ?? '',
    info.os_info     ?? '',
    info.app_version ?? '',
    info.ip          ?? '',
    info.country     ?? '',
    now, now
  ).run();
}

export async function removeDevice(db, deviceId) {
  await db.prepare('DELETE FROM devices WHERE id = ?').bind(deviceId).run();
}

// ── Activation Logs ───────────────────────────────────────────────────────

export async function insertLog(db, entry) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db.prepare(`
    INSERT INTO activation_logs
      (license_id, license_key, machine_id, action, result,
       ip_address, country, app_version, message, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `).bind(
    entry.licenseId   ?? null,
    entry.licenseKey  ?? '',
    entry.machineId   ?? '',
    entry.action      ?? 'verify',
    entry.result      ?? 'success',
    entry.ip          ?? '',
    entry.country     ?? '',
    entry.appVersion  ?? '',
    entry.message     ?? '',
    now
  ).run();
}

export async function listLogs(db, { licenseId = null, limit = 50, offset = 0 }) {
  let sql    = `SELECT al.*, l.customer_name, l.email
    FROM activation_logs al
    LEFT JOIN licenses l ON al.license_id = l.id
    WHERE 1=1`;
  const args = [];
  if (licenseId) { sql += ' AND al.license_id = ?'; args.push(licenseId); }
  sql += ' ORDER BY al.created_at DESC LIMIT ? OFFSET ?';
  args.push(limit, offset);
  const res = await db.prepare(sql).bind(...args).all();
  return res.results ?? [];
}

export async function countLogs(db, licenseId = null) {
  let sql    = 'SELECT COUNT(*) AS total FROM activation_logs WHERE 1=1';
  const args = [];
  if (licenseId) { sql += ' AND license_id = ?'; args.push(licenseId); }
  const row = await db.prepare(sql).bind(...args).first();
  return row?.total ?? 0;
}

// ── Dashboard Stats ───────────────────────────────────────────────────────

export async function getDashboardStats(db) {
  const today = new Date().toISOString().slice(0, 10);

  const [total, active, expired, disabled, deviceCount,
    last7Days, activations7Days, recentLogs] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM licenses').first(),
    db.prepare(`SELECT COUNT(*) AS n FROM licenses
      WHERE status='active' AND (expires_at IS NULL OR expires_at >= ?)`).bind(today).first(),
    db.prepare(`SELECT COUNT(*) AS n FROM licenses
      WHERE status='active' AND expires_at < ?`).bind(today).first(),
    db.prepare("SELECT COUNT(*) AS n FROM licenses WHERE status='disabled'").first(),
    db.prepare('SELECT COUNT(*) AS n FROM devices').first(),

    // Licenses created per day in last 7 days
    db.prepare(`
      SELECT date(created_at) AS day, COUNT(*) AS count
      FROM licenses
      WHERE created_at >= date('now', '-6 days')
      GROUP BY day ORDER BY day ASC
    `).all(),

    // Successful activations per day in last 7 days
    db.prepare(`
      SELECT date(created_at) AS day, COUNT(*) AS count
      FROM activation_logs
      WHERE result = 'success'
        AND created_at >= date('now', '-6 days')
      GROUP BY day ORDER BY day ASC
    `).all(),

    // Last 10 activation logs
    db.prepare(`
      SELECT al.created_at, al.action, al.result, al.ip_address, al.country,
             al.machine_id, al.license_key, l.customer_name
      FROM activation_logs al
      LEFT JOIN licenses l ON al.license_id = l.id
      ORDER BY al.created_at DESC LIMIT 10
    `).all(),
  ]);

  return {
    total:             total?.n  ?? 0,
    active:            active?.n ?? 0,
    expired:           expired?.n ?? 0,
    disabled:          disabled?.n ?? 0,
    device_count:      deviceCount?.n ?? 0,
    last7Days:         last7Days.results         ?? [],
    activations7Days:  activations7Days.results  ?? [],
    recentLogs:        recentLogs.results        ?? [],
  };
}
