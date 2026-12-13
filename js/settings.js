import * as ConfigModule from "./config.js?v=4.1";

const CFG = ConfigModule.CONFIG || {};
const DEFAULT_NEWS = ConfigModule.FALLBACK_NEWS || ConfigModule.NEWS_ITEMS || [
  {
    date: "THÔNG BÁO",
    title: "Hướng dẫn tra cứu vị trí & xem sơ đồ Tháp 6 tầng",
    body: "Quý Phật tử có thể tra cứu nhanh bằng Họ tên (không cần dấu) ở ô tìm kiếm, hoặc nhấn trực tiếp vào từng Tầng trên mô hình Tháp 2D để xem thông tin chi tiết."
  }
];

/**
 * Kho lưu cấu hình tập trung đồng bộ từ máy chủ Google Sheets (sheet CAI_DAT & THONG_BAO).
 * Tương thích ngược với mọi bản js/config.js cũ.
 */
export function createAppStateStore() {
  const listeners = new Set();

  const state = {
    photoMode: "ALL",
    photoFolderReady: true,
    showFeeVisit: true,
    showMap2D: true,
    maxResults: 15,
    totalFloors: Number(CFG.TOTAL_FLOORS) || 6,
    siteTitle: CFG.SITE_TITLE || "THÁP PHỔ ĐỒNG",
    siteSubtitle: CFG.SITE_SUBTITLE || "Cổng Thông Tin, Tra Cứu & Sơ Đồ 2D Trực Tuyến",
    news: DEFAULT_NEWS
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
    state.news = newsList.length > 0 ? newsList : DEFAULT_NEWS;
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
