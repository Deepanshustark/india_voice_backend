import express from "express";
import { uploadImageBuffer, deleteCloudinaryImage } from "../config/cloudinary.js";

export default function createPostsMediaRouter(deps) {
  const router = express.Router();
  const { readDb, writeDb, auth, requirePermission, requireAnyPermission, hasPermission, isMine, allow, upload, videoUpload, BACKEND_URL, cleanImageList, makeId, slugify, fs, path, uploadDir } = deps;

router.get("/api/posts", auth, (req, res) => {
  if (!hasPermission(req.user,"posts.read_published") && !hasPermission(req.user,"posts.read_pending") && !hasPermission(req.user,"posts.create")) return res.status(403).json({message:"You do not have permission to view posts"});
  const db = readDb();
  let posts = [...db.posts].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

  if (req.user.role !== "full-admin") {
    posts = posts.filter(post => (post.status === "published" && hasPermission(req.user,"posts.read_published")) ||
      (post.status === "pending" && hasPermission(req.user,"posts.read_pending")) ||
      ((post.status === "draft" || post.status === "rejected") && (hasPermission(req.user,"posts.edit_all") || (hasPermission(req.user,"posts.edit_own") && isMine(post,req.user)))) ||
      (post.status === "rejected" && hasPermission(req.user,"posts.read_pending")));
  }
  const status = String(req.query.status || "").trim();
  const category = String(req.query.category || "").trim();
  const search = String(req.query.search || "").trim().toLowerCase();
  if (status && status !== "all") posts = posts.filter((post) => post.status === status);
  if (category && category !== "all") posts = posts.filter((post) => (post.categories || []).includes(category));
  if (search) {
    posts = posts.filter((post) =>
      `${post.title} ${post.summary} ${post.authorName} ${(post.categories || []).join(" ")} ${(post.tags || []).join(" ")}`
        .toLowerCase()
        .includes(search),
    );
  }
  res.json({ posts });
});

router.get("/api/categories", auth, requireAnyPermission("posts.read_published","posts.read_pending","editorial.categories.manage"), (_req, res) => {
  const db = readDb();
  const counts = new Map();
  db.posts.forEach((post) => (post.categories || []).forEach((category) => counts.set(category, (counts.get(category) || 0) + 1)));
  const categories = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  res.json({ categories });
});

router.get("/api/posts/:id", auth, (req, res) => {
  const post = readDb().posts.find((item) => item.id === req.params.id);
  if (!post) return res.status(404).json({ message: "Post not found" });
  const canRead = (post.status === "published" && hasPermission(req.user,"posts.read_published")) ||
    (post.status === "pending" && hasPermission(req.user,"posts.read_pending")) ||
    (hasPermission(req.user,"posts.edit_all")) || (hasPermission(req.user,"posts.edit_own") && isMine(post,req.user));
  if(!canRead) return res.status(403).json({message:"You do not have permission to view this post"});
  res.json({ post });
});

// Upload several images directly to Cloudinary. Field name: images, up to 10 files.
router.post("/api/uploads/images", auth, requirePermission("media.upload_images"), upload.array("images", 10), async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ message: "Please select at least one image" });
  try {
    const uploaded = await Promise.all(files.map(file => uploadImageBuffer(file.buffer, { folder: "india-voice/news", originalName: file.originalname })));
    const db=readDb(); db.mediaAssets ||= [];
    const images = uploaded.map((result, index) => {
      const file=files[index];
      db.mediaAssets.push({id:makeId("media"),type:"image",filename:result.publicId,publicId:result.publicId,originalName:file.originalname,mimeType:file.mimetype,size:result.bytes,url:result.url,userId:req.user.id,createdAt:new Date().toISOString(),storage:"cloudinary"});
      return result.url;
    });
    writeDb(db); res.status(201).json({ images });
  } catch(error) { res.status(502).json({message:"Image upload failed",error:error.message}); }
});
router.post("/api/uploads/videos", auth, requirePermission("media.upload_videos"), videoUpload.single("video"), (req,res) => {
  if(!req.file) return res.status(400).json({message:"Please select a video"});
  const db=readDb(); db.mediaAssets ||= [];
  const asset={id:makeId("media"),type:"video",filename:req.file.filename,originalName:req.file.originalname,mimeType:req.file.mimetype,size:req.file.size,url:`${BACKEND_URL()}/uploads/${req.file.filename}`,userId:req.user.id,createdAt:new Date().toISOString()};
  db.mediaAssets.push(asset); writeDb(db); res.status(201).json({asset});
});
router.get("/api/admin/media", auth, requirePermission("media.manage"), (req,res) => {
  const assets=(readDb().mediaAssets||[]).map(({id,type,filename,originalName,mimeType,size,url,userId,createdAt})=>({id,type,filename,originalName,mimeType,size,url,userId,createdAt}));
  res.json({assets});
});
router.delete("/api/admin/media/:id", auth, requirePermission("media.delete"), async (req,res) => {
  const db=readDb(); db.mediaAssets ||= [];
  const index=db.mediaAssets.findIndex(item=>item.id===req.params.id);
  if(index<0) return res.status(404).json({message:"Media asset not found"});
  const [asset]=db.mediaAssets.splice(index,1);
  for(const post of db.posts||[]) {
    const images=cleanImageList(post.images).filter(url=>url!==asset.url && path.basename(url.split("?")[0])!==asset.filename);
    post.images=images;
    if(post.image && (post.image===asset.url || path.basename(String(post.image).split("?")[0])===asset.filename)) post.image=images[0]||"";
    post.updatedAt=new Date().toISOString();
  }
  try {
    if(asset.storage === "cloudinary" || asset.publicId) await deleteCloudinaryImage(asset.publicId || asset.filename);
    else { const file=path.join(uploadDir,path.basename(asset.filename)); if(fs.existsSync(file)) fs.unlinkSync(file); }
  } catch(error) { return res.status(502).json({message:"Media deletion failed",error:error.message}); }
  writeDb(db); res.json({message:"Media asset deleted"});
});

