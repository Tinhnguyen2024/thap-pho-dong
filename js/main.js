import { fetchServerConfig, searchRecords } from "./api.js?v=4.4";
import { createAppStateStore } from "./settings.js?v=4.4";
import { renderError, renderNews, renderResults } from "./ui.js?v=4.4";
import { createTowerMapController } from "./towerMap.js?v=4.4";
import { createAdminController } from "./admin.js?v=4.4";
import { createRecordEditorController } from "./recordEditor.js?v=4.4";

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
          showLocateBtn: snap.showMap2D,
          isAdmin: snap.isAdminLoggedIn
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

const adminCtrl = createAdminController({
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
  exportXlsxBtn: document.getElementById("btnAdminExportXlsx"),
  logoutBtn: document.getElementById("btnAdminLogout"),
  appStore,
  onSettingsUpdated: () => {
    applyAppUi(appStore.getSnapshot());
  }
});

const recordEditor = createRecordEditorController({
  modalEl: document.getElementById("recordEditorModal"),
  titleEl: document.getElementById("editorModalTitle"),
  closeBtn: document.getElementById("btnCloseEditor"),
  loadingBoxEl: document.getElementById("editorLoadingBox"),
  statusMsgEl: document.getElementById("editorStatusMsg"),
  formEl: document.getElementById("recordEditorForm"),
  applicantGroupEl: document.getElementById("editorApplicantGroup"),
  extraApplicantRowEl: document.getElementById("editorExtraApplicantRow"),
  feeRowEl: document.getElementById("editorFeeRow"),
  photoBoxEl: document.getElementById("editorPhotoBox"),
  photoPreviewEl: document.getElementById("editorPhotoPreview"),
  photoFileInput: document.getElementById("edPhotoFileInput"),
  pickPhotoBtn: document.getElementById("btnPickPhoto"),
  rotLeftBtn: document.getElementById("btnRotLeft"),
  rotRightBtn: document.getElementById("btnRotRight"),
  deletePhotoBtn: document.getElementById("btnDeletePhoto"),
  photoNoteEl: document.getElementById("editorPhotoNote"),
  autoCalcBtn: document.getElementById("btnEditorAutoCalc"),
  calcHintEl: document.getElementById("editorCalcHint"),
  saveBtn: document.getElementById("btnEditorSave"),
  deleteBtn: document.getElementById("btnEditorDelete"),
  inputs: {
    nguoiLamDon: document.getElementById("edNguoiLamDon"),
    sdt: document.getElementById("edSDT"),
    diaChi: document.getElementById("edDiaChi"),
    sinhNgayNam: document.getElementById("edSinhNgayNam"),
    soCCCD: document.getElementById("edSoCCCD"),
    capNgayCCCD: document.getElementById("edCapNgayCCCD"),
    trangThai: document.getElementById("edTrangThai"),
    tang: document.getElementById("edTang"),
    cua: document.getElementById("edCua"),
    ke: document.getElementById("edKe"),
    hu: document.getElementById("edHu"),
    hoTen: document.getElementById("edHoTen"),
    phapDanh: document.getElementById("edPhapDanh"),
    tuoi: document.getElementById("edTuoi"),
    namSinh: document.getElementById("edNamSinh"),
    ngayDK: document.getElementById("edNgayDK"),
    ngayMatDL: document.getElementById("edNgayMatDL"),
    ngayMatAL: document.getElementById("edNgayMatAL"),
    ghiChu: document.getElementById("edGhiChu"),
    phi: document.getElementById("edPhi"),
    viengCot: document.getElementById("edViengCot"),
    thayTruc: document.getElementById("edThayTruc")
  },
  getAdminToken: () => adminCtrl.getToken(),
  onUnauthorized: (msg) => adminCtrl.handleSessionExpired(msg),
  onSaved: () => {
    towerMap.reloadCurrentView();
    if (lastSearchData && elements.tuKhoa.value.trim()) {
      elements.form.dispatchEvent(new Event("submit"));
    }
  }
});

// Bắt sự kiện click nút "Chỉnh sửa thông tin & ảnh (Admin)" ở bất kỳ thẻ nào (Tìm kiếm hoặc Modal Sơ đồ 2D)
document.addEventListener("click", (e) => {
  const editBtn = e.target.closest("[data-admin-edit-stt]");
  if (!editBtn) return;
  towerMap.closeModal();
  recordEditor.openForSlot({
    sheetName: editBtn.dataset.adminEditSheet || "",
    floor: editBtn.dataset.adminEditFloor || "",
    stt: editBtn.dataset.adminEditStt || ""
  });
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
      showLocateBtn: snap.showMap2D,
      isAdmin: snap.isAdminLoggedIn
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
