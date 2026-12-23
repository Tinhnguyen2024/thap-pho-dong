import { fetchServerConfig, fetchSlotDetail, searchRecords } from "./api.js?v=4.14";
import { loadCachedSiteConfig, saveCachedSiteConfig } from "./localCache.js?v=4.14";
import { createAppStateStore } from "./settings.js?v=5.2";
import { hydrateCardPhotos, renderEmptySlotCard, renderError, renderNews, renderResults, renderUrnCard } from "./ui.js?v=4.14";
import { parseLocation } from "./locationParser.js?v=4.14";
import { createTowerMapController } from "./towerMap.js?v=5.3";
import { createTower3DController } from "./tower3d.js?v=6.8";
import { createFloorMap3DController } from "./floorMap3d.js?v=6.6";
import { createDoorCabinet3DController } from "./doorCabinet3d.js?v=6.7";
import { createMonkAgentController } from "./monkAgent3d.js?v=6.5";
import { createAdminController } from "./admin.js?v=5.2";
import { createRecordEditorController } from "./recordEditor.js?v=4.14";
import { initPwaSupport } from "./pwa.js?v=4.15";

const elements = {
  siteTitle: document.getElementById("siteTitle"),
  siteSubtitle: document.getElementById("siteSubtitle"),
  tabTraCuuBtn: document.getElementById("tabTraCuuBtn"),
  tabButtons: document.querySelectorAll(".tab-btn"),
  sections: document.querySelectorAll(".section"),
  workspaceGrid: document.getElementById("workspaceGrid"),
  form: document.getElementById("searchForm"),
  lblSearch1: document.getElementById("lblSearch1"),
  tuKhoa: document.getElementById("tuKhoa"),
  btnClearTuKhoa: document.getElementById("btnClearTuKhoa"),
  hintSearch1: document.getElementById("hintSearch1"),
  lblSearch2: document.getElementById("lblSearch2"),
  locThem: document.getElementById("locThem"),
  btnClearLocThem: document.getElementById("btnClearLocThem"),
  hintSearch2: document.getElementById("hintSearch2"),
  btnSubmit: document.getElementById("btnSubmit"),
  errorBox: document.getElementById("errorBox"),
  resultArea: document.getElementById("resultArea"),
  newsArea: document.getElementById("newsArea"),
  towerPanel: document.getElementById("towerPanel")
};

let lastSearchData = null;
let activeMainTab = "tracuu";
let towerViewMode = "3d"; // "3d" | "floor3d" | "door3d" | "2d"
let viewingDetailFrom3D = false;
let doorHasStandingMonk = false;
let tower3d = null;
let floor3d = null;
let door3d = null;
let monkAgent = null;

function syncCornerMonkVisibility() {
  if (!monkAgent) return;
  const snap = appStore.getSnapshot();
  const inTracuuWithTower = activeMainTab === "tracuu" && Boolean(snap.showMap2D);
  const has1m7MonkInScene =
    inTracuuWithTower &&
    (towerViewMode === "floor3d" || (towerViewMode === "door3d" && doorHasStandingMonk));
  monkAgent.setCornerHidden(has1m7MonkInScene);
}

const appStore = createAppStateStore();

function applyAppUi(snap) {
  elements.siteTitle.textContent = snap.siteTitle;
  elements.siteSubtitle.textContent = snap.siteSubtitle;

  elements.lblSearch1.textContent = snap.searchLbl1 || "Họ Tên";
  elements.tuKhoa.placeholder = snap.searchPh1 || "";
  const h1 = String(snap.searchHint1 || "").trim();
  elements.hintSearch1.textContent = h1;
  elements.hintSearch1.title = h1;
  elements.hintSearch1.hidden = !h1;

  elements.lblSearch2.textContent = snap.searchLbl2 || "Lọc thêm";
  elements.locThem.placeholder = snap.searchPh2 || "";
  const h2 = String(snap.searchHint2 || "").trim();
  elements.hintSearch2.textContent = h2;
  elements.hintSearch2.title = h2;
  elements.hintSearch2.hidden = !h2;
  document.title = snap.showMap2D
    ? `${snap.siteTitle} - Tra Cứu & ${snap.allowMap2D ? "Tháp 3D/2D" : "Tháp 3D"}`
    : `${snap.siteTitle} - Tra Cứu Hồ Sơ`;

  elements.tabTraCuuBtn.textContent = snap.showMap2D
    ? (snap.allowMap2D ? "Tra cứu & Tháp 3D/2D" : "Tra cứu & Tháp 3D")
    : "Tra cứu hồ sơ";
  elements.towerPanel.hidden = !snap.showMap2D;
  elements.workspaceGrid.classList.toggle("single-col", !snap.showMap2D);

  const modeBarEl = document.getElementById("towerModeBar");
  if (modeBarEl) {
    modeBarEl.hidden = !snap.allowMap2D;
  }
  if (!snap.allowMap2D && !viewingDetailFrom3D && towerViewMode === "2d" && tower3d) {
    setTowerViewMode("3d");
  }
  elements.workspaceGrid.classList.toggle("mode-3d", Boolean(snap.showMap2D) && towerViewMode === "3d");
  elements.workspaceGrid.classList.toggle("mode-floor3d", Boolean(snap.showMap2D) && towerViewMode === "floor3d");
  elements.workspaceGrid.classList.toggle("mode-door3d", Boolean(snap.showMap2D) && towerViewMode === "door3d");
  syncCornerMonkVisibility();

  renderNews(elements.newsArea, snap.news);

  if (lastSearchData) {
    const filteredRecords = (lastSearchData.records || []).filter((rec) => {
      const m = String(rec.khuVuc || "").match(/\d+/);
      return !m || appStore.canEnterFloor(parseInt(m[0], 10));
    });
    if (filteredRecords.length === 0) {
      elements.resultArea.innerHTML = "";
    } else {
      renderResults(
        elements.resultArea,
        { ...lastSearchData, records: filteredRecords, totalFound: filteredRecords.length },
        {
          showPhoto: appStore.shouldDisplayPhoto("search"),
          photoDeliveryMode: snap.photoDeliveryMode,
          hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
          showFeeVisit: snap.showFeeVisit,
          showLocateBtn: snap.showMap2D,
          isAdmin: snap.isAdminLoggedIn
        }
      );
    }
  }
}

