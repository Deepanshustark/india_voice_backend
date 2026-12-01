import { Router } from "express";

export default function createAuthUserRouter(deps) {
  const router = Router();
  const { readDb, writeDb, sessions, crypto, auth, allow, requireAnyPermission, hasPermission, cleanUser, hashPassword, verifyPassword, makeId, nextReporterId, ALL_PERMISSIONS, DESIGNATIONS } = deps;

router.post("/api/auth/signup", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return res.status(400).json({ message: "Enter your name, a valid email, and a password of at least 8 characters" });
  }
  const db = readDb();
  if (db.users.some((user) => user.email.toLowerCase() === email)) {
    return res.status(409).json({ message: "An account with this email already exists. Please login." });
  }
  const user = { id: makeId("u"), name, email, passwordHash: hashPassword(password), role: "reporter", accessLevel: "submit-only", accountType: "public-contributor", status: "active", blocked: false, createdAt: new Date().toISOString() };
  db.users.push(user);
  writeDb(db);
  res.status(201).json({ message: "Account created. You can now login and submit news for review." });
});

router.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;
  const db = readDb();
  const user = db.users.find((item) => item.email.toLowerCase() === String(email || "").toLowerCase() && verifyPassword(password, item.passwordHash));
  if (!user) return res.status(401).json({ message: "Invalid email or password" });
  if (user.blocked) return res.status(403).json({ message: user.blockMessage || "Your account has been blocked by the administrator." });
  if (user.status === "inactive") return res.status(403).json({ message: "Your account is inactive. Please contact the administrator." });
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, cleanUser(user));
  res.json({ token, user: cleanUser(user) });
});

router.post("/api/auth/logout", auth, (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  sessions.delete(token);
  res.json({ message: "Logged out" });
});
router.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

router.get("/api/users", auth, requireAnyPermission("users.view_team","users.view_public"), (req, res) => {
  const db = readDb();
  const users = db.users.filter(u =>
    (u.accountType === "internal-team" && hasPermission(req.user,"users.view_team")) ||
    (u.accountType !== "internal-team" && hasPermission(req.user,"users.view_public"))
  );
  res.json({ users: users.map(u => {
    const latestJob = (db.jobApplications || []).filter(item => item.userId === u.id).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)))[0];
    const { resume, profilePhoto, ...jobSummary } = latestJob || {};
    return { status: "active", blocked: false, ...cleanUser(u), ...(latestJob ? { jobApplication: jobSummary } : {}) };
  }) });
});

router.post("/api/users", auth, allow("full-admin"), (req, res) => {
  const { name, email, password, role } = req.body;
  const mobile = String(req.body.mobile || "").trim();
  const state = String(req.body.state || "").trim();
  const district = String(req.body.district || "").trim();
  const stateCode = String(req.body.stateCode || "").trim();
  const districtCode = String(req.body.districtCode || "").trim();
  const vidhanSabha = String(req.body.vidhanSabha || "").trim();
  const parishad = String(req.body.parishad || "").trim();
  if (!name || !email || !password || !["full-admin", "read-only-admin", "reporter"].includes(role)) {
    return res.status(400).json({ message: "Name, email, password and valid role are required" });
  }
  const db = readDb();
  if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ message: "Email already exists" });
  if (role === "reporter" && (!mobile || !state || !district || !vidhanSabha || !parishad)) return res.status(400).json({ message: "Reporter mobile, State, District, Vidhan Sabha and Parishad are required" });
  const accessLevel = String(req.body.accessLevel || "submit-only");
  if (role === "reporter" && !["full-access", "view-only", "submit-only"].includes(accessLevel)) return res.status(400).json({ message: "Choose a valid reporter access level" });
  const user = { id: makeId("u"), ...(role === "reporter" ? { reporterId: nextReporterId(db), accessLevel } : {}), name, email, passwordHash: hashPassword(password), role, status: "active", blocked: false, ...(role === "reporter" ? { accountType: "admin-reporter", mobile, state, district, stateCode, districtCode, vidhanSabha, parishad, createdAt: new Date().toISOString() } : {}) };
  db.users.push(user);
  writeDb(db);
  res.status(201).json({ user: cleanUser(user) });
});

