import * as ConfigModule from "./config.js?v=4.15";
import { clearAllCaches, fetchFloorMap, fetchSlotDetail } from "./api.js?v=4.14";
import { COLOR_MAP, normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml, hydrateCardPhotos, renderEmptySlotCard, renderUrnCard } from "./ui.js?v=4.14";

const ALL_ZONES = ConfigModule.ALL_ZONES || ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
const FLOOR6_ZONES = ConfigModule.FLOOR6_ZONES || ["I", "II", "III", "IV"];
const FLOOR6_DAI_BY_ZONE = ConfigModule.FLOOR6_DAI_BY_ZONE || { I: "A", II: "B", III: "C", IV: "D" };
// Sắp xếp từ TRÊN xuống DƯỚI giống MapRenderer.ahk: S -> R -> ... -> B -> A (Kệ A nằm dưới cùng, mũi tên ↑)
const SHELVES_TOP_TO_BOTTOM = [
  "S", "R", "Q", "P", "O", "N", "M", "L", "K", "J",
  "I", "H", "G", "F", "E", "D", "C", "B", "A"
];

// 11 Cửa theo phần trăm chuẩn khung 640x445 (khớp 100% MapRenderer.ahk)
const ZONE_COORDS = {
  I:    "left:2.4%; top:2.7%; width:25.5%; height:14.8%;",
  II:   "left:28.5%; top:2.7%; width:25.5%; height:14.8%;",
  III:  "left:54.6%; top:2.7%; width:25.5%; height:14.8%;",
  IV:   "left:80.8%; top:2.7%; width:16.8%; height:27.4%;",
  V:    "left:80.8%; top:31.0%; width:16.8%; height:27.4%;",
  VI:   "left:80.8%; top:59.3%; width:16.8%; height:29.5%;",
  VII:  "left:54.6%; top:74.0%; width:25.5%; height:14.8%;",
  VIII: "left:28.5%; top:74.0%; width:25.5%; height:14.8%;",
  IX:   "left:2.4%; top:74.0%; width:25.5%; height:14.8%;",
  X:    "left:2.4%; top:57.4%; width:18.2%; height:15.6%;",
  XI:   "left:2.4%; top:40.4%; width:21.8%; height:16.0%;"
};

// Tầng 6: 4 Cửa tương ứng 4 Dãi (I–IV / A–D)
const ZONE_COORDS_F6 = {
  I:   "left:20.5%; top:2.7%; width:59.0%; height:15.2%;",
  II:  "left:80.8%; top:19.0%; width:16.8%; height:61.0%;",
  III: "left:20.5%; top:74.0%; width:59.0%; height:15.2%;",
  IV:  "left:2.4%; top:40.4%; width:16.5%; height:48.0%;"
};

