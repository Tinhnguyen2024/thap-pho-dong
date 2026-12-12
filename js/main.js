import { CONFIG, NEWS_ITEMS } from "./config.js";
import { searchRecords } from "./api.js";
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
  towerPanel: document.getElementById("towerPanel")
};

// 1. Khởi tạo tiêu đề và mục Thông báo
elements.siteTitle.textContent = CONFIG.SITE_TITLE;
elements.siteSubtitle.textContent = CONFIG.SITE_SUBTITLE;
renderNews(elements.newsArea, NEWS_ITEMS);

// 2. Khởi tạo module Sơ đồ Tháp 6 tầng 2D
const towerMap = createTowerMapController({
  breadcrumbEl: document.getElementById("mapBreadcrumb"),
  toolbarActionsEl: document.getElementById("mapToolbarActions"),
  legendEl: document.getElementById("mapLegend"),
  stageEl: document.getElementById("towerStage"),
  modalEl: document.getElementById("slotModal"),
  modalTitleEl: document.getElementById("slotModalTitle"),
  modalBodyEl: document.getElementById("slotModalBody"),
  closeModalBtn: document.getElementById("btnCloseModal")
});

// 3. Chuyển đổi Tab
elements.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.tab;
    elements.sections.forEach((sec) => sec.classList.toggle("active", sec.id === targetId));
    elements.tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

// 4. Xử lý tìm kiếm bên cột trái & đồng bộ đánh dấu lên Sơ đồ 2D
elements.form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const tuKhoa = elements.tuKhoa.value.trim();
  const locThem = elements.locThem.value.trim();

  elements.btnSubmit.disabled = true;
  elements.btnSubmit.textContent = "Đang tra cứu hồ sơ...";
  elements.errorBox.innerHTML = "";
  elements.resultArea.innerHTML = "";

  try {
    const data = await searchRecords({ tuKhoa, locThem });
    if (!data.ok) {
      renderError(elements.errorBox, data.msg);
      towerMap.setSearchHighlights([]);
      return;
    }
    renderResults(elements.resultArea, data);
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

// 5. Bấm "Xem vị trí trên sơ đồ 2D" ở thẻ kết quả -> nhảy thẳng tới Tầng / Cửa / Ô đó
elements.resultArea.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-locate-floor]");
  if (!btn) return;

  const floor = btn.dataset.locateFloor;
  const zone  = btn.dataset.locateZone;
  const stt   = btn.dataset.locateStt;

  towerMap.openFloor(floor, { targetZone: zone, focusStt: stt });
  elements.towerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
});