const cachedCfg = loadCachedSiteConfig();
if (cachedCfg) {
  if (cachedCfg.settings) appStore.applyServerSettings(cachedCfg.settings);
  if (Array.isArray(cachedCfg.news)) appStore.applyServerNews(cachedCfg.news);
}

appStore.subscribe(applyAppUi);
applyAppUi(appStore.getSnapshot());

fetchServerConfig()
  .then((res) => {
    if (res && res.ok) {
      if (res.settings) appStore.applyServerSettings(res.settings);
      else if (res.photoServerMode) appStore.applyServerSettings({ photoMode: res.photoServerMode });
      if (Array.isArray(res.news)) appStore.applyServerNews(res.news);
      saveCachedSiteConfig({ settings: res.settings, news: res.news });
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
  appStore,
  onBackToTower: () => {
    const snap = appStore.getSnapshot();
    if (!snap.allowMap2D) {
      setTowerViewMode("3d");
      return true;
    }
    return false;
  }
});

const towerModeBarEl = document.getElementById("towerModeBar");
const tower3dStageEl = document.getElementById("tower3dStage");
const floor3dStageEl = document.getElementById("floor3dStage");
const door3dStageEl = document.getElementById("door3dStage");
const tower2dWrapEl = document.getElementById("tower2dWrap");
const btnMode3D = document.getElementById("btnMode3D");
const btnMode2D = document.getElementById("btnMode2D");
const towerModeTipEl = document.getElementById("towerModeTip");
const btnTower3dReset = document.getElementById("btnTower3dReset");
const slotModalEl = document.getElementById("slotModal");
const slotModalTitleEl = document.getElementById("slotModalTitle");
const slotModalBodyEl = document.getElementById("slotModalBody");

function openRecordDetailModal(rec, { isEmpty = false } = {}) {
  if (!rec || !slotModalEl || !slotModalBodyEl) return;
  const snap = appStore.getSnapshot();
  if (slotModalTitleEl) {
    slotModalTitleEl.textContent = `Chi tiết ô ${rec.stt || ""} (${rec.khuVuc || "Tháp Phổ Đồng"})`;
  }
  if (isEmpty) {
    slotModalBodyEl.innerHTML = renderEmptySlotCard(rec, { isAdmin: snap.isAdminLoggedIn });
  } else {
    const showPhoto = appStore.shouldDisplayPhoto("search");
    slotModalBodyEl.innerHTML = renderUrnCard(rec, {
      showLocateBtn: false,
      showPhoto,
      photoDeliveryMode: snap.photoDeliveryMode,
      hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
      showFeeVisit: snap.showFeeVisit,
      isAdmin: snap.isAdminLoggedIn,
      source: "search"
    });
    if (showPhoto) {
      hydrateCardPhotos(slotModalBodyEl);
    }
  }
  slotModalEl.hidden = false;
}

floor3d = createFloorMap3DController({
  mountEl: document.getElementById("floor3dMount"),
  titleEl: document.getElementById("floor3dTitle"),
  floorSelectEl: document.getElementById("floor3dSelect"),
  backBtnEl: document.getElementById("btnFloor3dBack"),
  resetBtnEl: document.getElementById("btnFloor3dReset"),
  refreshBtnEl: document.getElementById("btnFloor3dRefresh"),
  statusEl: document.getElementById("floor3dStatus"),
  controlsEl: document.getElementById("floor3dControls"),
  appStore,
  onBackToTower: () => {
    setTowerViewMode("3d");
  },
  onSelectDoor: ({ floor, zone, stt = null }) => {
    openDoorCabinet3D({ floor, zone, stt });
  },
  onClickMonk: () => {
    if (monkAgent) monkAgent.openPanel({ focusInput: window.innerWidth >= 700 });
  }
});

door3d = createDoorCabinet3DController({
  stageEl: door3dStageEl,
  mountEl: document.getElementById("door3dMount"),
  titleEl: document.getElementById("door3dTitle"),
  zoneSelectEl: document.getElementById("door3dZoneSelect"),
  prevZoneBtnEl: document.getElementById("btnDoor3dPrevZone"),
  nextZoneBtnEl: document.getElementById("btnDoor3dNextZone"),
  floorUpBtnEl: document.getElementById("btnDoor3dFloorUp"),
  floorDownBtnEl: document.getElementById("btnDoor3dFloorDown"),
  backBtnEl: document.getElementById("btnDoor3dBack"),
  backFloorBtnEl: document.getElementById("btnDoor3dBackFloor"),
  resetBtnEl: document.getElementById("btnDoor3dReset"),
  controlsEl: document.getElementById("door3dControls"),
  hudEl: document.getElementById("door3dHud"),
  appStore,
  onBackToTower: () => {
    setTowerViewMode("3d");
  },
  onBackToFloor: (floor) => {
    openFloorMap3D(floor);
  },
  onClickMonk: () => {
    if (monkAgent) monkAgent.openPanel({ focusInput: window.innerWidth >= 700 });
  },
  onMonkPresenceChange: (hasMonk) => {
    doorHasStandingMonk = Boolean(hasMonk);
    syncCornerMonkVisibility();
  },
  onOpenSlotCard: async ({ floor, sheetName, stt, detail }) => {
    if (detail && detail.record) {
      openRecordDetailModal(detail.record, { isEmpty: Boolean(detail.isEmpty) });
      return;
    }
    if (!slotModalEl || !slotModalBodyEl) return;
    if (slotModalTitleEl) slotModalTitleEl.textContent = `Chi tiết ô ${stt} (${sheetName})`;
    slotModalBodyEl.innerHTML = `<div class="stage-loading" style="padding:28px 12px;">Đang tải thông tin hồ sơ...</div>`;
    slotModalEl.hidden = false;
    try {
      const data = await fetchSlotDetail({ floor, sheetName, stt });
      if (data && data.ok && data.record) {
        openRecordDetailModal(data.record, { isEmpty: Boolean(data.isEmpty) });
      } else {
        slotModalBodyEl.innerHTML = `<div class="msg-error" style="margin-top:0;">${(data && data.msg) || "Không tải được chi tiết ô."}</div>`;
      }
    } catch {
      slotModalBodyEl.innerHTML = `<div class="msg-error" style="margin-top:0;">Không kết nối được máy chủ tra cứu.</div>`;
    }
  }
});

function openFloorMap3D(floor) {
  if (!appStore.canEnterFloor(floor)) return;
  if (monkAgent) monkAgent.closePanel();
  setTowerViewMode("floor3d");
  floor3d.openFloor(floor);
}

function openDoorCabinet3D({ floor, zone = "I", stt = null }) {
  if (!appStore.canEnterFloor(floor)) return;
  if (monkAgent) monkAgent.closePanel();
  setTowerViewMode("door3d");
  door3d.openDoor({ floor, zone: zone || "I", focusStt: stt });
}

tower3d = createTower3DController({
  mountEl: document.getElementById("tower3dMount"),
  hudEl: document.getElementById("tower3dHud"),
  appStore,
  onSelectDoor: ({ floor, zone, stt }) => {
    openDoorCabinet3D({ floor, zone: zone || "I", stt });
  },
  onOpenFloorDetail: (floor) => {
    openFloorMap3D(floor);
  },
  onOpenSlotRecord: (loc) => {
    if (loc && loc.record) {
      openRecordDetailModal(loc.record);
    }
  },
  onInteract: () => {
    if (monkAgent) {
      monkAgent.closePanel();
      monkAgent.hideBubble();
    }
  }
});

function setTowerViewMode(mode, { forceOpenDetail = false } = {}) {
  const snap = appStore.getSnapshot();
  if (mode === "floor3d") {
    towerViewMode = "floor3d";
    viewingDetailFrom3D = false;
  } else if (mode === "door3d") {
    towerViewMode = "door3d";
    viewingDetailFrom3D = false;
  } else {
    const can2D = Boolean(snap.allowMap2D) || forceOpenDetail;
    towerViewMode = mode === "2d" && can2D ? "2d" : "3d";
    viewingDetailFrom3D = towerViewMode === "2d" && Boolean(forceOpenDetail) && !snap.allowMap2D;
  }

  const is3d = towerViewMode === "3d";
  const isFloor3d = towerViewMode === "floor3d";
  const isDoor3d = towerViewMode === "door3d";
  const is2d = towerViewMode === "2d";

  if (towerModeBarEl) towerModeBarEl.hidden = !snap.allowMap2D || isFloor3d || isDoor3d;
  if (tower3dStageEl) tower3dStageEl.hidden = !is3d;
  if (floor3dStageEl) floor3dStageEl.hidden = !isFloor3d;
  if (door3dStageEl) door3dStageEl.hidden = !isDoor3d;
  if (tower2dWrapEl) tower2dWrapEl.hidden = !is2d;

  if (btnMode3D) {
    btnMode3D.classList.toggle("active", !is2d);
    btnMode3D.setAttribute("aria-selected", String(!is2d));
  }
  if (btnMode2D) {
    btnMode2D.classList.toggle("active", is2d);
    btnMode2D.setAttribute("aria-selected", String(is2d));
  }
  if (towerModeTipEl) {
    towerModeTipEl.textContent = is3d
      ? "Kéo xoay 360° • Chạm Tầng để bước vào"
      : "Nhấn Tầng → Cửa → Ô để xem thẻ chi tiết";
  }
  elements.workspaceGrid.classList.toggle("mode-3d", Boolean(snap.showMap2D) && is3d);
  elements.workspaceGrid.classList.toggle("mode-floor3d", Boolean(snap.showMap2D) && isFloor3d);
  elements.workspaceGrid.classList.toggle("mode-door3d", Boolean(snap.showMap2D) && isDoor3d);
  if (tower3d) tower3d.setActive(is3d);
  if (floor3d) floor3d.setActive(isFloor3d);
  if (door3d) door3d.setActive(isDoor3d);
  syncCornerMonkVisibility();
}

if (btnMode3D) btnMode3D.addEventListener("click", () => setTowerViewMode("3d"));
if (btnMode2D) btnMode2D.addEventListener("click", () => setTowerViewMode("2d"));
if (btnTower3dReset) btnTower3dReset.addEventListener("click", () => tower3d.resetView());

setTowerViewMode("3d");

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
  floor6Form: document.getElementById("adminFloor6Form"),
  // Tab 1
  showFeeVisitChk: document.getElementById("admShowFeeVisit"),
  showMap2DChk: document.getElementById("admShowMap2D"),
  allowMap2DChk: document.getElementById("admAllowMap2D"),
  monkSilentAfterFoundChk: document.getElementById("admMonkSilentAfterFound"),
  totalFloorsInput: document.getElementById("admTotalFloors"),
  maxResultsInput: document.getElementById("admMaxResults"),
  mapDisplayModeSelect: document.getElementById("admMapDisplayMode"),
  showHumanScaleChk: document.getElementById("admShowHumanScale"),
  personHeightCmInput: document.getElementById("admPersonHeightCm"),
  shelfHeightCmInput: document.getElementById("admShelfHeightCm"),
  baseHeightCmInput: document.getElementById("admBaseHeightCm"),
  resetCabinetScaleBtn: document.getElementById("btnResetCabinetScale"),
  floorsGridEl: document.getElementById("admFloorsGrid"),
  showAllFloorsBtn: document.getElementById("btnShowAllFloors"),
  lockAllFloorsBtn: document.getElementById("btnLockAllFloors"),
  hideAllFloorsBtn: document.getElementById("btnHideAllFloors"),
  lockedDisplayModeSelect: document.getElementById("admLockedDisplayMode"),
  lockedTierLabelWrap: document.getElementById("admLockedTierLabelWrap"),
  lockedTierLabelInput: document.getElementById("admLockedTierLabel"),
  lockedNoticeMsgWrap: document.getElementById("admLockedNoticeMsgWrap"),
  lockedNoticeMsgInput: document.getElementById("admLockedNoticeMsg"),
  previewHiddenChk: document.getElementById("admPreviewHidden"),
  ageAddOneSelect: document.getElementById("admAgeAddOne"),
  lunarYearFmtSelect: document.getElementById("admLunarYearFmt"),
  siteTitleInput: document.getElementById("admSiteTitle"),
  siteSubtitleInput: document.getElementById("admSiteSubtitle"),
  searchLbl1Input: document.getElementById("admSearchLbl1"),
  searchPh1Input: document.getElementById("admSearchPh1"),
  searchHint1Input: document.getElementById("admSearchHint1"),
  searchLbl2Input: document.getElementById("admSearchLbl2"),
  searchPh2Input: document.getElementById("admSearchPh2"),
  searchHint2Input: document.getElementById("admSearchHint2"),
  resetSearchUiBtn: document.getElementById("btnResetSearchUi"),
  saveSettingsBtn: document.getElementById("btnSaveAdminSettings"),
  // Tab 2
  photoModeSelect: document.getElementById("admPhotoMode"),
  photoDeliveryModeSelect: document.getElementById("admPhotoDeliveryMode"),
  photoFolderHint: document.getElementById("admPhotoFolderHint"),
  hideEmptyPhotoChk: document.getElementById("admHideEmptyPhoto"),
  photoFolderIdInput: document.getElementById("admPhotoFolderId"),
  floorPrefixInput: document.getElementById("admFloorPrefix"),
  f15PadZeroChk: document.getElementById("admF15PadZero"),
  photoFloorsGridEl: document.getElementById("admPhotoFloorsGrid"),
  photoTemplateInput: document.getElementById("admPhotoTemplate"),
  resetPhotoTplBtn: document.getElementById("btnResetPhotoTpl"),
  photoTokenChipsEl: document.getElementById("photoTokenChips"),
  photoPathPreviewEl: document.getElementById("photoPathPreview"),
  floorPhotoRulesInput: document.getElementById("admFloorPhotoRules"),
  thayTrucListInput: document.getElementById("admThayTrucList"),
  trangThaiListInput: document.getElementById("admTrangThaiList"),
  appColQHInput: document.getElementById("admAppColQH"),
  appColSinhInput: document.getElementById("admAppColSinh"),
  appColCCCDInput: document.getElementById("admAppColCCCD"),
  appColNgayCapInput: document.getElementById("admAppColNgayCap"),
  savePhotoBtn: document.getElementById("btnSavePhotoSettings"),
  // Tab 3: Tầng 6
  specialFloorsInput: document.getElementById("admSpecialFloors"),
  f6StartRowInput: document.getElementById("admF6StartRow"),
  f6ColViTriInput: document.getElementById("admF6ColViTri"),
  f6ColHoTenInput: document.getElementById("admF6ColHoTen"),
  f6ColPhapDanhInput: document.getElementById("admF6ColPhapDanh"),
  f6ColTuoiInput: document.getElementById("admF6ColTuoi"),
  f6ColMatALInput: document.getElementById("admF6ColMatAL"),
  f6ColMatDLInput: document.getElementById("admF6ColMatDL"),
  f6ColLienHeInput: document.getElementById("admF6ColLienHe"),
  f6ColGhiChuInput: document.getElementById("admF6ColGhiChu"),
  f6StripPVChk: document.getElementById("admF6StripPV"),
  f6StripCGChk: document.getElementById("admF6StripCG"),
  f6CleanHTChk: document.getElementById("admF6CleanHT"),
  f6PhamViListInput: document.getElementById("admF6PhamViList"),
  f6MidSepInput: document.getElementById("admF6MidSep"),
  f6ChuGocListInput: document.getElementById("admF6ChuGocList"),
  f6PhotoFolderIdInput: document.getElementById("admF6PhotoFolderId"),
  f6DaiPrefixInput: document.getElementById("admF6DaiPrefix"),
  f6PadZeroChk: document.getElementById("admF6PadZero"),
  f6SubPathInput: document.getElementById("admF6SubPath"),
  f6FilePatternInput: document.getElementById("admF6FilePattern"),
  resetF6DefaultsBtn: document.getElementById("btnResetF6Defaults"),
  f6PathPreviewBoxEl: document.getElementById("f6PathPreviewBox"),
  saveF6Btn: document.getElementById("btnSaveF6Settings"),
  // Tab 4 & 5
  newsListEl: document.getElementById("adminNewsList"),
  addNewsBtn: document.getElementById("btnAddNewsItem"),
  saveNewsBtn: document.getElementById("btnSaveNews"),
  syncStatsEl: document.getElementById("adminSyncStats"),
  exportXlsxBtn: document.getElementById("btnAdminExportXlsx"),
  logoutBtn: document.getElementById("btnAdminLogout"),
  appStore,
  onSettingsUpdated: () => applyAppUi(appStore.getSnapshot())
});

