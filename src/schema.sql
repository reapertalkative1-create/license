-- ═══════════════════════════════════════════════════════════════
-- License Dashboard — D1 Schema Migration
-- Run: wrangler d1 execute license_db --file=schema.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Admins ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admins (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    username     TEXT    NOT NULL UNIQUE,
    password_hash TEXT   NOT NULL,  -- PBKDF2-SHA256 hex
    created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ── Licenses ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS licenses (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    license_key     TEXT    NOT NULL UNIQUE,
    customer_name   TEXT    NOT NULL DEFAULT '',
    email           TEXT    NOT NULL DEFAULT '',
    plan            TEXT    NOT NULL DEFAULT '30days',
      -- trial | 30days | 90days | 180days | 365days | lifetime
    device_limit    INTEGER NOT NULL DEFAULT 1,
    status          TEXT    NOT NULL DEFAULT 'active',
      -- active | disabled | expired
    created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
    expires_at      TEXT,   -- NULL = lifetime
    note            TEXT    DEFAULT '',
    created_by      TEXT    NOT NULL DEFAULT 'admin'
);

CREATE INDEX IF NOT EXISTS idx_licenses_key    ON licenses(license_key);
CREATE INDEX IF NOT EXISTS idx_licenses_email  ON licenses(email);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);

-- ── Devices ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS devices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    license_id      INTEGER NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
    machine_id      TEXT    NOT NULL,
    hostname        TEXT    DEFAULT '',
    os_info         TEXT    DEFAULT '',
    app_version     TEXT    DEFAULT '',
    first_seen      TEXT    NOT NULL DEFAULT (datetime('now')),
    last_seen       TEXT    NOT NULL DEFAULT (datetime('now')),
    ip_address      TEXT    DEFAULT '',
    country         TEXT    DEFAULT '',
    UNIQUE(license_id, machine_id)
);

CREATE INDEX IF NOT EXISTS idx_devices_license    ON devices(license_id);
CREATE INDEX IF NOT EXISTS idx_devices_machine_id ON devices(machine_id);

-- ── Activation Logs ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS activation_logs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    license_id   INTEGER REFERENCES licenses(id) ON DELETE SET NULL,
    license_key  TEXT    NOT NULL,
    machine_id   TEXT    NOT NULL DEFAULT '',
    action       TEXT    NOT NULL DEFAULT 'verify',
      -- verify | activate | deactivate | renew
    result       TEXT    NOT NULL DEFAULT 'success',
      -- success | failed | expired | disabled | device_limit
    ip_address   TEXT    DEFAULT '',
    country      TEXT    DEFAULT '',
    app_version  TEXT    DEFAULT '',
    message      TEXT    DEFAULT '',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_logs_license_id ON activation_logs(license_id);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON activation_logs(created_at);

-- ── Settings ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
);

-- Rate limit tracking (login attempts)
CREATE TABLE IF NOT EXISTS rate_limits (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ip         TEXT    NOT NULL,
    action     TEXT    NOT NULL DEFAULT 'login',
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rate_ip ON rate_limits(ip, action, created_at);

-- ── Default settings ──────────────────────────────────────────
INSERT OR IGNORE INTO settings (key, value) VALUES
    ('app_name',          'License Dashboard'),
    ('max_login_attempts','5'),
    ('login_window_mins', '15'),
    ('jwt_expiry_hours',  '24');