router.post("/api/posts", auth, requirePermission("posts.create"), (req, res) => {
  const { title, summary, content, categories = [], tags = [], images = [], visibility = "public", excludeFromGoogleNews = false, action = "draft" } = req.body;
  if (!title?.trim()) return res.status(400).json({ message: "Title is required" });
  if (action === "review" && !hasPermission(req.user,"posts.submit")) return res.status(403).json({message:"You do not have permission to submit posts for approval"});
  if (action === "publish" && !hasPermission(req.user,"posts.publish")) return res.status(403).json({message:"You do not have permission to publish posts"});
  const now = new Date().toISOString();
  const id = makeId("p");
  const cleanImages = cleanImageList(images);
  const post = {
    id,
    title: title.trim(),
    summary: summary || "",
    excerpt: summary || "",
    content: content || "",
    categories: Array.isArray(categories) ? categories : [],
    tags: Array.isArray(tags) ? tags : [],
    authorId: req.user.id,
    authorName: req.user.name,
    slug: slugify(title, id),
    // First uploaded image is the cover image; the rest are in `images`.
    image: cleanImages[0] || `https://picsum.photos/seed/${encodeURIComponent(id)}/1200/700`,
    images: cleanImages,
    date: new Date(now).toLocaleDateString("hi-IN", { day: "2-digit", month: "long", year: "numeric" }),
    status: action === "review" ? "pending" : action === "publish" ? "published" : "draft",
    visibility,
    excludeFromGoogleNews: Boolean(excludeFromGoogleNews),
    createdAt: now,
    updatedAt: now,
    ...(action === "publish" ? { publishedAt: now } : {})
  };
  const db = readDb(); db.posts.push(post); writeDb(db);
  res.status(201).json({ post });
});

// Public contributor form. Every submission enters the dashboard as pending and cannot publish itself.
router.post("/api/community/posts", auth, allow("reporter"), upload.single("image"), async (req, res) => {
  const areaName = String(req.body.areaName || "").trim();
  const title = String(req.body.title || "").trim();
  const description = String(req.body.description || "").trim();
  const category = String(req.body.category || "क्षेत्रीय").trim();
  const db = readDb();
  if (!areaName || !title || !description) return res.status(400).json({ message: "Area name, news title, and description are required" });
  if (!req.file) return res.status(400).json({ message: "Please upload a news image" });
  const now = new Date().toISOString();
  const id = makeId("p");
  const slug = `${slugify(title, id)}-${id.slice(-5)}`;
  let cloudImage;
  try { cloudImage = await uploadImageBuffer(req.file.buffer, { folder: "india-voice/community", originalName: req.file.originalname }); }
  catch(error) { return res.status(502).json({message:"Image upload failed",error:error.message}); }
  const image = cloudImage.url;
  const post = {
    id, title, summary: description.slice(0, 300), excerpt: description.slice(0, 300), content: `<p>${description.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "</p><p>")}</p>`,
    areaName, categories: [category], category, tags: [category, areaName], authorId: req.user.id, authorName: req.user.name,
    slug, image, images: [image], date: new Date(now).toLocaleDateString("hi-IN", { day: "2-digit", month: "long", year: "numeric" }),
    status: "pending", visibility: "public", excludeFromGoogleNews: false, createdAt: now, updatedAt: now,
  };
  db.posts.push(post); writeDb(db);
  res.status(201).json({ message: "News submitted successfully for admin approval", post });
});

