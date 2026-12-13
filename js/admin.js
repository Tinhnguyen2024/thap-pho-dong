import {
  adminLogin,
  adminLogout,
  adminRunSync,
  adminSaveSettings,
  adminVerify,
  clearAllCaches,
  setAdminReadContext
} from "./api.js?v=4.4";
import { escapeHtml } from "./ui.js?v=4.4";

const SESSION_TOKEN_KEY = "thapPhoDong_admin_token_v1";
const DEFAULT_PHOTO_TPL = "TẦNG {TANG}/{CUA}/{KE}/{HOTEN} {HU2}";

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
  photoModeSelect,
  photoFolderHint,
  hideEmptyPhotoChk,
  photoFolderIdInput,
  photoFloorsGridEl,
  photoTemplateInput,
  resetPhotoTplBtn,
  photoTokenChipsEl,
  photoPathPreviewEl,
  floorPhotoRulesInput,
  savePhotoBtn,
  showFeeVisitChk,
  showMap2DChk,
  totalFloorsInput,
  maxResultsInput,
  floorsGridEl,
  showAllFloorsBtn,
  hideAllFloorsBtn,
  previewHiddenChk,
  siteTitleInput,
  siteSubtitleInput,
  saveSettingsBtn,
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
  let draftSkipPhotoSet = new Set(["6"]);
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
      visHtml.push(`
        <label class="floor-chk-pill${isHidden ? " is-hidden" : ""}">
          <input type="checkbox" data-floor-vis="${fStr}" ${isHidden ? "" : "checked"}>
          <span>Tầng ${fStr}${isHidden ? " (Ẩn)" : ""}</span>
        </label>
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

  function updatePathPreview() {
    const tpl = (photoTemplateInput.value || "").trim() || DEFAULT_PHOTO_TPL;
    const sample = tpl
      .replace(/\{TANG\}/gi, "5")
      .replace(/\{SHEET\}/gi, "TANG 5")
      .replace(/\{CUA\}/gi, "I")
      .replace(/\{KE\}/gi, "A")
      .replace(/\{HU2\}/gi, "03")
      .replace(/\{HU\}/gi, "3")
      .replace(/\{HOTEN\}/gi, "NGUYỄN THỊ CHÍNH")
      .replace(/\{STT\}/gi, "I.A3");
    photoPathPreviewEl.innerHTML = `<strong>Xem trước (Tầng 5, ô I.A3):</strong><br>${escapeHtml(sample)}.jpg`;
  }

  function populateForm(settings, adminSettings, news, stats) {
    const adm = adminSettings || settings || {};
    lastAdminSettings = { ...adm };

    showFeeVisitChk.checked = Boolean(adm.showFeeVisit);
    showMap2DChk.checked = Boolean(adm.showMap2D);
    totalFloorsInput.value = adm.totalFloors || 6;
    maxResultsInput.value = adm.maxResults || 15;
    siteTitleInput.value = adm.siteTitle || "";
    siteSubtitleInput.value = adm.siteSubtitle || "";

    // Tab Ảnh & Đường dẫn
    photoModeSelect.value = adm.photoMode || "ALL";
    photoFolderHint.textContent = adm.photoFolderReady
      ? "Thư mục ảnh Google Drive đã kết nối sẵn sàng."
      : "Chưa có ID thư mục ảnh Drive hợp lệ nên ảnh đang tạm khóa OFF.";
    hideEmptyPhotoChk.checked = Boolean(adm.hideEmptyPhotoFrame);
    photoFolderIdInput.value = adm.photoFolderId || "";
    photoTemplateInput.value = adm.photoPathTemplate || DEFAULT_PHOTO_TPL;
    floorPhotoRulesInput.value = adm.floorPhotoRulesRaw || "";

    draftHiddenSet = new Set((adm.hiddenFloors || []).map((x) => String(x)));
    draftSkipPhotoSet = new Set((adm.skipPhotoFloors || []).map((x) => String(x)));
    renderFloorsCheckboxes(adm.totalFloors || 6);
    updatePathPreview();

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
      Lưu ý: Sau khi đổi <em>Thư mục ảnh gốc</em> hoặc bật/tắt <em>Tầng map ảnh</em>, hãy bấm <strong>Quét lại chỉ mục ảnh Drive ngay</strong> bên dưới.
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
            <input type="text" data-news-field="date" placeholder="Nhãn / Ngày (VD: THÔNG BÁO)" value="${escapeHtml(item.date)}">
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
      if (title || body) {
        items.push({ date: date || "THÔNG BÁO", title, body });
      }
    });
    return items;
  }

  function buildFullSettingsPayload() {
    const totalFloors = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    const hiddenFloors = Array.from(draftHiddenSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors)
      .sort((a, b) => Number(a) - Number(b));
    const skipPhotoFloors = Array.from(draftSkipPhotoSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors)
      .sort((a, b) => Number(a) - Number(b));

    return {
      photoMode: photoModeSelect.value,
      photoFolderId: photoFolderIdInput.value.trim(),
      photoPathTemplate: photoTemplateInput.value.trim() || DEFAULT_PHOTO_TPL,
      floorPhotoRulesRaw: floorPhotoRulesInput.value.trim(),
      skipPhotoFloors,
      hideEmptyPhotoFrame: hideEmptyPhotoChk.checked,
      showFeeVisit: showFeeVisitChk.checked,
      showMap2D: showMap2DChk.checked,
      hiddenFloors,
      totalFloors,
      maxResults: Number(maxResultsInput.value) || 15,
      siteTitle: siteTitleInput.value.trim(),
      siteSubtitle: siteSubtitleInput.value.trim()
    };
  }

  async function saveSettingsBundle(btnEl, defaultLabel, newsOverride) {
    btnEl.disabled = true;
    btnEl.textContent = "Đang lưu lên Google Sheets...";
    showStatus("");

    try {
      const payload = {
        token,
        settings: buildFullSettingsPayload()
      };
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

      clearAllCaches();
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

  // Sự kiện lưới chọn Ẩn/Hiện từng tầng & Bỏ qua ảnh theo tầng
  floorsGridEl.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-floor-vis]");
    if (!chk) return;
    const fStr = chk.dataset.floorVis;
    if (chk.checked) draftHiddenSet.delete(fStr);
    else draftHiddenSet.add(fStr);
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  photoFloorsGridEl.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-floor-photo]");
    if (!chk) return;
    const fStr = chk.dataset.floorPhoto;
    if (chk.checked) draftSkipPhotoSet.delete(fStr);
    else draftSkipPhotoSet.add(fStr);
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  totalFloorsInput.addEventListener("input", () => {
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  showAllFloorsBtn.addEventListener("click", () => {
    draftHiddenSet.clear();
    renderFloorsCheckboxes(totalFloorsInput.value);
  });

  hideAllFloorsBtn.addEventListener("click", () => {
    const total = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    draftHiddenSet.clear();
    for (let f = 1; f <= total; f++) draftHiddenSet.add(String(f));
    renderFloorsCheckboxes(total);
  });

  previewHiddenChk.addEventListener("change", () => {
    syncAdminPreviewContext();
  });

  // Bộ chèn nhanh thẻ biến vào cấu trúc đường dẫn ảnh
  photoTemplateInput.addEventListener("input", updatePathPreview);

  resetPhotoTplBtn.addEventListener("click", () => {
    photoTemplateInput.value = DEFAULT_PHOTO_TPL;
    updatePathPreview();
  });

  photoTokenChipsEl.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-insert-token]");
    if (!chip) return;
    const tok = chip.dataset.insertToken;
    const start = photoTemplateInput.selectionStart ?? photoTemplateInput.value.length;
    const end = photoTemplateInput.selectionEnd ?? photoTemplateInput.value.length;
    const before = photoTemplateInput.value.slice(0, start);
    const after = photoTemplateInput.value.slice(end);
    photoTemplateInput.value = before + tok + after;
    photoTemplateInput.focus();
    const pos = start + tok.length;
    try { photoTemplateInput.setSelectionRange(pos, pos); } catch (err) {}
    updatePathPreview();
  });

  titleTriggerEl.addEventListener("click", () => {
    tapCount++;
    clearTimeout(tapTimer);
    if (tapCount >= 5) {
      tapCount = 0;
      openAdminModal();
      return;
    }
    tapTimer = setTimeout(() => {
      tapCount = 0;
    }, 2200);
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
    saveSettingsBundle(savePhotoBtn, "💾 Lưu cấu hình ảnh & đường dẫn");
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

        clearAllCaches();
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
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("admin") === "1" || window.location.hash === "#admin") {
    openAdminModal();
    try {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, "", cleanUrl);
    } catch (e) {}
  }

  function handleSessionExpired(msg) {
    saveToken("");
    openAdminModal();
    if (msg) {
      loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml(msg)}</div>`;
    }
  }

  return {
    openAdminModal,
    getToken: () => token,
    handleSessionExpired
  };
}