router.patch("/api/users/:id", auth, (req,res,next)=> {
  const needsEdit = req.body?.status !== undefined || (req.body?.blockMessage !== undefined && req.body?.blocked === undefined);
  const needsBlock = req.body?.blocked !== undefined;
  if ((needsEdit && !hasPermission(req.user,"users.edit")) || (needsBlock && !hasPermission(req.user,"users.block_public")) || (!needsEdit && !needsBlock)) return res.status(403).json({message:"You do not have permission to update this account"});
  next();
}, (req, res) => {
  const db = readDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ message: "Account not found" });
  if (target.role === "full-admin") return res.status(403).json({ message: "Super Admin accounts cannot be modified through this endpoint" });
  if (target.id === req.user.id && (req.body?.status === "inactive" || req.body?.blocked === true)) return res.status(400).json({message:"You cannot deactivate or block your own account"});
  if (req.body?.blocked !== undefined && target.accountType === "internal-team") return res.status(400).json({message:"Use account activation controls for India Voice Team members"});
  const { status, blocked, blockMessage } = req.body || {};
  if (status !== undefined && !["active", "inactive"].includes(status)) return res.status(400).json({ message: "Invalid account status" });
  if (target.role === "full-admin" && status === "inactive") return res.status(400).json({ message: "Super Admin accounts cannot be deactivated" });
  if (status !== undefined) target.status = status;
  if (blocked !== undefined) target.blocked = Boolean(blocked);
  if (blockMessage !== undefined) target.blockMessage = String(blockMessage).trim();
  writeDb(db);
  // Immediately invalidate active sessions when an account is disabled or blocked.
  if (target.status === "inactive" || target.blocked) {
    for (const [token, sessionUser] of sessions.entries()) if (sessionUser.id === target.id) sessions.delete(token);
  }
  res.json({ user: cleanUser(target) });
});


router.patch("/api/users/:id/permissions", auth, (req,res,next) => {
  const target=readDb().users.find(u=>u.id===req.params.id);
  if(!target) return res.status(404).json({message:"Account not found"});
  const permission=["full-admin","read-only-admin"].includes(target.role)?"admins.manage":"users.manage_permissions";
  if(!hasPermission(req.user,permission)) return res.status(403).json({message:`Missing permission: ${permission}`});
  next();
}, (req,res) => {
  const db = readDb(); const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({message:"Account not found"});
  if (target.role === "full-admin" || target.id === req.user.id) return res.status(403).json({message:"You cannot change this account's permissions"});
  if (req.user.role !== "full-admin" && (target.permissions || []).some(p => !hasPermission(req.user,p))) return res.status(403).json({message:"You cannot manage permissions outside your own authorization"});
  if (target.accountType !== "internal-team") return res.status(400).json({message:"Only India Voice Team members can receive dashboard permissions"});
  const permissions = req.body.permissions;
  if (!Array.isArray(permissions) || permissions.some(p => !ALL_PERMISSIONS.includes(p))) return res.status(400).json({message:"Invalid permission list"});
  if (req.user.role !== "full-admin" && permissions.some(p => !hasPermission(req.user,p))) return res.status(403).json({message:"You cannot grant permissions you do not have"});
  if(req.body.designation !== undefined) {
    const designation=String(req.body.designation||"").trim(), custom=String(req.body.customDesignation||"").trim();
    if(target.role==="read-only-admin" && designation!=="Administrator") return res.status(400).json({message:"Administrator designation cannot be changed"});
    if(!DESIGNATIONS.includes(designation) || designation==="Super Admin") return res.status(400).json({message:"Select a valid designation"});
    if(designation==="Other" && !custom) return res.status(400).json({message:"Enter a custom designation"});
    target.designation=designation==="Other"?custom:designation;
  }
  target.permissions = [...new Set(permissions)]; target.updatedAt = new Date().toISOString();
  writeDb(db);
  for (const [token, sessionUser] of sessions.entries()) if (sessionUser.id === target.id) sessions.set(token, cleanUser(target));
  res.json({user:cleanUser(target)});
});
router.patch("/api/users/:id/designation", auth, (req,res,next) => {
  const target=readDb().users.find(u=>u.id===req.params.id);
  if(!target) return res.status(404).json({message:"Account not found"});
  const permission=["full-admin","read-only-admin"].includes(target.role)?"admins.manage":"users.edit";
  if(!hasPermission(req.user,permission)) return res.status(403).json({message:`Missing permission: ${permission}`});
  next();
}, (req,res) => {
  const db=readDb(); const target=db.users.find(u=>u.id===req.params.id);
  if(!target) return res.status(404).json({message:"Account not found"});
  if(target.role==="full-admin" || target.role==="read-only-admin" || target.id===req.user.id) return res.status(403).json({message:"This designation cannot be changed"});
  if(target.accountType!=="internal-team") return res.status(400).json({message:"User is not an India Voice Team member"});
  const designation=String(req.body.designation||"").trim();
  if(!DESIGNATIONS.includes(designation) || designation==="Super Admin") return res.status(400).json({message:"Select a valid designation"});
  if(designation==="Other" && !String(req.body.customDesignation||"").trim()) return res.status(400).json({message:"Enter the custom designation"});
  target.designation=designation==="Other"?String(req.body.customDesignation).trim():designation;
  target.updatedAt=new Date().toISOString(); writeDb(db); res.json({user:cleanUser(target)});
});

  return router;
}
