import { parseLocation } from "./locationParser.js";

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

export function renderUrnCard(item, { showLocateBtn = true } = {}) {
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

  return `
    <article class="urn-card"
      data-tang="${escapeHtml(loc.tang)}"
      data-cua="${escapeHtml(loc.cua)}"
      data-ke="${escapeHtml(loc.ke)}"
      data-so="${escapeHtml(loc.so)}">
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

      <div class="urn-location">${escapeHtml(loc.displayText)}</div>

      <div class="urn-meta">
        <span class="urn-submeta">Ngày gửi: <strong>${escapeHtml(item.ngayGui || "—")}</strong></span>
        <div class="pill-group">
          <span class="pill ${phiClass}">${escapeHtml(phiText)}</span>
          <span class="pill pill-neutral">${escapeHtml(viengText)}</span>
        </div>
      </div>
      ${locateBtnHtml}
    </article>
  `;
}

export function renderEmptySlotCard(item) {
  const loc = parseLocation(item.khuVuc, item.stt);
  return `
    <article class="urn-card urn-card-empty">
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

export function renderResults(container, data) {
  let html = `<div class="result-count">Tìm thấy ${data.totalFound} hồ sơ phù hợp:</div>`;

  if (data.truncated) {
    html += `
      <div class="msg-note">
        Có nhiều hồ sơ trùng tên. Đang hiển thị ${data.count} kết quả gần khớp nhất —
        vui lòng nhập thêm năm mất, tầng hoặc SĐT vào ô <strong>Lọc thêm</strong> để thu hẹp.
      </div>
    `;
  }

  html += data.records.map((item) => renderUrnCard(item, { showLocateBtn: true })).join("");
  container.innerHTML = html;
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
