const DISMISS_KEY = "thapPhoDong_pwa_banner_dismiss_v1";
const DISMISS_DAYS = 7;

function getDeviceInfo() {
  const ua = navigator.userAgent || "";
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const isMobile = isIOS || isAndroid || /mobile/i.test(ua);
  const isZalo = /zalo/i.test(ua);
  const isFacebook = /fban|fbav|fb_iab/i.test(ua);
  const isInApp =
    isZalo ||
    isFacebook ||
    /instagram|line|micromessenger|tiktok/i.test(ua) ||
    (isAndroid && /\bwv\b/i.test(ua));
  const isIOSSafari =
    isIOS &&
    /safari/i.test(ua) &&
    !/crios|fxios|edgios|opios/i.test(ua) &&
    !isInApp;

  return {
    isIOS,
    isAndroid,
    isMobile,
    isZalo,
    isFacebook,
    isInApp,
    isIOSSafari
  };
}

function isRunningStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true ||
    document.referrer.startsWith("android-app://")
  );
}

function isBannerDismissed() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!ts || Number.isNaN(ts)) return false;
    return Date.now() - ts < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function markBannerDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
}

function buildInstallGuideHtml(device, hasNativePrompt) {
  const copyBlock = `
    <div class="pwa-copy-box">
      <div class="pwa-copy-url">${window.location.href.replace(/</g, "&lt;")}</div>
      <button type="button" class="btn-secondary pwa-copy-btn" data-pwa-copy-url="true">📋 Sao chép đường dẫn</button>
    </div>
  `;

  if (hasNativePrompt) {
    return `
      <p class="pwa-guide-intro">Thiết bị hỗ trợ cài đặt trực tiếp. Nhấn nút bên dưới để thêm <strong>Tháp Phổ Đồng</strong> ra màn hình chính như ứng dụng thật.</p>
      <button type="button" class="btn-primary" data-pwa-trigger-native="true">📲 Cài đặt ứng dụng ngay</button>
    `;
  }

  if (device.isInApp) {
    const appName = device.isZalo ? "Zalo" : device.isFacebook ? "Facebook" : "ứng dụng nhúng";
    const browserName = device.isIOS ? "Safari" : "Chrome";
    return `
      <div class="pwa-guide-alert">
        Bạn đang mở trang bên trong <strong>${appName}</strong>. Để cài thành ứng dụng trên điện thoại, hãy mở liên kết này bằng <strong>${browserName}</strong>:
      </div>
      <ol class="pwa-guide-steps">
        <li>Nhấn biểu tượng <strong>⋮</strong> hoặc <strong>⋯</strong> ở góc trên bên phải màn hình ${appName}.</li>
        <li>Chọn <strong>"Mở bằng trình duyệt"</strong> (${browserName}), hoặc sao chép đường dẫn bên dưới rồi dán vào ${browserName}.</li>
        <li>${
          device.isIOS
            ? `Trong Safari, nhấn nút <strong>Chia sẻ (↑)</strong> → chọn <strong>"Thêm vào Màn hình chính"</strong> → <strong>"Thêm"</strong>.`
            : `Trong Chrome, nhấn nút <strong>"📲 Cài app"</strong> trên thanh công cụ (hoặc menu <strong>⋮ → Cài đặt ứng dụng</strong>).`
        }</li>
      </ol>
      ${copyBlock}
    `;
  }

  if (device.isIOSSafari) {
    return `
      <p class="pwa-guide-intro">Trên <strong>iPhone / iPad (Safari)</strong>, thực hiện 3 bước sau để cài <strong>Tháp Phổ Đồng</strong> thành ứng dụng:</p>
      <ol class="pwa-guide-steps">
        <li>Nhấn biểu tượng <strong>Chia sẻ</strong> <span class="pwa-key-badge" aria-hidden="true">⬆️</span> ở thanh dưới cùng Safari (hoặc góc phải phía trên trên iPad).</li>
        <li>Cuộn xuống danh sách và chọn <strong>"Thêm vào Màn hình chính"</strong> (Add to Home Screen).</li>
        <li>Nhấn <strong>"Thêm"</strong> (Add) ở góc trên bên phải. Biểu tượng <strong>Tháp Phổ Đồng</strong> sẽ xuất hiện ngay trên màn hình chính.</li>
      </ol>
    `;
  }

  if (device.isIOS) {
    return `
      <div class="pwa-guide-alert">
        Trên <strong>iPhone / iPad</strong>, Apple yêu cầu dùng trình duyệt <strong>Safari</strong> để cài ứng dụng ra màn hình chính đầy đủ.
      </div>
      <ol class="pwa-guide-steps">
        <li>Sao chép đường dẫn bên dưới và mở bằng trình duyệt <strong>Safari</strong>.</li>
        <li>Trong Safari, nhấn nút <strong>Chia sẻ</strong> <span class="pwa-key-badge" aria-hidden="true">⬆️</span> → chọn <strong>"Thêm vào Màn hình chính"</strong>.</li>
        <li>Nhấn <strong>"Thêm"</strong> để hoàn tất.</li>
      </ol>
      ${copyBlock}
    `;
  }

  if (device.isAndroid) {
    return `
      <p class="pwa-guide-intro">Trên điện thoại <strong>Android</strong>, bạn có thể cài <strong>Tháp Phổ Đồng</strong> làm ứng dụng chỉ trong 2 bước:</p>
      <ol class="pwa-guide-steps">
        <li>Nhấn biểu tượng menu <strong>⋮</strong> ở góc phải trên cùng của trình duyệt (Chrome / Edge / Samsung Internet).</li>
        <li>Chọn <strong>"Cài đặt ứng dụng"</strong> hoặc <strong>"Thêm vào màn hình chính"</strong> → xác nhận <strong>"Cài đặt"</strong>.</li>
      </ol>
      <div class="hint">Sau khi cài, ứng dụng sẽ mở toàn màn hình không cần thanh địa chỉ và tự động cập nhật dữ liệu mới nhất.</div>
    `;
  }

  return `
    <p class="pwa-guide-intro">Bạn có thể cài <strong>Tháp Phổ Đồng</strong> thành ứng dụng độc lập trên máy tính hoặc điện thoại:</p>
    <ol class="pwa-guide-steps">
      <li>Trên <strong>Chrome / Edge (máy tính)</strong>: nhấn biểu tượng <strong>Cài đặt (⊕)</strong> ở cuối thanh địa chỉ, hoặc vào menu <strong>⋮ → Lưu và chia sẻ → Cài đặt trang này dưới dạng ứng dụng</strong>.</li>
      <li>Trên <strong>điện thoại</strong>: mở link này bằng Safari (iPhone) hoặc Chrome (Android) rồi chọn <strong>Thêm vào màn hình chính / Cài đặt ứng dụng</strong>.</li>
    </ol>
  `;
}

