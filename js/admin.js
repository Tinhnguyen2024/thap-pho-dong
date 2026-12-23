import {
  adminLogin,
  adminLogout,
  adminRunSync,
  adminSaveSettings,
  adminVerify,
  clearAllCaches,
  setAdminReadContext
} from "./api.js?v=4.14";
import { buildF15PreviewPath, buildF6PreviewPath } from "./f6Helper.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";

const SESSION_TOKEN_KEY = "thapPhoDong_admin_token_v1";
const DEFAULT_F15_TPL = "{TangFolder}/{Cua}/{Ke}/{HoTen} {STT}";

export function createAdminController({
  titleTriggerEl,
  navAdminBtn,
  modalEl,
  closeBtn,
  loginView,
  panelView,
  loginForm,
  passwordInput,
  loginBtn,
  loginMsgEl,
  statusMsgEl,
  settingsForm,
  photoForm,
  floor6Form,
  // Tab 1: Thông số
  showFeeVisitChk,
  showMap2DChk,
  allowMap2DChk,
  monkSilentAfterFoundChk,
  totalFloorsInput,
  maxResultsInput,
  mapDisplayModeSelect,
  showHumanScaleChk,
  personHeightCmInput,
  shelfHeightCmInput,
  baseHeightCmInput,
  resetCabinetScaleBtn,
  floorsGridEl,
  showAllFloorsBtn,
  lockAllFloorsBtn,
  hideAllFloorsBtn,
  lockedDisplayModeSelect,
  lockedTierLabelWrap,
  lockedTierLabelInput,
  lockedNoticeMsgWrap,
  lockedNoticeMsgInput,
  previewHiddenChk,
  ageAddOneSelect,
  lunarYearFmtSelect,
  siteTitleInput,
  siteSubtitleInput,
  searchLbl1Input,
  searchPh1Input,
  searchHint1Input,
  searchLbl2Input,
  searchPh2Input,
  searchHint2Input,
  resetSearchUiBtn,
  saveSettingsBtn,
  // Tab 2: Ảnh & 5 tầng dưới
  photoModeSelect,
  photoDeliveryModeSelect,
  photoFolderHint,
  hideEmptyPhotoChk,
  photoFolderIdInput,
  floorPrefixInput,
  f15PadZeroChk,
  photoFloorsGridEl,
  photoTemplateInput,
  resetPhotoTplBtn,
  photoTokenChipsEl,
  photoPathPreviewEl,
  floorPhotoRulesInput,
  thayTrucListInput,
  trangThaiListInput,
  appColQHInput,
  appColSinhInput,
  appColCCCDInput,
  appColNgayCapInput,
  savePhotoBtn,
  // Tab 3: Cấu trúc Tầng 6
  specialFloorsInput,
  f6StartRowInput,
  f6ColViTriInput,
  f6ColHoTenInput,
  f6ColPhapDanhInput,
  f6ColTuoiInput,
  f6ColMatALInput,
  f6ColMatDLInput,
  f6ColLienHeInput,
  f6ColGhiChuInput,
  f6StripPVChk,
  f6StripCGChk,
  f6CleanHTChk,
  f6PhamViListInput,
  f6MidSepInput,
  f6ChuGocListInput,
  f6PhotoFolderIdInput,
  f6DaiPrefixInput,
  f6PadZeroChk,
  f6SubPathInput,
  f6FilePatternInput,
  resetF6DefaultsBtn,
  f6PathPreviewBoxEl,
  saveF6Btn,
  // Tab 4 & 5: Thông báo & Đồng bộ
  newsListEl,
  addNewsBtn,
  saveNewsBtn,
  syncStatsEl,
  exportXlsxBtn,
  logoutBtn,
  appStore,
  onSettingsUpdated
}) {
  let token = "";
  let draftNews = [];
  let draftHiddenSet = new Set();
  let draftLockedSet = new Set();
  let draftSkipPhotoSet = new Set();
  let lastAdminSettings = null;
  let tapCount = 0;
  let tapTimer = null;

  try {
    token = sessionStorage.getItem(SESSION_TOKEN_KEY) || "";
  } catch (e) {
    token = "";
  }

  function syncAdminPreviewContext() {
    const preview = Boolean(token) && Boolean(previewHiddenChk && previewHiddenChk.checked);
    setAdminReadContext({ token, previewHidden: preview });
    appStore.setAdminPreviewHidden(preview);
  }

  function saveToken(newToken) {
    token = newToken || "";
    try {
      if (token) sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      else sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch (e) {}
    navAdminBtn.hidden = !token;
    appStore.setAdminLoggedIn(Boolean(token));
    if (!token && previewHiddenChk) {
      previewHiddenChk.checked = false;
    }
    syncAdminPreviewContext();
  }

  function showStatus(msg, isError = false) {
    if (!msg) {
      statusMsgEl.innerHTML = "";
      return;
    }
    const cls = isError ? "msg-error" : "msg-success";
    statusMsgEl.innerHTML = `<div class="${cls}" style="margin-top:0;margin-bottom:10px;">${escapeHtml(msg)}</div>`;
  }

  function switchAdminTab(tabName) {
    modalEl.querySelectorAll(".admin-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.adminTab === tabName);
    });
    modalEl.querySelectorAll(".admin-pane").forEach((p) => {
      p.classList.toggle("active", p.dataset.adminPane === tabName);
    });
  }

  function renderFloorsCheckboxes(totalFloors) {
    const total = Math.max(1, Math.min(12, Number(totalFloors) || 6));
    const visHtml = [];
    const photoHtml = [];
    for (let f = 1; f <= total; f++) {
      const fStr = String(f);
      const isHidden = draftHiddenSet.has(fStr);
      const isLocked = !isHidden && draftLockedSet.has(fStr);
      const curMode = isHidden ? "hide" : (isLocked ? "lock" : "show");
      visHtml.push(`
        <div class="floor-perm-card state-${curMode}">
          <span class="floor-perm-name">Tầng ${fStr}</span>
          <select class="floor-perm-select" data-floor-perm="${fStr}" aria-label="Quyền Tầng ${fStr}">
            <option value="show"${curMode === "show" ? " selected" : ""}>✅ Hiện</option>
            <option value="lock"${curMode === "lock" ? " selected" : ""}>🔒 Khóa</option>
            <option value="hide"${curMode === "hide" ? " selected" : ""}>🚫 Ẩn</option>
          </select>
        </div>
      `);

      const isSkipPhoto = draftSkipPhotoSet.has(fStr);
      photoHtml.push(`
        <label class="floor-chk-pill${isSkipPhoto ? " is-hidden" : ""}">
          <input type="checkbox" data-floor-photo="${fStr}" ${isSkipPhoto ? "" : "checked"}>
          <span>Tầng ${fStr}${isSkipPhoto ? " (Trống)" : ""}</span>
        </label>
      `);
    }
    floorsGridEl.innerHTML = visHtml.join("");
    photoFloorsGridEl.innerHTML = photoHtml.join("");
  }

  function updateF15Preview() {
    const sample = buildF15PreviewPath({
      tang: "5",
      cua: "I",
      ke: "A",
      hu: "3",
      hoTenRaw: "NGUYỄN THỊ CHÍNH",
      phapDanhRaw: "DIỆU HÒA",
      floorPrefix: floorPrefixInput.value.trim() || "TẦNG",
      photoPathTemplate: photoTemplateInput.value.trim() || DEFAULT_F15_TPL,
      padZero: f15PadZeroChk.checked
    });
    photoPathPreviewEl.innerHTML = `<strong>Xem trước (Tầng 5, ô I.A3):</strong><br>${escapeHtml(sample)}`;
  }

  function updateF6Preview() {
    const common = {
      tang: "6",
      cua: "II",
      ke: "B",
      includePV: !f6StripPVChk.checked,
      includeCG: !f6StripCGChk.checked,
      floorPrefix: floorPrefixInput.value.trim() || "TẦNG",
      daiPrefix: f6DaiPrefixInput.value.trim(),
      subPathPattern: f6SubPathInput.value.trim() || "{TangFolder}/{Cua}/{DaiFolder}",
      fileNamePattern: f6FilePatternInput.value.trim() || "{HoTen} {PhapDanh} {STT}",
      padZero: f6PadZeroChk.checked,
      cleanHoTen: f6CleanHTChk.checked,
      pvList: f6PhamViListInput.value.trim(),
      midSep: f6MidSepInput.value,
      cgList: f6ChuGocListInput.value.trim()
    };
    const m1 = buildF6PreviewPath({
      ...common,
      hu: "7",
      hoTenRaw: "TT.THÍCH THIỆN ĐẠO",
      phapDanhRaw: "ĐỒNG LIỄU THÔNG ĐẠT"
    });
    const m2 = buildF6PreviewPath({
      ...common,
      hu: "4",
      hoTenRaw: "TỐNG HỮU TƯỚC",
      phapDanhRaw: "TK.THÍCH PHÁP TỪ"
    });
    f6PathPreviewBoxEl.innerHTML = `
      <div><strong>Mẫu 1 (TT.THÍCH THIỆN ĐẠO):</strong> ${escapeHtml(m1.fileName)}</div>
      <div><strong>Mẫu 2 (TK.THÍCH PHÁP TỪ):</strong> ${escapeHtml(m2.fileName)}</div>
      <div style="margin-top:4px;color:#475569;"><strong>Đường dẫn:</strong> ${escapeHtml(m1.fullPath)}</div>
    `;
  }

  function populateForm(settings, adminSettings, news, stats) {
    const adm = adminSettings || settings || {};
    lastAdminSettings = { ...adm };
    appStore.applyAdminSettings(adm);

    // Tab 1
    showFeeVisitChk.checked = Boolean(adm.showFeeVisit);
    showMap2DChk.checked = Boolean(adm.showMap2D);
    if (allowMap2DChk) {
      allowMap2DChk.checked =
        adm.allowMap2D !== undefined ? Boolean(adm.allowMap2D) : Boolean(appStore.getSnapshot().allowMap2D);
    }
    if (monkSilentAfterFoundChk) {
      monkSilentAfterFoundChk.checked =
        adm.monkSilentAfterFound !== undefined
          ? Boolean(adm.monkSilentAfterFound)
          : appStore.getSnapshot().monkSilentAfterFound !== false;
    }
    totalFloorsInput.value = adm.totalFloors || 6;
    maxResultsInput.value = adm.maxResults || 15;
    mapDisplayModeSelect.value = adm.mapDisplayMode || "FIT";
    showHumanScaleChk.checked = adm.showHumanScale !== false;
    personHeightCmInput.value = adm.personHeightCm || 170;
    shelfHeightCmInput.value = adm.shelfHeightCm || 11;
    baseHeightCmInput.value = adm.baseHeightCm !== undefined ? adm.baseHeightCm : 10;
    ageAddOneSelect.value = adm.ageAddOne === false ? "0" : "1";
    lunarYearFmtSelect.value = adm.lunarYearFormat === "Number" ? "Number" : "CanChi";
    siteTitleInput.value = adm.siteTitle || "";
    siteSubtitleInput.value = adm.siteSubtitle || "";
    searchLbl1Input.value = adm.searchLbl1 || "Họ Tên";
    searchPh1Input.value = adm.searchPh1 !== undefined ? adm.searchPh1 : "Nhập tên, mã vị trí hoặc SĐT...";
    searchHint1Input.value = adm.searchHint1 !== undefined ? adm.searchHint1 : "Không cần dấu, tìm từ 1 chữ.";
    searchLbl2Input.value = adm.searchLbl2 || "Lọc thêm";
    searchPh2Input.value = adm.searchPh2 !== undefined ? adm.searchPh2 : "Năm mất, tầng hoặc SĐT (tùy chọn)...";
    searchHint2Input.value = adm.searchHint2 !== undefined ? adm.searchHint2 : "Bỏ trống nếu không cần lọc.";

    // Tab 2
    photoModeSelect.value = adm.photoMode || "ALL";
    photoDeliveryModeSelect.value = adm.photoDeliveryMode === "PROXY" ? "PROXY" : "DIRECT";
    photoFolderHint.textContent = adm.photoFolderReady
      ? "Thư mục ảnh Google Drive đã kết nối sẵn sàng."
      : "Chưa có ID thư mục ảnh Drive hợp lệ nên ảnh đang tạm khóa OFF.";
    hideEmptyPhotoChk.checked = Boolean(adm.hideEmptyPhotoFrame);
    photoFolderIdInput.value = adm.photoFolderId || "";
    floorPrefixInput.value = adm.floorFolderPrefix || "TẦNG";
    f15PadZeroChk.checked = adm.f15PadZero !== false;
    photoTemplateInput.value = adm.photoPathTemplate || DEFAULT_F15_TPL;
    floorPhotoRulesInput.value = adm.floorPhotoRulesRaw || "";
    thayTrucListInput.value = adm.thayTrucList || "THÍCH TỊNH NGHĨA";
    trangThaiListInput.value = adm.trangThaiList || "TRỐNG|SINH PHẦN|đã đký thủy táng";
    appColQHInput.value = adm.appColQuanHe || "";
    appColSinhInput.value = adm.appColSinh || "";
    appColCCCDInput.value = adm.appColCCCD || "";
    appColNgayCapInput.value = adm.appColNgayCap || "";

    // Tab 3: Cấu trúc Tầng 6
    specialFloorsInput.value = Array.isArray(adm.specialFloors) ? adm.specialFloors.join(",") : "6";
    f6StartRowInput.value = adm.f6StartRow || 4;
    f6ColViTriInput.value = adm.f6ColViTri || "A";
    f6ColHoTenInput.value = adm.f6ColHoTen || "B";
    f6ColPhapDanhInput.value = adm.f6ColPhapDanh || "C";
    f6ColTuoiInput.value = adm.f6ColTuoi || "D";
    f6ColMatALInput.value = adm.f6ColMatAL || "E";
    f6ColMatDLInput.value = adm.f6ColMatDL || "F";
    f6ColLienHeInput.value = adm.f6ColLienHe || "G";
    f6ColGhiChuInput.value = adm.f6ColGhiChu || "H";
    f6StripPVChk.checked = adm.f6StripPhamVi !== false;
    f6StripCGChk.checked = adm.f6StripChuGoc !== false;
    f6CleanHTChk.checked = adm.f6CleanHoTen !== false;
    f6PhamViListInput.value = adm.f6PhamViList || "TKT|HT|ĐĐ|DD|TT|TK|TĐ|TD|NS|NT|SC";
    f6MidSepInput.value = adm.f6MidSep !== undefined ? adm.f6MidSep : ".,-/–—:";
    f6ChuGocListInput.value = adm.f6ChuGocList || "THÍCH";
    f6PhotoFolderIdInput.value = adm.f6PhotoFolderId || "";
    f6DaiPrefixInput.value = adm.f6DaiPrefix !== undefined ? adm.f6DaiPrefix : "DÃI";
    f6PadZeroChk.checked = adm.f6PadZero !== false;
    f6SubPathInput.value = adm.f6SubPathPattern || "{TangFolder}/{Cua}/{DaiFolder}";
    f6FilePatternInput.value = adm.f6FileNamePattern || "{HoTen} {PhapDanh} {STT}";

    draftHiddenSet = new Set((adm.hiddenFloors || []).map((x) => String(x)));
    draftLockedSet = new Set((adm.lockedFloors || []).map((x) => String(x)).filter((x) => !draftHiddenSet.has(x)));
    lockedDisplayModeSelect.value = adm.lockedDisplayMode === "ICON_ONLY" ? "ICON_ONLY" : "POPUP";
    lockedTierLabelInput.value = adm.lockedTierLabel !== undefined ? adm.lockedTierLabel : "Tăng Chúng Chùa";
    lockedNoticeMsgInput.value = adm.lockedNoticeMsg !== undefined ? adm.lockedNoticeMsg : "Tăng Chúng Chùa mới được xem.";
    syncLockedModeFieldVisibility();
    draftSkipPhotoSet = new Set((adm.skipPhotoFloors || []).map((x) => String(x)));
    renderFloorsCheckboxes(adm.totalFloors || 6);
    updateF15Preview();
    updateF6Preview();

    draftNews = Array.isArray(news)
      ? news.map((n) => ({
          date: n.date || "THÔNG BÁO",
          title: n.title || "",
          body: n.body || ""
        }))
      : [];
    renderNewsEditor();

    if (exportXlsxBtn) {
      if (adm.exportXlsxUrl) {
        exportXlsxBtn.href = adm.exportXlsxUrl;
        exportXlsxBtn.hidden = false;
      } else {
        exportXlsxBtn.hidden = true;
      }
    }

    const photoCount = stats && typeof stats.photoCount === "number" ? stats.photoCount : 0;
    syncStatsEl.innerHTML = `
      <strong>Trạng thái chỉ mục ảnh Drive:</strong> hiện có <strong>${photoCount}</strong> ảnh đã lập chỉ mục.<br>
      Lưu ý: Sau khi đổi <em>Thư mục ảnh gốc</em>, <em>Thư mục riêng Tầng 6</em> hoặc bật/tắt <em>Tầng map ảnh</em>, hãy bấm <strong>Quét lại chỉ mục ảnh Drive ngay</strong>.
    `;
  }

  function renderNewsEditor() {
    if (draftNews.length === 0) {
      newsListEl.innerHTML = `<div class="hint">Chưa có bài thông báo nào. Bấm "Thêm thông báo" để tạo mới.</div>`;
      return;
    }
    newsListEl.innerHTML = draftNews
      .map(
        (item, idx) => `
        <div class="admin-news-item" data-news-idx="${idx}">
          <div class="admin-news-item-top">
            <input type="text" data-news-field="date" placeholder="Nhãn / Ngày" value="${escapeHtml(item.date)}">
            <button type="button" class="admin-news-del" data-del-news="${idx}">Xóa</button>
          </div>
          <input type="text" data-news-field="title" placeholder="Tiêu đề thông báo" value="${escapeHtml(item.title)}">
          <textarea data-news-field="body" placeholder="Nội dung thông báo...">${escapeHtml(item.body)}</textarea>
        </div>
      `
      )
      .join("");
  }

  function readDraftNewsFromDom() {
    const items = [];
    newsListEl.querySelectorAll(".admin-news-item").forEach((box) => {
      const date  = box.querySelector('[data-news-field="date"]').value.trim();
      const title = box.querySelector('[data-news-field="title"]').value.trim();
      const body  = box.querySelector('[data-news-field="body"]').value.trim();
      if (title || body) items.push({ date: date || "THÔNG BÁO", title, body });
    });
    return items;
  }

  function buildFullSettingsPayload() {
    const totalFloors = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    const hiddenFloors = Array.from(draftHiddenSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors)
      .sort((a, b) => Number(a) - Number(b));
    const lockedFloors = Array.from(draftLockedSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors && !draftHiddenSet.has(f))
      .sort((a, b) => Number(a) - Number(b));
    const skipPhotoFloors = Array.from(draftSkipPhotoSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors)
      .sort((a, b) => Number(a) - Number(b));

    return {
      photoMode: photoModeSelect.value,
      photoDeliveryMode: photoDeliveryModeSelect.value === "PROXY" ? "PROXY" : "DIRECT",
      photoFolderId: photoFolderIdInput.value.trim(),
      floorFolderPrefix: floorPrefixInput.value.trim() || "TẦNG",
      photoPathTemplate: photoTemplateInput.value.trim() || DEFAULT_F15_TPL,
      f15PadZero: f15PadZeroChk.checked,
      floorPhotoRulesRaw: floorPhotoRulesInput.value.trim(),
      skipPhotoFloors,
      hideEmptyPhotoFrame: hideEmptyPhotoChk.checked,
      showFeeVisit: showFeeVisitChk.checked,
      showMap2D: showMap2DChk.checked,
      allowMap2D: allowMap2DChk ? allowMap2DChk.checked : false,
      monkSilentAfterFound: monkSilentAfterFoundChk ? monkSilentAfterFoundChk.checked : true,
      hiddenFloors,
      lockedFloors,
      lockedDisplayMode: lockedDisplayModeSelect.value === "ICON_ONLY" ? "ICON_ONLY" : "POPUP",
      lockedTierLabel: lockedTierLabelInput.value.trim(),
      lockedNoticeMsg: lockedNoticeMsgInput.value.trim(),
      totalFloors,
      maxResults: Number(maxResultsInput.value) || 15,
      mapDisplayMode: mapDisplayModeSelect.value || "FIT",
      showHumanScale: showHumanScaleChk.checked,
      personHeightCm: Math.max(100, Math.min(220, Number(personHeightCmInput.value) || 170)),
      shelfHeightCm: Math.max(5, Math.min(50, Number(shelfHeightCmInput.value) || 11)),
      baseHeightCm: Math.max(0, Math.min(100, Number(baseHeightCmInput.value) || 0)),
      siteTitle: siteTitleInput.value.trim(),
      siteSubtitle: siteSubtitleInput.value.trim(),
      searchLbl1: searchLbl1Input.value.trim() || "Họ Tên",
      searchPh1: searchPh1Input.value.trim(),
      searchHint1: searchHint1Input.value.trim(),
      searchLbl2: searchLbl2Input.value.trim() || "Lọc thêm",
      searchPh2: searchPh2Input.value.trim(),
      searchHint2: searchHint2Input.value.trim(),
      ageAddOne: ageAddOneSelect.value === "1",
      lunarYearFormat: lunarYearFmtSelect.value === "Number" ? "Number" : "CanChi",
      thayTrucList: thayTrucListInput.value.trim(),
      trangThaiList: trangThaiListInput.value.trim(),
      appColQuanHe: appColQHInput.value.trim().toUpperCase(),
      appColSinh: appColSinhInput.value.trim().toUpperCase(),
      appColCCCD: appColCCCDInput.value.trim().toUpperCase(),
      appColNgayCap: appColNgayCapInput.value.trim().toUpperCase(),

      specialFloors: specialFloorsInput.value.trim(),
      f6StartRow: Number(f6StartRowInput.value) || 4,
      f6ColViTri: f6ColViTriInput.value.trim().toUpperCase() || "A",
      f6ColHoTen: f6ColHoTenInput.value.trim().toUpperCase() || "B",
      f6ColPhapDanh: f6ColPhapDanhInput.value.trim().toUpperCase() || "C",
      f6ColTuoi: f6ColTuoiInput.value.trim().toUpperCase() || "D",
      f6ColMatAL: f6ColMatALInput.value.trim().toUpperCase() || "E",
      f6ColMatDL: f6ColMatDLInput.value.trim().toUpperCase() || "F",
      f6ColLienHe: f6ColLienHeInput.value.trim().toUpperCase() || "G",
      f6ColGhiChu: f6ColGhiChuInput.value.trim().toUpperCase() || "H",
      f6StripPhamVi: f6StripPVChk.checked,
      f6StripChuGoc: f6StripCGChk.checked,
      f6CleanHoTen: f6CleanHTChk.checked,
      f6PhamViList: f6PhamViListInput.value.trim(),
      f6MidSep: f6MidSepInput.value,
      f6ChuGocList: f6ChuGocListInput.value.trim(),
      f6PhotoFolderId: f6PhotoFolderIdInput.value.trim(),
      f6DaiPrefix: f6DaiPrefixInput.value.trim(),
      f6PadZero: f6PadZeroChk.checked,
      f6SubPathPattern: f6SubPathInput.value.trim() || "{TangFolder}/{Cua}/{DaiFolder}",
      f6FileNamePattern: f6FilePatternInput.value.trim() || "{HoTen} {PhapDanh} {STT}"
    };
  }

  async function saveSettingsBundle(btnEl, defaultLabel, newsOverride) {
    btnEl.disabled = true;
    btnEl.textContent = "Đang lưu lên Google Sheets...";
    showStatus("");

    try {
      const payload = { token, settings: buildFullSettingsPayload() };
      if (newsOverride !== undefined) payload.news = newsOverride;

      const res = await adminSaveSettings(payload);
      if (res && res.unauthorized) {
        saveToken("");
        openAdminModal();
        loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml(res.msg)}</div>`;
        return;
      }
      if (!res || !res.ok) {
        showStatus((res && res.msg) || "Không lưu được cài đặt.", true);
        return;
      }

      clearAllCaches(undefined, { includePhotos: true });
      if (allowMap2DChk) appStore.setAllowMap2D(allowMap2DChk.checked);
      if (monkSilentAfterFoundChk) appStore.setMonkSilentAfterFound(monkSilentAfterFoundChk.checked);
      appStore.applyServerSettings(res.settings);
      if (Array.isArray(res.news)) appStore.applyServerNews(res.news);
      populateForm(res.settings, res.adminSettings, res.news, res.stats);
      if (onSettingsUpdated) onSettingsUpdated(res.settings);
      showStatus(res.msg || "Đã lưu cài đặt thành công!");
    } catch (err) {
      showStatus("Lỗi kết nối khi lưu cài đặt.", true);
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = defaultLabel;
    }
  }

  async function openAdminModal() {
    loginMsgEl.innerHTML = "";
    showStatus("");
    modalEl.hidden = false;

    if (token) {
      loginView.hidden = true;
      panelView.hidden = false;
      showStatus("Đang xác thực phiên quản trị...");
      try {
        const res = await adminVerify(token);
        if (res && res.ok) {
          showStatus("");
          appStore.applyServerSettings(res.settings);
          appStore.applyServerNews(res.news);
          populateForm(res.settings, res.adminSettings, res.news, res.stats);
          return;
        }
      } catch (e) {}
      saveToken("");
    }

    loginView.hidden = false;
    panelView.hidden = true;
    passwordInput.value = "";
    setTimeout(() => passwordInput.focus(), 50);
  }

  function closeAdminModal() {
    modalEl.hidden = true;
  }

  // Event listeners
  floorsGridEl.addEventListener("change", (e) => {
    const sel = e.target.closest("[data-floor-perm]");
    if (!sel) return;
    const fStr = sel.dataset.floorPerm;
    const mode = sel.value;
    draftHiddenSet.delete(fStr);
    draftLockedSet.delete(fStr);
    if (mode === "hide") draftHiddenSet.add(fStr);
    else if (mode === "lock") draftLockedSet.add(fStr);
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  photoFloorsGridEl.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-floor-photo]");
    if (!chk) return;
    if (chk.checked) draftSkipPhotoSet.delete(chk.dataset.floorPhoto);
    else draftSkipPhotoSet.add(chk.dataset.floorPhoto);
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  totalFloorsInput.addEventListener("input", () => renderFloorsCheckboxes(totalFloorsInput.value));
  showAllFloorsBtn.addEventListener("click", () => {
    draftHiddenSet.clear();
    draftLockedSet.clear();
    renderFloorsCheckboxes(totalFloorsInput.value);
  });
  lockAllFloorsBtn.addEventListener("click", () => {
    const total = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    draftHiddenSet.clear();
    draftLockedSet.clear();
    for (let f = 1; f <= total; f++) draftLockedSet.add(String(f));
    renderFloorsCheckboxes(total);
  });
  hideAllFloorsBtn.addEventListener("click", () => {
    const total = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    draftHiddenSet.clear();
    draftLockedSet.clear();
    for (let f = 1; f <= total; f++) draftHiddenSet.add(String(f));
    renderFloorsCheckboxes(total);
  });
  function syncLockedModeFieldVisibility() {
    const iconOnly = lockedDisplayModeSelect.value === "ICON_ONLY";
    lockedTierLabelWrap.hidden = iconOnly;
    lockedNoticeMsgWrap.hidden = iconOnly;
  }

  lockedDisplayModeSelect.addEventListener("change", syncLockedModeFieldVisibility);
  previewHiddenChk.addEventListener("change", syncAdminPreviewContext);

  // Live preview 5 tầng dưới
  [photoTemplateInput, floorPrefixInput].forEach((el) => el.addEventListener("input", () => {
    updateF15Preview();
    updateF6Preview();
  }));
  f15PadZeroChk.addEventListener("change", updateF15Preview);
  resetPhotoTplBtn.addEventListener("click", () => {
    photoTemplateInput.value = DEFAULT_F15_TPL;
    updateF15Preview();
  });
  photoTokenChipsEl.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-insert-token]");
    if (!chip) return;
    const tok = chip.dataset.insertToken;
    const start = photoTemplateInput.selectionStart ?? photoTemplateInput.value.length;
    const end = photoTemplateInput.selectionEnd ?? photoTemplateInput.value.length;
    photoTemplateInput.value = photoTemplateInput.value.slice(0, start) + tok + photoTemplateInput.value.slice(end);
    photoTemplateInput.focus();
    try { photoTemplateInput.setSelectionRange(start + tok.length, start + tok.length); } catch (err) {}
    updateF15Preview();
  });

  // Live preview Tầng 6
  [f6DaiPrefixInput, f6SubPathInput, f6FilePatternInput, f6PhamViListInput, f6MidSepInput, f6ChuGocListInput]
    .forEach((el) => el.addEventListener("input", updateF6Preview));
  [f6StripPVChk, f6StripCGChk, f6CleanHTChk, f6PadZeroChk]
    .forEach((el) => el.addEventListener("change", updateF6Preview));

  resetCabinetScaleBtn.addEventListener("click", () => {
    mapDisplayModeSelect.value = "FIT";
    showHumanScaleChk.checked = true;
    personHeightCmInput.value = 170;
    shelfHeightCmInput.value = 11;
    baseHeightCmInput.value = 10;
  });

  resetSearchUiBtn.addEventListener("click", () => {
    searchLbl1Input.value = "Họ Tên";
    searchPh1Input.value = "Nhập tên, mã vị trí hoặc SĐT...";
    searchHint1Input.value = "Không cần dấu, tìm từ 1 chữ.";
    searchLbl2Input.value = "Lọc thêm";
    searchPh2Input.value = "Năm mất, tầng hoặc SĐT (tùy chọn)...";
    searchHint2Input.value = "Bỏ trống nếu không cần lọc.";
  });

  resetF6DefaultsBtn.addEventListener("click", () => {
    specialFloorsInput.value = "6";
    f6StartRowInput.value = 4;
    f6ColViTriInput.value = "A";
    f6ColHoTenInput.value = "B";
    f6ColPhapDanhInput.value = "C";
    f6ColTuoiInput.value = "D";
    f6ColMatALInput.value = "E";
    f6ColMatDLInput.value = "F";
    f6ColLienHeInput.value = "G";
    f6ColGhiChuInput.value = "H";
    f6StripPVChk.checked = true;
    f6StripCGChk.checked = true;
    f6CleanHTChk.checked = true;
    f6PhamViListInput.value = "TKT|HT|ĐĐ|DD|TT|TK|TĐ|TD|NS|NT|SC";
    f6MidSepInput.value = ".,-/–—:";
    f6ChuGocListInput.value = "THÍCH";
    f6DaiPrefixInput.value = "DÃI";
    f6PadZeroChk.checked = true;
    f6SubPathInput.value = "{TangFolder}/{Cua}/{DaiFolder}";
    f6FilePatternInput.value = "{HoTen} {PhapDanh} {STT}";
    updateF6Preview();
  });

  titleTriggerEl.addEventListener("click", () => {
    tapCount++;
    clearTimeout(tapTimer);
    if (tapCount >= 5) {
      tapCount = 0;
      openAdminModal();
      return;
    }
    tapTimer = setTimeout(() => { tapCount = 0; }, 2200);
  });

  navAdminBtn.addEventListener("click", openAdminModal);
  closeBtn.addEventListener("click", closeAdminModal);
  modalEl.addEventListener("click", (e) => {
    if (e.target.dataset.closeAdmin === "true") closeAdminModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalEl.hidden) closeAdminModal();
  });

  modalEl.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      showStatus("");
      switchAdminTab(btn.dataset.adminTab);
    });
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const password = passwordInput.value;
    if (!password) return;

    loginBtn.disabled = true;
    loginBtn.textContent = "Đang xác thực...";
    loginMsgEl.innerHTML = "";

    try {
      const res = await adminLogin(password);
      if (!res || !res.ok) {
        loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml((res && res.msg) || "Đăng nhập thất bại.")}</div>`;
        return;
      }
      saveToken(res.token);
      passwordInput.value = "";
      loginView.hidden = true;
      panelView.hidden = false;
      appStore.applyServerSettings(res.settings);
      appStore.applyServerNews(res.news);
      populateForm(res.settings, res.adminSettings, res.news, res.stats);
      showStatus("Đăng nhập quản trị thành công.");
    } catch (err) {
      loginMsgEl.innerHTML = `<div class="msg-error">Không thể kết nối máy chủ xác thực. Vui lòng thử lại.</div>`;
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = "Đăng nhập quản trị";
    }
  });

  settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    saveSettingsBundle(saveSettingsBtn, "💾 Lưu thay đổi lên Google Sheets");
  });

  photoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    saveSettingsBundle(savePhotoBtn, "💾 Lưu cấu hình ảnh & 5 tầng dưới");
  });

  floor6Form.addEventListener("submit", (e) => {
    e.preventDefault();
    saveSettingsBundle(saveF6Btn, "💾 Lưu cấu trúc Tầng 6 lên Google Sheets");
  });

  addNewsBtn.addEventListener("click", () => {
    draftNews = readDraftNewsFromDom();
    draftNews.unshift({ date: "THÔNG BÁO", title: "", body: "" });
    renderNewsEditor();
  });

  newsListEl.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del-news]");
    if (!delBtn) return;
    draftNews = readDraftNewsFromDom();
    const idx = Number(delBtn.dataset.delNews);
    if (!isNaN(idx)) {
      draftNews.splice(idx, 1);
      renderNewsEditor();
    }
  });

  saveNewsBtn.addEventListener("click", () => {
    const updatedNews = readDraftNewsFromDom();
    saveSettingsBundle(saveNewsBtn, "💾 Lưu thông báo", updatedNews);
  });

  modalEl.querySelectorAll("[data-sync-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = btn.dataset.syncTarget;
      const origText = btn.textContent;
      modalEl.querySelectorAll("[data-sync-target]").forEach((b) => (b.disabled = true));
      btn.textContent = "⏳ Đang đồng bộ (vui lòng đợi 10–30 giây)...";
      showStatus("");

      try {
        const res = await adminRunSync({ token, target });
        if (res && res.unauthorized) {
          saveToken("");
          openAdminModal();
          loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml(res.msg)}</div>`;
          return;
        }
        if (!res || !res.ok) {
          showStatus((res && res.msg) || "Đồng bộ thất bại.", true);
          return;
        }
        clearAllCaches(undefined, { includePhotos: target === "photos" || target === "all" });
        if (res.stats) {
          populateForm(appStore.getSnapshot(), lastAdminSettings, appStore.getSnapshot().news, res.stats);
        }
        showStatus(res.msg || "Đồng bộ thành công!");
      } catch (err) {
        showStatus("Không kết nối được máy chủ đồng bộ.", true);
      } finally {
        modalEl.querySelectorAll("[data-sync-target]").forEach((b) => (b.disabled = false));
        btn.textContent = origText;
      }
    });
  });

  logoutBtn.addEventListener("click", async () => {
    const oldToken = token;
    saveToken("");
    closeAdminModal();
    if (oldToken) {
      try { await adminLogout(oldToken); } catch (e) {}
    }
  });

  if (token) {
    navAdminBtn.hidden = false;
    appStore.setAdminLoggedIn(true);
    syncAdminPreviewContext();
    // Tự nạp adminSettings ngầm để form sửa có sẵn cấu hình Tầng 6 ngay cả khi chưa mở hộp thoại Quản trị
    adminVerify(token)
      .then((res) => {
        if (res && res.ok) {
          appStore.applyAdminSettings(res.adminSettings || res.settings);
        } else if (res && res.unauthorized) {
          saveToken("");
        }
      })
      .catch(() => {});
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("admin") === "1" || window.location.hash === "#admin") {
    openAdminModal();
    try { window.history.replaceState({}, "", window.location.pathname); } catch (e) {}
  }

  function handleSessionExpired(msg) {
    saveToken("");
    openAdminModal();
    if (msg) loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml(msg)}</div>`;
  }

  return {
    openAdminModal,
    getToken: () => token,
    handleSessionExpired
  };
}
