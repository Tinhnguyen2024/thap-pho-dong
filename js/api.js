import { CONFIG } from "./config.js";

const floorCache = new Map();
const slotCache  = new Map();
const photoCache = new Map();

async function postApi(payload) {
  const res = await fetch(CONFIG.API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchServerConfig() {
  return postApi({ action: "getConfig" });
}

export async function searchRecords({ tuKhoa, locThem }) {
  return postApi({ action: "search", tuKhoa, locThem });
}

export async function fetchFloorMap(floor, { forceRefresh = false } = {}) {
  const key = String(floor);
  if (!forceRefresh && floorCache.has(key)) {
    return floorCache.get(key);
  }
  const data = await postApi({ action: "floorMap", floor: key });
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
  const data = await postApi({ action: "slotDetail", floor, sheetName, stt });
  if (data && data.ok) {
    slotCache.set(key, data);
  }
  return data;
}

export async function fetchSlotPhoto({ khuVuc, stt, hoTen, photoRef, source }) {
  const key = `${source}|${khuVuc}|${String(stt || "").toUpperCase()}`;
  if (photoCache.has(key)) {
    return photoCache.get(key);
  }
  const data = await postApi({
    action: "getPhoto",
    khuVuc,
    stt,
    hoTen,
    photoRef,
    source
  });
  if (data && data.ok) {
    photoCache.set(key, data);
  }
  return data;
}

export function clearFloorCache(floor) {
  if (floor !== undefined) {
    floorCache.delete(String(floor));
  } else {
    floorCache.clear();
  }
  slotCache.clear();
  photoCache.clear();
}
