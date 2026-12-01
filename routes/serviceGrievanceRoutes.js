import express from "express";
import createPostsMediaRouter from "./postsMediaRoutes.js";
import { uploadImageBuffer } from "../config/cloudinary.js";

/**
 * Routes for public-user administration, grievances, feedback and service applications.
 * Existing API paths and response formats are preserved.
 */
export default function createServiceGrievanceRouter({
  readDb, writeDb, sessions, auth, allow, requirePermission, requireAnyPermission,
  hasPermission, cleanUser, makeId, areaNameMatches, canViewGrievance,
  upload, serviceUpload, videoUpload, BACKEND_URL, path, isMine, slugify, fs, uploadDir, cleanImageList,
}) {
  const router = express.Router();
router.patch("/api/grievances/:id/assign", auth, requirePermission("grievances.assign_reporters"), (req,res) => {
  const db=readDb(), grievance=(db.grievances||[]).find(x=>x.id===req.params.id);
  if(!grievance) return res.status(404).json({message:"Grievance not found"});
  const reporter=db.users.find(u=>u.id===req.body.reporterId&&u.accountType==="internal-team"&&u.role==="reporter"&&u.status!=="inactive"&&!u.blocked);
  if(!reporter) return res.status(400).json({message:"Select an active India Voice reporter"});
  if(!areaNameMatches(reporter.state,grievance.state)||!areaNameMatches(reporter.district,grievance.district)||!areaNameMatches(reporter.vidhanSabha,grievance.vidhanSabha)||!areaNameMatches(reporter.parishad,grievance.parishad)) return res.status(400).json({message:"The reporter is not registered for this grievance area"});
  grievance.assignedReporterId=reporter.id; grievance.assignedReporterName=reporter.name; grievance.assignedReporterEmail=reporter.email; grievance.assignedBy=req.user.id; grievance.assignedAt=new Date().toISOString(); grievance.updatedAt=grievance.assignedAt;
  writeDb(db); res.json({grievance});
});
router.get("/api/admin/public-users", auth, requirePermission("users.view_public"), (req,res) => {
  const db=readDb();
  const users=db.users.filter(u=>u.accountType!=="internal-team").map(u=>{
    const jobApplications=(db.jobApplications||[]).filter(x=>x.userId===u.id);
    const brandingRequests=(db.brandingRequests||[]).filter(x=>x.userId===u.id);
    const grievances=(db.grievances||[]).filter(x=>x.userId===u.id || x.authorId===u.id);
    const activities=[];
    if(jobApplications.length) activities.push("Job Applicant");
    if(brandingRequests.length) activities.push("Branding Client");
    if(grievances.length) activities.push("Grievance User");
    if(u.legacyAccountType==="public-contributor" || u.accountType==="public-contributor") activities.push("Public Contributor");
    if(!activities.length) activities.push("General Website User");
    return {...cleanUser(u),serviceActivities:[...new Set(activities)]};
  });
  res.json({users});
});
router.get("/api/admin/public-users/:id", auth, requirePermission("users.view_public"), (req,res) => {
  const db=readDb(); const user=db.users.find(u=>u.id===req.params.id && u.accountType!=="internal-team");
  if(!user) return res.status(404).json({message:"Public user not found"});
  res.json({user:cleanUser(user),grievances:(db.grievances||[]).filter(x=>x.userId===user.id || x.authorId===user.id),jobApplications:(db.jobApplications||[]).filter(x=>x.userId===user.id).map(({resume,profilePhoto,...x})=>x),brandingRequests:(db.brandingRequests||[]).filter(x=>x.userId===user.id).map(({referenceFiles,...x})=>x)});
});
router.delete("/api/users/:id", auth, allow("full-admin"), (req, res) => {
  const db = readDb();
  const index = db.users.findIndex((u) => u.id === req.params.id);
  if (index < 0) return res.status(404).json({ message: "Account not found" });
  if (db.users[index].role === "full-admin") return res.status(400).json({ message: "Super Admin accounts cannot be deleted" });
  if (db.users[index].id === req.user.id) return res.status(400).json({ message: "You cannot delete your own account" });
  const [deleted] = db.users.splice(index, 1);
  writeDb(db);
  for (const [token, sessionUser] of sessions.entries()) if (sessionUser.id === deleted.id) sessions.delete(token);
  res.json({ message: "Account deleted successfully" });
});

router.use(createPostsMediaRouter({ readDb, writeDb, auth, requirePermission, requireAnyPermission, hasPermission, isMine, allow, upload, videoUpload, BACKEND_URL, cleanImageList, makeId, slugify, fs, path, uploadDir }));

// Public service applications: authenticated submissions are persisted in db.json.
function parseServicePayload(req, res) {
  try {
    const payload = JSON.parse(req.body.data || "{}");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid form data");
    return payload;
  } catch {
    res.status(400).json({ message: "Invalid or missing form data" });
    return null;
  }
}
function filePath(file) { return file ? `/uploads/${file.filename}` : null; }
function requireText(payload, fields) {
  return fields.filter((field) => !String(payload[field] || "").trim());
}
router.post("/api/community/job-applications", auth, serviceUpload.fields([{ name: "resume", maxCount: 1 }, { name: "profilePhoto", maxCount: 1 }]), async (req, res) => {
  const payload = parseServicePayload(req, res); if (!payload) return;
  if (req.user.accountType === "internal-team") return res.status(400).json({message:"India Voice Team members cannot submit a new public job application"});
  const missing = requireText(payload, ["fullName", "email", "mobile", "dateOfBirth", "state", "district", "city", "address", "position", "experience", "qualification", "skills", "languages", "motivation"]);
  const resume = req.files?.resume?.[0];
  if (missing.length) return res.status(400).json({ message: `Please complete required fields: ${missing.join(", ")}` });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payload.email))) return res.status(400).json({ message: "Enter a valid email address" });
  if (!/^\+?[0-9\s()-]{7,20}$/.test(String(payload.mobile))) return res.status(400).json({ message: "Enter a valid mobile number" });
  const allowedPositions = ["Reporter", "District Bureau Chief", "State Bureau Chief", "Bureau Chief", "Senior Reporter", "News Anchor", "Video Journalist", "Photojournalist", "Sub-Editor", "Content Writer", "Social Media Executive", "Camera Operator", "Digital News Editor", "Other"];
  if (!allowedPositions.includes(String(payload.position))) return res.status(400).json({ message: "Select a valid job position" });
  if (!resume) return res.status(400).json({ message: "Resume/CV is required" });
  if (String(payload.email).toLowerCase() !== String(req.user.email).toLowerCase()) return res.status(400).json({ message: "Applicant email must match the logged-in account" });
  let profilePhoto = filePath(req.files?.profilePhoto?.[0]);
  if(req.files?.profilePhoto?.[0]) { const file=req.files.profilePhoto[0]; try { profilePhoto=(await uploadImageBuffer(fs.readFileSync(file.path),{folder:"india-voice/applications",originalName:file.originalname})).url; fs.unlinkSync(file.path); } catch(error) { return res.status(502).json({message:"Profile image upload failed",error:error.message}); } }
  const now = new Date().toISOString();
  const application = { ...payload, id: makeId("job"), userId: req.user.id, applicantName: req.user.name, applicantEmail: req.user.email, resume: filePath(resume), profilePhoto, status: "pending", createdAt: now, updatedAt: now };
  const db = readDb(); db.jobApplications ||= []; db.jobApplications.push(application); writeDb(db);
  res.status(201).json({ message: "Job application submitted successfully", application: { id: application.id, status: application.status, createdAt: application.createdAt } });
});
router.post("/api/community/branding-requests", auth, serviceUpload.fields([{ name: "references", maxCount: 8 }]), async (req, res) => {
  const payload = parseServicePayload(req, res); if (!payload) return;
  const type = payload.brandingType;
  if (!["individual", "organization"].includes(type)) return res.status(400).json({ message: "Select a valid branding type" });
  const required = type === "individual" ? ["fullName", "email", "mobile", "city", "state", "profession", "description"] : ["organizationName", "organizationType", "contactName", "designation", "officialEmail", "mobile", "city", "state", "address", "description"];
  const missing = requireText(payload, required);
  if (missing.length) return res.status(400).json({ message: `Please complete required fields: ${missing.join(", ")}` });
  const contactEmail = type === "individual" ? payload.email : payload.officialEmail;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contactEmail))) return res.status(400).json({ message: "Enter a valid contact email address" });
  if (!/^\+?[0-9\s()-]{7,20}$/.test(String(payload.mobile))) return res.status(400).json({ message: "Enter a valid mobile number" });
  if (!Array.isArray(payload.services) || payload.services.length === 0 || payload.services.length > 10 || payload.services.some(item => typeof item !== "string" || item.length > 100)) return res.status(400).json({ message: "Select valid branding services" });
  if (String(contactEmail).toLowerCase() !== String(req.user.email).toLowerCase()) return res.status(400).json({ message: "Contact email must match the logged-in account" });
  const referenceFiles=[];
  try { for(const file of (req.files?.references||[])) { if(file.mimetype.startsWith("image/")) { referenceFiles.push((await uploadImageBuffer(fs.readFileSync(file.path),{folder:"india-voice/branding",originalName:file.originalname})).url); fs.unlinkSync(file.path); } else referenceFiles.push(filePath(file)); } } catch(error) { return res.status(502).json({message:"Reference image upload failed",error:error.message}); }
  const now = new Date().toISOString();
  const request = { ...payload, id: makeId("brand"), userId: req.user.id, userName: req.user.name, userEmail: req.user.email, referenceFiles, status: "pending", createdAt: now, updatedAt: now };
  const db = readDb(); db.brandingRequests ||= []; db.brandingRequests.push(request); writeDb(db);
  res.status(201).json({ message: "Branding request submitted successfully", request: { id: request.id, status: request.status, createdAt: request.createdAt } });
});
router.get("/api/community/job-applications/mine", auth, (req, res) => {
  const applications = (readDb().jobApplications || []).filter(item => item.userId === req.user.id).map(({ resume, profilePhoto, ...item }) => item);
  res.json({ applications });
});
router.get("/api/community/branding-requests/mine", auth, (req, res) => {
  const requests = (readDb().brandingRequests || []).filter(item => item.userId === req.user.id).map(({ referenceFiles, ...item }) => item);
  res.json({ requests });
});
router.get("/api/admin/service-submissions", auth, requireAnyPermission("services.view_jobs","services.view_branding"), (req, res) => {
  const db = readDb();
  const safe = (item) => ({ ...item, resume: item.resume ? path.basename(item.resume) : null, profilePhoto: item.profilePhoto ? path.basename(item.profilePhoto) : null, referenceFiles: (item.referenceFiles || []).map(file => path.basename(file)) });
  res.json({
    jobApplications: hasPermission(req.user,"services.view_jobs") ? (db.jobApplications || []).map(safe) : [],
    brandingRequests: hasPermission(req.user,"services.view_branding") ? (db.brandingRequests || []).map(safe) : []
  });
});

