import * as ConfigModule from "./config.js?v=4.12";
import { fetchSlotPhoto, fetchSlotPhotosBatch, lookupLocalPhoto } from "./api.js?v=4.12";
import { parseLocation } from "./locationParser.js?v=4.12";

const CFG = ConfigModule.CONFIG || {};

const DEFAULT_BUDDHA_SVG = `
  <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
    <circle cx="24" cy="14" r="9" fill="#fde68a" stroke="#d97706" stroke-width="1.5"/>
    <circle cx="24" cy="13" r="4.2" fill="#f59e0b"/>
    <path d="M16 30 C16 22 32 22 32 30 Z" fill="#dc2626"/>
    <path d="M10 34 Q24 27 38 34 Q24 41 10 34 Z" fill="#f472b6" opacity="0.88"/>
    <path d="M14 35 Q24 30 34 35 Q24 40 14 35 Z" fill="#fbcfe8"/>
  </svg>
`;

const NO_PHOTO_SVG = `
  <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
    <circle cx="24" cy="18" r="8" fill="#cbd5e1"/>
    <path d="M10 40 C10 30 38 30 38 40" fill="#cbd5e1"/>
  </svg>
`;

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function removeAccentsLite(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function isSinhPhanRecord(item) {
  const sp = removeAccentsLite(item && item.sinhPhan);
  return sp.includes("sinh phan") || sp.includes("sanh phan");
}

function getAgeDisplay(rawAge, isSpecialFloor = false) {
  const clean = String(rawAge || "").trim();
  if (isSpecialFloor) {
    if (!clean) return { label: "Trụ thế", value: "—" };
    const value = /tu[ổo]i/i.test(clean) ? clean : `${clean} TUỔI`;
    return { label: "Trụ thế", value };
  }
  if (!clean) return { label: "Hưởng dương", value: "—" };
  const num = parseInt(clean, 10);
  const label = !isNaN(num) && num >= 60 ? "Hưởng thọ" : "Hưởng dương";
  const value = /tu[ổo]i/i.test(clean) ? clean : `${clean} TUỔI`;
  return { label, value };
}

function getCardType(item) {
  if (item && item.isSpecialFloor) return "LINH CỐT";
  const sp = removeAccentsLite(item && item.sinhPhan);
  if (sp.includes("sinh phan") || sp.includes("sanh phan")) return "SINH PHẦN";
  if (sp.includes("thuy")) return "THỦY TÁNG";
  return "LINH CỐT";
}

function renderBuddhaIcon() {
  if (CFG.BUDDHA_ICON_URL) {
    return `<img src="${escapeHtml(CFG.BUDDHA_ICON_URL)}" alt="Biểu tượng Phật">`;
  }
  return DEFAULT_BUDDHA_SVG;
}

export function renderUrnCard(
  item,
  {
    showLocateBtn = true,
    showPhoto = false,
    photoDeliveryMode = "DIRECT",
    hideEmptyPhotoFrame = false,
    showFeeVisit = true,
    isAdmin = false,
    source = "search"
  } = {}
) {
  const loc = parseLocation(item.khuVuc, item.stt);
  const isF6 = Boolean(item.isSpecialFloor);
  const cardType = getCardType(item);
  const ageInfo = getAgeDisplay(item.tuoi, isF6);
  const isSinhPhan = !isF6 && isSinhPhanRecord(item);

  const effectiveShowPhoto =
    showPhoto && !isSinhPhan && !(hideEmptyPhotoFrame && item.hasPhoto === false);

  const phiClass = item.phiHopLe ? "pill-ok" : "pill-warn";
  const phiText = item.phi ? `Phí: ${item.phi}` : "Phí: Chưa cập nhật";
  const viengText = item.viengCot ? `Viếng cốt: ${item.viengCot}` : "Viếng cốt: —";

  const quaVangText = [item.matAL, item.matDL ? `(${item.matDL})` : ""]
    .filter(Boolean)
    .join(" ");

  const locDisplay = loc.isParsed && isF6
    ? `Tầng: ${loc.tang} - Cửa: ${loc.cua} - Dãi: ${loc.ke} - Số: ${loc.so}`
    : loc.displayText;

  const locateBtnHtml = showLocateBtn && loc.isParsed
    ? `<button type="button" class="btn-locate-map"
         data-locate-floor="${escapeHtml(loc.tang)}"
         data-locate-zone="${escapeHtml(loc.cua)}"
         data-locate-stt="${escapeHtml(item.stt)}">
         📍 Xem vị trí trên sơ đồ 2D
       </button>`
    : "";

  let adminBtnsHtml = "";
  if (isAdmin) {
    const ds = `data-admin-edit-sheet="${escapeHtml(item.khuVuc)}" data-admin-edit-floor="${escapeHtml(loc.tang)}" data-admin-edit-stt="${escapeHtml(item.stt)}"`;
    if (isSinhPhan) {
      adminBtnsHtml = `
        <div class="admin-card-actions">
          <button type="button" class="btn-admin-alt" ${ds} data-admin-mode="nhapcot">📥 Nhập cốt vào tháp</button>
          <button type="button" class="btn-admin-edit-slot" ${ds} data-admin-mode="edit">✏️ Sửa sinh phần</button>
        </div>
      `;
    } else {
      adminBtnsHtml = `
        <div class="admin-card-actions">
          <button type="button" class="btn-admin-edit-slot" ${ds} data-admin-mode="edit">✏️ Sửa thông tin &amp; ảnh</button>
          <button type="button" class="btn-admin-swap" ${ds} data-admin-mode="swap">🔄 Hoán đổi vị trí</button>
        </div>
      `;
    }
  }

  let metaRowHtml = "";
  if (!isF6) {
    const pillsHtml = showFeeVisit
      ? `<div class="pill-group">
           <span class="pill ${phiClass}">${escapeHtml(phiText)}</span>
           <span class="pill pill-neutral">${escapeHtml(viengText)}</span>
         </div>`
      : "";
    metaRowHtml = `
      <div class="urn-meta">
        <span class="urn-submeta">Ngày gửi: <strong>${escapeHtml(item.ngayGui || "—")}</strong></span>
        ${pillsHtml}
      </div>
    `;
  }

  let photoColHtml = "";
  if (effectiveShowPhoto) {
    const useDirectCdn = photoDeliveryMode !== "PROXY" && Boolean(item.photoId);
    let innerPhoto = "";
    if (item.hasPhoto === false) {
      innerPhoto = `<div class="urn-photo-placeholder">${NO_PHOTO_SVG}<span>Chưa có ảnh</span></div>`;
    } else if (useDirectCdn) {
      const cdnUrl = `https://lh3.googleusercontent.com/d/${encodeURIComponent(item.photoId)}=w360`;
      innerPhoto = `<img class="urn-photo-img"
           src="${cdnUrl}"
           alt="Ảnh chân dung ${escapeHtml(item.hoTen || "")}"
           loading="lazy"
           decoding="async"
           referrerpolicy="no-referrer"
           data-direct-photo="true"
           data-source="${escapeHtml(source)}"
           data-khuvuc="${escapeHtml(item.khuVuc)}"
           data-stt="${escapeHtml(item.stt)}"
           data-hoten="${escapeHtml(item.hoTen)}"
           data-phapdanh="${escapeHtml(item.phapDanh || "")}"
           data-sinhphan="${escapeHtml(item.sinhPhan || "")}"
           data-photoref="${escapeHtml(item.photoRef || "")}"
           data-photoid="${escapeHtml(item.photoId || "")}"
           data-photomod="${escapeHtml(item.photoMod || "")}"
           data-photosig="${escapeHtml(item.photoSig || "")}">`;
    } else {
      innerPhoto = `<div class="urn-photo-loading"
           data-lazy-photo="true"
           data-source="${escapeHtml(source)}"
           data-khuvuc="${escapeHtml(item.khuVuc)}"
           data-stt="${escapeHtml(item.stt)}"
           data-hoten="${escapeHtml(item.hoTen)}"
           data-phapdanh="${escapeHtml(item.phapDanh || "")}"
           data-sinhphan="${escapeHtml(item.sinhPhan || "")}"
           data-photoref="${escapeHtml(item.photoRef || "")}"
           data-photoid="${escapeHtml(item.photoId || "")}"
           data-photomod="${escapeHtml(item.photoMod || "")}"
           data-photosig="${escapeHtml(item.photoSig || "")}">
           Đang tải ảnh...
         </div>`;
    }

    photoColHtml = `
      <div class="urn-photo-col">
        <div class="urn-buddha">${renderBuddhaIcon()}</div>
        <div class="urn-photo-frame">${innerPhoto}</div>
      </div>
    `;
  }

  const phapLabel = isF6 ? "Pháp húy:" : "Pháp danh:";

  return `
    <article class="urn-card${effectiveShowPhoto ? "" : " no-photo"}"
      data-tang="${escapeHtml(loc.tang)}"
      data-cua="${escapeHtml(loc.cua)}"
      data-ke="${escapeHtml(loc.ke)}"
      data-so="${escapeHtml(loc.so)}">
      <div class="urn-body">
        ${photoColHtml}
        <div class="urn-info-col">
          <div class="urn-type">${escapeHtml(cardType)}</div>
          <h2 class="urn-name">${escapeHtml(item.hoTen || item.phapDanh || "CHƯA CẬP NHẬT")}</h2>

          <div class="urn-details">
            <div class="urn-row">
              <span class="urn-label">${phapLabel}</span>
              <span class="urn-value">${escapeHtml(item.phapDanh || "—")}</span>
            </div>
            <div class="urn-row">
              <span class="urn-label">${escapeHtml(ageInfo.label)}:</span>
              <span class="urn-value">${escapeHtml(ageInfo.value)}</span>
            </div>
            <div class="urn-row">
              <span class="urn-label">Quá vãng:</span>
              <span class="urn-value">${escapeHtml(quaVangText || "—")}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="urn-location">${escapeHtml(locDisplay)}</div>
      ${metaRowHtml}
      ${locateBtnHtml}
      ${adminBtnsHtml}
    </article>
  `;
}

function paintPhotoFrame(frame, dataUrl, hoTen, failLabel = "Chưa có ảnh") {
  if (!frame || !frame.isConnected) return;
  if (dataUrl) {
    const img = document.createElement("img");
    img.className = "urn-photo-img";
    img.alt = `Ảnh chân dung ${hoTen || ""}`;
    img.src = dataUrl;
    frame.innerHTML = "";
    frame.appendChild(img);
  } else {
    frame.innerHTML = `<div class="urn-photo-placeholder">${NO_PHOTO_SVG}<span>${escapeHtml(failLabel)}</span></div>`;
  }
}

function attachDirectPhotoFallbacks(container) {
  const directImgs = container.querySelectorAll('img[data-direct-photo="true"]');
  directImgs.forEach((img) => {
    if (img.dataset.fbBound === "1") return;
    img.dataset.fbBound = "1";
    let step = 0;

    const handleErr = async () => {
      const frame = img.parentElement;
      if (!frame || !frame.isConnected) return;
      const fid = img.dataset.photoid || "";
      step++;

      // Bước dự phòng 1: thử endpoint drive.google.com/thumbnail trực tiếp
      if (step === 1 && fid) {
        img.src = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w360`;
        return;
      }

      // Bước dự phòng 2: ảnh chưa mở quyền xem công khai -> tự rơi về Hướng A qua Apps Script
      img.removeEventListener("error", handleErr);
      frame.innerHTML = `<div class="urn-photo-loading">Đang tải ảnh...</div>`;
      try {
        const res = await fetchSlotPhoto({
          khuVuc: img.dataset.khuvuc || "",
          stt: img.dataset.stt || "",
          hoTen: img.dataset.hoten || "",
          phapDanh: img.dataset.phapdanh || "",
          sinhPhan: img.dataset.sinhphan || "",
          photoRef: img.dataset.photoref || "",
          photoId: fid,
          photoMod: img.dataset.photomod || "",
          photoSig: img.dataset.photosig || "",
          source: img.dataset.source || "search"
        });
        if (res && res.ok && res.allowed && res.found && res.dataUrl) {
          paintPhotoFrame(frame, res.dataUrl, img.dataset.hoten || "");
        } else {
          paintPhotoFrame(frame, "", img.dataset.hoten || "", "Chưa có ảnh");
        }
      } catch (e) {
        paintPhotoFrame(frame, "", img.dataset.hoten || "", "Không tải được");
      }
    };

    img.addEventListener("error", handleErr);
    // Nếu ảnh lỡ báo lỗi ngay trước khi gắn listener
    if (img.complete && img.naturalWidth === 0) {
      handleErr();
    }
  });
}

export async function hydrateCardPhotos(container) {
  attachDirectPhotoFallbacks(container);

  const placeholders = Array.from(container.querySelectorAll('[data-lazy-photo="true"]'));
  if (!placeholders.length) return;

  const entries = placeholders.map((el, idx) => ({
    key: `p_${idx}`,
    el,
    frame: el.parentElement,
    khuVuc: el.dataset.khuvuc || "",
    stt: el.dataset.stt || "",
    hoTen: el.dataset.hoten || "",
    phapDanh: el.dataset.phapdanh || "",
    sinhPhan: el.dataset.sinhphan || "",
    photoRef: el.dataset.photoref || "",
    photoId: el.dataset.photoid || "",
    photoMod: el.dataset.photomod || "",
    photoSig: el.dataset.photosig || "",
    source: el.dataset.source || "search"
  }));

  // Bước 1: Đọc tức thì từ bộ đệm RAM / IndexedDB (0ms cho ảnh đã xem)
  const uncached = [];
  await Promise.all(
    entries.map(async (item) => {
      if (!item.frame || !item.frame.isConnected) return;
      const localUrl = await lookupLocalPhoto(item);
      if (localUrl) {
        paintPhotoFrame(item.frame, localUrl, item.hoTen);
      } else {
        uncached.push(item);
      }
    })
  );

  if (!uncached.length) return;

  // Nếu chỉ có 1 ảnh (VD: bấm mở chi tiết 1 ô trên Sơ đồ 2D) -> gọi thẳng getPhoto
  if (uncached.length === 1) {
    const it = uncached[0];
    try {
      const res = await fetchSlotPhoto(it);
      if (res && res.ok && res.allowed && res.found && res.dataUrl) {
        paintPhotoFrame(it.frame, res.dataUrl, it.hoTen);
      } else {
        paintPhotoFrame(it.frame, "", it.hoTen, "Chưa có ảnh");
      }
    } catch (e) {
      paintPhotoFrame(it.frame, "", it.hoTen, "Không tải được");
    }
    return;
  }

  // Bước 2: Gom thành từng lô 6 ảnh -> 1 lượt gọi getPhotosBatch thay vì bắn rời từng ảnh
  const BATCH_SIZE = 6;
  const batches = [];
  for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
    batches.push(uncached.slice(i, i + BATCH_SIZE));
  }

  await Promise.allSettled(
    batches.map(async (batch) => {
      try {
        const res = await fetchSlotPhotosBatch(batch, batch[0].source || "search");
        const map = (res && res.ok && res.results) || {};
        batch.forEach((it) => {
          const r = map[it.key];
          if (r && r.allowed && r.found && r.dataUrl) {
            paintPhotoFrame(it.frame, r.dataUrl, it.hoTen);
          } else {
            paintPhotoFrame(it.frame, "", it.hoTen, "Chưa có ảnh");
          }
        });
      } catch (e) {
        batch.forEach((it) => paintPhotoFrame(it.frame, "", it.hoTen, "Không tải được"));
      }
    })
  );
}

export function renderEmptySlotCard(item, { isAdmin = false } = {}) {
  const loc = parseLocation(item.khuVuc, item.stt);
  const isF6 = Boolean(item.isSpecialFloor);
  const locDisplay = loc.isParsed && isF6
    ? `Tầng: ${loc.tang} - Cửa: ${loc.cua} - Dãi: ${loc.ke} - Số: ${loc.so}`
    : loc.displayText;

  let adminBtnHtml = "";
  if (isAdmin) {
    const ds = `data-admin-edit-sheet="${escapeHtml(item.khuVuc)}" data-admin-edit-floor="${escapeHtml(loc.tang)}" data-admin-edit-stt="${escapeHtml(item.stt)}"`;
    if (isF6) {
      adminBtnHtml = `
        <div class="admin-card-actions single">
          <button type="button" class="btn-admin-edit-slot" ${ds} data-admin-mode="register">➕ Đăng ký thông tin hũ cốt (Tầng ${escapeHtml(loc.tang)})</button>
        </div>
      `;
    } else {
      adminBtnHtml = `
        <div class="admin-card-actions">
          <button type="button" class="btn-admin-edit-slot" ${ds} data-admin-mode="register">➕ Đăng ký hũ cốt</button>
          <button type="button" class="btn-admin-alt" ${ds} data-admin-mode="sinhphan">🟦 Đăng ký sanh phần</button>
        </div>
      `;
    }
  }

  return `
    <article class="urn-card urn-card-empty no-photo">
      <div class="urn-type">TRẠNG THÁI VỊ TRÍ</div>
      <h2 class="urn-name">Ô ĐANG TRỐNG</h2>
      <div class="urn-location">${escapeHtml(locDisplay)}</div>
      <div class="urn-meta">
        <span class="urn-submeta">Khu vực: <strong>${escapeHtml(item.khuVuc || "—")}</strong></span>
        <span class="pill pill-ok">Sẵn sàng đăng ký</span>
      </div>
      ${adminBtnHtml}
    </article>
  `;
}

export function renderError(container, message) {
  container.innerHTML = `<div class="msg-error">${escapeHtml(message)}</div>`;
}

export function renderResults(
  container,
  data,
  {
    showPhoto = false,
    photoDeliveryMode = "DIRECT",
    hideEmptyPhotoFrame = false,
    showFeeVisit = true,
    showLocateBtn = true,
    isAdmin = false
  } = {}
) {
  let html = `<div class="result-count">Tìm thấy ${data.totalFound} hồ sơ phù hợp:</div>`;

  if (data.truncated) {
    html += `
      <div class="msg-note">
        Có nhiều hồ sơ trùng tên. Đang hiển thị ${data.count} kết quả gần khớp nhất —
        vui lòng nhập thêm năm mất, tầng hoặc SĐT vào ô <strong>Lọc thêm</strong> để thu hẹp.
      </div>
    `;
  }

  html += data.records
    .map((item) =>
      renderUrnCard(item, {
        showLocateBtn,
        showPhoto,
        photoDeliveryMode,
        hideEmptyPhotoFrame,
        showFeeVisit,
        isAdmin,
        source: "search"
      })
    )
    .join("");
  container.innerHTML = html;

  if (showPhoto) {
    hydrateCardPhotos(container);
  }
}

export function renderNews(container, items) {
  container.innerHTML = items
    .map(
      (n) => `
      <article class="card">
        <div class="news-date">${escapeHtml(n.date)}</div>
        <h3 class="news-title">${escapeHtml(n.title)}</h3>
        <p class="news-body">${escapeHtml(n.body)}</p>
      </article>
    `
    )
    .join("");
}
