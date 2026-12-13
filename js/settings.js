import { CONFIG } from "./config.js";

const STORAGE_KEY = "thapPhoDong_settings_v1";

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

export function createSettingsStore() {
  const saved = loadSaved();
  const listeners = new Set();

  const state = {
    showPhotos: typeof saved.showPhotos === "boolean" ? saved.showPhotos : CONFIG.SHOW_PHOTOS_DEFAULT,
    photoScope: saved.photoScope || CONFIG.PHOTO_SCOPE_DEFAULT, // "all" | "search_only"
    serverPhotoMode: "ALL" // "ALL" | "SEARCH_ONLY" | "OFF" (đồng bộ từ Google Apps Script)
  };

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ showPhotos: state.showPhotos, photoScope: state.photoScope })
      );
    } catch (e) {}
  }

  function notify() {
    listeners.forEach((fn) => fn(getSnapshot()));
  }

  function getSnapshot() {
    return { ...state };
  }

  function setShowPhotos(val) {
    state.showPhotos = Boolean(val);
    persist();
    notify();
  }

  function setPhotoScope(scope) {
    state.photoScope = scope === "search_only" ? "search_only" : "all";
    persist();
    notify();
  }

  function setServerPhotoMode(mode) {
    const clean = String(mode || "").toUpperCase();
    if (!["ALL", "SEARCH_ONLY", "OFF"].includes(clean)) return;
    if (state.serverPhotoMode !== clean) {
      state.serverPhotoMode = clean;
      notify();
    }
  }

  // Kiểm tra thực tế một ngữ cảnh ("search" | "map") có được phép hiện ảnh không
  function shouldDisplayPhoto(source = "search") {
    if (state.serverPhotoMode === "OFF") return false;
    if (state.serverPhotoMode === "SEARCH_ONLY" && source === "map") return false;
    if (!state.showPhotos) return false;
    if (state.photoScope === "search_only" && source === "map") return false;
    return true;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getSnapshot,
    setShowPhotos,
    setPhotoScope,
    setServerPhotoMode,
    shouldDisplayPhoto,
    subscribe
  };
}