router.patch("/api/admin/service-submissions/job/:id/approve", auth, requirePermission("services.manage_applications"), (req,res) => {
  const designation=String(req.body.designation||"").trim(), customDesignation=String(req.body.customDesignation||"").trim(), permissions=req.body.permissions;
  if(!DESIGNATIONS.includes(designation) || designation==="Super Admin") return res.status(400).json({message:"Select a valid team designation"});
  if(designation==="Other" && !customDesignation) return res.status(400).json({message:"Enter a custom designation"});
  if(!Array.isArray(permissions) || permissions.some(p=>!ALL_PERMISSIONS.includes(p))) return res.status(400).json({message:"Choose valid permissions"});
  if(req.user.role!=="full-admin" && permissions.some(p=>!hasPermission(req.user,p))) return res.status(403).json({message:"You cannot grant permissions you do not have"});
  const db=readDb(), application=(db.jobApplications||[]).find(x=>x.id===req.params.id);
  if(!application) return res.status(404).json({message:"Job application not found"});
  if(application.status!=="pending") return res.status(409).json({message:"Only pending applications can be approved"});
  const user=db.users.find(u=>u.id===application.userId);
  if(!user) return res.status(404).json({message:"Applicant account not found"});
  if(user.accountType==="internal-team" || ["full-admin","read-only-admin"].includes(user.role)) return res.status(409).json({message:"This account is already an India Voice Team account"});
  const now=new Date().toISOString(), finalDesignation=designation==="Other"?customDesignation:designation;
  application.status="approved"; application.designation=finalDesignation; application.assignedPermissions=[...new Set(permissions)]; application.approvedBy=req.user.id; application.approvedAt=now; application.updatedAt=now;
  user.accountType="internal-team"; user.designation=finalDesignation; user.permissions=[...new Set(permissions)]; user.joinedAt=user.joinedAt||now; user.approvedBy=req.user.id; user.approvedAt=now; user.status=user.status||"active"; user.updatedAt=now;
  writeDb(db);
  for(const [token,sessionUser] of sessions.entries()) if(sessionUser.id===user.id) sessions.set(token,cleanUser(user));
  res.json({message:"Job application approved and team access assigned",application,user:cleanUser(user)});
});
router.patch("/api/admin/service-submissions/job/:id/reject", auth, requirePermission("services.manage_applications"), (req,res) => {
  const db=readDb(), application=(db.jobApplications||[]).find(x=>x.id===req.params.id);
  if(!application) return res.status(404).json({message:"Job application not found"});
  const wasApproved=application.status==="approved";
  if(application.status==="rejected") return res.status(409).json({message:"Application is already rejected"});
  const now=new Date().toISOString(); application.status="rejected"; application.rejectedBy=req.user.id; application.rejectedAt=now; application.rejectionReason=String(req.body.reason||"").trim(); application.updatedAt=now;
  if(wasApproved) {
    const user=db.users.find(u=>u.id===application.userId);
    const otherApproved=(db.jobApplications||[]).some(x=>x.userId===application.userId && x.id!==application.id && x.status==="approved");
    if(user && !otherApproved && !["full-admin","read-only-admin"].includes(user.role)) {
      user.accountType="public-user"; delete user.designation; delete user.permissions; delete user.joinedAt; delete user.approvedBy; user.updatedAt=now;
      for(const [token,sessionUser] of sessions.entries()) if(sessionUser.id===user.id) sessions.set(token,cleanUser(user));
    }
  }
  writeDb(db); res.json({message:"Job application rejected",application});
});
router.patch("/api/admin/service-submissions/:type/:id/status", auth, requirePermission("services.manage_branding"), (req, res) => {
  const { type, id } = req.params; const status = String(req.body.status || "");
  if (!["job", "branding"].includes(type) || !["pending", "approved", "rejected"].includes(status)) return res.status(400).json({ message: "Invalid submission type or status" });
  if (type === "job" && status === "approved") return res.status(400).json({ message: "Use the job approval workflow to assign designation and permissions" });
  const db = readDb(); const collection = type === "job" ? (db.jobApplications ||= []) : (db.brandingRequests ||= []);
  const record = collection.find(item => item.id === id); if (!record) return res.status(404).json({ message: "Submission not found" });
  record.status = status; record.updatedAt = new Date().toISOString();
  if(status==="rejected") { record.rejectedBy=req.user.id; record.rejectedAt=record.updatedAt; record.rejectionReason=String(req.body.reason||"").trim(); }
  if(status==="approved" && type==="branding") { record.approvedBy=req.user.id; record.approvedAt=record.updatedAt; }
  writeDb(db); res.json({ message: "Status updated", id, status });
});

