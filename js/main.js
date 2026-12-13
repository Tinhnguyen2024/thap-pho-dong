import { fetchServerConfig, searchRecords } from "./api.js?v=4.3";
import { createAppStateStore } from "./settings.js?v=4.3";
import { renderError, renderNews, renderResults } from "./ui.js?v=4.3";
import { createTowerMapController } from "./towerMap.js?v=4.3";
import { createAdminController } from "./admin.js?v=4.3";

const elements = {
  siteTitle: document.getElementById("siteTitle"),
  siteSubtitle: document.getElementById("siteSubtitle"),
  tabTraCuuBtn: document.getElementById("tabTraCuuBtn"),
  tabButtons: document.querySelectorAll(".tab-btn"),
  sections: document.querySelectorAll(".section"),
  workspaceGrid: document.getElementById("workspaceGrid"),
  form: document.getElementById("searchForm"),
  tuKhoa: document.getElementById("tuKhoa"),
  locThem: document.getElementById("locThem"),
  btnSubmit: document.getElementById("btnSubmit"),
  errorBox: document.getElementById("errorBox"),
  resultArea: document.getElementById("resultArea"),
  newsArea: document.getElementById("newsArea"),
  towerPanel: document.getElementById("towerPanel")
};

let lastSearchData = null;

const appStore = createAppStateStore();

function applyAppUi(snap) {
  elements.siteTitle.textContent = snap.siteTitle;
  elements.siteSubtitle.textContent = snap.siteSubtitle;
  document.title = snap.showMap2D
    ? `${snap.siteTitle} - Tra Cứu & Sơ Đồ 2D`
    : `${snap.siteTitle} - Tra Cứu Hồ Sơ`;

  elements.tabTraCuuBtn.textContent = snap.showMap2D ? "Tra cứu & Sơ đồ 2D" : "Tra cứu hồ sơ";
  elements.towerPanel.hidden = !snap.showMap2D;
  elements.workspaceGrid.classList.toggle("single-col", !snap.showMap2D);

  renderNews(elements.newsArea, snap.news);

  if (lastSearchData) {
    const filteredRecords = (lastSearchData.records || []).filter((rec) => {
      const m = String(rec.khuVuc || "").match(/\d+/);
      return !m || appStore.isFloorVisible(parseInt(m[0], 10));
    });
    if (filteredRecords.length === 0) {
      elements.resultArea.innerHTML = "";
    } else {
      renderResults(
        elements.resultArea,
        { ...lastSearchData, records: filteredRecords, totalFound: filteredRecords.length },
        {
          showPhoto: appStore.shouldDisplayPhoto("search"),
          hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
          showFeeVisit: snap.showFeeVisit,
          showLocateBtn: snap.showMap2D
        }
      );
    }
  }
}

appStore.subscribe(applyAppUi);
applyAppUi(appStore.getSnapshot());

fetchServerConfig()
  .then((res) => {
    if (res && res.ok) {
      if (res.settings) appStore.applyServerSettings(res.settings);
      else if (res.photoServerMode) appStore.applyServerSettings({ photoMode: res.photoServerMode });
      if (Array.isArray(res.news)) appStore.applyServerNews(res.news);
    }
  })
  .catch(() => {});

const towerMap = createTowerMapController({
  breadcrumbEl: document.getElementById("mapBreadcrumb"),
  toolbarActionsEl: document.getElementById("mapToolbarActions"),
  legendEl: document.getElementById("mapLegend"),
  stageEl: document.getElementById("towerStage"),
  modalEl: document.getElementById("slotModal"),
  modalTitleEl: document.getElementById("slotModalTitle"),
  modalBodyEl: document.getElementById("slotModalBody"),
  closeModalBtn: document.getElementById("btnCloseModal"),
  appStore
});