const recordEditor = createRecordEditorController({
  modalEl: document.getElementById("recordEditorModal"),
  titleEl: document.getElementById("editorModalTitle"),
  closeBtn: document.getElementById("btnCloseEditor"),
  loadingBoxEl: document.getElementById("editorLoadingBox"),
  statusMsgEl: document.getElementById("editorStatusMsg"),
  swapBannerEl: document.getElementById("editorSwapBanner"),
  formEl: document.getElementById("recordEditorForm"),
  deceasedLegendEl: document.getElementById("editorDeceasedLegend"),
  trangThaiRowEl: document.getElementById("edTrangThaiRow"),
  locRowEl: document.getElementById("editorLocRow"),
  lblEdKe: document.getElementById("lblEdKe"),
  lblEdHu: document.getElementById("lblEdHu"),
  lblEdHoTen: document.getElementById("lblEdHoTen"),
  lblEdPhapDanh: document.getElementById("lblEdPhapDanh"),
  lblEdTuoi: document.getElementById("lblEdTuoi"),
  f6PvRowEl: document.getElementById("edF6PvRow"),
  dlF6PhamVi: document.getElementById("dlF6PhamVi"),
  dlF6ChuGoc: document.getElementById("dlF6ChuGoc"),
  dlThayTruc: document.getElementById("dlThayTruc"),
  ngayDKWrapEl: document.getElementById("edNgayDKWrap"),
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
    quanHe: document.getElementById("edQuanHe"),
    sinhNgayNam: document.getElementById("edSinhNgayNam"),
    soCCCD: document.getElementById("edSoCCCD"),
    capNgayCCCD: document.getElementById("edCapNgayCCCD"),
    trangThai: document.getElementById("edTrangThai"),
    tang: document.getElementById("edTang"),
    cua: document.getElementById("edCua"),
    ke: document.getElementById("edKe"),
    hu: document.getElementById("edHu"),
    hoTen: document.getElementById("edHoTen"),
    phamVi: document.getElementById("edPhamVi"),
    chuGoc: document.getElementById("edChuGoc"),
    imgIncludePV: document.getElementById("chkImgIncludePV"),
    imgIncludeCG: document.getElementById("chkImgIncludeCG"),
    phapDanh: document.getElementById("edPhapDanh"),
    tuoi: document.getElementById("edTuoi"),
    namSinh: document.getElementById("edNamSinh"),
    ngayDK: document.getElementById("edNgayDK"),
    ngayMatDL: document.getElementById("edNgayMatDL"),
    ngayMatAL: document.getElementById("edNgayMatAL"),
    ghiChu: document.getElementById("edGhiChu"),
    liveImgPath: document.getElementById("edLiveImgPath"),
    phi: document.getElementById("edPhi"),
    viengCot: document.getElementById("edViengCot"),
    thayTruc: document.getElementById("edThayTruc")
  },
  appStore,
  getAdminToken: () => adminCtrl.getToken(),
  onUnauthorized: (msg) => adminCtrl.handleSessionExpired(msg),
  onSaved: () => {
    towerMap.reloadCurrentView();
    if (lastSearchData && elements.tuKhoa.value.trim()) {
      elements.form.dispatchEvent(new Event("submit"));
    }
  }
});

