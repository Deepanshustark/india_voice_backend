import { Router } from "express";

export default function createPublicRouter({ readDb, publicPost, areaNameMatches }) {
  const router = Router();
router.get("/api/health", (_req, res) => res.json({ ok: true }));

// Public API used by the Next.js news website. Only published/public posts are returned.
router.get("/api/public/posts", (req, res) => {
  const db = readDb();
  let posts = db.posts
    .filter((post) => post.status === "published" && post.visibility !== "private")
    .sort((a, b) => new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime())
    .map(publicPost);

  const search = String(req.query.search || "").trim().toLowerCase();
  const category = String(req.query.category || "").trim();
  if (search) {
    posts = posts.filter((post) => `${post.title} ${post.excerpt} ${post.category} ${(post.tags || []).join(" ")}`.toLowerCase().includes(search));
  }
  if (category) posts = posts.filter((post) => post.category === category || post.categories?.includes(category));

  res.json({ posts });
});

// Public location dropdowns use ECI's open master-data endpoints. Responses are cached
// for six hours so the public form does not repeatedly call ECI for the same data.
const eciCache = new Map();
const ECI_API_BASE = "https://gateway-voters.eci.gov.in/api/v1";
function eciRows(payload, depth = 0) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object" || depth > 4) return [];
  const listKeys = ["payload", "data", "states", "stateList", "districts", "districtList", "acs", "acList",
    "constituencies", "assemblyConstituencies", "constituencyList", "records", "result", "items", "list", "content", "response"];
  for (const key of listKeys) {
    const value = payload[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      const nested = eciRows(value, depth + 1);
      if (nested.length) return nested;
    }
  }
  // any array of objects anywhere in the first level
  for (const value of Object.values(payload)) {
    if (Array.isArray(value) && value.length && typeof value[0] === "object") return value;
  }
  for (const value of Object.values(payload)) {
    if (value && typeof value === "object") {
      const nested = eciRows(value, depth + 1);
      if (nested.length) return nested;
    }
  }
  return [];
}
async function fetchEciList(pathname) {
  const cached = eciCache.get(pathname);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  const response = await fetch(`${ECI_API_BASE}${pathname}`, {
    headers: {
      Accept: "application/json, text/plain, */*",
      Origin: "https://voters.eci.gov.in",
      Referer: "https://voters.eci.gov.in/",
      "User-Agent": "Mozilla/5.0 IndiaVoice/1.0",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`ECI location service returned ${response.status}`);
  const payload = await response.json();
  const rows = eciRows(payload);
  console.log("ECI", pathname, "rows:", rows.length, "sample:", JSON.stringify(rows[0]));
  if (!rows.length) throw new Error("ECI location service returned an unexpected response");
  eciCache.set(pathname, { data: rows, expiresAt: Date.now() + 6 * 60 * 60 * 1000 });
  return rows;
}
function firstValue(item, keys) {
  const toText = (value) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") {
      for (const key of ["en", "english", "name", "label", "value", "ENG", "eng"]) {
        if (value[key] !== undefined && value[key] !== null && String(value[key]).trim()) return String(value[key]).trim();
      }
      return "";
    }
    return String(value).trim();
  };
  for (const key of keys) {
    const value = toText(item?.[key]);
    if (value) return value;
  }
  if (item && typeof item === "object") {
    const wanted = new Set(keys.map((key) => key.toLowerCase().replace(/[^a-z0-9]/g, "")));
    for (const [key, rawValue] of Object.entries(item)) {
      if (!wanted.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""))) continue;
      const value = toText(rawValue);
      if (value) return value;
    }
  }
  return "";
}
function detectCodeName(item, kind) {
  const entries = Object.entries(item || {}).filter(([, v]) => v !== null && v !== undefined && typeof v !== "object");
  const low = (k) => k.toLowerCase();
  const isLocal = (k) => /hindi|local|regional|_hi$|hi$/i.test(k);
  const nameEntry =
    entries.find(([k]) => low(k).includes(kind) && /name|value|nm/.test(low(k)) && !isLocal(k)) ||
    entries.find(([k]) => /name|value|nm/.test(low(k)) && !isLocal(k)) ||
    entries.find(([k]) => /name|value|nm/.test(low(k)));
  const codeEntry =
    entries.find(([k]) => low(k).includes(kind) && /(cd|code|id|no|number)$/.test(low(k))) ||
    entries.find(([k]) => /(cd|code|id|no|number)$/.test(low(k)));
  return { code: codeEntry ? String(codeEntry[1]).trim() : "", name: nameEntry ? String(nameEntry[1]).trim() : "" };
}
router.get("/api/public/india/states", async (_req, res) => {
  try {
    const rows = await fetchEciList("/common/states");
    const states = rows.map((item) => ({ code: firstValue(item, ["stateCd", "stateCode", "state_code", "code", "id"]), name: firstValue(item, ["stateName", "stateNameEn", "state_name", "stateNm", "name"]) })).filter((item) => item.code && item.name).sort((a, b) => a.name.localeCompare(b.name));
    res.json({ states, source: "Election Commission of India" });
  } catch (error) { res.status(502).json({ message: error.message || "Could not load states from ECI" }); }
});
router.get("/api/public/india/states/:stateCode/districts", async (req, res) => {
  try {
    const stateCode = String(req.params.stateCode || "");
    if (!/^[A-Za-z0-9_-]+$/.test(stateCode)) return res.status(400).json({ message: "Invalid state code" });
    const rows = await fetchEciList(`/common/districts/${encodeURIComponent(stateCode)}`);
    const districts = rows
      .map((item) => {
        const code = firstValue(item, ["districtCd", "districtCode", "district_code", "stateDistrictCode", "districtId", "district_id", "code", "id"]);
        const name = firstValue(item, ["districtValue", "districtName", "districtNameEn", "districtNameEnglish", "districtNm", "district_name", "district", "nameEn", "name"]);
        return code && name ? { code, name } : detectCodeName(item, "district");
      })
      .filter((item) => item.code && item.name)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!districts.length) {
      console.error("Unmapped district rows for", stateCode, JSON.stringify(rows.slice(0, 2)));
      return res.status(502).json({ message: "Districts came back in an unexpected format" });
    }
    res.json({ districts, source: "Election Commission of India" });
  } catch (error) { res.status(502).json({ message: error.message || "Could not load districts from ECI" }); }
});
router.get("/api/public/india/districts/:districtCode/assemblies", async (req, res) => {
  try {
    const districtCode = String(req.params.districtCode || "");
    if (!/^[A-Za-z0-9_-]+$/.test(districtCode)) return res.status(400).json({ message: "Invalid district code" });
    const rows = await fetchEciList(`/common/acs/${encodeURIComponent(districtCode)}`);
    const assemblies = rows
      .map((item) => {
        const code = firstValue(item, ["acNo", "acNumber", "ac_no", "acCd", "acCode", "constituencyNo", "assemblyConstituencyNo", "code", "id"]);
        const name = firstValue(item, ["acValue", "acName", "acNameEn", "acNameEnglish", "ac_name", "acNm", "constituencyName", "assemblyConstituencyName", "nameEn", "name"]);
        return name ? { code, name } : detectCodeName(item, "ac");
      })
      .filter((item) => item.name)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!assemblies.length) {
      console.error("Unmapped AC rows for", districtCode, JSON.stringify(rows.slice(0, 2)));
      return res.status(502).json({ message: "Vidhan Sabha list came back in an unexpected format" });
    }
    res.json({ assemblies, source: "Election Commission of India" });
  } catch (error) { res.status(502).json({ message: error.message || "Could not load Vidhan Sabha names from ECI" }); }
});
router.get("/api/public/reporters-for-area", (req, res) => {
  const state = String(req.query.state || "").trim();
  const district = String(req.query.district || "").trim();
  const vidhanSabha = String(req.query.vidhanSabha || "").trim();
  const parishad = String(req.query.parishad || "").trim();
  if (!state || !district || !vidhanSabha || !parishad) return res.json({ reporters: [] });
  const db = readDb();
  const reporters = db.users
    .filter((u) => u.role === "reporter" && u.accountType === "admin-reporter" && u.status !== "inactive" && !u.blocked
      && areaNameMatches(u.state, state) && areaNameMatches(u.district, district)
      && areaNameMatches(u.vidhanSabha, vidhanSabha) && areaNameMatches(u.parishad, parishad))
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))
    .map((u) => ({ id: u.id, name: u.name, reporterId: u.reporterId || "", state: u.state, district: u.district, vidhanSabha: u.vidhanSabha, parishad: u.parishad }));
  res.json({ reporters });
});

router.get("/api/public/categories", (_req, res) => {
  const db = readDb();
  const counts = new Map();
  db.posts
    .filter((post) => post.status === "published" && post.visibility !== "private")
    .forEach((post) => (post.categories || []).forEach((category) => counts.set(category, (counts.get(category) || 0) + 1)));
  const categories = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  res.json({ categories });
});

router.get("/api/public/posts/:slug", (req, res) => {
  const post = readDb().posts.find((item) =>
    item.status === "published" && item.visibility !== "private" && (item.slug === req.params.slug || item.id === req.params.slug)
  );
  if (!post) return res.status(404).json({ message: "Published post not found" });
  res.json({ post: publicPost(post) });
});


  return router;
}