// Community grievances and feedback workflow
router.post("/api/community/grievances", auth, allow("reporter"), upload.single("image"), async (req, res) => {
  const areaName = String(req.body.areaName || "").trim();
  const state = String(req.body.state || "").trim();
  const district = String(req.body.district || "").trim();
  const vidhanSabha = String(req.body.vidhanSabha || "").trim();
  const parishad = String(req.body.parishad || "").trim();
  const reporterId = String(req.body.reporterId || "").trim();
  const title = String(req.body.title || "").trim();
  const description = String(req.body.description || "").trim();
  const db = readDb();
  if (!areaName || !state || !district || !vidhanSabha || !parishad || title.length < 5 || description.length < 10) return res.status(400).json({ message: "Area, State, District, Vidhan Sabha, Parishad, grievance title and description are required" });
  let assignedReporter = null;
  if (reporterId) {
    assignedReporter = db.users.find((u) => u.id === reporterId && u.role === "reporter" && u.accountType === "admin-reporter" && u.status !== "inactive" && !u.blocked && areaNameMatches(u.state, state) && areaNameMatches(u.district, district) && areaNameMatches(u.vidhanSabha, vidhanSabha) && areaNameMatches(u.parishad, parishad));
    if (!assignedReporter) return res.status(400).json({ message: "The selected reporter is not registered for this State, District, Vidhan Sabha and Parishad" });
  }
  let image = "";
  if(req.file) { try { image = (await uploadImageBuffer(req.file.buffer, {folder:"india-voice/grievances",originalName:req.file.originalname})).url; } catch(error) { return res.status(502).json({message:"Image upload failed",error:error.message}); } }
  const now = new Date().toISOString();
  const grievance = { id: makeId("g"), areaName, state, district, vidhanSabha, parishad, ...(assignedReporter ? { assignedReporterId: assignedReporter.id, assignedReporterName: assignedReporter.name, assignedReporterEmail: assignedReporter.email } : {}), title, description, image, authorId: req.user.id, authorName: req.user.name, status: "pending", createdAt: now, updatedAt: now };
  db.grievances ||= []; db.grievances.push(grievance); writeDb(db);
  res.status(201).json({ message: "Grievance submitted for review", grievance });
});
router.get("/api/community/grievances/mine", auth, (req, res) => {
  const db = readDb();
  const grievances = (db.grievances || [])
    .filter((grievance) => canViewGrievance(grievance, req.user))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ grievances });
});
router.get("/api/public/grievances", auth, (req, res) => {
  if (!["full-admin", "reporter"].includes(req.user.role)) {
    return res.status(403).json({ message: "Only the Super Admin and assigned reporter can view grievances" });
  }
  const db = readDb();
  const grievances = (db.grievances || [])
    .filter((grievance) => grievance.status === "published" && canViewGrievance(grievance, req.user))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ grievances });
});
router.get("/api/grievances", auth, requireAnyPermission("grievances.view","grievances.manage_assigned"), (req, res) => {
  const db = readDb();
  const grievances = (db.grievances || [])
    .filter((grievance) => canViewGrievance(grievance, req.user))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ grievances });
});
router.post("/api/grievances/:id/publish", auth, (req, res) => {
  if (req.user.role !== "full-admin") return res.status(403).json({ message: "Only a Super Admin can publish grievances" });
  const db = readDb(); const g = (db.grievances || []).find(x => x.id === req.params.id);
  if (!g) return res.status(404).json({ message: "Grievance not found" });
  g.status = "published"; g.updatedAt = new Date().toISOString(); writeDb(db); res.json({ grievance: g });
});
router.delete("/api/grievances/:id", auth, (req, res) => {
  if (req.user.role !== "full-admin") return res.status(403).json({ message: "Only a Super Admin can delete grievances" });
  const db = readDb(); db.grievances ||= []; const n = db.grievances.findIndex(g => g.id === req.params.id);
  if (n < 0) return res.status(404).json({ message: "Grievance not found" }); db.grievances.splice(n, 1); db.grievanceFeedback = (db.grievanceFeedback || []).filter(f => f.grievanceId !== req.params.id); writeDb(db); res.json({ message: "Grievance deleted" });
});
router.post("/api/community/grievances/:id/feedback", auth, (req, res) => {
  const message = String(req.body.message || "").trim(); if (message.length < 3) return res.status(400).json({ message: "Please enter feedback" });
  const db = readDb(); const g = (db.grievances || []).find(x => x.id === req.params.id && x.status === "published" && canViewGrievance(x, req.user)); if (!g) return res.status(404).json({ message: "Published grievance not found" });
  const feedback = { id: makeId("gf"), type: "grievance", grievanceId: g.id, grievanceTitle: g.title, userId: req.user.id, userName: req.user.name, message, createdAt: new Date().toISOString() }; db.grievanceFeedback ||= []; db.grievanceFeedback.push(feedback); writeDb(db); res.status(201).json({ feedback });
});
router.get("/api/grievance-feedback", auth, requirePermission("feedback.view"), (req, res) => {
  const db = readDb();
  const visibleGrievanceIds = new Set(
    (db.grievances || []).filter((grievance) => canViewGrievance(grievance, req.user)).map((grievance) => grievance.id),
  );
  const feedback = (db.grievanceFeedback || [])
    .filter((item) => item.type === "news" || visibleGrievanceIds.has(item.grievanceId))
    .map((item) => ({ type: "grievance", ...item }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ feedback });
});
router.delete("/api/grievance-feedback/:id", auth, (req, res) => {
  if (req.user.role !== "full-admin") return res.status(403).json({ message: "Only a Super Admin can delete feedback" });
  const db = readDb(); db.grievanceFeedback ||= []; const n = db.grievanceFeedback.findIndex(f => f.id === req.params.id); if (n < 0) return res.status(404).json({ message: "Feedback not found" }); db.grievanceFeedback.splice(n, 1); writeDb(db); res.json({ message: "Feedback deleted" });
});


  return router;
}
