import crypto from "crypto";
export function cleanImageList(images) { return Array.isArray(images) ? images.filter(x => typeof x === "string" && x.trim()).map(x => x.trim()).slice(0, 20) : []; }
export function areaNameMatches(a,b) { const norm = v => String(v || "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim(); const left=norm(a), right=norm(b); return Boolean(left && right && (left===right || left.includes(right) || right.includes(left))); }
export function nextReporterId(db) { const max=(db.users||[]).reduce((m,u)=>{const hit=u.role === "reporter" ? /^IVR-(\d+)$/.exec(u.reporterId || "") : null; return hit ? Math.max(m, Number(hit[1])) : m;},0); return `IVR-${String(max+1).padStart(4,"0")}`; }
export function isMine(post,user) { if(post.authorId===user.id || post.assignedReporterId===user.id) return true; return Boolean(post.assignedReporterName && post.assignedReporterName.trim().toLowerCase()===String(user.name||"").trim().toLowerCase()); }
export function makeId(prefix) { return `${prefix}_${crypto.randomBytes(5).toString("hex")}`; }
export function slugify(value,fallback) { return String(value||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70) || fallback; }
