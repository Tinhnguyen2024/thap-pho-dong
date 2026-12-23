import * as ConfigModule from "./config.js?v=4.14";

const CFG = ConfigModule.CONFIG || {};
const DEFAULT_NEWS = ConfigModule.FALLBACK_NEWS || ConfigModule.NEWS_ITEMS || [
  {
    date: "THÔNG BÁO",
    title: "Hướng dẫn tra cứu vị trí & xem sơ đồ Tháp",
    body: "Quý Phật tử có thể tra cứu nhanh bằng Họ tên (không cần dấu) ở ô tìm kiếm, hoặc nhấn trực tiếp vào từng Tầng trên mô hình Tháp 2D để xem thông tin chi tiết."
  }
];

function normalizeFloorArray(arr) {
  if (!Array.isArray(arr)) return [];
  const clean = [];
  arr.forEach((v) => {
    const n = parseInt(String(v || "").replace(/\D/g, ""), 10);
    if (!isNaN(n) && n >= 1 && n <= 20) {
      const s = String(n);
      if (!clean.includes(s)) clean.push(s);
    }
  });
  clean.sort((a, b) => Number(a) - Number(b));
  return clean;
}

const ALLOW_MAP_2D_STORAGE_KEY = "thapPhoDong_allowMap2D_v1";
const MONK_SILENT_AFTER_FOUND_KEY = "thapPhoDong_monkSilentAfterFound_v1";

