import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'ewaste-hcm.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS sites (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    type TEXT NOT NULL,
    capacityTonsPerMonth INTEGER NOT NULL DEFAULT 150,
    currentUtilizationPct INTEGER NOT NULL DEFAULT 0,
    safetyStatus TEXT NOT NULL DEFAULT 'Compliant',
    manager TEXT NOT NULL DEFAULT 'TBD'
  );

  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    employeeCode TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL,
    department TEXT NOT NULL,
    siteId TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    shift TEXT NOT NULL DEFAULT 'Morning',
    joinDate TEXT NOT NULL,
    baseSalary REAL NOT NULL DEFAULT 0,
    hazardPayAllowance REAL NOT NULL DEFAULT 0,
    leaveBalanceDays INTEGER NOT NULL DEFAULT 12,
    FOREIGN KEY (siteId) REFERENCES sites(id) ON UPDATE CASCADE ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    siteId TEXT NOT NULL,
    date TEXT NOT NULL,
    shift TEXT NOT NULL,
    clockIn TEXT,
    clockOut TEXT,
    status TEXT NOT NULL,
    overtimeHours REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (employeeId) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (siteId) REFERENCES sites(id) ON UPDATE CASCADE ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS leaves (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    type TEXT NOT NULL,
    startDate TEXT NOT NULL,
    endDate TEXT NOT NULL,
    days INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    appliedAt TEXT NOT NULL,
    FOREIGN KEY (employeeId) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS certifications (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    name TEXT NOT NULL,
    issuer TEXT NOT NULL,
    certificateNumber TEXT NOT NULL,
    issuedDate TEXT NOT NULL,
    expiryDate TEXT NOT NULL,
    status TEXT NOT NULL,
    FOREIGN KEY (employeeId) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS integration_configs (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'monitor',
    configJson TEXT NOT NULL DEFAULT '{}',
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_events (
    id TEXT PRIMARY KEY,
    requestId TEXT,
    provider TEXT NOT NULL,
    action TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    ruleId TEXT,
    reason TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    clientIp TEXT,
    country TEXT,
    rayId TEXT,
    timestamp TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    fileName TEXT NOT NULL,
    mimeType TEXT NOT NULL DEFAULT 'application/octet-stream',
    sizeBytes INTEGER NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'Compliance',
    provider TEXT NOT NULL DEFAULT 'local',
    bucket TEXT,
    objectKey TEXT NOT NULL,
    etag TEXT,
    url TEXT,
    employeeId TEXT,
    siteId TEXT,
    uploadedBy TEXT NOT NULL DEFAULT 'System',
    uploadedAt TEXT NOT NULL,
    storageStatus TEXT NOT NULL DEFAULT 'Stored',
    metadataJson TEXT NOT NULL DEFAULT '{}',
    FOREIGN KEY (employeeId) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE SET NULL,
    FOREIGN KEY (siteId) REFERENCES sites(id) ON UPDATE CASCADE ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS agent_activity (
    id TEXT PRIMARY KEY,
    agentType TEXT NOT NULL,
    action TEXT NOT NULL,
    toolName TEXT,
    summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Success',
    latencyMs INTEGER NOT NULL DEFAULT 0,
    requestId TEXT,
    timestamp TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_security_events_ts ON security_events(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_provider ON documents(provider);
  CREATE INDEX IF NOT EXISTS idx_agent_activity_ts ON agent_activity(timestamp DESC);
`);

export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export function computeCertStatus(expiryDate) {
  const now = new Date();
  const exp = new Date(expiryDate);
  if (Number.isNaN(exp.getTime())) return 'Valid';
  const diffDays = (exp - now) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'Expired';
  if (diffDays <= 45) return 'Expiring Soon';
  return 'Valid';
}