createAdminController({
  titleTriggerEl: elements.siteTitle,
  navAdminBtn: document.getElementById("btnOpenAdminPanel"),
  modalEl: document.getElementById("adminModal"),
  closeBtn: document.getElementById("btnCloseAdmin"),
  loginView: document.getElementById("adminLoginView"),
  panelView: document.getElementById("adminPanelView"),
  loginForm: document.getElementById("adminLoginForm"),
  passwordInput: document.getElementById("adminPasswordInput"),
  loginBtn: document.getElementById("btnAdminLogin"),
  loginMsgEl: document.getElementById("adminLoginMsg"),
  statusMsgEl: document.getElementById("adminStatusMsg"),
  settingsForm: document.getElementById("adminSettingsForm"),
  photoForm: document.getElementById("adminPhotoForm"),
  photoModeSelect: document.getElementById("admPhotoMode"),
  photoFolderHint: document.getElementById("admPhotoFolderHint"),
  hideEmptyPhotoChk: document.getElementById("admHideEmptyPhoto"),
  photoFolderIdInput: document.getElementById("admPhotoFolderId"),
  photoFloorsGridEl: document.getElementById("admPhotoFloorsGrid"),
  photoTemplateInput: document.getElementById("admPhotoTemplate"),
  resetPhotoTplBtn: document.getElementById("btnResetPhotoTpl"),
  photoTokenChipsEl: document.getElementById("photoTokenChips"),
  photoPathPreviewEl: document.getElementById("photoPathPreview"),
  floorPhotoRulesInput: document.getElementById("admFloorPhotoRules"),
  savePhotoBtn: document.getElementById("btnSavePhotoSettings"),
  showFeeVisitChk: document.getElementById("admShowFeeVisit"),
  showMap2DChk: document.getElementById("admShowMap2D"),
  totalFloorsInput: document.getElementById("admTotalFloors"),
  maxResultsInput: document.getElementById("admMaxResults"),
  floorsGridEl: document.getElementById("admFloorsGrid"),
  showAllFloorsBtn: document.getElementById("btnShowAllFloors"),
  hideAllFloorsBtn: document.getElementById("btnHideAllFloors"),
  previewHiddenChk: document.getElementById("admPreviewHidden"),
  siteTitleInput: document.getElementById("admSiteTitle"),
  siteSubtitleInput: document.getElementById("admSiteSubtitle"),
  saveSettingsBtn: document.getElementById("btnSaveAdminSettings"),
  newsListEl: document.getElementById("adminNewsList"),
  addNewsBtn: document.getElementById("btnAddNewsItem"),
  saveNewsBtn: document.getElementById("btnSaveNews"),
  syncStatsEl: document.getElementById("adminSyncStats"),
  logoutBtn: document.getElementById("btnAdminLogout"),
  appStore,
  onSettingsUpdated: () => {
    applyAppUi(appStore.getSnapshot());
  }
});

elements.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.tab;
    elements.sections.forEach((sec) => sec.classList.toggle("active", sec.id === targetId));
    elements.tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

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
    if (data && data.settings) {
      appStore.applyServerSettings(data.settings);
    } else if (data && data.photoServerMode) {
      appStore.applyServerSettings({ photoMode: data.photoServerMode });
    }
    if (!data.ok) {
      renderError(elements.errorBox, data.msg);
      towerMap.setSearchHighlights([]);
      return;
    }

    lastSearchData = data;
    const snap = appStore.getSnapshot();
    renderResults(elements.resultArea, data, {
      showPhoto: appStore.shouldDisplayPhoto("search"),
      hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
      showFeeVisit: snap.showFeeVisit,
      showLocateBtn: snap.showMap2D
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

elements.resultArea.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-locate-floor]");
  if (!btn) return;

  const floor = btn.dataset.locateFloor;
  const zone  = btn.dataset.locateZone;
  const stt   = btn.dataset.locateStt;

  towerMap.openFloor(floor, { targetZone: zone, focusStt: stt });
  elements.towerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
});
