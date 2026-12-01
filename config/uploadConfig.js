import multer from "multer";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { uploadPath } from "./paths.js";

fs.mkdirSync(uploadPath, { recursive: true });
const allowedImageExts = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const allowedImageMimeTypes = new Set(["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp", "image/gif"]);
function normalizeImageFile(file) {
  const mimeType = String(file.mimetype || "").toLowerCase();
  const ext = path.extname(String(file.originalname || "").toLowerCase());
  const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
  return { isAllowed: allowedImageMimeTypes.has(normalizedMime) || allowedImageExts.has(ext), extension: allowedImageMimeTypes.has(normalizedMime) ? ".jpg" : (allowedImageExts.has(ext) ? ext : ".img") };
}
const imageStorage = multer.memoryStorage();
export const upload = multer({ storage: imageStorage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => { const { isAllowed } = normalizeImageFile(file); if (isAllowed) cb(null, true); else cb(new Error("Upload a JPG, PNG, WEBP, or GIF image")); } });
const serviceStorage = multer.diskStorage({ destination: (_req, _file, cb) => cb(null, uploadPath), filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${path.extname(file.originalname || "").toLowerCase()}`) });
export const serviceUpload = multer({ storage: serviceStorage, limits: { fileSize: 10 * 1024 * 1024, files: 8 }, fileFilter: (_req, file, cb) => { const ext = path.extname(file.originalname || "").toLowerCase(), mime = String(file.mimetype || "").toLowerCase(); const mimeByExtension = { ".pdf": ["application/pdf"], ".doc": ["application/msword"], ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ".jpg": ["image/jpeg"], ".jpeg": ["image/jpeg"], ".png": ["image/png"], ".webp": ["image/webp"] }; const matchingMime = (mimeByExtension[ext] || []).includes(mime); const resumeOk = file.fieldname === "resume" && [".pdf", ".doc", ".docx"].includes(ext) && matchingMime; const imageOk = file.fieldname === "profilePhoto" && [".jpg", ".jpeg", ".png", ".webp"].includes(ext) && matchingMime; const referenceOk = file.fieldname === "references" && Boolean(matchingMime); if (resumeOk || imageOk || referenceOk) cb(null, true); else cb(new Error("Unsupported upload. Resume: PDF/DOC/DOCX; images: JPG/PNG/WEBP; references: PDF/DOC/DOCX/JPG/PNG/WEBP.")); } });
const videoStorage = multer.diskStorage({ destination: (_req, _file, cb) => cb(null, uploadPath), filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${path.extname(file.originalname || "").toLowerCase()}`) });
export const videoUpload = multer({ storage: videoStorage, limits: { fileSize: 100 * 1024 * 1024 }, fileFilter: (_req, file, cb) => { const ext = path.extname(file.originalname || "").toLowerCase(), allowed = [".mp4", ".webm", ".mov"], mimes = ["video/mp4", "video/webm", "video/quicktime"]; if (allowed.includes(ext) && mimes.includes(String(file.mimetype || "").toLowerCase())) cb(null, true); else cb(new Error("Upload an MP4, WEBM or MOV video")); } });
export { uploadPath as uploadDir };