router.put("/api/posts/:id", auth, (req, res, next) => { const post=readDb().posts.find(x=>x.id===req.params.id); if(!post)return res.status(404).json({message:"Post not found"}); if(hasPermission(req.user,"posts.edit_all") || (hasPermission(req.user,"posts.edit_own") && isMine(post,req.user))) return next(); return res.status(403).json({message:"You cannot edit this post"}); }, (req, res) => {
  const db = readDb();
  const post = db.posts.find((item) => item.id === req.params.id);
  if (!post) return res.status(404).json({ message: "Post not found" });
  const { title, summary, content, categories = [], tags = [], images, visibility = "public", excludeFromGoogleNews = false, action = "draft" } = req.body;
  if (action === "publish" && !hasPermission(req.user,"posts.publish")) return res.status(403).json({message:"You do not have permission to publish posts"});
  if (action === "review" && !hasPermission(req.user,"posts.submit")) return res.status(403).json({message:"You do not have permission to submit posts for approval"});
  post.title = title?.trim() || post.title;
  post.summary = summary || "";
  post.excerpt = summary || "";
  post.content = content || "";
  post.categories = Array.isArray(categories) ? categories : [];
  post.tags = Array.isArray(tags) ? tags : [];
  post.slug = post.slug || slugify(post.title, post.id);
  // If the client sent an images array, use it; otherwise keep what the post already has.
  if (Array.isArray(images)) post.images = cleanImageList(images);
  else post.images = cleanImageList(post.images);
  // First image is the cover. If all images were removed, fall back to a placeholder.
  post.image = post.images[0] || (Array.isArray(images) ? `https://picsum.photos/seed/${encodeURIComponent(post.id)}/1200/700` : (post.image || `https://picsum.photos/seed/${encodeURIComponent(post.id)}/1200/700`));
  post.date = post.date || new Date(post.publishedAt || post.updatedAt || post.createdAt).toLocaleDateString("hi-IN", { day: "2-digit", month: "long", year: "numeric" });
  post.visibility = visibility;
  post.excludeFromGoogleNews = Boolean(excludeFromGoogleNews);
  post.updatedAt = new Date().toISOString();
  if (action === "publish") { post.status = "published"; post.publishedAt = new Date().toISOString(); post.approvedBy = req.user.id; delete post.rejectedAt; delete post.rejectedBy; delete post.rejectionReason; }
  if (action === "review") { post.status = "pending"; delete post.rejectedAt; delete post.rejectedBy; delete post.rejectionReason; }
  if (action === "draft") post.status = "draft";
  writeDb(db); res.json({ post });
});

router.post("/api/posts/:id/approve", auth, requirePermission("posts.approve"), (req, res) => {
  const db = readDb(); const post = db.posts.find(item => item.id === req.params.id);
  if (!post) return res.status(404).json({ message: "Post not found" });
  if(post.status!=="pending") return res.status(409).json({message:"Only pending posts can be approved"});
  post.status="published"; post.updatedAt=new Date().toISOString(); post.publishedAt=post.updatedAt; post.approvedBy=req.user.id;
  delete post.rejectedAt; delete post.rejectedBy; delete post.rejectionReason;
  writeDb(db); res.json({ post });
});
router.post("/api/posts/:id/reject", auth, requirePermission("posts.reject"), (req,res) => {
  const db=readDb(); const post=db.posts.find(item=>item.id===req.params.id);
  if(!post) return res.status(404).json({message:"Post not found"});
  if(post.status!=="pending") return res.status(409).json({message:"Only pending posts can be rejected"});
  post.status="rejected"; post.updatedAt=new Date().toISOString(); post.rejectedAt=post.updatedAt; post.rejectedBy=req.user.id; post.rejectionReason=String(req.body.reason||"").trim();
  writeDb(db); res.json({post});
});

router.delete("/api/posts/:id", auth, requirePermission("posts.delete"), (req, res) => {
  const db = readDb();
  const index = db.posts.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Post not found" });
  db.posts.splice(index, 1); db.grievanceFeedback = (db.grievanceFeedback || []).filter((f) => f.postId !== req.params.id); writeDb(db); res.json({ message: "Post deleted" });
});

// Posts submitted by the logged-in public user (all statuses) so they can track them and send feedback once published.
router.get("/api/community/posts/mine", auth, (req, res) => {
  const db = readDb();
  const posts = db.posts.filter((p) => p.authorId === req.user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ posts });
});
router.post("/api/community/posts/:id/feedback", auth, (req, res) => {
  const message = String(req.body.message || "").trim();
  if (message.length < 3) return res.status(400).json({ message: "Please enter feedback" });
  const db = readDb();
  const post = db.posts.find((x) => x.id === req.params.id && x.authorId === req.user.id);
  if (!post) return res.status(404).json({ message: "Your news post was not found" });
  if (post.status !== "published") return res.status(400).json({ message: "Feedback is available after your news is published" });
  const feedback = { id: makeId("gf"), type: "news", postId: post.id, grievanceId: post.id, grievanceTitle: post.title, userId: req.user.id, userName: req.user.name, message, createdAt: new Date().toISOString() };
  db.grievanceFeedback ||= []; db.grievanceFeedback.push(feedback); writeDb(db);
  res.status(201).json({ feedback });
});


  return router;
}