// Bắt sự kiện mọi nút Admin trên thẻ (Đăng ký / Sinh phần / Nhập cốt / Sửa / Hoán đổi)
document.addEventListener("click", (e) => {
  const editBtn = e.target.closest("[data-admin-edit-stt]");
  if (!editBtn) return;
  towerMap.closeModal();
  recordEditor.openForSlot({
    sheetName: editBtn.dataset.adminEditSheet || "",
    floor: editBtn.dataset.adminEditFloor || "",
    stt: editBtn.dataset.adminEditStt || "",
    mode: editBtn.dataset.adminMode || "edit"
  });
});

function activateTab(targetId) {
  activeMainTab = targetId === "tintuc" ? "tintuc" : "tracuu";
  elements.sections.forEach((sec) => sec.classList.toggle("active", sec.id === targetId));
  elements.tabButtons.forEach((b) => b.classList.toggle("active", b.dataset.tab === targetId));
  syncCornerMonkVisibility();
}

elements.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    activateTab(btn.dataset.tab);
  });
});

// Hỗ trợ mở thẳng tab từ lối tắt PWA (shortcuts: ?tab=tintuc / ?tab=tracuu)
const initialTab = new URLSearchParams(window.location.search).get("tab");
if (initialTab === "tintuc" || initialTab === "tracuu") {
  activateTab(initialTab);
}