export function initPwaSupport({
  navInstallBtn,
  bannerEl,
  bannerDescEl,
  bannerActionBtn,
  bannerDismissBtn,
  guideModalEl,
  guideBodyEl,
  guideCloseBtn,
  offlineBarEl,
  updateToastEl,
  updateReloadBtn,
  updateDismissBtn,
  statusToastEl
}) {
  const device = getDeviceInfo();
  let deferredPrompt = null;
  let waitingWorker = null;
  let refreshing = false;
  let toastTimer = null;

  function showToast(message) {
    if (!statusToastEl) return;
    statusToastEl.textContent = message;
    statusToastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      statusToastEl.hidden = true;
    }, 3600);
  }

  function hideInstallUi() {
    if (navInstallBtn) navInstallBtn.hidden = true;
    if (bannerEl) bannerEl.hidden = true;
  }

  function updateInstallUi() {
    if (isRunningStandalone()) {
      hideInstallUi();
      return;
    }

    const canShowNavBtn = Boolean(deferredPrompt) || device.isMobile;
    if (navInstallBtn) {
      navInstallBtn.hidden = !canShowNavBtn;
    }

    const canShowBanner = canShowNavBtn && !isBannerDismissed();
    if (bannerEl) {
      bannerEl.hidden = !canShowBanner;
      if (bannerDescEl) {
        if (deferredPrompt) {
          bannerDescEl.textContent = "Mở nhanh từ màn hình chính, toàn màn hình như app thật.";
        } else if (device.isInApp) {
          bannerDescEl.textContent = device.isIOS
            ? "Mở bằng Safari để thêm ứng dụng vào màn hình chính."
            : "Mở bằng Chrome để cài thành ứng dụng trên điện thoại.";
        } else if (device.isIOS) {
          bannerDescEl.textContent = "Nhấn để xem hướng dẫn thêm ra màn hình chính iPhone/iPad.";
        } else {
          bannerDescEl.textContent = "Thêm biểu tượng ra màn hình chính để tra cứu nhanh hơn.";
        }
      }
      if (bannerActionBtn) {
        bannerActionBtn.textContent = deferredPrompt ? "Cài ngay" : "Hướng dẫn";
      }
    }
  }

  function openGuideModal() {
    if (!guideModalEl || !guideBodyEl) return;
    guideBodyEl.innerHTML = buildInstallGuideHtml(device, Boolean(deferredPrompt));
    guideModalEl.hidden = false;
  }

  function closeGuideModal() {
    if (!guideModalEl) return;
    guideModalEl.hidden = true;
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          deferredPrompt = null;
          hideInstallUi();
          closeGuideModal();
        }
      } catch {
        openGuideModal();
      }
      return;
    }
    openGuideModal();
  }

  if (navInstallBtn) {
    navInstallBtn.addEventListener("click", triggerInstall);
  }
  if (bannerActionBtn) {
    bannerActionBtn.addEventListener("click", triggerInstall);
  }
  if (bannerDismissBtn) {
    bannerDismissBtn.addEventListener("click", () => {
      markBannerDismissed();
      if (bannerEl) bannerEl.hidden = true;
    });
  }
  if (guideCloseBtn) {
    guideCloseBtn.addEventListener("click", closeGuideModal);
  }
  if (guideModalEl) {
    guideModalEl.addEventListener("click", async (e) => {
      if (e.target.dataset.closePwaGuide === "true") {
        closeGuideModal();
        return;
      }
      if (e.target.closest("[data-pwa-trigger-native]")) {
        await triggerInstall();
        return;
      }
      const copyBtn = e.target.closest("[data-pwa-copy-url]");
      if (copyBtn) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(window.location.href);
          } else {
            const ta = document.createElement("textarea");
            ta.value = window.location.href;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          copyBtn.textContent = "✅ Đã sao chép đường dẫn";
          setTimeout(() => {
            copyBtn.textContent = "📋 Sao chép đường dẫn";
          }, 2200);
        } catch {
          showToast("Hãy sao chép đường dẫn từ thanh địa chỉ trình duyệt.");
        }
      }
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && guideModalEl && !guideModalEl.hidden) {
      closeGuideModal();
    }
  });

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateInstallUi();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    hideInstallUi();
    closeGuideModal();
    showToast("✅ Đã cài đặt ứng dụng Tháp Phổ Đồng lên thiết bị!");
  });

  // Trạng thái mất mạng / có mạng trở lại
  function syncOnlineState() {
    if (!offlineBarEl) return;
    offlineBarEl.hidden = navigator.onLine !== false;
  }
  window.addEventListener("online", () => {
    syncOnlineState();
    showToast("🌐 Đã kết nối mạng trở lại.");
  });
  window.addEventListener("offline", syncOnlineState);
  syncOnlineState();

  // Cập nhật Service Worker
  function showUpdateToast(worker) {
    waitingWorker = worker;
    if (updateToastEl) updateToastEl.hidden = false;
  }

  if (updateReloadBtn) {
    updateReloadBtn.addEventListener("click", () => {
      if (waitingWorker) {
        waitingWorker.postMessage({ type: "SKIP_WAITING" });
      } else {
        window.location.reload();
      }
    });
  }
  if (updateDismissBtn) {
    updateDismissBtn.addEventListener("click", () => {
      if (updateToastEl) updateToastEl.hidden = true;
    });
  }

  // Đăng ký Service Worker (chỉ chạy trên HTTPS hoặc localhost)
  const isSecureContextForSw =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

  if ("serviceWorker" in navigator && isSecureContextForSw) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./" })
        .then((reg) => {
          if (reg.waiting && navigator.serviceWorker.controller) {
            showUpdateToast(reg.waiting);
          }
          reg.addEventListener("updatefound", () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                showUpdateToast(newWorker);
              }
            });
          });
        })
        .catch(() => {
          // Không chặn app nếu trình duyệt từ chối SW (vd: chế độ ẩn danh đặc biệt)
        });

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }

  // Đánh dấu class standalone để CSS tối ưu hiển thị app
  if (isRunningStandalone()) {
    document.documentElement.classList.add("pwa-standalone");
  }

  updateInstallUi();
}
