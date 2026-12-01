import express from "express";

export default function createDashboardEditorialRouter({ readDb, writeDb, auth, requirePermission, requireAnyPermission, hasPermission }) {
  const router = express.Router();
router.get("/api/admin/dashboard/stats", auth, requirePermission("dashboard.stats.view"), (req,res) => {
  const db=readDb(); const posts=db.posts||[]; const users=db.users||[];
  res.json({stats:{
    publishedPosts:new Set(posts.filter(p=>p.status==="published").map(p=>p.id)).size,
    pendingPosts:new Set(posts.filter(p=>p.status==="pending").map(p=>p.id)).size,
    rejectedPosts:new Set(posts.filter(p=>p.status==="rejected").map(p=>p.id)).size,
    indiaVoiceTeam:new Set(users.filter(u=>u.accountType==="internal-team").map(u=>u.id)).size,
    publicUsers:new Set(users.filter(u=>u.accountType!=="internal-team").map(u=>u.id)).size
  }});
});
router.get("/api/admin/dashboard/activity", auth, requirePermission("dashboard.activities.view"), (req,res) => {
  const db=readDb(), events=[];
  if(hasPermission(req.user,"posts.read_published")||hasPermission(req.user,"posts.read_pending")) {
    for(const post of db.posts||[]) {
      const visible=(post.status==="published"&&hasPermission(req.user,"posts.read_published"))||
        (post.status==="pending"&&hasPermission(req.user,"posts.read_pending"));
      if(visible) events.push({id:`post-${post.id}`,type:"Post",title:post.title||"News post",by:post.authorName||"Team",status:post.status,date:post.updatedAt||post.createdAt});
    }
  }
  if(hasPermission(req.user,"grievances.view")||hasPermission(req.user,"grievances.manage_assigned")) {
    for(const item of db.grievances||[]) if(canViewGrievance(item,req.user)) events.push({id:`grievance-${item.id}`,type:"Grievance",title:item.title||"Grievance",by:item.authorName||"Public user",status:item.status,date:item.updatedAt||item.createdAt});
  }
  if(hasPermission(req.user,"services.view_jobs")) for(const item of db.jobApplications||[]) events.push({id:`job-${item.id}`,type:"Job Application",title:item.applicantName||"Applicant",by:"Public User",status:item.status,date:item.updatedAt||item.createdAt});
  if(hasPermission(req.user,"services.view_branding")) for(const item of db.brandingRequests||[]) events.push({id:`branding-${item.id}`,type:"Branding Request",title:item.fullName||item.organizationName||"Branding request",by:"Public User",status:item.status,date:item.updatedAt||item.createdAt});
  events.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  res.json({activities:events.slice(0,10)});
});
router.get("/api/admin/analytics", auth, requirePermission("analytics.view"), (req,res) => {
  const db=readDb();
  const countByStatus=items=>["published","pending","rejected","draft"].reduce((out,status)=>({...out,[status]:items.filter(x=>x.status===status).length}),{});
  res.json({analytics:{
    posts:{total:(db.posts||[]).length,...countByStatus(db.posts||[])},
    users:{team:(db.users||[]).filter(x=>x.accountType==="internal-team").length,public:(db.users||[]).filter(x=>x.accountType!=="internal-team").length},
    grievances:{total:(db.grievances||[]).length,pending:(db.grievances||[]).filter(x=>x.status==="pending").length,published:(db.grievances||[]).filter(x=>x.status==="published").length},
    services:{jobApplications:(db.jobApplications||[]).length,brandingRequests:(db.brandingRequests||[]).length}
  }});
});
router.get("/api/editorial/taxonomy", auth, requireAnyPermission("posts.read_published","posts.read_pending","editorial.categories.manage","editorial.tags.manage"), (req,res) => {
  const db=readDb(), taxonomy=db.editorialTaxonomy||{};
  const categories=taxonomy.categories||[...new Set((db.posts||[]).flatMap(p=>p.categories||[]))];
  const tags=taxonomy.tags||[...new Set((db.posts||[]).flatMap(p=>p.tags||[]))];
  res.json({categories,tags});
});
router.patch("/api/admin/editorial/categories", auth, requirePermission("editorial.categories.manage"), (req,res) => {
  const categories=req.body.categories;
  if(!Array.isArray(categories)||categories.length>100||categories.some(x=>typeof x!=="string"||!x.trim()||x.length>80)) return res.status(400).json({message:"Provide a valid category list"});
  const db=readDb(); db.editorialTaxonomy ||= {categories:[],tags:[]}; db.editorialTaxonomy.categories=[...new Set(categories.map(x=>x.trim()))]; writeDb(db);
  res.json({categories:db.editorialTaxonomy.categories});
});
router.patch("/api/admin/editorial/tags", auth, requirePermission("editorial.tags.manage"), (req,res) => {
  const tags=req.body.tags;
  if(!Array.isArray(tags)||tags.length>200||tags.some(x=>typeof x!=="string"||!x.trim()||x.length>60)) return res.status(400).json({message:"Provide a valid tag list"});
  const db=readDb(); db.editorialTaxonomy ||= {categories:[],tags:[]}; db.editorialTaxonomy.tags=[...new Set(tags.map(x=>x.trim()))]; writeDb(db);
  res.json({tags:db.editorialTaxonomy.tags});
});
router.patch("/api/posts/:id/editorial", auth, requireAnyPermission("editorial.headlines.edit","editorial.content.manage"), (req,res) => {
  const db=readDb(), post=(db.posts||[]).find(x=>x.id===req.params.id);
  if(!post) return res.status(404).json({message:"Post not found"});
  if(req.body.title!==undefined||req.body.summary!==undefined) {
    if(!hasPermission(req.user,"editorial.headlines.edit")) return res.status(403).json({message:"Missing permission: editorial.headlines.edit"});
    if(req.body.title!==undefined) { const title=String(req.body.title).trim(); if(!title) return res.status(400).json({message:"Title cannot be empty"}); post.title=title; }
    if(req.body.summary!==undefined) post.summary=post.excerpt=String(req.body.summary);
  }
  if(req.body.content!==undefined) {
    if(!hasPermission(req.user,"editorial.content.manage")) return res.status(403).json({message:"Missing permission: editorial.content.manage"});
    post.content=String(req.body.content);
  }
  post.updatedAt=new Date().toISOString(); writeDb(db); res.json({post});
});
router.patch("/api/admin/settings", auth, requirePermission("settings.manage"), (req,res) => {
  const allowed=["siteTitle","contactEmail","supportPhone","defaultLanguage","maintenanceMode"];
  const updates=Object.fromEntries(Object.entries(req.body||{}).filter(([key])=>allowed.includes(key)));
  if(!Object.keys(updates).length) return res.status(400).json({message:"No supported settings were supplied"});
  if(updates.siteTitle!==undefined && (typeof updates.siteTitle!=="string"||!updates.siteTitle.trim()||updates.siteTitle.length>120)) return res.status(400).json({message:"Enter a valid site title"});
  if(updates.contactEmail!==undefined && (typeof updates.contactEmail!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.contactEmail))) return res.status(400).json({message:"Enter a valid contact email"});
  if(updates.supportPhone!==undefined && (typeof updates.supportPhone!=="string"||updates.supportPhone.length>24)) return res.status(400).json({message:"Enter a valid support phone"});
  if(updates.defaultLanguage!==undefined && !["hi","en"].includes(updates.defaultLanguage)) return res.status(400).json({message:"Default language must be hi or en"});
  if(updates.maintenanceMode!==undefined && typeof updates.maintenanceMode!=="boolean") return res.status(400).json({message:"Maintenance mode must be true or false"});
  const db=readDb(); db.settings={...(db.settings||{}),...updates,updatedAt:new Date().toISOString(),updatedBy:req.user.id}; writeDb(db);
  res.json({settings:db.settings});
});
  return router;
}
