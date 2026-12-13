import { CONFIG, NEWS_ITEMS } from "./config.js";
import { fetchServerConfig, searchRecords } from "./api.js";
import { createSettingsStore } from "./settings.js";
import { renderError, renderNews, renderResults } from "./ui.js";
import { createTowerMapController } from "./towerMap.js";

const elements = {
  siteTitle: document.getElementById("siteTitle"),
  siteSubtitle: document.getElementById("siteSubtitle"),
  tabButtons: document.querySelectorAll(".tab-btn"),
  sections: document.querySelectorAll(".section"),
  form: document.getElementById("searchForm"),
  tuKhoa: document.getElementById("tuKhoa"),
  locThem: document.getElementById("locThem"),
  btnSubmit: document.getElementById("btnSubmit"),
  errorBox: document.getElementById("errorBox"),
  resultArea: document.getElementById("resultArea"),
  newsArea: document.getElementById("newsArea"),
  towerPanel: document.getElementById("towerPanel"),
  // Cài đặt ẩn/hiện ảnh
  btnOpenSettings: document.getElementById("btnOpenSettings"),
  settingsModal: document.getElementById("settingsModal"),
  btnCloseSettings: document.getElementById("btnCloseSettings"),
  chkShowPhotos: document.getElementById("chkShowPhotos"),
  selPhotoScope: document.getElementById("selPhotoScope"),
  photoScopeRow: document.getElementById("photoScopeRow"),
  serverPhotoStatus: document.getElementById("serverPhotoStatus")
};

let lastSearchData = null;

// 1. Khởi tạo kho cài đặt Ẩn/Hiện ảnh
const settingsStore = createSettingsStore();

// 2. Khởi tạo tiêu đề và mục Thông báo
elements.siteTitle.textContent = CONFIG.SITE_TITLE;
elements.siteSubtitle.textContent = CONFIG.SITE_SUBTITLE;
renderNews(elements.newsArea, NEWS_ITEMS);

if (!CONFIG.ALLOW_USER_PHOTO_TOGGLE) {
  elements.btnOpenSettings.hidden = true;
}

// 3. Đồng bộ giao diện hộp thoại Cài đặt
function syncSettingsUi(snap) {
  const lockedOff = snap.serverPhotoMode === "OFF";
  const serverSearchOnly = snap.serverPhotoMode === "SEARCH_ONLY";

  elements.chkShowPhotos.checked = !lockedOff && snap.showPhotos;
  elements.chkShowPhotos.disabled = lockedOff;

  elements.selPhotoScope.value = serverSearchOnly ? "search_only" : snap.photoScope;
  elements.selPhotoScope.disabled = lockedOff || !snap.showPhotos || serverSearchOnly;
  elements.photoScopeRow.style.opacity = elements.selPhotoScope.disabled ? "0.6" : "1";

  elements.serverPhotoStatus.classList.toggle("locked", lockedOff);
  if (lockedOff) {
    elements.serverPhotoStatus.innerHTML =
      "<strong>🔒 Trạng thái máy chủ:</strong> Quản trị viên đang bật chế độ <strong>KHÓA ẨN ẢNH</strong> (hoặc chưa gắn thư mục ảnh Drive). Khi bật khóa này, ảnh sẽ không hiển thị trên mọi thiết bị.";
  } else if (serverSearchOnly) {
    elements.serverPhotoStatus.innerHTML =
      "<strong>🛡️ Trạng thái máy chủ:</strong> Chỉ cho phép hiện ảnh khi <strong>Tìm kiếm</strong> (tự động ẩn ảnh khi bấm xem dạo trên Sơ đồ 2D).";
  } else {
    elements.serverPhotoStatus.innerHTML =
      "<strong>✅ Trạng thái máy chủ:</strong> Đang cho phép hiển thị ảnh từ Google Drive riêng tư. Bạn có thể tùy chọn ẩn hoặc hiện ảnh bằng công tắc phía trên.";
  }
}

