import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { legacyPermissions } from "../utils/permissions.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, "..", "data", "db.json");
function nextReporterId(db) {
  const lastId = db.users.reduce((max, user) => {
    const match = user.role === "reporter" ? /^IVR-(\d+)$/.exec(user.reporterId || "") : null;
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `IVR-${String(lastId + 1).padStart(4, "0")}`;
}


function migrateUserClassification(db) {
  let changed = false;
  for (const user of db.users || []) {
    const accountType = user.role === "full-admin" || user.role === "read-only-admin" ||
      (user.role === "reporter" && user.accountType !== "public-contributor" && user.accountType !== "public-user")
      ? "internal-team" : "public-user";
    if (user.accountType !== accountType) {
      if (user.accountType && !user.legacyAccountType) user.legacyAccountType = user.accountType;
      user.accountType = accountType; changed = true;
    }
    if (accountType === "internal-team" && !user.designation) {
      user.designation = user.role === "full-admin" ? "Super Admin" : user.role === "read-only-admin" ? "Administrator" : "Reporter";
      changed = true;
    }
    if (accountType === "internal-team" && !Array.isArray(user.permissions)) {
      user.permissions = legacyPermissions(user);
      changed = true;
    }
    if (accountType === "internal-team" && !user.joinedAt) { user.joinedAt = user.createdAt || new Date().toISOString(); changed = true; }
  }
  if (!Array.isArray(db.jobApplications)) { db.jobApplications = []; changed = true; }
  if (!Array.isArray(db.brandingRequests)) { db.brandingRequests = []; changed = true; }
  if (!Array.isArray(db.mediaAssets)) { db.mediaAssets = []; changed = true; }
  if (changed) writeDb(db);
}


function readDb() {
  const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  let changed = false;
  for (const user of db.users) {
    if (user.role === "reporter" && ["public-contributor","public-user"].includes(user.accountType) && user.reporterId) {
      delete user.reporterId;
      changed = true;
    } else if (user.role === "reporter" && !["public-contributor","public-user"].includes(user.accountType) && !user.reporterId) {
      user.reporterId = nextReporterId(db);
      changed = true;
    }
  }
  if (changed) writeDb(db);
  migrateUserClassification(db);
  return db;
}

function writeDb(db) { fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); }

export { readDb, writeDb };