initPwaSupport({
  navInstallBtn: document.getElementById("btnPwaInstall"),
  bannerEl: document.getElementById("pwaInstallBanner"),
  bannerDescEl: document.getElementById("pwaBannerDesc"),
  bannerActionBtn: document.getElementById("btnPwaBannerInstall"),
  bannerDismissBtn: document.getElementById("btnPwaBannerDismiss"),
  guideModalEl: document.getElementById("pwaGuideModal"),
  guideBodyEl: document.getElementById("pwaGuideBody"),
  guideCloseBtn: document.getElementById("btnClosePwaGuide"),
  offlineBarEl: document.getElementById("pwaOfflineBar"),
  updateToastEl: document.getElementById("pwaUpdateToast"),
  updateReloadBtn: document.getElementById("btnPwaUpdateReload"),
  updateDismissBtn: document.getElementById("btnPwaUpdateDismiss"),
  statusToastEl: document.getElementById("pwaStatusToast")
});

function syncSearchClearButtons() {
  if (elements.btnClearTuKhoa) {
    elements.btnClearTuKhoa.hidden = !elements.tuKhoa.value;
  }
  if (elements.btnClearLocThem) {
    elements.btnClearLocThem.hidden = !elements.locThem.value;
  }
}

function clearAllSearchState({ clearInputs = false, resetTowerFocus = true } = {}) {
  elements.errorBox.innerHTML = "";
  elements.resultArea.innerHTML = "";
  lastSearchData = null;
  if (clearInputs) {
    elements.tuKhoa.value = "";
    elements.locThem.value = "";
    syncSearchClearButtons();
  }
  towerMap.setSearchHighlights([]);
  if (tower3d) tower3d.setSearchHighlights([], { clearFocus: resetTowerFocus });
  if (floor3d) floor3d.setSearchHighlights([]);
  if (door3d) door3d.setSearchHighlights([]);
}