settingsStore.subscribe((snap) => {
  syncSettingsUi(snap);
  if (lastSearchData) {
    renderResults(elements.resultArea, lastSearchData, {
      showPhoto: settingsStore.shouldDisplayPhoto("search")
    });
  }
});

syncSettingsUi(settingsStore.getSnapshot());

// Lấy cấu hình quyền ảnh từ máy chủ ngay khi mở trang
fetchServerConfig()
  .then((res) => {
    if (res && res.ok && res.photoServerMode) {
      settingsStore.setServerPhotoMode(res.photoServerMode);
    }
  })
  .catch(() => {});

// Bắt sự kiện hộp thoại Cài đặt
elements.btnOpenSettings.addEventListener("click", () => {
  syncSettingsUi(settingsStore.getSnapshot());
  elements.settingsModal.hidden = false;
});
elements.btnCloseSettings.addEventListener("click", () => {
  elements.settingsModal.hidden = true;
});
elements.settingsModal.addEventListener("click", (e) => {
  if (e.target.dataset.closeSettings === "true") {
    elements.settingsModal.hidden = true;
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !elements.settingsModal.hidden) {
    elements.settingsModal.hidden = true;
  }
});
elements.chkShowPhotos.addEventListener("change", (e) => {
  settingsStore.setShowPhotos(e.target.checked);
});
elements.selPhotoScope.addEventListener("change", (e) => {
  settingsStore.setPhotoScope(e.target.value);
});

// 4. Khởi tạo module Sơ đồ Tháp 6 tầng 2D
const towerMap = createTowerMapController({
  breadcrumbEl: document.getElementById("mapBreadcrumb"),
  toolbarActionsEl: document.getElementById("mapToolbarActions"),
  legendEl: document.getElementById("mapLegend"),
  stageEl: document.getElementById("towerStage"),
  modalEl: document.getElementById("slotModal"),
  modalTitleEl: document.getElementById("slotModalTitle"),
  modalBodyEl: document.getElementById("slotModalBody"),
  closeModalBtn: document.getElementById("btnCloseModal"),
  settingsStore
});

// 5. Chuyển đổi Tab
elements.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.tab;
    elements.sections.forEach((sec) => sec.classList.toggle("active", sec.id === targetId));
    elements.tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

// 6. Xử lý tìm kiếm bên cột trái & đồng bộ đánh dấu lên Sơ đồ 2D
elements.form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const tuKhoa = elements.tuKhoa.value.trim();
  const locThem = elements.locThem.value.trim();

  elements.btnSubmit.disabled = true;
  elements.btnSubmit.textContent = "Đang tra cứu hồ sơ...";
  elements.errorBox.innerHTML = "";
  elements.resultArea.innerHTML = "";
  lastSearchData = null;

  try {
    const data = await searchRecords({ tuKhoa, locThem });
    if (data && data.photoServerMode) {
      settingsStore.setServerPhotoMode(data.photoServerMode);
    }
    if (!data.ok) {
      renderError(elements.errorBox, data.msg);
      towerMap.setSearchHighlights([]);
      return;
    }

    lastSearchData = data;
    renderResults(elements.resultArea, data, {
      showPhoto: settingsStore.shouldDisplayPhoto("search")
    });
    towerMap.setSearchHighlights(data.records || []);
  } catch (err) {
    renderError(
      elements.errorBox,
      "Không thể kết nối máy chủ tra cứu. Vui lòng kiểm tra mạng và thử lại."
    );
  } finally {
    elements.btnSubmit.disabled = false;
    elements.btnSubmit.textContent = "Tra cứu thông tin";
  }
});

// 7. Bấm "Xem vị trí trên sơ đồ 2D" ở thẻ kết quả
elements.resultArea.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-locate-floor]");
  if (!btn) return;

  const floor = btn.dataset.locateFloor;
  const zone  = btn.dataset.locateZone;
  const stt   = btn.dataset.locateStt;

  towerMap.openFloor(floor, { targetZone: zone, focusStt: stt });
  elements.towerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
});
