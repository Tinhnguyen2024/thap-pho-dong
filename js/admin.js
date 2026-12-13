import {
  adminLogin,
  adminLogout,
  adminRunSync,
  adminSaveSettings,
  adminVerify,
  clearAllCaches,
  setAdminReadContext
} from "./api.js?v=4.2";
import { escapeHtml } from "./ui.js?v=4.2";

const SESSION_TOKEN_KEY = "thapPhoDong_admin_token_v1";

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
  photoModeSelect,
  photoFolderHint,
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
  logoutBtn,
  appStore,
  onSettingsUpdated
}) {
  let token = "";
  let draftNews = [];
  let draftHiddenSet = new Set();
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
    const html = [];
    for (let f = 1; f <= total; f++) {
      const fStr = String(f);
      const isHidden = draftHiddenSet.has(fStr);
      html.push(`
        <label class="floor-chk-pill${isHidden ? " is-hidden" : ""}">
          <input type="checkbox" data-floor-vis="${fStr}" ${isHidden ? "" : "checked"}>
          <span>Tầng ${fStr}${isHidden ? " (Ẩn)" : ""}</span>
        </label>
      `);
    }
    floorsGridEl.innerHTML = html.join("");
  }

  function populateForm(settings, news, stats) {
    photoModeSelect.value = settings.photoMode || "ALL";
    photoFolderHint.textContent = settings.photoFolderReady
      ? "Thư mục ảnh Google Drive đã kết nối sẵn sàng."
      : "Chưa điền PHOTO_FOLDER_ID trong Mã.gs nên ảnh đang tạm khóa OFF.";
    showFeeVisitChk.checked = Boolean(settings.showFeeVisit);
    showMap2DChk.checked = Boolean(settings.showMap2D);
    totalFloorsInput.value = settings.totalFloors || 6;
    maxResultsInput.value = settings.maxResults || 15;
    siteTitleInput.value = settings.siteTitle || "";
    siteSubtitleInput.value = settings.siteSubtitle || "";

    draftHiddenSet = new Set((settings.hiddenFloors || []).map((x) => String(x)));
    renderFloorsCheckboxes(settings.totalFloors || 6);

    draftNews = Array.isArray(news)
      ? news.map((n) => ({
          date: n.date || "THÔNG BÁO",
          title: n.title || "",
          body: n.body || ""
        }))
      : [];
    renderNewsEditor();

    const photoCount = stats && typeof stats.photoCount === "number" ? stats.photoCount : 0;
    syncStatsEl.innerHTML = `
      <strong>Trạng thái chỉ mục ảnh Drive:</strong> hiện có <strong>${photoCount}</strong> ảnh đã lập chỉ mục.<br>
      Nhấn các nút bên dưới để chạy đồng bộ trực tiếp từ điện thoại/máy tính mà không cần mở trình soạn thảo Apps Script.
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
          populateForm(res.settings, res.news, res.stats);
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

  // Sự kiện lưới chọn Ẩn/Hiện từng tầng
  floorsGridEl.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-floor-vis]");
    if (!chk) return;
    const fStr = chk.dataset.floorVis;
    if (chk.checked) draftHiddenSet.delete(fStr);
    else draftHiddenSet.add(fStr);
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
      populateForm(res.settings, res.news, res.stats);
      showStatus("Đăng nhập quản trị thành công.");
    } catch (err) {
      loginMsgEl.innerHTML = `<div class="msg-error">Không thể kết nối máy chủ xác thực. Vui lòng thử lại.</div>`;
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = "Đăng nhập quản trị";
    }
  });

  settingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    saveSettingsBtn.disabled = true;
    saveSettingsBtn.textContent = "Đang lưu lên Google Sheets...";
    showStatus("");

    const totalFloors = Math.max(1, Math.min(12, Number(totalFloorsInput.value) || 6));
    const hiddenFloors = Array.from(draftHiddenSet)
      .filter((f) => Number(f) >= 1 && Number(f) <= totalFloors)
      .sort((a, b) => Number(a) - Number(b));

    const payloadSettings = {
      photoMode: photoModeSelect.value,
      showFeeVisit: showFeeVisitChk.checked,
      showMap2D: showMap2DChk.checked,
      hiddenFloors,
      totalFloors,
      maxResults: Number(maxResultsInput.value) || 15,
      siteTitle: siteTitleInput.value.trim(),
      siteSubtitle: siteSubtitleInput.value.trim()
    };

    try {
      const res = await adminSaveSettings({ token, settings: payloadSettings });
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
      populateForm(res.settings, res.news, res.stats);
      if (onSettingsUpdated) onSettingsUpdated(res.settings);
      showStatus(res.msg || "Đã lưu cài đặt thành công!");
    } catch (err) {
      showStatus("Lỗi kết nối khi lưu cài đặt.", true);
    } finally {
      saveSettingsBtn.disabled = false;
      saveSettingsBtn.textContent = "💾 Lưu thay đổi lên Google Sheets";
    }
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

  saveNewsBtn.addEventListener("click", async () => {
    const updatedNews = readDraftNewsFromDom();
    saveNewsBtn.disabled = true;
    saveNewsBtn.textContent = "Đang lưu...";
    showStatus("");

    try {
      const res = await adminSaveSettings({
        token,
        settings: appStore.getSnapshot(),
        news: updatedNews
      });
      if (res && res.unauthorized) {
        saveToken("");
        openAdminModal();
        loginMsgEl.innerHTML = `<div class="msg-error">${escapeHtml(res.msg)}</div>`;
        return;
      }
      if (!res || !res.ok) {
        showStatus((res && res.msg) || "Không lưu được thông báo.", true);
        return;
      }

      appStore.applyServerNews(res.news);
      populateForm(res.settings, res.news, res.stats);
      showStatus("Đã cập nhật mục Thông báo thành công!");
    } catch (err) {
      showStatus("Lỗi kết nối khi lưu thông báo.", true);
    } finally {
      saveNewsBtn.disabled = false;
      saveNewsBtn.textContent = "💾 Lưu thông báo";
    }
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
          populateForm(appStore.getSnapshot(), appStore.getSnapshot().news, res.stats);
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
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("admin") === "1" || window.location.hash === "#admin") {
    openAdminModal();
    try {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, "", cleanUrl);
    } catch (e) {}
  }

  return { openAdminModal };
}