elements.tuKhoa.addEventListener("input", syncSearchClearButtons);
elements.locThem.addEventListener("input", syncSearchClearButtons);

if (elements.btnClearTuKhoa) {
  elements.btnClearTuKhoa.addEventListener("click", () => {
    clearAllSearchState({ clearInputs: true, resetTowerFocus: true });
    elements.tuKhoa.focus();
  });
}
if (elements.btnClearLocThem) {
  elements.btnClearLocThem.addEventListener("click", () => {
    elements.locThem.value = "";
    syncSearchClearButtons();
    elements.locThem.focus();
  });
}
syncSearchClearButtons();

elements.form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const tuKhoa = elements.tuKhoa.value.trim();
  const locThem = elements.locThem.value.trim();

  elements.btnSubmit.disabled = true;
  elements.btnSubmit.textContent = "Đang tra cứu hồ sơ...";
  clearAllSearchState({ clearInputs: false, resetTowerFocus: true });

  try {
    const data = await searchRecords({ tuKhoa, locThem });
    if (data && data.settings) {
      appStore.applyServerSettings(data.settings);
    } else if (data && data.photoServerMode) {
      appStore.applyServerSettings({ photoMode: data.photoServerMode });
    }
    if (!data.ok) {
      clearAllSearchState({ clearInputs: false, resetTowerFocus: true });
      renderError(elements.errorBox, data.msg);
      return;
    }

    lastSearchData = data;
    const snap = appStore.getSnapshot();
    renderResults(elements.resultArea, data, {
      showPhoto: appStore.shouldDisplayPhoto("search"),
      photoDeliveryMode: snap.photoDeliveryMode,
      hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
      showFeeVisit: snap.showFeeVisit,
      showLocateBtn: snap.showMap2D,
      isAdmin: snap.isAdminLoggedIn
    });
    towerMap.setSearchHighlights(data.records || []);
    tower3d.setSearchHighlights(data.records || [], { clearFocus: true });
    if (floor3d) floor3d.setSearchHighlights(data.records || []);
    if (door3d) door3d.setSearchHighlights(data.records || []);
    if (towerViewMode === "3d" && data.records && data.records.length === 1) {
      const rec = data.records[0];
      const loc = parseLocation(rec.khuVuc, rec.stt);
      if (loc.tang) {
        // Khi tra từ ô tìm kiếm góc trái trên: xoay Tháp 3D chiếu sáng vị trí nhưng không bật thêm thẻ HUD trùng lặp
        tower3d.focusLocation(
          {
            floor: loc.tang,
            zone: loc.cua || null,
            stt: rec.stt || "",
            hoTen: rec.hoTen || "",
            phapDanh: rec.phapDanh || "",
            sheetName: rec.khuVuc || `Tầng ${loc.tang}`,
            record: rec
          },
          { showHud: false }
        );
      }
    }
    if (monkAgent) monkAgent.closePanel();
    // Thêm nút xóa nhanh kết quả & tên tìm kiếm bên trái khi cần tìm tên khác
    if (elements.resultArea && elements.resultArea.innerHTML) {
      const clearBar = document.createElement("div");
      clearBar.className = "result-clear-bar";
      clearBar.innerHTML = `<button type="button" class="result-clear-btn" data-clear-results="true">✕ Xóa tìm kiếm</button>`;
      elements.resultArea.prepend(clearBar);
    }
  } catch (err) {
    clearAllSearchState({ clearInputs: false, resetTowerFocus: true });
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
  if (e.target.closest("[data-clear-results]")) {
    clearAllSearchState({ clearInputs: true, resetTowerFocus: true });
    elements.tuKhoa.focus();
    return;
  }

  const btn = e.target.closest("[data-locate-floor]");
  if (!btn) return;

  const floor = btn.dataset.locateFloor;
  const zone  = btn.dataset.locateZone;
  const stt   = btn.dataset.locateStt;

  if (towerViewMode === "3d") {
    const matched = (lastSearchData && lastSearchData.records || []).find(
      (r) => String(r.stt || "").toUpperCase() === String(stt || "").toUpperCase()
    );
    if (monkAgent) monkAgent.closePanel();
    tower3d.focusLocation(
      {
        floor,
        zone,
        stt,
        hoTen: matched ? matched.hoTen : "",
        phapDanh: matched ? matched.phapDanh : "",
        sheetName: matched ? matched.khuVuc : `Tầng ${floor}`,
        record: matched || null
      },
      { showHud: true }
    );
  } else {
    towerMap.openFloor(floor, { targetZone: zone, focusStt: stt });
  }
  elements.towerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
});

