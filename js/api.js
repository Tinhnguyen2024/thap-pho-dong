import * as ConfigModule from "./config.js?v=4.8";

const CFG = ConfigModule.CONFIG || {};
const floorCache = new Map();
const slotCache  = new Map();
const photoCache = new Map();

let adminReadContext = { token: "", previewHidden: false };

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

// --- API Công khai ---
export async function fetchServerConfig() {
  return postApi({ action: "getConfig" });
}

export async function searchRecords({ tuKhoa, locThem }) {
  return postApi(withAdminReadCtx({ action: "search", tuKhoa, locThem }));
}

export async function fetchFloorMap(floor, { forceRefresh = false } = {}) {
  const key = String(floor);
  if (!forceRefresh && floorCache.has(key)) {
    return floorCache.get(key);
  }
  const data = await postApi(withAdminReadCtx({ action: "floorMap", floor: key }));
  if (data && data.ok) {
    floorCache.set(key, data);
  }
  return data;
}

export async function fetchSlotDetail({ floor, sheetName, stt }) {
  const key = `${sheetName || floor}|${String(stt || "").toUpperCase()}`;
  if (slotCache.has(key)) {
    return slotCache.get(key);
  }
  const data = await postApi(withAdminReadCtx({ action: "slotDetail", floor, sheetName, stt }));
  if (data && data.ok) {
    slotCache.set(key, data);
  }
  return data;
}

export async function fetchSlotPhoto({ khuVuc, stt, hoTen, phapDanh, sinhPhan, photoRef, source }) {
  const key = `${source}|${khuVuc}|${String(stt || "").toUpperCase()}`;
  if (photoCache.has(key)) {
    return photoCache.get(key);
  }
  const data = await postApi(withAdminReadCtx({
    action: "getPhoto",
    khuVuc,
    stt,
    hoTen,
    phapDanh,
    sinhPhan,
    photoRef,
    source
  }));
  if (data && data.ok) {
    photoCache.set(key, data);
  }
  return data;
}

export function clearAllCaches(floor) {
  if (floor !== undefined) {
    floorCache.delete(String(floor));
  } else {
    floorCache.clear();
  }
  slotCache.clear();
  photoCache.clear();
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
