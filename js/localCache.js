/**
 * Bộ nhớ đệm bền vững trên trình duyệt (IndexedDB + localStorage) cho Hướng A:
 * - Lưu ảnh Base64 đã tải (tối đa 600 ảnh, giữ 14 ngày) -> lần sau hiện 0ms ngay cả khi F5.
 * - Lưu sơ đồ 2D các tầng (giữ 10 phút, tự xóa khi bấm Làm mới hoặc Admin sửa).
 * - Lưu cấu hình công khai (tiêu đề, nhãn tìm kiếm, tầng khóa) vào localStorage để vẽ ngay lập tức.
 */
const DB_NAME = "thapPhoDong_cache_v1";
const DB_VER = 1;
const STORE_PHOTOS = "photos";
const STORE_FLOORS = "floors";
const CFG_LS_KEY = "thapPhoDong_cfg_v1";

const PHOTO_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 ngày
const PHOTO_MAX_ITEMS = 600;
const FLOOR_TTL_MS = 10 * 60 * 1000; // 10 phút

let dbPromise = null;

function openCacheDb() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined") {
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          const st = db.createObjectStore(STORE_PHOTOS, { keyPath: "key" });
          st.createIndex("ts", "ts", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_FLOORS)) {
          db.createObjectStore(STORE_FLOORS, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGet(storeName, key) {
  return openCacheDb().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  });
}

function idbPut(storeName, record) {
  return openCacheDb().then((db) => {
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  });
}

function idbDelete(storeName, key) {
  return openCacheDb().then((db) => {
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    });
  });
}

function idbClear(storeName) {
  return openCacheDb().then((db) => {
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    });
  });
}

let pruneScheduled = false;
function schedulePhotoPrune() {
  if (pruneScheduled) return;
  pruneScheduled = true;
  setTimeout(async () => {
    pruneScheduled = false;
    const db = await openCacheDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_PHOTOS, "readwrite");
      const store = tx.objectStore(STORE_PHOTOS);
      const countReq = store.count();
      countReq.onsuccess = () => {
        const total = countReq.result || 0;
        if (total <= PHOTO_MAX_ITEMS) return;
        let toRemove = total - Math.floor(PHOTO_MAX_ITEMS * 0.85);
        const idx = store.index("ts");
        const cursorReq = idx.openCursor();
        cursorReq.onsuccess = (ev) => {
          const cursor = ev.target.result;
          if (cursor && toRemove > 0) {
            cursor.delete();
            toRemove--;
            cursor.continue();
          }
        };
      };
    } catch (e) {}
  }, 3000);
}

export async function getCachedPhoto(key) {
  if (!key) return "";
  const rec = await idbGet(STORE_PHOTOS, key);
  if (!rec || !rec.dataUrl) return "";
  if (Date.now() - (rec.ts || 0) > PHOTO_TTL_MS) {
    idbDelete(STORE_PHOTOS, key);
    return "";
  }
  return rec.dataUrl;
}

export async function setCachedPhoto(key, dataUrl) {
  if (!key || !dataUrl) return;
  await idbPut(STORE_PHOTOS, { key, dataUrl, ts: Date.now() });
  schedulePhotoPrune();
}

export function clearCachedPhotos() {
  return idbClear(STORE_PHOTOS);
}

export async function getCachedFloor(key) {
  if (!key) return null;
  const rec = await idbGet(STORE_FLOORS, key);
  if (!rec || !rec.data) return null;
  if (Date.now() - (rec.ts || 0) > FLOOR_TTL_MS) {
    idbDelete(STORE_FLOORS, key);
    return null;
  }
  return rec.data;
}

export async function setCachedFloor(key, data) {
  if (!key || !data) return;
  await idbPut(STORE_FLOORS, { key, data, ts: Date.now() });
}

export function clearCachedFloors(key) {
  if (key) return idbDelete(STORE_FLOORS, key);
  return idbClear(STORE_FLOORS);
}

export function loadCachedSiteConfig() {
  try {
    const raw = localStorage.getItem(CFG_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

export function saveCachedSiteConfig({ settings, news }) {
  try {
    const prev = loadCachedSiteConfig() || {};
    const next = {
      settings: settings || prev.settings || null,
      news: Array.isArray(news) ? news : (prev.news || null),
      ts: Date.now()
    };
    localStorage.setItem(CFG_LS_KEY, JSON.stringify(next));
  } catch (e) {}
}