monkAgent = createMonkAgentController({
  widgetEl: document.getElementById("monkWidget"),
  avatarMountEl: document.getElementById("monkAvatarMount"),
  avatarBtnEl: document.getElementById("btnMonkAvatar"),
  bubbleEl: document.getElementById("monkBubble"),
  bubbleCloseBtn: document.getElementById("btnMonkBubbleClose"),
  panelEl: document.getElementById("monkPanel"),
  panelCloseBtn: document.getElementById("btnMonkPanelClose"),
  clearBtnEl: document.getElementById("btnMonkClear"),
  voiceToggleBtn: document.getElementById("btnMonkVoiceToggle"),
  messagesEl: document.getElementById("monkMessages"),
  formEl: document.getElementById("monkForm"),
  inputEl: document.getElementById("monkInput"),
  micBtnEl: document.getElementById("btnMonkMic"),
  micStatusEl: document.getElementById("monkMicStatus"),
  appStore,
  onPanelOpen: () => {
    // Đóng thông báo HUD dưới Tháp 3D khi mở hộp thoại Chú Tiểu để không bao giờ bị đè lên nhau
    if (tower3d) tower3d.hideHud();
  },
  onNavigate: ({ floor, zone, delta }) => {
    activateTab("tracuu");
    if (delta) {
      if (towerViewMode === "floor3d" && floor3d) {
        floor3d.travelFloorViaStairs(delta);
      } else {
        const curF = parseInt((floor3d && floor3d.getCurrentFloor()) || "1", 10) || 1;
        const nextF = String(Math.max(1, curF + delta));
        if (appStore.canEnterFloor(nextF)) openFloorMap3D(nextF);
      }
      return;
    }
    const targetFloor = floor || (floor3d && floor3d.getCurrentFloor()) || "1";
    if (!appStore.canEnterFloor(targetFloor)) {
      setTowerViewMode("3d");
      tower3d.focusLocation({ floor: targetFloor, zone: zone || null, isLocked: true });
      return;
    }
    if (zone && towerViewMode === "floor3d" && String(floor3d.getCurrentFloor()) === String(targetFloor)) {
      floor3d.walkMonkToDoor(zone, { autoEnter: true });
    } else if (zone) {
      openDoorCabinet3D({ floor: targetFloor, zone, stt: null });
    } else {
      openFloorMap3D(targetFloor);
    }
  },
  onSearchStart: () => {
    clearAllSearchState({ clearInputs: true, resetTowerFocus: true });
  },
  onClearSearch: () => {
    clearAllSearchState({ clearInputs: true, resetTowerFocus: true });
  },
  onSearchResults: (data) => {
    // Chỉ đánh dấu vị trí trên Tháp 3D/2D, xóa sạch ô tìm & kết quả cũ bên trái
    elements.errorBox.innerHTML = "";
    elements.resultArea.innerHTML = "";
    elements.tuKhoa.value = "";
    elements.locThem.value = "";
    syncSearchClearButtons();
    lastSearchData = null;
    towerMap.setSearchHighlights(data.records || []);
    tower3d.setSearchHighlights(data.records || [], { clearFocus: true });
    if (floor3d) floor3d.setSearchHighlights(data.records || []);
    if (door3d) door3d.setSearchHighlights(data.records || []);
  },
  onGuideToLocation: (loc) => {
    activateTab("tracuu");
    const snap = appStore.getSnapshot();
    if (snap.showMap2D) {
      if (towerViewMode === "door3d" && loc && loc.floor && loc.zone) {
        openDoorCabinet3D({ floor: loc.floor, zone: loc.zone, stt: loc.stt });
      } else if (towerViewMode === "floor3d" && loc && loc.floor && loc.zone && appStore.canEnterFloor(loc.floor)) {
        if (String(floor3d.getCurrentFloor()) === String(loc.floor)) {
          floor3d.walkMonkToDoor(loc.zone, { autoEnter: true, focusStt: loc.stt });
        } else {
          floor3d.openFloor(loc.floor, {
            spawnAtStairs: true,
            walkToZone: loc.zone,
            autoEnter: true,
            focusStt: loc.stt
          });
        }
      } else {
        setTowerViewMode("3d");
        tower3d.focusLocation(loc, { showHud: true });
      }
      elements.towerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  },
  onOpenDetailCard: (rec) => {
    openRecordDetailModal(rec);
  }
});

syncCornerMonkVisibility();