function loadLocalAllowMap2D() {
  try {
    return localStorage.getItem(ALLOW_MAP_2D_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveLocalAllowMap2D(val) {
  try {
    localStorage.setItem(ALLOW_MAP_2D_STORAGE_KEY, val ? "1" : "0");
  } catch {}
}

function loadLocalMonkSilentAfterFound() {
  try {
    const raw = localStorage.getItem(MONK_SILENT_AFTER_FOUND_KEY);
    if (raw === null) return true; // Mặc định im lặng (không hiện bong bóng) sau khi đã tìm thấy & phóng to ô
    return raw === "1";
  } catch {
    return true;
  }
}

function saveLocalMonkSilentAfterFound(val) {
  try {
    localStorage.setItem(MONK_SILENT_AFTER_FOUND_KEY, val ? "1" : "0");
  } catch {}
}

export function createAppStateStore() {
  const listeners = new Set();

  const state = {
    photoMode: "ALL",
    photoDeliveryMode: "DIRECT",
    photoFolderReady: true,
    skipPhotoFloors: [],
    hideEmptyPhotoFrame: false,
    showFeeVisit: true,
    showMap2D: true,
    allowMap2D: loadLocalAllowMap2D(),
    monkSilentAfterFound: loadLocalMonkSilentAfterFound(),
    hiddenFloors: [],
    lockedFloors: [],
    lockedDisplayMode: "POPUP",
    lockedTierLabel: "Tăng Chúng Chùa",
    lockedNoticeMsg: "Tăng Chúng Chùa mới được xem.",
    specialFloors: ["6"],
    f6DaiPrefix: "DÃI",
    adminPreviewHidden: false,
    isAdminLoggedIn: false,
    adminSettings: null,
    maxResults: 15,
    totalFloors: Number(CFG.TOTAL_FLOORS) || 6,
    mapDisplayMode: "FIT",
    showHumanScale: true,
    personHeightCm: 170,
    shelfHeightCm: 11,
    baseHeightCm: 10,
    siteTitle: CFG.SITE_TITLE || "THÁP PHỔ ĐỒNG",
    siteSubtitle: CFG.SITE_SUBTITLE || "Cổng Thông Tin, Tra Cứu & Sơ Đồ 2D Trực Tuyến",
    searchLbl1: "Họ Tên",
    searchPh1: "Nhập tên, mã vị trí hoặc SĐT...",
    searchHint1: "Không cần dấu, tìm từ 1 chữ.",
    searchLbl2: "Lọc thêm",
    searchPh2: "Năm mất, tầng hoặc SĐT (tùy chọn)...",
    searchHint2: "Bỏ trống nếu không cần lọc.",
    news: DEFAULT_NEWS
  };

  function notify() {
    const snap = getSnapshot();
    listeners.forEach((fn) => fn(snap));
  }

  function getSnapshot() {
    return {
      ...state,
      hiddenFloors: [...state.hiddenFloors],
      lockedFloors: [...state.lockedFloors],
      skipPhotoFloors: [...state.skipPhotoFloors],
      specialFloors: [...state.specialFloors],
      adminSettings: state.adminSettings ? { ...state.adminSettings } : null,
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
    assign("photoDeliveryMode", srvSettings.photoDeliveryMode);
    assign("photoFolderReady", srvSettings.photoFolderReady);
    assign("hideEmptyPhotoFrame", srvSettings.hideEmptyPhotoFrame);
    assign("showFeeVisit", srvSettings.showFeeVisit);
    assign("showMap2D", srvSettings.showMap2D);
    if (srvSettings.allowMap2D !== undefined) {
      const nextAllow2D = Boolean(srvSettings.allowMap2D);
      saveLocalAllowMap2D(nextAllow2D);
      assign("allowMap2D", nextAllow2D);
    }
    if (srvSettings.monkSilentAfterFound !== undefined) {
      const nextSilent = Boolean(srvSettings.monkSilentAfterFound);
      saveLocalMonkSilentAfterFound(nextSilent);
      assign("monkSilentAfterFound", nextSilent);
    }
    assign("maxResults", srvSettings.maxResults);
    assign("totalFloors", srvSettings.totalFloors);
    assign("mapDisplayMode", srvSettings.mapDisplayMode);
    assign("showHumanScale", srvSettings.showHumanScale);
    assign("personHeightCm", srvSettings.personHeightCm);
    assign("shelfHeightCm", srvSettings.shelfHeightCm);
    assign("baseHeightCm", srvSettings.baseHeightCm);
    assign("siteTitle", srvSettings.siteTitle);
    assign("siteSubtitle", srvSettings.siteSubtitle);
    assign("searchLbl1", srvSettings.searchLbl1);
    assign("searchPh1", srvSettings.searchPh1);
    assign("searchHint1", srvSettings.searchHint1);
    assign("searchLbl2", srvSettings.searchLbl2);
    assign("searchPh2", srvSettings.searchPh2);
    assign("searchHint2", srvSettings.searchHint2);
    assign("f6DaiPrefix", srvSettings.f6DaiPrefix);
    assign("lockedDisplayMode", srvSettings.lockedDisplayMode);
    assign("lockedTierLabel", srvSettings.lockedTierLabel);
    assign("lockedNoticeMsg", srvSettings.lockedNoticeMsg);

    if (Array.isArray(srvSettings.hiddenFloors)) {
      const nextHidden = normalizeFloorArray(srvSettings.hiddenFloors);
      if (nextHidden.join(",") !== state.hiddenFloors.join(",")) {
        state.hiddenFloors = nextHidden;
        changed = true;
      }
    }

    if (Array.isArray(srvSettings.lockedFloors)) {
      const nextLocked = normalizeFloorArray(srvSettings.lockedFloors).filter(
        (f) => !state.hiddenFloors.includes(f)
      );
      if (nextLocked.join(",") !== state.lockedFloors.join(",")) {
        state.lockedFloors = nextLocked;
        changed = true;
      }
    }

    if (Array.isArray(srvSettings.skipPhotoFloors)) {
      const nextSkip = normalizeFloorArray(srvSettings.skipPhotoFloors);
      if (nextSkip.join(",") !== state.skipPhotoFloors.join(",")) {
        state.skipPhotoFloors = nextSkip;
        changed = true;
      }
    }

    if (Array.isArray(srvSettings.specialFloors)) {
      const nextSpec = normalizeFloorArray(srvSettings.specialFloors);
      if (nextSpec.join(",") !== state.specialFloors.join(",")) {
        state.specialFloors = nextSpec;
        changed = true;
      }
    }

    if (changed) notify();
  }

  function applyAdminSettings(adm) {
    if (!adm || typeof adm !== "object") return;
    state.adminSettings = { ...adm };
    applyServerSettings(adm);
  }

  function applyServerNews(newsList) {
    if (!Array.isArray(newsList)) return;
    state.news = newsList.length > 0 ? newsList : DEFAULT_NEWS;
    notify();
  }

  function setAdminLoggedIn(loggedIn) {
    const val = Boolean(loggedIn);
    if (state.isAdminLoggedIn !== val) {
      state.isAdminLoggedIn = val;
      if (!val) state.adminSettings = null;
      notify();
    }
  }

  function setAdminPreviewHidden(enabled) {
    const val = Boolean(enabled);
    if (state.adminPreviewHidden !== val) {
      state.adminPreviewHidden = val;
      notify();
    }
  }

  function isSpecialFloor(floorOrSheet) {
    const m = String(floorOrSheet || "").match(/\d+/);
    if (!m) return false;
    return state.specialFloors.includes(String(parseInt(m[0], 10)));
  }

  function isFloorHiddenForPublic(floorNum) {
    return state.hiddenFloors.includes(String(floorNum));
  }

  function isFloorLockedForPublic(floorNum) {
    const fStr = String(floorNum);
    return !state.hiddenFloors.includes(fStr) && state.lockedFloors.includes(fStr);
  }

  // Tầng có hiển thị trên mô hình Tháp 2D không (KHÓA vẫn luôn hiển thị!)
  function isFloorVisible(floorNum) {
    if (state.adminPreviewHidden) return true;
    return !isFloorHiddenForPublic(floorNum);
  }

  // Người dùng hiện tại có được phép vào xem dữ liệu tầng này không
  function canEnterFloor(floorNum) {
    if (!isFloorVisible(floorNum)) return false;
    if (isFloorLockedForPublic(floorNum) && !state.isAdminLoggedIn) return false;
    return true;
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

  function setAllowMap2D(enabled) {
    const val = Boolean(enabled);
    saveLocalAllowMap2D(val);
    if (state.allowMap2D !== val) {
      state.allowMap2D = val;
      notify();
    }
  }

  function setMonkSilentAfterFound(enabled) {
    const val = Boolean(enabled);
    saveLocalMonkSilentAfterFound(val);
    if (state.monkSilentAfterFound !== val) {
      state.monkSilentAfterFound = val;
      notify();
    }
  }

  return {
    getSnapshot,
    applyServerSettings,
    applyAdminSettings,
    applyServerNews,
    setAdminLoggedIn,
    setAdminPreviewHidden,
    setAllowMap2D,
    setMonkSilentAfterFound,
    isSpecialFloor,
    isFloorHiddenForPublic,
    isFloorLockedForPublic,
    isFloorVisible,
    canEnterFloor,
    shouldDisplayPhoto,
    subscribe
  };
}
