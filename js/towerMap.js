import * as ConfigModule from "./config.js?v=4.12";
import { clearAllCaches, fetchFloorMap, fetchSlotDetail } from "./api.js?v=4.12";
import { COLOR_MAP, normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.12";
import { escapeHtml, hydrateCardPhotos, renderEmptySlotCard, renderUrnCard } from "./ui.js?v=4.12";

const ALL_ZONES = ConfigModule.ALL_ZONES || ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
const DEFAULT_SHELVES = ConfigModule.DEFAULT_SHELVES || [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

const ZONE_COORDS = {
  I:    "left:15px; top:12px; width:158px; height:64px;",
  II:   "left:177px; top:12px; width:158px; height:64px;",
  III:  "left:339px; top:12px; width:158px; height:64px;",
  IV:   "left:501px; top:12px; width:102px; height:120px;",
  V:    "left:501px; top:136px; width:102px; height:120px;",
  VI:   "left:501px; top:260px; width:102px; height:126px;",
  VII:  "left:339px; top:322px; width:158px; height:64px;",
  VIII: "left:177px; top:322px; width:158px; height:64px;",
  IX:   "left:15px; top:322px; width:158px; height:64px;",
  X:    "left:15px; top:250px; width:112px; height:68px;",
  XI:   "left:15px; top:176px; width:136px; height:70px;"
};

export function createTowerMapController({
  breadcrumbEl,
  toolbarActionsEl,
  legendEl,
  stageEl,
  modalEl,
  modalTitleEl,
  modalBodyEl,
  closeModalBtn,
  appStore
}) {
  const state = {
    view: "TOWER",
    floor: null,
    sheetName: "",
    zone: null,
    zoom: 100,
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

    const phiNum   = parseInt(phiStr, 10);
    const isEmpty  = colorCode === "g" && !hoTen && !phapDanh;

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
    ALL_ZONES.forEach((z) => zMap.set(z, { maxCol: 0, shelves: new Map() }));

    slots.forEach((slot) => {
      const isCompact = Array.isArray(slot);
      const stt = isCompact ? String(slot[0] || "").trim() : String(slot.s || "").trim();
      const colorCode = isCompact ? String(slot[1] || "o").trim() : String(slot.c || "o").trim();
      if (!stt) return;

      const loc = parseLocation(sheetName, stt);
      if (!loc.isParsed || !zMap.has(loc.cua) || !loc.soNum) return;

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
      legendEl.hidden = false;
      toolbarActionsEl.innerHTML = `
        <button type="button" class="tool-btn" data-zoom="out" title="Thu nhỏ">➖</button>
        <button type="button" class="tool-btn" data-zoom="reset" title="Mặc định">${state.zoom}%</button>
        <button type="button" class="tool-btn" data-zoom="in" title="Phóng to">➕</button>
        <button type="button" class="tool-btn" data-refresh="floor" title="Tải lại dữ liệu từ Google Sheets">🔄</button>
      `;
    }
  }

  function renderTowerView() {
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

      let subHtml = `<div class="tier-sub">11 Cửa (I – XI) • Nhấn để xem</div>`;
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

    const zonesHtml = ALL_ZONES.map((z) => {
      const st = getZoneStats(z);
      const hiClass = st.hi > 0 ? " zone-hi" : "";
      const subTxt = st.hi > 0
        ? `★ ${st.hi} | Trống: ${st.g}`
        : `Trống: ${st.g} / ${st.total}`;
      const cuaTag = z === "I" ? `<span class="cua-lbl">Cửa</span>` : "";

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

      return `
        <button type="button" class="zone-btn${hiClass}" style="${ZONE_COORDS[z]}" data-open-zone="${z}" title="Nhấn để mở hình tủ Cửa ${z}">
          ${cuaTag}
          <div class="zone-title">${z}</div>
          <div class="zone-sub">${subTxt}</div>
          ${barHtml}
        </button>
      `;
    }).join("");

    stageEl.innerHTML = `
      <div class="zoom-viewport">
        <div class="zoom-inner" style="zoom:${state.zoom}%;">
          <div class="map-board">
            ${zonesHtml}
            <div class="stairs">▓▓<br>▓▓▓▓<br>▓▓▓▓▓▓<br>CẦU THANG</div>
            <div class="wall">VÁCH<br>TƯỜNG</div>
            <div class="skywell">GIẾNG<br>TRỜI</div>
            <div class="walk" style="left:260px; top:96px; width:140px;">LỐI ĐI</div>
            <div class="walk" style="left:442px; top:188px; width:54px; font-size:15px;">LỐI<br>ĐI</div>
            <div class="walk" style="left:260px; top:290px; width:140px;">LỐI ĐI</div>
            <div class="map-footer">SƠ ĐỒ ${escapeHtml(state.sheetName || ("TẦNG " + state.floor))} (Nhấn vào từng Cửa để xem tủ Kệ A ➔ S)</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderDoorView() {
    renderToolbar();

    const z = state.zone;
    const zEntry = state.zoneMap.get(z);
    const st = getZoneStats(z);
    const maxCol = zEntry ? zEntry.maxCol : 0;

    let bodyHtml = "";
    if (!zEntry || zEntry.shelves.size === 0 || maxCol === 0) {
      bodyHtml = `<div style="padding:20px; color:#ffeaa7;">Không có dữ liệu kệ cho Cửa ${escapeHtml(z)} tại ${escapeHtml(state.sheetName)}.</div>`;
    } else {
      const rowHdrLbl = appStore.isSpecialFloor(state.floor) ? "Dãi" : "Kệ";
      let colHdr = `<tr><th class="row-hdr">${rowHdrLbl}</th>`;
      for (let n = 1; n <= maxCol; n++) {
        colHdr += `<th>${n}</th>`;
      }
      colHdr += `</tr>`;

      const shelfKeys = DEFAULT_SHELVES.filter((ke) => zEntry.shelves.has(ke));
      zEntry.shelves.forEach((_, ke) => {
        if (!shelfKeys.includes(ke)) shelfKeys.push(ke);
      });

      const rowsHtml = shelfKeys.map((ke) => {
        const slotMap = zEntry.shelves.get(ke);
        let cells = `<tr><th class="row-hdr">${escapeHtml(ke)}</th>`;

        for (let n = 1; n <= maxCol; n++) {
          if (slotMap.has(n)) {
            const item = slotMap.get(n);
            const colorInfo = COLOR_MAP[item.colorCode] || COLOR_MAP.o;
            const hiCls = state.highlightKeys.has(normalizeSlotKey(state.floor, item.stt)) ? " c-hi" : "";
            const tip = `${item.stt} | ${colorInfo.label} (Nhấn xem chi tiết)`;

            cells += `
              <td>
                <button type="button"
                  class="slot-cell ${colorInfo.cls}${hiCls}"
                  data-open-slot="${escapeHtml(item.stt)}"
                  title="${escapeHtml(tip)}">
                  ${escapeHtml(ke + n)}
                </button>
              </td>
            `;
          } else {
            cells += `<td><div class="slot-empty"></div></td>`;
          }
        }
        cells += `</tr>`;
        return cells;
      }).join("");

      bodyHtml = `<table class="grid-tbl">${colHdr}${rowsHtml}${colHdr}</table>`;
    }

    stageEl.innerHTML = `
      <div class="zoom-viewport">
        <div class="zoom-inner" style="zoom:${state.zoom}%;">
          <div class="cabinet-wrap">
            <div class="cabinet-hdr">
              <span class="cabinet-title">CỬA ${escapeHtml(z)}</span>
              <span class="cabinet-sub">${escapeHtml(state.sheetName)} | Trống: ${st.g} | Đã ĐK: ${st.r} | Sinh phần: ${st.b} | Thủy táng: ${st.y} | Khác: ${st.o}</span>
            </div>
            <div class="cabinet-frame">${bodyHtml}</div>
          </div>
        </div>
      </div>
    `;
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
        // Nếu tầng bị khóa hoặc vừa cập nhật trạng thái ẩn -> giữ nguyên hình Tháp 2D và hiện thông báo ngay trên Tháp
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
      state.view = "TOWER";
      renderTowerView();
    } else if (nav === "FLOOR") {
      state.view = "FLOOR";
      state.zone = null;
      renderFloorView();
    }
  });

  toolbarActionsEl.addEventListener("click", (e) => {
    const zoomBtn = e.target.closest("[data-zoom]");
    if (zoomBtn) {
      const action = zoomBtn.dataset.zoom;
      if (action === "in") state.zoom = Math.min(180, state.zoom + 15);
      else if (action === "out") state.zoom = Math.max(55, state.zoom - 15);
      else state.zoom = 100;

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
      state.view = "TOWER";
      state.floor = null;
      state.zone = null;
      renderTowerView();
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
