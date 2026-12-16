import * as ConfigModule from "./config.js?v=4.14";
import {
  clearCachedFloors,
  clearCachedPhotos,
  getCachedFloor,
  getCachedPhoto,
  setCachedFloor,
  setCachedPhoto
} from "./localCache.js?v=4.14";

const CFG = ConfigModule.CONFIG || {};
const floorCache = new Map();
const slotCache  = new Map();
const photoCache = new Map();

let adminReadContext = { token: "", previewHidden: false };

function getAuthScope() {
  if (!adminReadContext.token) return "pub";
  return adminReadContext.previewHidden ? "adm_prev" : "adm";
}

export function setAdminReadContext({ token = "", previewHidden = false } = {}) {
  const changed =
    adminReadContext.token !== token ||
    adminReadContext.previewHidden !== Boolean(previewHidden);
  adminReadContext = { token: String(token || ""), previewHidden: Boolean(previewHidden) };
  if (changed) clearAllCaches();
}

function withAdminReadCtx(payload) {
  if (!adminReadContext.token) return payload;
  const out = { ...payload, token: adminReadContext.token };
  if (adminReadContext.previewHidden) {
    out.adminPreviewHidden = true;
  }
  return out;
}

async function postApi(payload) {
  const res = await fetch(CFG.API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

export function buildPhotoCacheKey({ photoId, photoMod, khuVuc, stt }) {
  if (photoId) {
    return `fid|${photoId}|${photoMod || ""}`;
  }
  return `loc|${khuVuc || ""}|${String(stt || "").toUpperCase()}`;
}

// --- API Công khai ---
export async function fetchServerConfig() {
  return postApi({ action: "getConfig" });
}

export async function searchRecords({ tuKhoa, locThem }) {
  return postApi(withAdminReadCtx({ action: "search", tuKhoa, locThem }));
}

export async function fetchFloorMap(floor, { forceRefresh = false } = {}) {
  const scope = getAuthScope();
  const key = `v2|${scope}|${String(floor)}`;

  if (!forceRefresh) {
    if (floorCache.has(key)) {
      return floorCache.get(key);
    }
    const diskCached = await getCachedFloor(key);
    if (diskCached && diskCached.ok) {
      floorCache.set(key, diskCached);
      return diskCached;
    }
  }

  const data = await postApi(withAdminReadCtx({
    action: "floorMap",
    floor: String(floor),
    forceRefresh: Boolean(forceRefresh)
  }));
  if (data && data.ok) {
    floorCache.set(key, data);
    setCachedFloor(key, data);
  }
  return data;
}

export async function fetchSlotDetail({ floor, sheetName, stt }) {
  const scope = getAuthScope();
  const key = `${scope}|${sheetName || floor}|${String(stt || "").toUpperCase()}`;
  if (slotCache.has(key)) {
    return slotCache.get(key);
  }
  const data = await postApi(withAdminReadCtx({ action: "slotDetail", floor, sheetName, stt }));
  if (data && data.ok) {
    slotCache.set(key, data);
  }
  return data;
}

export async function lookupLocalPhoto(item) {
  const pKey = buildPhotoCacheKey(item);
  if (photoCache.has(pKey)) {
    return photoCache.get(pKey);
  }
  const fromDb = await getCachedPhoto(pKey);
  if (fromDb) {
    photoCache.set(pKey, fromDb);
    return fromDb;
  }
  return "";
}

export async function fetchSlotPhoto({
  khuVuc, stt, hoTen, phapDanh, sinhPhan, photoRef, photoId, photoMod, photoSig, source
}) {
  const pKey = buildPhotoCacheKey({ photoId, photoMod, khuVuc, stt });
  const localUrl = await lookupLocalPhoto({ photoId, photoMod, khuVuc, stt });
  if (localUrl) {
    return { ok: true, allowed: true, found: true, dataUrl: localUrl };
  }

  const data = await postApi(withAdminReadCtx({
    action: "getPhoto",
    khuVuc,
    stt,
    hoTen,
    phapDanh,
    sinhPhan,
    photoRef,
    photoId,
    photoMod,
    photoSig,
    source
  }));
  if (data && data.ok && data.allowed && data.found && data.dataUrl) {
    photoCache.set(pKey, data.dataUrl);
    setCachedPhoto(pKey, data.dataUrl);
  }
  return data;
}

export async function fetchSlotPhotosBatch(items, source = "search") {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, results: {} };
  }
  const payloadItems = items.map((it) => ({
    key: it.key,
    khuVuc: it.khuVuc,
    stt: it.stt,
    hoTen: it.hoTen,
    phapDanh: it.phapDanh || "",
    sinhPhan: it.sinhPhan || "",
    photoRef: it.photoRef || "",
    photoId: it.photoId || "",
    photoMod: it.photoMod || "",
    photoSig: it.photoSig || "",
    source: it.source || source
  }));

  const res = await postApi(withAdminReadCtx({
    action: "getPhotosBatch",
    source,
    items: payloadItems
  }));

  if (res && res.ok && res.results) {
    items.forEach((it) => {
      const r = res.results[it.key];
      if (r && r.allowed && r.found && r.dataUrl) {
        const pKey = buildPhotoCacheKey(it);
        photoCache.set(pKey, r.dataUrl);
        setCachedPhoto(pKey, r.dataUrl);
      }
    });
  }
  return res;
}

export function clearAllCaches(floor, { includePhotos = false } = {}) {
  if (floor !== undefined) {
    const fStr = String(floor);
    for (const k of Array.from(floorCache.keys())) {
      if (k.endsWith(`|${fStr}`)) {
        floorCache.delete(k);
        clearCachedFloors(k);
      }
    }
  } else {
    floorCache.clear();
    clearCachedFloors();
  }
  slotCache.clear();
  if (includePhotos) {
    photoCache.clear();
    clearCachedPhotos();
  }
}

// --- API Quản trị (xác thực tại Apps Script) ---
export async function adminLogin(password) {
  return postApi({ action: "adminLogin", password });
}

export async function adminVerify(token) {
  return postApi({ action: "adminVerify", token });
}

export async function adminSaveSettings({ token, settings, news }) {
  const payload = { action: "adminSaveSettings", token, settings };
  if (news !== undefined) payload.news = news;
  return postApi(payload);
}

export async function adminRunSync({ token, target }) {
  return postApi({ action: "adminRunSync", token, target });
}

export async function adminLogout(token) {
  return postApi({ action: "adminLogout", token });
}

// --- API Chỉnh sửa hồ sơ & ảnh (chỉ Admin) ---
export async function adminGetSlotFull({ token, floor, sheetName, stt }) {
  return postApi({ action: "adminGetSlotFull", token, floor, sheetName, stt });
}

export async function adminSaveSlot(payload) {
  return postApi({ action: "adminSaveSlot", ...payload });
}

export async function adminDeleteSlot({ token, floor, sheetName, stt }) {
  return postApi({ action: "adminDeleteSlot", token, floor, sheetName, stt });
}
