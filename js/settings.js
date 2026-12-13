import { CONFIG, FALLBACK_NEWS } from "./config.js";

/**
 * Kho lưu cấu hình tập trung đồng bộ từ máy chủ Google Sheets (sheet CAI_DAT & THONG_BAO).
 * Người xem bình thường không có nút tự thay đổi cài đặt; chỉ Quản trị viên mới chỉnh được.
 */
export function createAppStateStore() {
  const listeners = new Set();

  const state = {
    photoMode: "ALL",        // "ALL" | "SEARCH_ONLY" | "OFF"
    photoFolderReady: true,
    showFeeVisit: true,
    showMap2D: true,
    maxResults: 15,
    totalFloors: CONFIG.TOTAL_FLOORS,
    siteTitle: CONFIG.SITE_TITLE,
    siteSubtitle: CONFIG.SITE_SUBTITLE,
    news: FALLBACK_NEWS
  };

  function notify() {
    const snap = getSnapshot();
    listeners.forEach((fn) => fn(snap));
  }

  function getSnapshot() {
    return {
      ...state,
      news: Array.isArray(state.news) ? [...state.news] : []
    };
  }

  function applyServerSettings(srvSettings) {
    if (!srvSettings || typeof srvSettings !== "object") return;
    let changed = false;

    const assign = (key, val) => {
      if (val !== undefined && state[key] !== val) {
        state[key] = val;
        changed = true;
      }
    };

    assign("photoMode", srvSettings.photoMode);
    assign("photoFolderReady", srvSettings.photoFolderReady);
    assign("showFeeVisit", srvSettings.showFeeVisit);
    assign("showMap2D", srvSettings.showMap2D);
    assign("maxResults", srvSettings.maxResults);
    assign("totalFloors", srvSettings.totalFloors);
    assign("siteTitle", srvSettings.siteTitle);
    assign("siteSubtitle", srvSettings.siteSubtitle);

    if (changed) notify();
  }

  function applyServerNews(newsList) {
    if (!Array.isArray(newsList)) return;
    state.news = newsList.length > 0 ? newsList : FALLBACK_NEWS;
    notify();
  }

  function shouldDisplayPhoto(source = "search") {
    if (state.photoMode === "OFF") return false;
    if (state.photoMode === "SEARCH_ONLY" && source === "map") return false;
    return true;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getSnapshot,
    applyServerSettings,
    applyServerNews,
    shouldDisplayPhoto,
    subscribe
  };
}