function formatCmToMeters(cmVal) {
  const cm = Math.max(0, Math.round(Number(cmVal) || 0));
  const m = Math.floor(cm / 100);
  const rem = cm % 100;
  return `${m}m${String(rem).padStart(2, "0")}`;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Dựng mô hình người đối chiếu chiều cao từng kệ A -> S bằng SVG (khớp 100% BuildHumanScaleSvg trong MapRenderer.ahk)
 */
function buildHumanScaleSvg(svgW, shelvesPx, basePx, numShelves, cabCfg) {
  const personCm = Math.max(100, Number(cabCfg.personHeightCm) || 170);
  const shelfCm  = Math.max(5, Number(cabCfg.shelfHeightCm) || 11);
  const baseCm   = Math.max(0, Number(cabCfg.baseHeightCm) || 10);

  const totalSvgH = shelvesPx + basePx;
  const shelvesTotalCm = numShelves * shelfCm;
  let pxPerCm = shelvesPx / shelvesTotalCm;

  // Vị trí sàn (0 cm): ngay dưới kệ A theo chiều cao chân đế
  let floorY = shelvesPx + Math.round(baseCm * pxPerCm);
  if (floorY > totalSvgH - 3) floorY = totalSvgH - 3;

  // Đỉnh đầu người mẫu (cm -> tọa độ Y từ trên xuống)
  let headTopY = floorY - personCm * pxPerCm;
  let personH = floorY - headTopY;

  // Nếu tủ quá thấp -> tự co tỷ lệ hiển thị gọn
  if (headTopY < 4) {
    headTopY = 6;
    personH = Math.max(20, floorY - headTopY);
    pxPerCm = personH / personCm;
  }

  const yHeadTop  = headTopY;
  const yEye      = floorY - personCm * 0.92 * pxPerCm;
  const yShoulder = floorY - personCm * 0.82 * pxPerCm;
  const yChest    = floorY - personCm * 0.74 * pxPerCm;
  const yWaist    = floorY - personCm * 0.58 * pxPerCm;
  const yKnee     = floorY - personCm * 0.28 * pxPerCm;

  const cx     = Math.min(28, Math.round(svgW * 0.3));
  const headR  = Math.max(4, Math.min(11, personH * 0.062));
  const headCy = yHeadTop + headR;
  const torsoW = Math.max(10, Math.min(24, headR * 2.35));
  const waistW = torsoW * 0.78;
  const armW   = Math.max(2.5, headR * 0.45);
  const legW   = Math.max(3.2, headR * 0.58);

  const yHand   = floorY - personCm * 0.45 * pxPerCm;
  const yCrotch = floorY - personCm * 0.47 * pxPerCm;

  const lblX    = cx + torsoW / 2 + armW + 5;
  const lblFont = svgW >= 100 && totalSvgH >= 320 ? 9.5 : 8.5;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${totalSvgH}" viewBox="0 0 ${svgW} ${totalSvgH}" style="display:block;">`;
  svg += `<rect x="0" y="0" width="${svgW}" height="${totalSvgH}" fill="#f5ede0"/>`;

  // Vùng trên tầm đầu người (kệ cao cần với / thang)
  if (yHeadTop > 4) {
    svg += `<rect x="0" y="0" width="${svgW}" height="${round1(yHeadTop)}" fill="#efe3d0"/>`;
    if (yHeadTop >= 28) {
      svg += `<text x="${Math.round(svgW / 2)}" y="${Math.round(yHeadTop / 2 + 3)}" text-anchor="middle" font-size="${lblFont}" fill="#8a623c" font-weight="bold">Trên đầu</text>`;
    }
  }

  // Đường sàn 0m
  svg += `<line x1="2" y1="${round1(floorY)}" x2="${svgW}" y2="${round1(floorY)}" stroke="#5d2e17" stroke-width="2"/>`;

  // Đường gióng ngang nổi bật cho Đỉnh đầu, Mắt, Ngực, Eo, Gối
  svg += `<line x1="${cx}" y1="${round1(yHeadTop)}" x2="${svgW}" y2="${round1(yHeadTop)}" stroke="#d35400" stroke-width="1.3" stroke-dasharray="3,2"/>`;
  svg += `<line x1="${round1(cx + headR)}" y1="${round1(yEye)}" x2="${svgW}" y2="${round1(yEye)}" stroke="#2980b9" stroke-width="0.9" stroke-dasharray="2,2"/>`;
  svg += `<line x1="${round1(cx + torsoW / 2)}" y1="${round1(yChest)}" x2="${svgW}" y2="${round1(yChest)}" stroke="#27ae60" stroke-width="0.9" stroke-dasharray="2,2"/>`;
  svg += `<line x1="${round1(cx + waistW / 2)}" y1="${round1(yWaist)}" x2="${svgW}" y2="${round1(yWaist)}" stroke="#7f8c8d" stroke-width="0.8" stroke-dasharray="2,2"/>`;
  svg += `<line x1="${round1(cx + legW * 1.2)}" y1="${round1(yKnee)}" x2="${svgW}" y2="${round1(yKnee)}" stroke="#7f8c8d" stroke-width="0.8" stroke-dasharray="2,2"/>`;

  // Hình bóng người đứng
  const bodyFill = "#34495e";
  svg += `<circle cx="${cx}" cy="${round1(headCy)}" r="${round1(headR)}" fill="${bodyFill}"/>`;
  svg += `<rect x="${round1(cx - headR * 0.38)}" y="${round1(headCy + headR - 1)}" width="${round1(headR * 0.76)}" height="${round1(Math.max(2, yShoulder - (headCy + headR) + 2))}" fill="${bodyFill}"/>`;

  const xSL = round1(cx - torsoW / 2), xSR = round1(cx + torsoW / 2);
  const xWL = round1(cx - waistW / 2), xWR = round1(cx + waistW / 2);
  const xHL = round1(cx - torsoW * 0.46), xHR = round1(cx + torsoW * 0.46);
  svg += `<polygon points="${xSL},${round1(yShoulder)} ${xSR},${round1(yShoulder)} ${xWR},${round1(yWaist)} ${xHR},${round1(yCrotch)} ${xHL},${round1(yCrotch)} ${xWL},${round1(yWaist)}" fill="${bodyFill}"/>`;
  svg += `<rect x="${round1(xSL - armW - 1)}" y="${round1(yShoulder + 1)}" width="${round1(armW)}" height="${round1(Math.max(4, yHand - yShoulder))}" rx="2" fill="${bodyFill}"/>`;
  svg += `<rect x="${round1(xSR + 1)}" y="${round1(yShoulder + 1)}" width="${round1(armW)}" height="${round1(Math.max(4, yHand - yShoulder))}" rx="2" fill="${bodyFill}"/>`;

  const legH = Math.max(6, floorY - yCrotch);
  svg += `<rect x="${round1(cx - legW - 1.5)}" y="${round1(yCrotch - 1)}" width="${round1(legW)}" height="${round1(legH)}" rx="2" fill="${bodyFill}"/>`;
  svg += `<rect x="${round1(cx + 1.5)}" y="${round1(yCrotch - 1)}" width="${round1(legW)}" height="${round1(legH)}" rx="2" fill="${bodyFill}"/>`;

  // Nhãn giải phẫu & chiều cao bên phải hình người
  const strHeight = formatCmToMeters(personCm);
  svg += `<text x="${round1(lblX)}" y="${round1(Math.max(10, yHeadTop - 2))}" font-size="${lblFont}" font-weight="bold" fill="#d35400">${strHeight}</text>`;
  if (personH >= 110) {
    svg += `<text x="${round1(lblX)}" y="${round1(yEye + 3)}" font-size="${lblFont - 0.5}" fill="#2980b9" font-weight="bold">Mắt</text>`;
    svg += `<text x="${round1(lblX)}" y="${round1(yChest + 3)}" font-size="${lblFont - 0.5}" fill="#27ae60" font-weight="bold">Ngực</text>`;
    svg += `<text x="${round1(lblX)}" y="${round1(yWaist + 3)}" font-size="${lblFont - 0.5}" fill="#555">Eo</text>`;
    svg += `<text x="${round1(lblX)}" y="${round1(yKnee + 3)}" font-size="${lblFont - 0.5}" fill="#555">Gối</text>`;
  }
  svg += `<text x="${round1(lblX)}" y="${round1(floorY - 3)}" font-size="${lblFont - 0.5}" fill="#5d2e17" font-weight="bold">Sàn</text>`;

  // Thanh mũi tên chiều cao A -> S sát mép phải cột người mẫu
  const arrX = svgW - 6;
  svg += `<line x1="${arrX}" y1="${round1(shelvesPx - 6)}" x2="${arrX}" y2="10" stroke="#c0392b" stroke-width="1.6"/>`;
  svg += `<polygon points="${arrX},4 ${round1(arrX - 3.5)},11 ${round1(arrX + 3.5)},11" fill="#c0392b"/>`;

  svg += `</svg>`;
  return svg;
}

export function createTowerMapController({
  breadcrumbEl,
  toolbarActionsEl,
  legendEl,
  stageEl,
  modalEl,
  modalTitleEl,
  modalBodyEl,
  closeModalBtn,
  appStore,
  onBackToTower
}) {
  const state = {
    view: "TOWER",
    floor: null,
    sheetName: "",
    zone: null,
    displayMode: "FIT", // FIT | STRETCH | FIT_WIDTH | ORIGINAL | CUSTOM
    userOverrodeDisplayMode: false,
    zoom: 100,
    lastScale: 1,
    zoneMap: new Map(),
    slotDetailsMap: new Map(),
    highlightKeys: new Set(),
    highlightFloors: new Map(),
    lastModalData: null,
    towerNotice: null
  };

  function getTotalFloors() {
    const snap = appStore.getSnapshot();
    return Math.max(1, Math.min(12, Number(snap.totalFloors) || 6));
  }

  function getActiveDisplayMode() {
    if (state.userOverrodeDisplayMode) return state.displayMode;
    const snap = appStore.getSnapshot();
    return snap.mapDisplayMode || "FIT";
  }

  function measureStageViewport() {
    let padL = 10, padR = 10, padT = 12, padB = 16;
    try {
      const cs = window.getComputedStyle(stageEl);
      padL = parseFloat(cs.paddingLeft) || 0;
      padR = parseFloat(cs.paddingRight) || 0;
      padT = parseFloat(cs.paddingTop) || 0;
      padB = parseFloat(cs.paddingBottom) || 0;
    } catch (e) {}

    const rawW = stageEl.clientWidth || 0;
    const innerW = rawW > 180
      ? Math.floor(rawW - padL - padR)
      : Math.floor(Math.min(window.innerWidth - 24, 780));
    const availW = Math.max(240, innerW - 2);

    const isMobile = window.innerWidth <= 640;
    const targetH = isMobile
      ? Math.floor(Math.max(420, Math.min(680, window.innerHeight - 190)))
      : Math.floor(Math.max(460, Math.min(720, window.innerHeight - 210)));
    const availH = Math.max(300, targetH - Math.ceil(padT + padB));

    return { vpW: innerW, vpH: targetH, availW, availH, isMobile };
  }

  function applyFittedTransform(boxEl, innerEl, natW, natH, { mode, availW, availH, allowHorizontalScroll = false }) {
    let sx = 1;
    let sy = 1;

    if (mode === "FIT") {
      if (allowHorizontalScroll) {
        // Trường hợp đặc biệt: Tầng 6 một hàng ngang rất nhiều cột (VD: 52 cột) -> giữ kích thước đọc rõ
        const rawScale = Math.min(availW / natW, availH / natH);
        sx = sy = Math.max(0.75, Math.min(1.15, rawScale));
      } else {
        // Vừa khít 100% cả ngang lẫn dọc trong khung, không vượt quá 1.25x
        sx = sy = Math.min(1.25, availW / natW, availH / natH);
      }
    } else if (mode === "STRETCH") {
      if (allowHorizontalScroll) {
        sx = Math.max(0.75, availW / natW);
        sy = Math.min(1.35, Math.max(0.85, availH / natH));
      } else {
        sx = availW / natW;
        sy = availH / natH;
      }
    } else if (mode === "FIT_WIDTH") {
      sx = sy = allowHorizontalScroll
        ? Math.max(0.75, availW / natW)
        : Math.min(1.35, availW / natW);
    } else if (mode === "ORIGINAL") {
      sx = sy = 1;
    } else {
      // CUSTOM
      sx = sy = Math.max(0.35, Math.min(2.5, state.zoom / 100));
    }

    // Chống tràn 1px do làm tròn sub-pixel khi ở chế độ FIT/STRETCH/FIT_WIDTH
    if (!allowHorizontalScroll && (mode === "FIT" || mode === "STRETCH" || mode === "FIT_WIDTH")) {
      if (natW * sx > availW) sx = availW / natW;
      if (mode === "FIT" && sy > sx) sy = sx;
      if ((mode === "FIT" || mode === "STRETCH") && natH * sy > availH) {
        sy = availH / natH;
        if (mode === "FIT") sx = Math.min(sx, sy);
      }
    }

    const scaledW = Math.max(1, Math.floor(natW * sx));
    const scaledH = Math.max(1, Math.floor(natH * sy));

    boxEl.style.width = `${scaledW}px`;
    boxEl.style.height = `${scaledH}px`;
    innerEl.style.transform =
      Math.abs(sx - sy) < 0.001
        ? `scale(${sx.toFixed(4)})`
        : `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;

    state.lastScale = sx;
    const fitsHorizontally = scaledW <= availW + 1;
    const lockScroll = !allowHorizontalScroll && fitsHorizontally && (mode === "FIT" || mode === "STRETCH" || mode === "FIT_WIDTH");
    stageEl.classList.toggle("stage-fit-lock", lockScroll);
    const scrollWrap = boxEl.parentElement;
    if (scrollWrap && scrollWrap.classList.contains("map-stage-scroll")) {
      scrollWrap.classList.toggle("no-scroll", lockScroll);
    }
  }

  function openModal(title, htmlContent) {
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = htmlContent;
    modalEl.hidden = false;
  }

  function closeModal() {
    modalEl.hidden = true;
    state.lastModalData = null;
  }

  closeModalBtn.addEventListener("click", closeModal);
  modalEl.addEventListener("click", (e) => {
    if (e.target.dataset.closeModal === "true") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalEl.hidden) closeModal();
  });

  function renderCurrentModalCard() {
    if (modalEl.hidden || !state.lastModalData) return;
    if (state.floor && !appStore.canEnterFloor(state.floor)) {
      closeModal();
      return;
    }
    const data = state.lastModalData;
    const snap = appStore.getSnapshot();
    if (data.isEmpty) {
      modalBodyEl.innerHTML = renderEmptySlotCard(data.record, { isAdmin: snap.isAdminLoggedIn });
    } else {
      const showPhoto = appStore.shouldDisplayPhoto("map");
      modalBodyEl.innerHTML = renderUrnCard(data.record, {
        showLocateBtn: false,
        showPhoto,
        photoDeliveryMode: snap.photoDeliveryMode,
        hideEmptyPhotoFrame: snap.hideEmptyPhotoFrame,
        showFeeVisit: snap.showFeeVisit,
        isAdmin: snap.isAdminLoggedIn,
        source: "map"
      });
      if (showPhoto) {
        hydrateCardPhotos(modalBodyEl);
      }
    }
  }

  appStore.subscribe(() => {
    if (state.towerNotice && appStore.canEnterFloor(state.towerNotice.floor)) {
      state.towerNotice = null;
    }
    if (state.view !== "TOWER" && state.floor && !appStore.canEnterFloor(state.floor)) {
      closeModal();
      state.view = "TOWER";
      state.floor = null;
      state.zone = null;
      renderTowerView();
      return;
    }
    if (state.view === "TOWER") renderTowerView();
    else if (state.view === "FLOOR") renderFloorView();
    else if (state.view === "DOOR") renderDoorView();
    renderCurrentModalCard();
  });

  function unpackCompactSlot(sheetName, isSpecialFloor, row, currentYear) {
    const stt       = String(row[0] || "").trim();
    const colorCode = String(row[1] || "o").trim();

    if (row.length <= 2) {
      return {
        ok: true,
        isEmpty: true,
        colorCode: "g",
        record: {
          khuVuc: sheetName,
          isSpecialFloor: Boolean(isSpecialFloor),
          stt,
          sinhPhan: "",
          hoTen: "",
          phapDanh: "",
          tuoi: "",
          matAL: "",
          matDL: "",
          ngayGui: "",
          phi: "",
          phiHopLe: false,
          viengCot: "",
          photoRef: "",
          hasPhoto: false,
          photoId: "",
          photoMod: "",
          photoSig: ""
        }
      };
    }

    const hoTen    = String(row[2] || "");
    const status   = String(row[3] || "");
    const phapDanh = String(row[4] || "");
    const tuoi     = String(row[5] || "");
    const matAL    = String(row[6] || "");
    const matDL    = String(row[7] || "");
    const ngayGui  = String(row[8] || "");
    const phiStr   = String(row[9] || "");
    const viengCot = String(row[10] || "");
    const photoId  = String(row[11] || "");
    const photoMod = String(row[12] || "");
    const photoSig = String(row[13] || "");

    const phiNum  = parseInt(phiStr, 10);
    const isEmpty = colorCode === "g" && !hoTen && !phapDanh;

    return {
      ok: true,
      isEmpty,
      colorCode,
      record: {
        khuVuc: sheetName,
        isSpecialFloor: Boolean(isSpecialFloor),
        stt,
        sinhPhan: status,
        hoTen,
        phapDanh,
        tuoi,
        matAL,
        matDL,
        ngayGui,
        phi: phiStr,
        phiHopLe: !isNaN(phiNum) && phiNum >= currentYear,
        viengCot,
        photoRef: "",
        hasPhoto: Boolean(photoId),
        photoId,
        photoMod,
        photoSig
      }
    };
  }

  function buildZoneMap(sheetName, slots, { floor = "", isSpecialFloor = false } = {}) {
    const zMap = new Map();
    const detailsMap = new Map();
    const currentYear = new Date().getFullYear();
    const baseZones = isSpecialFloor ? FLOOR6_ZONES : ALL_ZONES;
    baseZones.forEach((z) => zMap.set(z, { maxCol: 0, shelves: new Map() }));

    slots.forEach((slot) => {
      const isCompact = Array.isArray(slot);
      const stt = isCompact ? String(slot[0] || "").trim() : String(slot.s || "").trim();
      const colorCode = isCompact ? String(slot[1] || "o").trim() : String(slot.c || "o").trim();
      if (!stt) return;

      const loc = parseLocation(sheetName, stt);
      if (!loc.isParsed || !loc.cua || !loc.soNum) return;
      if (!zMap.has(loc.cua)) {
        if (!ALL_ZONES.includes(loc.cua)) return;
        zMap.set(loc.cua, { maxCol: 0, shelves: new Map() });
      }

      const zEntry = zMap.get(loc.cua);
      if (loc.soNum > zEntry.maxCol) zEntry.maxCol = loc.soNum;

      if (!zEntry.shelves.has(loc.ke)) {
        zEntry.shelves.set(loc.ke, new Map());
      }
      zEntry.shelves.get(loc.ke).set(loc.soNum, {
        stt,
        colorCode
      });

      if (isCompact) {
        const key = normalizeSlotKey(floor || loc.tang, stt);
        detailsMap.set(key, unpackCompactSlot(sheetName, isSpecialFloor, slot, currentYear));
      }
    });

    return { zoneMap: zMap, detailsMap };
  }

  function getZoneStats(z) {
    const res = { total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0 };
    const zEntry = state.zoneMap.get(z);
    if (!zEntry) return res;

    zEntry.shelves.forEach((slotMap) => {
      slotMap.forEach((item) => {
        res.total++;
        if (res[item.colorCode] !== undefined) res[item.colorCode]++;
        if (state.highlightKeys.has(normalizeSlotKey(state.floor, item.stt))) {
          res.hi++;
        }
      });
    });
    return res;
  }

  function renderToolbar() {
    const totalFloors = getTotalFloors();
    const snap = appStore.getSnapshot();
    const crumbs = [];

    if (state.view === "TOWER") {
      const visibleCount = Array.from({ length: totalFloors }, (_, idx) => idx + 1)
        .filter((f) => appStore.isFloorVisible(f)).length;
      const floorLabel = visibleCount === totalFloors
        ? `${totalFloors} Tầng`
        : `${visibleCount}/${totalFloors} Tầng`;
      crumbs.push(`<span class="crumb-current">🏯 ${escapeHtml(snap.siteTitle)} (${floorLabel})</span>`);
    } else if (state.view === "FLOOR") {
      crumbs.push(`<button type="button" class="crumb-btn" data-nav="TOWER">⬅ Tháp</button>`);
      crumbs.push(`<span class="crumb-sep">›</span>`);
      crumbs.push(`<span class="crumb-current">${escapeHtml(state.sheetName || ("Tầng " + state.floor))}</span>`);
    } else if (state.view === "DOOR") {
      crumbs.push(`<button type="button" class="crumb-btn" data-nav="TOWER">🏯 Tháp</button>`);
      crumbs.push(`<span class="crumb-sep">›</span>`);
      crumbs.push(`<button type="button" class="crumb-btn" data-nav="FLOOR">⬅ ${escapeHtml(state.sheetName || ("Tầng " + state.floor))}</button>`);
      crumbs.push(`<span class="crumb-sep">›</span>`);
      crumbs.push(`<span class="crumb-current">Cửa ${escapeHtml(state.zone)}</span>`);
    }
    breadcrumbEl.innerHTML = crumbs.join("");

    if (state.view === "TOWER") {
      toolbarActionsEl.innerHTML = "";
      legendEl.hidden = true;
    } else {
      const mode = getActiveDisplayMode();
      const curZoneVal = state.view === "DOOR" && state.zone ? state.zone : "OVERVIEW";
      const isSpecial = appStore.isSpecialFloor(state.floor);
      const floorZones = isSpecial ? FLOOR6_ZONES : ALL_ZONES;
      const zoneOpts = [
        `<option value="OVERVIEW"${curZoneVal === "OVERVIEW" ? " selected" : ""}>Tổng quan</option>`,
        ...floorZones.map((z) => {
          const dai = isSpecial && FLOOR6_DAI_BY_ZONE[z] ? ` (Dãi ${FLOOR6_DAI_BY_ZONE[z]})` : "";
          return `<option value="${z}"${curZoneVal === z ? " selected" : ""}>Cửa ${z}${dai}</option>`;
        })
      ].join("");

      legendEl.hidden = false;
      toolbarActionsEl.innerHTML = `
        <select class="tool-select" data-zone-quick="true" aria-label="Chọn nhanh Cửa">${zoneOpts}</select>
        <select class="tool-select" data-display-mode="true" aria-label="Chế độ hiển thị">
          <option value="FIT"${mode === "FIT" ? " selected" : ""}>Fit (Vừa khung)</option>
          <option value="STRETCH"${mode === "STRETCH" ? " selected" : ""}>Stretch (Giãn đầy)</option>
          <option value="FIT_WIDTH"${mode === "FIT_WIDTH" ? " selected" : ""}>Fit ngang</option>
          <option value="ORIGINAL"${mode === "ORIGINAL" ? " selected" : ""}>Gốc (100%)</option>
          <option value="CUSTOM"${mode === "CUSTOM" ? " selected" : ""}>Tùy chỉnh (${state.zoom}%)</option>
        </select>
        <button type="button" class="tool-btn" data-zoom="out" title="Thu nhỏ">➖</button>
        <button type="button" class="tool-btn" data-zoom="in" title="Phóng to">➕</button>
        <button type="button" class="tool-btn" data-refresh="floor" title="Tải lại dữ liệu từ Google Sheets">🔄</button>
      `;
    }
  }

  function renderTowerView() {
    stageEl.classList.remove("stage-fit-lock");
    renderToolbar();
    const totalFloors = getTotalFloors();
    const snap = appStore.getSnapshot();

    const visibleFloors = [];
    for (let f = totalFloors; f >= 1; f--) {
      if (appStore.isFloorVisible(f)) visibleFloors.push(f);
    }

    if (visibleFloors.length === 0) {
      stageEl.innerHTML = `<div class="stage-loading">Tất cả các tầng hiện đang được quản trị viên tạm ẩn.</div>`;
      return;
    }

    const tiersHtml = visibleFloors.map((f, idx) => {
      const step = visibleFloors.length > 1 ? (32 / (visibleFloors.length - 1)) : 0;
      const widthPct = Math.round(64 + idx * step);
      const hiCount = state.highlightFloors.get(String(f)) || 0;
      const isHiddenPublic = appStore.isFloorHiddenForPublic(f);
      const isLockedPublic = appStore.isFloorLockedForPublic(f);
      const isAdmin = Boolean(snap.isAdminLoggedIn);

      const isIconOnlyMode = snap.lockedDisplayMode === "ICON_ONLY";
      const customTierLbl = String(snap.lockedTierLabel || "").trim();

      const isSpecialF = appStore.isSpecialFloor(f);
      let subHtml = `<div class="tier-sub">${isSpecialF ? "4 Cửa (4 Dãi)" : "11 Cửa (I – XI)"} • Nhấn để xem</div>`;
      if (hiCount > 0) {
        subHtml = `<div class="tier-badge-hi">★ ${hiCount} hồ sơ tìm thấy</div>`;
      } else if (isLockedPublic && !isAdmin) {
        if (isIconOnlyMode || !customTierLbl) {
          subHtml = `<div class="tier-badge-lock-icon" aria-label="Đã khóa">🔒</div>`;
        } else {
          subHtml = `<div class="tier-badge-lock-amber">🔒 ${escapeHtml(customTierLbl)}</div>`;
        }
      }
      if (isHiddenPublic) {
        subHtml += `<div class="tier-badge-locked">🚫 Đang ẩn với khách</div>`;
      } else if (isLockedPublic && isAdmin) {
        subHtml += `<div class="tier-badge-lock-admin">🔓 Đang khóa khách (Admin xem được)</div>`;
      }

      const silentCls = isLockedPublic && !isAdmin && isIconOnlyMode ? " tier-locked-silent" : "";
      const extraTierCls = isHiddenPublic
        ? " tier-hidden-preview"
        : (isLockedPublic ? ` tier-locked-public${silentCls}` : "");

      return `
        <button type="button" class="pagoda-tier-btn${extraTierCls}" style="--tier-w:${widthPct}%;" data-open-floor="${f}">
          <div class="tier-roof"></div>
          <div class="tier-body">
            <div class="tier-pillars"><span class="tier-window"></span><span class="tier-window"></span></div>
            <div class="tier-center">
              <div class="tier-title">TẦNG ${f}</div>
              ${subHtml}
            </div>
            <div class="tier-pillars"><span class="tier-window"></span><span class="tier-window"></span></div>
          </div>
        </button>
      `;
    });

    const noticeBannerHtml =
      state.towerNotice && snap.lockedDisplayMode !== "ICON_ONLY"
        ? `
          <div class="tower-lock-banner" role="status">
            <span class="tower-lock-banner-icon">🔒</span>
            <div class="tower-lock-banner-text">
              <strong>Tầng ${escapeHtml(state.towerNotice.floor)}:</strong> ${escapeHtml(state.towerNotice.msg)}
            </div>
            <button type="button" class="tower-lock-banner-close" data-dismiss-lock-notice="true" aria-label="Đóng thông báo">✕</button>
          </div>
        `
        : "";

    stageEl.innerHTML = `
      <div class="pagoda-wrap">
        <p class="pagoda-intro">Nhấn vào từng tầng để mở sơ đồ 11 Cửa và xem chi tiết từng ô hũ cốt</p>
        ${noticeBannerHtml}
        <div class="pagoda-spire">
          <div class="spire-tip"></div>
          <div class="spire-orb"></div>
          <div class="spire-cap"></div>
        </div>
        <div class="pagoda-tiers">${tiersHtml.join("")}</div>
        <div class="pagoda-base">${escapeHtml(snap.siteTitle)}</div>
      </div>
    `;
  }

  function renderFloorView() {
    renderToolbar();

    const mode = getActiveDisplayMode();
    const { availW, availH } = measureStageViewport();
    const baseOvW = 640;
    const baseOvH = 445;

    const isSpecialFloor = appStore.isSpecialFloor(state.floor);
    const floorZones = isSpecialFloor ? FLOOR6_ZONES : ALL_ZONES;
    const coordMap = isSpecialFloor ? ZONE_COORDS_F6 : ZONE_COORDS;

    const zonesHtml = floorZones.map((z) => {
      const st = getZoneStats(z);
      const zEntry = state.zoneMap.get(z);
      const daiKeys = zEntry && zEntry.shelves && zEntry.shelves.size ? Array.from(zEntry.shelves.keys()) : [];
      const daiTag = isSpecialFloor ? `Dãi ${daiKeys.length ? daiKeys.join("/") : (FLOOR6_DAI_BY_ZONE[z] || "")}` : "";
      const hiClass = st.hi > 0 ? " zone-hi" : "";
      const subTxt = st.hi > 0
        ? `★ ${st.hi} | Trống: ${st.g}`
        : `Trống: ${st.g} / ${st.total}`;
      const cuaTag = z === "I" ? `<span class="cua-lbl" style="font-size:11px;">Cửa</span>` : "";

      let barHtml = "";
      if (st.total > 0) {
        const pG = Math.round((st.g * 100) / st.total);
        const pR = Math.round((st.r * 100) / st.total);
        const pB = Math.round((st.b * 100) / st.total);
        const pY = Math.round((st.y * 100) / st.total);
        const pO = Math.max(0, 100 - pG - pR - pB - pY);
        barHtml = `
          <div class="zone-bar">
            <span class="c-green" style="width:${pG}%"></span>
            <span class="c-red" style="width:${pR}%"></span>
            <span class="c-blue" style="width:${pB}%"></span>
            <span class="c-yellow" style="width:${pY}%"></span>
            <span class="c-gray" style="width:${pO}%"></span>
          </div>
        `;
      }

      const titleTxt = isSpecialFloor
        ? `Click để mở Cửa ${z} (${daiTag})`
        : `Click để mở hình tủ Cửa ${z} (Kệ A dưới → S trên)`;
      const zoneTitleHtml = isSpecialFloor
        ? `<div class="zone-title" style="font-size:18px;">Cửa ${z} • ${escapeHtml(daiTag)}</div>`
        : `<div class="zone-title" style="font-size:19px;">${z}</div>`;

      return `
        <button type="button" class="zone-btn${hiClass}" style="${coordMap[z]}" data-open-zone="${z}" title="${escapeHtml(titleTxt)}">
          ${cuaTag}
          ${zoneTitleHtml}
          <div class="zone-sub" style="font-size:10.5px;">${subTxt}</div>
          ${barHtml}
        </button>
      `;
    }).join("");

    const floorFooterText = isSpecialFloor
      ? `SƠ ĐỒ ${escapeHtml(state.sheetName || ("TẦNG " + state.floor))} — 4 CỬA (4 DÃI)`
      : `SƠ ĐỒ ${escapeHtml(state.sheetName || ("TẦNG " + state.floor))} (Click vào từng Cửa để xem tủ Kệ A ➔ S)`;

    stageEl.innerHTML = `
      <div class="map-stage-scroll">
        <div class="fit-stage-box" id="fitFloorBox">
          <div class="fit-scale-inner" id="fitFloorInner">
            <div class="map-board" style="width:${baseOvW}px; height:${baseOvH}px;">
              ${zonesHtml}
              <div class="stairs" style="font-size:10.5px;">▓▓<br>▓▓▓▓<br>▓▓▓▓▓▓<br>CẦU THANG</div>
              <div class="wall" style="font-size:10.5px;">VÁCH<br>TƯỜNG</div>
              <div class="skywell" style="font-size:19px;">GIẾNG<br>TRỜI</div>
              <div class="walk" style="left:41%; top:21.5%; width:23%; font-size:17px;">LỐI ĐI</div>
              <div class="walk" style="left:71%; top:43%; width:9%; font-size:14.5px;">LỐI<br>ĐI</div>
              <div class="walk" style="left:41%; top:66.5%; width:23%; font-size:17px;">LỐI ĐI</div>
              <div class="map-footer" style="font-size:13.5px;">${floorFooterText}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const boxEl = stageEl.querySelector("#fitFloorBox");
    const innerEl = stageEl.querySelector("#fitFloorInner");
    if (boxEl && innerEl) {
      applyFittedTransform(boxEl, innerEl, baseOvW, baseOvH, { mode, availW, availH, allowHorizontalScroll: false });
    }
  }

  function renderDoorView() {
    renderToolbar();

    const snap = appStore.getSnapshot();
    const mode = getActiveDisplayMode();
    const { availW, availH } = measureStageViewport();

    const z = state.zone;
    const zEntry = state.zoneMap.get(z);
    const st = getZoneStats(z);
    const maxCol = zEntry ? zEntry.maxCol : 0;

    // Thứ tự kệ từ TRÊN xuống DƯỚI giống MapRenderer.ahk: S -> R -> ... -> B -> A (A ở đáy tủ)
    const activeShelves = [];
    if (zEntry) {
      SHELVES_TOP_TO_BOTTOM.forEach((ke) => {
        if (zEntry.shelves.has(ke)) activeShelves.push(ke);
      });
      zEntry.shelves.forEach((_, ke) => {
        if (!activeShelves.includes(ke)) activeShelves.push(ke);
      });
    }

    const numShelves = activeShelves.length;
    const isTang6 = appStore.isSpecialFloor(state.floor) || /(TANG|TẦNG)\s*6\b/i.test(String(state.sheetName || ""));
    // Chỉ hiển thị mô hình người 1m7 ở các tầng tủ đứng nhiều kệ (Tầng 1–5); Tầng 6 tắt hẳn giống MapRenderer.ahk
    const isVerticalCabinet = !isTang6 && numShelves > 1;
    const showHuman = Boolean(snap.showHumanScale) && isVerticalCabinet;
    const humanW = showHuman ? 96 : 0;

    const cabCfg = {
      personHeightCm: Number(snap.personHeightCm) || 170,
      shelfHeightCm: Number(snap.shelfHeightCm) || 11,
      baseHeightCm: Number(snap.baseHeightCm) || 10
    };

    if (!zEntry || numShelves === 0 || maxCol === 0) {
      stageEl.classList.remove("stage-fit-lock");
      stageEl.innerHTML = `
        <div class="map-stage-scroll">
          <div class="cabinet-frame">
            <div style="padding:20px; color:#ffeaa7;">
              Không có dữ liệu kệ cho Cửa ${escapeHtml(z)} tại ${escapeHtml(state.sheetName)}. &nbsp;
              <button type="button" class="cab-back-btn" data-nav="FLOOR">⬅ Quay lại</button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    // Dựng tủ ở kích thước thiết kế sắc nét (giống Gốc 100% của MapRenderer.ahk) để chữ A1..S19 và người 1m7
    // KHÔNG BAO GIỜ bị cắt chữ trên bất kỳ màn hình nào, sau đó co giãn vector chính xác theo khung thật!
    const rowHdrW = 30;
    const gridGap = 2;
    const cellW   = isVerticalCabinet ? 34 : 36;
    const cellH   = isVerticalCabinet ? 22 : 26;
    const hdrH    = isVerticalCabinet ? 20 : 22;
    const cellFont = 10.5;

    const totalCols = maxCol + 1 + (showHuman ? 1 : 0);
    const titleSuffix = isVerticalCabinet ? " (A↑S)" : "";
    const rowHdrLbl = isTang6 ? "Dãi" : "Kệ";
    const keHdrLbl = isVerticalCabinet ? `↑ ${rowHdrLbl}` : rowHdrLbl;

    const bannerRow = `
      <tr>
        <th class="cab-banner" colspan="${totalCols}">
          <div class="cab-banner-inner">
            <div>
              <span class="cab-title">CỬA ${escapeHtml(z)}${titleSuffix}</span>
              <span class="cab-stats">${escapeHtml(state.sheetName)} | Trống: ${st.g} | ĐK: ${st.r} | SP: ${st.b} | TT: ${st.y} | Khác: ${st.o}</span>
            </div>
            <button type="button" class="cab-back-btn" data-nav="FLOOR">⬅ Sơ đồ tổng</button>
          </div>
        </th>
      </tr>
    `;

    const colHdrStyle = `width:${cellW}px; min-width:${cellW}px; height:${hdrH}px; line-height:${hdrH}px; font-size:${cellFont}px;`;
    const rowHdrTopStyle = `width:${rowHdrW}px; height:${hdrH}px; line-height:${hdrH}px; font-size:${cellFont}px;`;
    const rowHdrCellStyle = `width:${rowHdrW}px; height:${cellH}px; line-height:${cellH}px; font-size:${cellFont}px;`;
    const cellStyle = `width:${cellW}px; height:${cellH}px; line-height:${cellH - 2}px; font-size:${cellFont}px;`;

    let colNumsHtml = "";
    for (let n = 1; n <= maxCol; n++) {
      colNumsHtml += `<th class="col-hdr" style="${colHdrStyle}">${n}</th>`;
    }

    const topHdr = `
      <tr>
        ${showHuman ? `<th class="human-hdr" style="width:${humanW}px;height:${hdrH}px;line-height:${hdrH}px;">Người ${formatCmToMeters(cabCfg.personHeightCm)}</th>` : ""}
        <th class="row-hdr" style="${rowHdrTopStyle}">${keHdrLbl}</th>
        ${colNumsHtml}
      </tr>
    `;

    // Chiều cao SVG mô hình người khớp từ đỉnh kệ trên cùng xuống tận hàng đáy (sàn dưới Kệ A)
    const shelvesPx = numShelves * cellH + (numShelves - 1) * gridGap;
    const basePx = gridGap + hdrH;
    const humanSvg = showHuman
      ? buildHumanScaleSvg(humanW, shelvesPx, basePx, numShelves, cabCfg)
      : "";

    const rowsHtml = activeShelves.map((ke, idx) => {
      const slotMap = zEntry.shelves.get(ke);
      const shelfIdxFromBottom = numShelves - 1 - idx; // A = 0, B = 1, ...
      const estHeightCm = cabCfg.baseHeightCm + Math.round((shelfIdxFromBottom + 0.5) * cabCfg.shelfHeightCm);
      const heightTag = isVerticalCabinet ? ` (~${formatCmToMeters(estHeightCm)})` : "";

      let cells = "<tr>";
      if (showHuman && idx === 0) {
        cells += `<td class="human-td" rowspan="${numShelves + 1}" style="width:${humanW}px;">${humanSvg}</td>`;
      }
      cells += `<th class="row-hdr" style="${rowHdrCellStyle}">${escapeHtml(ke)}</th>`;

      for (let n = 1; n <= maxCol; n++) {
        if (slotMap.has(n)) {
          const item = slotMap.get(n);
          const colorMeta = COLOR_MAP[item.colorCode] || COLOR_MAP.o;
          const slotKey = normalizeSlotKey(state.floor, item.stt);
          const isHi = state.highlightKeys.has(slotKey);
          const pre = state.slotDetailsMap.get(slotKey);
          const recName = pre && pre.record && !pre.isEmpty ? (pre.record.hoTen || pre.record.phapDanh || "") : "";
          const tipParts = [`${item.stt}${heightTag}`, colorMeta.label];
          if (recName) tipParts.push(recName);

          cells += `
            <td>
              <button type="button"
                class="slot-cell ${colorMeta.cls}${isHi ? " c-hi" : ""}"
                style="${cellStyle}"
                data-open-slot="${escapeHtml(item.stt)}"
                title="${escapeHtml(tipParts.join(" | "))}">
                ${escapeHtml(ke)}${n}
              </button>
            </td>
          `;
        } else {
          cells += `<td><div class="slot-empty" style="width:${cellW}px;height:${cellH}px;"></div></td>`;
        }
      }
      cells += "</tr>";
      return cells;
    }).join("");

    // Hàng tiêu đề số cột ở đáy tủ (ngay dưới Kệ A)
    const botHdr = `
      <tr>
        <th class="row-hdr" style="${rowHdrTopStyle}">${rowHdrLbl}</th>
        ${colNumsHtml}
      </tr>
    `;

    // Tầng 6 (1 hàng ngang dài như 52 ô) nếu co hết sẽ quá nhỏ -> cho phép cuộn ngang rõ nét
    const isSuperWideSingleRow = !isVerticalCabinet && maxCol > 20;
    const hintHtml = isSuperWideSingleRow
      ? `<div class="wide-scroll-hint">← Vuốt ngang để xem đủ ${maxCol} vị trí của Cửa ${escapeHtml(z)} →</div>`
      : "";

    stageEl.innerHTML = `
      ${hintHtml}
      <div class="map-stage-scroll">
        <div class="fit-stage-box" id="fitDoorBox">
          <div class="fit-scale-inner" id="fitDoorInner">
            <div class="cabinet-frame" id="fitCabinetFrame">
              <table class="grid-tbl">
                ${bannerRow}
                ${topHdr}
                ${rowsHtml}
                ${botHdr}
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const boxEl = stageEl.querySelector("#fitDoorBox");
    const innerEl = stageEl.querySelector("#fitDoorInner");
    const frameEl = stageEl.querySelector("#fitCabinetFrame");
    if (boxEl && innerEl && frameEl) {
      const natW = frameEl.offsetWidth || (humanW + rowHdrW + maxCol * (cellW + gridGap) + 28);
      const natH = frameEl.offsetHeight || (numShelves * (cellH + gridGap) + hdrH * 2 + 56);
      applyFittedTransform(boxEl, innerEl, natW, natH, {
        mode,
        availW,
        availH: isSuperWideSingleRow ? availH - 24 : availH,
        allowHorizontalScroll: isSuperWideSingleRow
      });
    }
  }

  function showTowerLockNotice(floorStr, serverMsg = "") {
    const snap = appStore.getSnapshot();
    state.view = "TOWER";
    state.floor = null;
    state.zone = null;
    if (snap.lockedDisplayMode === "ICON_ONLY") {
      state.towerNotice = null;
    } else {
      const msg = String(serverMsg || snap.lockedNoticeMsg || "").trim() || "Tăng Chúng Chùa mới được xem.";
      state.towerNotice = { floor: String(floorStr), msg };
    }
    renderTowerView();
  }

  async function openFloor(floor, { forceRefresh = false, targetZone = null, focusStt = null } = {}) {
    const floorStr = String(floor);
    if (!appStore.isFloorVisible(floorStr)) {
      state.view = "TOWER";
      state.floor = null;
      state.zone = null;
      state.towerNotice = null;
      renderTowerView();
      return;
    }
    if (!appStore.canEnterFloor(floorStr)) {
      showTowerLockNotice(floorStr);
      return;
    }

    state.towerNotice = null;
    state.floor = floorStr;
    state.view = "FLOOR";
    state.zone = null;
    state.sheetName = "Tầng " + state.floor;
    renderToolbar();

    stageEl.innerHTML = `<div class="stage-loading">Đang tải sơ đồ Tầng ${escapeHtml(state.floor)} từ dữ liệu đồng bộ...</div>`;

    try {
      const data = await fetchFloorMap(state.floor, { forceRefresh });
      if (data && data.settings) {
        appStore.applyServerSettings(data.settings);
      } else if (data && data.photoServerMode) {
        appStore.applyServerSettings({ photoMode: data.photoServerMode });
      }
      if (!data.ok) {
        if (data.locked || !appStore.canEnterFloor(floorStr)) {
          if (appStore.isFloorVisible(floorStr)) {
            showTowerLockNotice(floorStr, data.msg);
          } else {
            state.view = "TOWER";
            state.floor = null;
            state.zone = null;
            state.towerNotice = null;
            renderTowerView();
          }
          return;
        }
        state.view = "FLOOR";
        state.floor = floorStr;
        renderToolbar();
        stageEl.innerHTML = `
          <div class="stage-error-wrap">
            <div class="stage-error" style="padding:8px 0;">${escapeHtml(data.msg || "Không tải được dữ liệu tầng.")}</div>
            <button type="button" class="stage-error-back" data-nav="TOWER">⬅ Quay lại sơ đồ Tháp</button>
          </div>
        `;
        return;
      }

      state.sheetName = data.sheetName;
      const built = buildZoneMap(data.sheetName, data.slots || [], {
        floor: state.floor,
        isSpecialFloor: Boolean(data.isSpecialFloor)
      });
      state.zoneMap = built.zoneMap;
      state.slotDetailsMap = built.detailsMap;

      if (targetZone && ALL_ZONES.includes(targetZone)) {
        state.view = "DOOR";
        state.zone = targetZone;
        renderDoorView();
        if (focusStt) {
          const targetEl = stageEl.querySelector(`[data-open-slot="${CSS.escape(focusStt)}"]`);
          if (targetEl) targetEl.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        }
      } else {
        state.view = "FLOOR";
        renderFloorView();
      }
    } catch (err) {
      state.view = "FLOOR";
      state.floor = floorStr;
      renderToolbar();
      stageEl.innerHTML = `
        <div class="stage-error-wrap">
          <div class="stage-error" style="padding:8px 0;">Không thể kết nối máy chủ để tải Tầng ${escapeHtml(floorStr)}. Vui lòng thử lại.</div>
          <button type="button" class="stage-error-back" data-nav="TOWER">⬅ Quay lại sơ đồ Tháp</button>
        </div>
      `;
    }
  }

  function openZone(zone) {
    if (!zone || zone === "OVERVIEW") {
      state.zone = null;
      state.view = "FLOOR";
      renderFloorView();
      return;
    }
    state.zone = zone;
    state.view = "DOOR";
    renderDoorView();
  }

  async function openSlotDetail(stt) {
    state.lastModalData = null;

    // Đường siêu tốc (Cách 1): đọc tức thì từ gói dữ liệu tầng đã tải sẵn -> 0ms, 0 lượt gọi Apps Script!
    const preloadedKey = normalizeSlotKey(state.floor, stt);
    const preloaded = state.slotDetailsMap.get(preloadedKey);
    if (preloaded) {
      modalTitleEl.textContent = `Chi tiết ô ${stt} (${state.sheetName})`;
      modalEl.hidden = false;
      state.lastModalData = preloaded;
      renderCurrentModalCard();
      return;
    }

    // Dự phòng nếu kết nối máy chủ phiên bản cũ chưa có gói compact_v1
    openModal(
      `Chi tiết ô ${stt} (${state.sheetName})`,
      `<div class="stage-loading" style="padding:28px 12px;">Đang tải thông tin hồ sơ...</div>`
    );

    try {
      const data = await fetchSlotDetail({
        floor: state.floor,
        sheetName: state.sheetName,
        stt
      });

      if (data && data.settings) {
        appStore.applyServerSettings(data.settings);
      } else if (data && data.photoServerMode) {
        appStore.applyServerSettings({ photoMode: data.photoServerMode });
      }
      if (!data.ok) {
        modalBodyEl.innerHTML = `<div class="msg-error" style="margin-top:0;">${escapeHtml(data.msg)}</div>`;
        return;
      }

      state.lastModalData = data;
      renderCurrentModalCard();
    } catch (err) {
      modalBodyEl.innerHTML = `<div class="msg-error" style="margin-top:0;">Không kết nối được máy chủ tra cứu. Vui lòng thử lại.</div>`;
    }
  }

  function setSearchHighlights(records = []) {
    state.highlightKeys.clear();
    state.highlightFloors.clear();

    records.forEach((rec) => {
      const loc = parseLocation(rec.khuVuc, rec.stt);
      if (!loc.tang) return;
      state.highlightKeys.add(normalizeSlotKey(loc.tang, rec.stt));
      state.highlightFloors.set(loc.tang, (state.highlightFloors.get(loc.tang) || 0) + 1);
    });

    if (state.view === "TOWER") renderTowerView();
    else if (state.view === "FLOOR") renderFloorView();
    else if (state.view === "DOOR") renderDoorView();
  }

  breadcrumbEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-nav]");
    if (!btn) return;
    const nav = btn.dataset.nav;
    if (nav === "TOWER") {
      if (onBackToTower && onBackToTower() === true) return;
      state.view = "TOWER";
      renderTowerView();
    } else if (nav === "FLOOR") {
      state.view = "FLOOR";
      state.zone = null;
      renderFloorView();
    }
  });

  toolbarActionsEl.addEventListener("change", (e) => {
    const zoneSel = e.target.closest("[data-zone-quick]");
    if (zoneSel) {
      openZone(zoneSel.value);
      return;
    }

    const modeSel = e.target.closest("[data-display-mode]");
    if (modeSel) {
      state.userOverrodeDisplayMode = true;
      state.displayMode = modeSel.value;
      if (state.displayMode === "ORIGINAL") state.zoom = 100;
      if (state.view === "FLOOR") renderFloorView();
      else if (state.view === "DOOR") renderDoorView();
    }
  });

  toolbarActionsEl.addEventListener("click", (e) => {
    const zoomBtn = e.target.closest("[data-zoom]");
    if (zoomBtn) {
      const action = zoomBtn.dataset.zoom;
      const curMode = getActiveDisplayMode();
      state.userOverrodeDisplayMode = true;
      if (curMode !== "CUSTOM") {
        const basePct = Math.round((state.lastScale || 1) * 100);
        state.displayMode = "CUSTOM";
        state.zoom = Math.max(35, Math.min(250, basePct + (action === "in" ? 15 : -15)));
      } else {
        state.zoom = Math.max(35, Math.min(250, state.zoom + (action === "in" ? 15 : -15)));
      }
      if (state.view === "FLOOR") renderFloorView();
      else if (state.view === "DOOR") renderDoorView();
      return;
    }

    const refreshBtn = e.target.closest("[data-refresh]");
    if (refreshBtn && state.floor) {
      clearAllCaches(state.floor);
      openFloor(state.floor, { forceRefresh: true, targetZone: state.zone });
    }
  });

  stageEl.addEventListener("click", (e) => {
    if (e.target.closest('[data-dismiss-lock-notice="true"]')) {
      state.towerNotice = null;
      renderTowerView();
      return;
    }

    const backTowerBtn = e.target.closest('[data-nav="TOWER"]');
    if (backTowerBtn) {
      if (onBackToTower && onBackToTower() === true) return;
      state.view = "TOWER";
      state.floor = null;
      state.zone = null;
      renderTowerView();
      return;
    }

    const backFloorBtn = e.target.closest('[data-nav="FLOOR"]');
    if (backFloorBtn) {
      state.view = "FLOOR";
      state.zone = null;
      renderFloorView();
      return;
    }

    const floorBtn = e.target.closest("[data-open-floor]");
    if (floorBtn) {
      openFloor(floorBtn.dataset.openFloor);
      return;
    }

    const zoneBtn = e.target.closest("[data-open-zone]");
    if (zoneBtn) {
      openZone(zoneBtn.dataset.openZone);
      return;
    }

    const slotBtn = e.target.closest("[data-open-slot]");
    if (slotBtn) {
      openSlotDetail(slotBtn.dataset.openSlot);
    }
  });

  // Tự vẽ lại khi thay đổi kích thước khung / xoay màn hình (như DebouncedAutoResizeRender trong AppGui.ahk)
  let resizeTimer = null;
  const scheduleResizeRender = () => {
    const mode = getActiveDisplayMode();
    if (state.view === "TOWER" || (mode !== "FIT" && mode !== "STRETCH" && mode !== "FIT_WIDTH")) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.view === "FLOOR") renderFloorView();
      else if (state.view === "DOOR") renderDoorView();
    }, 140);
  };

  window.addEventListener("resize", scheduleResizeRender);
  if (typeof ResizeObserver !== "undefined") {
    try {
      let lastObsW = 0;
      const ro = new ResizeObserver((entries) => {
        const w = Math.floor((entries[0] && entries[0].contentRect && entries[0].contentRect.width) || 0);
        if (w > 150 && Math.abs(w - lastObsW) > 10) {
          lastObsW = w;
          scheduleResizeRender();
        }
      });
      ro.observe(stageEl);
    } catch (e) {}
  }

  renderTowerView();

  function reloadCurrentView() {
    closeModal();
    if (state.floor && state.view !== "TOWER") {
      openFloor(state.floor, { forceRefresh: true, targetZone: state.view === "DOOR" ? state.zone : null });
    }
  }

  return {
    openFloor,
    setSearchHighlights,
    reloadCurrentView,
    closeModal
  };
}
