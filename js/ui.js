import * as ConfigModule from "./config.js?v=4.3";
import { fetchSlotPhoto } from "./api.js?v=4.3";
import { parseLocation } from "./locationParser.js?v=4.3";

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

function getAgeDisplay(rawAge) {
  const clean = String(rawAge || "").trim();
  if (!clean) return { label: "Hưởng dương", value: "—" };

  const num = parseInt(clean, 10);
  const label = !isNaN(num) && num >= 60 ? "Hưởng thọ" : "Hưởng dương";
  const value = /tu[ổo]i/i.test(clean) ? clean : `${clean} TUỔI`;
  return { label, value };
}

function getCardType(item) {
  const sp = String(item.sinhPhan || "").toLowerCase();
  const hasName = item.hoTen && !item.hoTen.startsWith("(");
  if (!hasName && (sp.includes("sinh") || sp.includes("sanh"))) {
    return "SINH PHẦN";
  }
  if (!hasName && (sp.includes("thủy") || sp.includes("thuỷ") || sp.includes("thuy"))) {
    return "THỦY TÁNG";
  }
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
    hideEmptyPhotoFrame = false,
    showFeeVisit = true,
    source = "search"
  } = {}
) {
  const effectiveShowPhoto = showPhoto && !(hideEmptyPhotoFrame && item.hasPhoto === false);
  const loc = parseLocation(item.khuVuc, item.stt);
  const cardType = getCardType(item);
  const ageInfo = getAgeDisplay(item.tuoi);

  const phiClass = item.phiHopLe ? "pill-ok" : "pill-warn";
  const phiText = item.phi ? `Phí: ${item.phi}` : "Phí: Chưa cập nhật";
  const viengText = item.viengCot ? `Viếng cốt: ${item.viengCot}` : "Viếng cốt: —";

  const quaVangText = [item.matAL, item.matDL ? `(${item.matDL})` : ""]
    .filter(Boolean)
    .join(" ");

  const locateBtnHtml = showLocateBtn && loc.isParsed
    ? `<button type="button" class="btn-locate-map"
         data-locate-floor="${escapeHtml(loc.tang)}"
         data-locate-zone="${escapeHtml(loc.cua)}"
         data-locate-stt="${escapeHtml(item.stt)}">
         📍 Xem vị trí trên sơ đồ 2D
       </button>`
    : "";

  const pillsHtml = showFeeVisit
    ? `<div class="pill-group">
         <span class="pill ${phiClass}">${escapeHtml(phiText)}</span>
         <span class="pill pill-neutral">${escapeHtml(viengText)}</span>
       </div>`
    : "";

  let photoColHtml = "";
  if (effectiveShowPhoto) {
    const innerPhoto = item.hasPhoto === false
      ? `<div class="urn-photo-placeholder">${NO_PHOTO_SVG}<span>Chưa có ảnh</span></div>`
      : `<div class="urn-photo-loading"
           data-lazy-photo="true"
           data-source="${escapeHtml(source)}"
           data-khuvuc="${escapeHtml(item.khuVuc)}"
           data-stt="${escapeHtml(item.stt)}"
           data-hoten="${escapeHtml(item.hoTen)}"
           data-photoref="${escapeHtml(item.photoRef || "")}">
           Đang tải ảnh...
         </div>`;

    photoColHtml = `
      <div class="urn-photo-col">
        <div class="urn-buddha">${renderBuddhaIcon()}</div>
        <div class="urn-photo-frame">${innerPhoto}</div>
      </div>
    `;
  }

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
          <h2 class="urn-name">${escapeHtml(item.hoTen || "CHƯA CẬP NHẬT")}</h2>

          <div class="urn-details">
            <div class="urn-row">
              <span class="urn-label">Pháp danh:</span>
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

      <div class="urn-location">${escapeHtml(loc.displayText)}</div>

      <div class="urn-meta">
        <span class="urn-submeta">Ngày gửi: <strong>${escapeHtml(item.ngayGui || "—")}</strong></span>
        ${pillsHtml}
      </div>
      ${locateBtnHtml}
    </article>
  `;
}

export async function hydrateCardPhotos(container) {
  const placeholders = container.querySelectorAll('[data-lazy-photo="true"]');
  if (!placeholders.length) return;

  const tasks = Array.from(placeholders).map(async (el) => {
    const frame = el.parentElement;
    if (!frame) return;

    try {
      const res = await fetchSlotPhoto({
        khuVuc: el.dataset.khuvuc,
        stt: el.dataset.stt,
        hoTen: el.dataset.hoten,
        photoRef: el.dataset.photoref,
        source: el.dataset.source || "search"
      });

      if (!frame.isConnected) return;

      if (res && res.ok && res.allowed && res.found && res.dataUrl) {
        const img = document.createElement("img");
        img.className = "urn-photo-img";
        img.alt = `Ảnh chân dung ${el.dataset.hoten || ""}`;
        img.src = res.dataUrl;
        frame.innerHTML = "";
        frame.appendChild(img);
      } else {
        frame.innerHTML = `<div class="urn-photo-placeholder">${NO_PHOTO_SVG}<span>Chưa có ảnh</span></div>`;
      }
    } catch (e) {
      if (frame.isConnected) {
        frame.innerHTML = `<div class="urn-photo-placeholder">${NO_PHOTO_SVG}<span>Không tải được</span></div>`;
      }
    }
  });

  await Promise.allSettled(tasks);
}

export function renderEmptySlotCard(item) {
  const loc = parseLocation(item.khuVuc, item.stt);
  return `
    <article class="urn-card urn-card-empty no-photo">
      <div class="urn-type">TRẠNG THÁI VỊ TRÍ</div>
      <h2 class="urn-name">Ô ĐANG TRỐNG</h2>
      <div class="urn-location">${escapeHtml(loc.displayText)}</div>
      <div class="urn-meta">
        <span class="urn-submeta">Khu vực: <strong>${escapeHtml(item.khuVuc || "—")}</strong></span>
        <span class="pill pill-ok">Sẵn sàng đăng ký</span>
      </div>
    </article>
  `;
}

export function renderError(container, message) {
  container.innerHTML = `<div class="msg-error">${escapeHtml(message)}</div>`;
}

export function renderResults(
  container,
  data,
  { showPhoto = false, hideEmptyPhotoFrame = false, showFeeVisit = true, showLocateBtn = true } = {}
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
        hideEmptyPhotoFrame,
        showFeeVisit,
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
