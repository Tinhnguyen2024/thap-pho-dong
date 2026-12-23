import * as ConfigModule from "./config.js?v=4.15";
import { parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];
const FLOOR6_ZONES = ConfigModule.FLOOR6_ZONES || ["I", "II", "III", "IV"];
const FLOOR6_DAI_BY_ZONE = ConfigModule.FLOOR6_DAI_BY_ZONE || { I: "A", II: "B", III: "C", IV: "D" };

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function makeDoorPlaqueTexture(THREE, label, { highlight = false, locked = false, subLabel = "" } = {}) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext("2d");

  // Khung cửa vòm gỗ sơn son thếp vàng (giữ đồng bộ màu sơn son thếp vàng kể cả tầng khóa)
  ctx.fillStyle = highlight ? "#7c2d12" : "#4a1212";
  ctx.fillRect(0, 0, 128, 160);

  // Viền vàng
  ctx.strokeStyle = highlight ? "#fde047" : "#d99b26";
  ctx.lineWidth = highlight ? 9 : 6;
  ctx.strokeRect(7, 7, 114, 146);

  // Ô vòm cửa bên trong
  ctx.fillStyle = highlight ? "#fef08a" : "#6d1818";
  ctx.beginPath();
  ctx.moveTo(22, 142);
  ctx.lineTo(22, 66);
  ctx.arc(64, 66, 42, Math.PI, 0, false);
  ctx.lineTo(106, 142);
  ctx.closePath();
  ctx.fill();

  // Chữ số La Mã Cửa I..XI (hoặc I..IV cho Tầng 6)
  ctx.fillStyle = highlight ? "#7c1414" : "#fef3c7";
  ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 64, subLabel || locked ? 82 : 92);

  if (subLabel && locked) {
    ctx.fillStyle = highlight ? "#9a3412" : "#fde68a";
    ctx.font = "bold 16px 'Segoe UI', Roboto, sans-serif";
    ctx.fillText(`${subLabel} 🔒`, 64, 126);
  } else if (locked) {
    ctx.font = "22px sans-serif";
    ctx.fillText("🔒", 64, 128);
  } else if (subLabel) {
    ctx.fillStyle = highlight ? "#9a3412" : "#fde68a";
    ctx.font = "bold 20px 'Segoe UI', Roboto, sans-serif";
    ctx.fillText(subLabel, 64, 126);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorBadgeTexture(THREE, floorNum, { hiCount = 0, locked = false, customLabel = "", isGround = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 92;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, 256, 92);
  const bg = isGround
    ? "#78350f"
    : hiCount > 0
      ? "#ea580c"
      : locked
        ? "#92400e"
        : "#7c1818";
  const border = isGround ? "#fde68a" : hiCount > 0 ? "#fef08a" : "#f5c542";

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(8, 10, 240, 72, 36);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fffdf5";
  ctx.font = "bold 30px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = customLabel
    ? customLabel
    : hiCount > 0
      ? `TẦNG ${floorNum} ★${hiCount}`
      : locked
        ? `TẦNG ${floorNum} 🔒`
        : `TẦNG ${floorNum}`;
  ctx.fillText(text, 128, 47);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGroundDoorTexture(THREE, { isMain = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext("2d");

  // Khung gỗ sơn son thếp vàng
  ctx.fillStyle = "#5c1414";
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 246, 182);

  // Lòng cửa mở đón ánh sáng vàng ấm từ chính điện/sảnh tiếp Phật tử
  const glow = ctx.createRadialGradient(128, 102, 12, 128, 102, 104);
  glow.addColorStop(0, isMain ? "#fff7cc" : "#fde68a");
  glow.addColorStop(0.55, isMain ? "#f59e0b" : "#b45309");
  glow.addColorStop(1, "#451a03");
  ctx.fillStyle = glow;
  ctx.fillRect(22, 22, 212, 164);

  // Hai cánh cửa gỗ mở rộng sang 2 bên
  const leafW = isMain ? 44 : 58;
  ctx.fillStyle = "#7c1d1d";
  ctx.fillRect(22, 22, leafW, 164);
  ctx.fillRect(234 - leafW, 22, leafW, 164);

  // Ô panô viền vàng trên 2 cánh cửa
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 30, leafW - 12, 68);
  ctx.strokeRect(28, 106, leafW - 12, 72);
  ctx.strokeRect(234 - leafW + 6, 30, leafW - 12, 68);
  ctx.strokeRect(234 - leafW + 6, 106, leafW - 12, 72);

  // Vòng tay nắm đồng
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.arc(22 + leafW - 10, 100, 4.5, 0, Math.PI * 2);
  ctx.arc(234 - leafW + 10, 100, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Ánh sen trang trí nhẹ bên trong sảnh cửa chính
  if (isMain) {
    ctx.fillStyle = "rgba(255, 251, 235, 0.72)";
    ctx.beginPath();
    ctx.arc(128, 86, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMainSignboardTexture(THREE, titleText = "THÁP PHỔ ĐỒNG") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#6d1515";
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 100);
  ctx.strokeStyle = "rgba(253, 224, 71, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 480, 80);

  ctx.fillStyle = "#fef08a";
  ctx.font = "bold 40px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText.slice(0, 22).toUpperCase(), 256, 46);

  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 20px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText("CỬA CHÍNH • SẢNH TIẾP PHẬT TỬ", 256, 82);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBeaconSpriteTexture(THREE) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(255, 251, 210, 1)");
  g.addColorStop(0.35, "rgba(251, 191, 36, 0.85)");
  g.addColorStop(0.7, "rgba(234, 88, 12, 0.25)");
  g.addColorStop(1, "rgba(234, 88, 12, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTower3DController({
  mountEl,
  hudEl,
  appStore,
  onSelectDoor,
  onOpenFloorDetail,
  onOpenSlotRecord,
  onInteract
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let towerGroup = null;
  let beaconGroup = null;
  let particles = null;
  let rafId = 0;
  let disposed = false;
  let active = false;
  let initStarted = false;
  let ready = false;
  let pendingFocus = null;

  // Bản đồ các tầng & cửa 3D để raycast và bay camera tới đúng tọa độ
  const tierMetaMap = new Map(); // floorStr -> { yCenter, radius, roofY, doors: Map<zone, { angle, worldPos, mesh }> }
  let clickableMeshes = [];
  let highlightFloors = new Map();
  let highlightZones = new Set(); // "floor|zone"
  let focusedLocation = null;
  let hudShowZones = false;
  let hudShowMore = false;
  let hudSuppressed = false;

  // Tham số camera quỹ đạo (orbit + smooth fly-to)
  const orbit = {
    yaw: 0.28,
    pitch: 0.22,
    dist: 20.5,
    targetY: 6.2,
    goalYaw: 0.28,
    goalPitch: 0.22,
    goalDist: 20.5,
    goalTargetY: 6.2,
    autoRotate: true,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pinchDist: 0
  };
  let floorRailEl = null;

  function getTotalFloors() {
    const snap = appStore.getSnapshot();
    return Math.max(1, Math.min(12, Number(snap.totalFloors) || 6));
  }

  function renderFloorRail() {
    if (!mountEl || !mountEl.parentElement) return;
    if (!floorRailEl) {
      floorRailEl = document.createElement("div");
      floorRailEl.className = "t3d-floor-rail";
      floorRailEl.setAttribute("aria-label", "Chọn nhanh tầng Tháp 3D");
      mountEl.parentElement.appendChild(floorRailEl);
      floorRailEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-t3d-floor]");
        if (!btn) return;
        const floorStr = btn.dataset.t3dFloor;
        if (!floorStr) return;
        if (floorStr === "0") {
          focusLocation({ floor: "0", isGround: true });
          return;
        }
        if (!appStore.canEnterFloor(floorStr)) {
          focusLocation({ floor: floorStr, zone: null, isLocked: true });
          return;
        }
        focusLocation({ floor: floorStr, zone: null });
      });
    }

    const totalFloors = getTotalFloors();
    const snap = appStore.getSnapshot();
    const isAdmin = Boolean(snap.isAdminLoggedIn);
    const items = [];
    for (let f = totalFloors; f >= 1; f--) {
      if (!appStore.isFloorVisible(f)) continue;
      const fStr = String(f);
      const isCur = focusedLocation && String(focusedLocation.floor) === fStr;
      const isLocked = appStore.isFloorLockedForPublic(f) && !isAdmin;
      const hiCount = highlightFloors.get(fStr) || 0;
      const cls = [
        "t3d-rail-btn",
        isCur ? "active" : "",
        isLocked ? "is-locked" : "",
        hiCount > 0 ? "is-hi" : ""
      ].filter(Boolean).join(" ");
      items.push(
        `<button type="button" class="${cls}" data-t3d-floor="${fStr}" title="Xem Tầng ${fStr}">T${fStr}${isLocked ? "🔒" : hiCount > 0 ? "★" : ""}</button>`
      );
    }
    const isGroundActive = focusedLocation && String(focusedLocation.floor) === "0";
    items.push(
      `<button type="button" class="t3d-rail-btn${isGroundActive ? " active" : ""}" data-t3d-floor="0" title="Tầng Trệt - Sảnh tiếp Phật tử">Trệt</button>`
    );
    floorRailEl.innerHTML = items.join("");
  }

  function renderHud() {
    renderFloorRail();
    if (!hudEl) return;
    if (!focusedLocation || hudSuppressed) {
      hudEl.hidden = true;
      hudEl.innerHTML = "";
      return;
    }

    if (focusedLocation.isGround || String(focusedLocation.floor) === "0") {
      hudEl.hidden = false;
      hudEl.innerHTML = `
        <div class="t3d-hud-card">
          <div class="t3d-hud-top">
            <div class="t3d-hud-badge">🏮 TẦNG TRỆT • SẢNH TIẾP PHẬT TỬ</div>
            <button type="button" class="t3d-hud-close" data-t3d-dismiss="true" aria-label="Đóng thông báo">✕</button>
          </div>
          <div class="t3d-hud-loc">Nhà 4 cửa ra vào • Cửa chính đón quý Phật tử ngoài chùa vào</div>
          <div class="hint" style="margin-top:4px;">Tầng trệt không bố trí tủ hũ cốt. Quý Phật tử chọn từ Tầng 1 trở lên để xem vị trí.</div>
          <div class="t3d-hud-actions">
            <button type="button" class="t3d-hud-btn ghost" data-t3d-reset="true">🔄 Toàn cảnh</button>
          </div>
        </div>
      `;
      return;
    }

    const { floor, zone, stt, hoTen, phapDanh, sheetName, isLocked, record } = focusedLocation;
    const isSpecialFloor = appStore.isSpecialFloor(floor);
    const floorZones = isSpecialFloor ? FLOOR6_ZONES : ALL_ZONES;
    const locObj = parseLocation(sheetName || `Tầng ${floor}`, stt || "");
    const posParts = [`Tầng ${floor}`];
    if (zone) {
      const daiTag = isSpecialFloor && FLOOR6_DAI_BY_ZONE[zone] ? ` (Dãi ${FLOOR6_DAI_BY_ZONE[zone]})` : "";
      posParts.push(`Cửa ${zone}${daiTag}`);
    }
    if (locObj.isParsed && locObj.ke) posParts.push(`${isSpecialFloor ? "Dãi" : "Kệ"} ${locObj.ke}`);
    if (locObj.isParsed && locObj.so) posParts.push(`Ô ${locObj.so}`);
    else if (stt) posParts.push(stt);

    const nameLine = hoTen
      ? `<div class="t3d-hud-name">${escapeHtml(hoTen)}${phapDanh ? ` <span class="t3d-hud-pd">(${escapeHtml(phapDanh)})</span>` : ""}</div>`
      : "";

    const snap = appStore.getSnapshot();
    const lockMsg = String(snap.lockedNoticeMsg || "").trim() || "Tăng Chúng Chùa mới được xem.";

    // Chỉ hiện dải Cửa khi người dùng chọn trực tiếp 1 tầng (chưa có hồ sơ) hoặc tự bấm "Đổi Cửa"
    const showZoneStrip = !isLocked && (hudShowZones || (!hoTen && !zone));
    const zonePillsHtml = isLocked
      ? `<div class="t3d-hud-lock-msg">🔒 ${escapeHtml(lockMsg)}</div>`
      : showZoneStrip
        ? `<div class="t3d-zone-strip" aria-label="Chọn Cửa Tầng ${escapeHtml(floor)}">
            ${floorZones.map((z) => {
              const activeCls = zone === z ? " active" : "";
              const hiCls = highlightZones.has(`${floor}|${z}`) ? " is-hi" : "";
              const daiLetter = isSpecialFloor ? FLOOR6_DAI_BY_ZONE[z] : "";
              const lbl = daiLetter ? `${z} · Dãi ${daiLetter}` : z;
              const title = daiLetter ? `Xoay tới Cửa ${z} (Dãi ${daiLetter})` : `Xoay tới Cửa ${z}`;
              return `<button type="button" class="t3d-zone-pill${activeCls}${hiCls}" data-t3d-pick-zone="${z}" title="${title}">${lbl}</button>`;
            }).join("")}
          </div>`
        : "";

    const targetDoorZone = zone || "I";
    const openDoorBtn = `<button type="button" class="t3d-hud-btn ${zone ? "primary" : "secondary"}" data-t3d-open-door="true">🚪 Vào Cửa ${escapeHtml(targetDoorZone)}</button>`;
    const openFloorBtn = `<button type="button" class="t3d-hud-btn ${zone ? "secondary" : "primary"}" data-t3d-open-floor3d="true">🏛️ Vào Tầng ${escapeHtml(floor)}</button>`;

    const extraBtnsHtml = hudShowMore
      ? `
        ${!showZoneStrip ? `<button type="button" class="t3d-hud-btn ghost" data-t3d-toggle-zones="true">🔄 Đổi Cửa</button>` : ""}
        <button type="button" class="t3d-hud-btn ghost" data-t3d-reset="true">🏯 Toàn cảnh</button>
      `
      : "";

    const actionBtns = isLocked
      ? `<button type="button" class="t3d-hud-btn secondary" data-t3d-reset="true">🔄 Toàn cảnh</button>`
      : `
        ${openDoorBtn}
        ${openFloorBtn}
        ${record ? `<button type="button" class="t3d-hud-btn secondary" data-t3d-open-card="true">📋 Xem thẻ</button>` : ""}
        <button type="button" class="t3d-hud-btn ghost" data-t3d-toggle-more="true">${hudShowMore ? "▲ Thu gọn" : "⋯ Tùy chọn"}</button>
        ${extraBtnsHtml}
      `;

    hudEl.hidden = false;
    hudEl.innerHTML = `
      <div class="t3d-hud-card">
        <div class="t3d-hud-top">
          <div class="t3d-hud-badge">${isLocked ? "🔒 TẦNG ĐANG KHÓA" : "📍 VỊ TRÍ TRÊN THÁP 3D"}</div>
          <button type="button" class="t3d-hud-close" data-t3d-dismiss="true" aria-label="Đóng thông báo">✕</button>
        </div>
        ${nameLine}
        <div class="t3d-hud-loc">${escapeHtml(posParts.join(" • "))}</div>
        ${zonePillsHtml}
        <div class="t3d-hud-actions">${actionBtns}</div>
      </div>
    `;
  }

  if (hudEl) {
    hudEl.addEventListener("click", (e) => {
      if (e.target.closest("[data-t3d-dismiss]")) {
        hudSuppressed = true;
        renderHud();
        return;
      }
      if (e.target.closest("[data-t3d-toggle-more]")) {
        hudShowMore = !hudShowMore;
        renderHud();
        return;
      }
      if (e.target.closest("[data-t3d-toggle-zones]")) {
        hudShowZones = !hudShowZones;
        renderHud();
        return;
      }
      if (e.target.closest("[data-t3d-reset]")) {
        resetView();
        return;
      }
      const zoneBtn = e.target.closest("[data-t3d-pick-zone]");
      if (zoneBtn && focusedLocation) {
        hudShowZones = true;
        focusLocation({
          floor: focusedLocation.floor,
          zone: zoneBtn.dataset.t3dPickZone
        });
        return;
      }
      if (e.target.closest("[data-t3d-open-floor3d]") && focusedLocation) {
        if (onOpenFloorDetail) {
          onOpenFloorDetail(focusedLocation.floor);
        }
        return;
      }
      if (e.target.closest("[data-t3d-open-door]") && focusedLocation) {
        if (onSelectDoor) {
          onSelectDoor({
            floor: focusedLocation.floor,
            zone: focusedLocation.zone || "I",
            stt: focusedLocation.stt || ""
          });
        }
        return;
      }
      if (e.target.closest("[data-t3d-open-card]") && focusedLocation && focusedLocation.record) {
        if (onOpenSlotRecord) {
          onOpenSlotRecord(focusedLocation);
        }
      }
    });
  }

  function clearGroup(grp) {
    if (!grp) return;
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (m.map) m.map.dispose();
              m.dispose();
            });
          } else {
            if (obj.material.map) obj.material.map.dispose();
            obj.material.dispose();
          }
        }
      });
    }
  }

  function buildPagodaScene() {
    if (!THREE || !towerGroup) return;
    clearGroup(towerGroup);
    tierMetaMap.clear();
    clickableMeshes = [];

    const totalFloors = getTotalFloors();
    const snap = appStore.getSnapshot();
    const isAdmin = Boolean(snap.isAdminLoggedIn);

    const visibleFloors = [];
    for (let f = 1; f <= totalFloors; f++) {
      if (appStore.isFloorVisible(f)) visibleFloors.push(f);
    }

    const sides = 11; // 11 Cửa: I -> XI
    const tierH = 1.55;
    const roofH = 0.56;
    const baseY = 0.72;

    // Vật liệu chung
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.88, metalness: 0.05 });
    const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0xc2a988, roughness: 0.75, metalness: 0.1 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfdf3dc, roughness: 0.72, metalness: 0.05 });
    const wallHiMat = new THREE.MeshStandardMaterial({
      color: 0xffefc2,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.55
    });
    const wallLockMat = new THREE.MeshStandardMaterial({ color: 0xfdf3dc, roughness: 0.72, metalness: 0.05 });
    const doorBackingMat = new THREE.MeshStandardMaterial({ color: 0x4a1212, roughness: 0.55, metalness: 0.12 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b1e1e, roughness: 0.48, metalness: 0.18 });
    const roofHiMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0xb45309,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.22
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.28, metalness: 0.72 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x6d1515, roughness: 0.55, metalness: 0.15 });
    const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.5, metalness: 0.08 });

    // Sân đá & Bệ nền Tầng Trệt
    const courtyard = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.6, 0.22, 48), stoneMat);
    courtyard.position.y = -0.11;
    courtyard.receiveShadow = true;
    towerGroup.add(courtyard);

    const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.30, 8.2), stoneTrimMat);
    plinth1.position.y = 0.15;
    plinth1.receiveShadow = true;
    towerGroup.add(plinth1);

    const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.28, 7.6), stoneMat);
    plinth2.position.y = 0.44;
    plinth2.receiveShadow = true;
    towerGroup.add(plinth2);

    // =========================================================
    // TẦNG TRỆT (DƯỚI TẦNG 1): NHÀ 4 CỬA TIẾP PHẬT TỬ (KHÔNG CÓ CỬA I..XI)
    // =========================================================
    const groundBaseY = 0.58;
    const groundW = 6.8;
    const groundH = 2.05;
    const groundYCenter = groundBaseY + groundH * 0.5;
    const groundGroup = new THREE.Group();
    towerGroup.add(groundGroup);

    const groundWallMat = new THREE.MeshStandardMaterial({ color: 0xfaefd9, roughness: 0.72, metalness: 0.04 });
    const groundBody = new THREE.Mesh(new THREE.BoxGeometry(groundW, groundH, groundW), groundWallMat);
    groundBody.position.y = groundYCenter;
    groundBody.castShadow = true;
    groundBody.receiveShadow = true;
    groundBody.userData = { type: "ground", floor: "0" };
    groundGroup.add(groundBody);
    clickableMeshes.push(groundBody);

    // 4 cột trụ góc lớn + các cột hiên quanh Tầng Trệt
    const halfG = groundW / 2;
    const cornerCoords = [
      [-halfG, -halfG],
      [halfG, -halfG],
      [halfG, halfG],
      [-halfG, halfG]
    ];
    cornerCoords.forEach(([cx, cz]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, groundH + 0.04, 12), pillarMat);
      col.position.set(cx, groundYCenter, cz);
      col.castShadow = true;
      groundGroup.add(col);
    });

    // Đèn lồng đỏ ánh vàng ấm treo 2 bên các cửa tầng trệt
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.35
    });

    // 4 Cửa ra vào ở 4 mặt (0 = Cửa chính đón Phật tử ngoài chùa vào, 1..3 = 3 cửa phụ)
    const mainDoorTex = makeGroundDoorTexture(THREE, { isMain: true });
    const sideDoorTex = makeGroundDoorTexture(THREE, { isMain: false });

    for (let dir = 0; dir < 4; dir++) {
      const ang = dir * (Math.PI / 2);
      const isMain = dir === 0;
      const sideGroup = new THREE.Group();
      sideGroup.rotation.y = ang;
      groundGroup.add(sideGroup);

      const dW = isMain ? 2.45 : 1.92;
      const dH = isMain ? 1.66 : 1.50;
      const dMat = new THREE.MeshStandardMaterial({
        map: isMain ? mainDoorTex : sideDoorTex,
        roughness: 0.45,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: isMain ? 0.22 : 0.1
      });
      const dMesh = new THREE.Mesh(new THREE.PlaneGeometry(dW, dH), dMat);
      dMesh.position.set(0, groundBaseY + dH * 0.5 + 0.02, halfG + 0.035);
      dMesh.userData = { type: "ground", floor: "0" };
      sideGroup.add(dMesh);
      clickableMeshes.push(dMesh);

      // Cột đôi hai bên mỗi cửa ra vào
      [-dW * 0.56, dW * 0.56].forEach((px) => {
        const porchCol = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, groundH, 10), pillarMat);
        porchCol.position.set(px, groundYCenter, halfG + 0.06);
        sideGroup.add(porchCol);

        // Đèn lồng treo cạnh cửa
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(isMain ? 0.15 : 0.11, 10, 10), lanternMat);
        lantern.scale.set(0.85, 1.25, 0.85);
        lantern.position.set(px, groundBaseY + groundH - 0.34, halfG + 0.22);
        sideGroup.add(lantern);
      });

      // Bậc tam cấp đá dẫn vào từng cửa (Cửa chính rộng & dài hơn)
      const stepW = isMain ? 2.85 : 2.1;
      for (let s = 0; s < 3; s++) {
        const sH = 0.18;
        const sD = 0.36;
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(stepW + s * 0.18, sH, sD),
          s % 2 === 0 ? stoneMat : stoneTrimMat
        );
        stepMesh.position.set(0, 0.48 - s * 0.18, halfG + 0.32 + s * 0.32);
        stepMesh.receiveShadow = true;
        sideGroup.add(stepMesh);
      }

      // Hoành phi bảng hiệu "THÁP PHỔ ĐỒNG • CỬA CHÍNH" phía trên cửa chính
      if (isMain) {
        const signTex = makeMainSignboardTexture(THREE, snap.siteTitle || "THÁP PHỔ ĐỒNG");
        const signMesh = new THREE.Mesh(
          new THREE.BoxGeometry(2.65, 0.52, 0.09),
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, metalness: 0.15 })
        );
        signMesh.position.set(0, groundBaseY + groundH - 0.02, halfG + 0.24);
        signMesh.userData = { type: "ground", floor: "0" };
        sideGroup.add(signMesh);
        clickableMeshes.push(signMesh);
      }
    }

    // Mái hiên rộng 4 mặt phủ trên Tầng Trệt (tách biệt rõ với 6 tầng tháp 11 cửa bên trên)
    const groundRoofY = groundBaseY + groundH;
    const groundRoof = new THREE.Mesh(new THREE.ConeGeometry(6.05, 0.78, 4, 1, false), roofMat);
    groundRoof.rotation.y = Math.PI / 4;
    groundRoof.position.y = groundRoofY + 0.36;
    groundRoof.castShadow = true;
    groundRoof.userData = { type: "ground", floor: "0" };
    groundGroup.add(groundRoof);
    clickableMeshes.push(groundRoof);

    // Viền vàng mái hiên 4 góc + 4 đầu đao vàng
    const gTrimGeo = new THREE.BoxGeometry(8.56, 0.09, 0.12);
    [
      [0, groundRoofY + 0.01, 4.24, 0],
      [0, groundRoofY + 0.01, -4.24, 0],
      [4.24, groundRoofY + 0.01, 0, Math.PI / 2],
      [-4.24, groundRoofY + 0.01, 0, Math.PI / 2]
    ].forEach(([tx, ty, tz, ry]) => {
      const bar = new THREE.Mesh(gTrimGeo, goldMat);
      bar.position.set(tx, ty, tz);
      bar.rotation.y = ry;
      groundGroup.add(bar);
    });
    [
      [-4.26, -4.26],
      [4.26, -4.26],
      [4.26, 4.26],
      [-4.26, 4.26]
    ].forEach(([cx, cz]) => {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), goldMat);
      tip.position.set(cx, groundRoofY + 0.08, cz);
      groundGroup.add(tip);
    });

    // Bảng nổi "TẦNG TRỆT" bên cạnh
    const groundBadgeTex = makeFloorBadgeTexture(THREE, 0, {
      customLabel: "TẦNG TRỆT",
      isGround: true
    });
    const groundBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: groundBadgeTex, transparent: true, depthTest: false })
    );
    groundBadge.scale.set(1.62, 0.56, 1);
    groundBadge.position.set(-4.95, groundYCenter + 0.1, 0);
    groundBadge.userData = { type: "ground", floor: "0" };
    groundGroup.add(groundBadge);
    clickableMeshes.push(groundBadge);

    tierMetaMap.set("0", {
      floor: "0",
      isGround: true,
      yCenter: groundYCenter,
      radius: 4.0,
      roofY: groundRoofY + 0.78,
      doors: new Map()
    });

    // Bệ sen chuyển tiếp lên Tầng 1 (từ Tầng 1 trở lên là thân Tháp 11 Cửa I..XI)
    const upperBaseY = groundRoofY + 0.52;
    const upperRing = new THREE.Mesh(new THREE.TorusGeometry(3.52, 0.065, 10, 44), goldMat);
    upperRing.rotation.x = Math.PI / 2;
    upperRing.position.y = upperBaseY;
    towerGroup.add(upperRing);

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.44, 5), lotusMat);
      petal.position.set(Math.sin(ang) * 3.68, upperBaseY - 0.04, Math.cos(ang) * 3.68);
      petal.rotation.z = -Math.sin(ang) * 0.58;
      petal.rotation.x = Math.cos(ang) * 0.58;
      towerGroup.add(petal);
    }

    let curY = upperBaseY;
    const count = Math.max(1, visibleFloors.length);
    let topFloorIsSpecial = false;

    visibleFloors.forEach((floorNum, idx) => {
      const floorStr = String(floorNum);
      const isSpecialFloor = appStore.isSpecialFloor(floorNum);
      topFloorIsSpecial = isSpecialFloor;
      const t = count > 1 ? idx / (count - 1) : 0;
      const radius = 3.35 - t * 1.18; // Tầng 1 rộng 3.35 -> Tầng trên thu nhỏ dần
      const roofRadius = radius + 0.88 - t * 0.12;
      const thisTierH = isSpecialFloor ? tierH * 0.88 : tierH;
      const thisRoofH = isSpecialFloor ? roofH * 0.92 : roofH;
      const hiCount = highlightFloors.get(floorStr) || 0;
      const isLockedPublic = appStore.isFloorLockedForPublic(floorNum) && !isAdmin;

      const yCenter = curY + thisTierH * 0.5;
      const tierGroup = new THREE.Group();
      towerGroup.add(tierGroup);

      const doorsMap = new Map();
      const roofBaseY = curY + thisTierH;
      // Cắm chân tường & trụ các tầng trên sâu 0.24 vào mặt mái tầng dưới để KHÔNG BAO GIỜ bị khe hở khi nhìn từ dưới lên
      const sinkIntoLowerRoof = idx > 0 ? 0.24 : 0;
      const wallH = thisTierH + sinkIntoLowerRoof;
      const wallCenterY = yCenter - sinkIntoLowerRoof * 0.5;
      let badgeOffsetR = roofRadius;
      let metaRadius = radius;

      if (isSpecialFloor) {
        // Tầng 6: nền & tường tròn đồng bộ hoàn toàn với Tầng 1–5, cắm khít vào mái Tầng 5 (không khe hở), bố trí đúng 4 Cửa (4 Dãi)
        const f6Radius = radius * 0.96; // ~2.08 < Tầng 5 là 2.41
        const f6RoofRadius = f6Radius + 0.72; // ~2.80 < mái Tầng 5 là 3.19
        const f6Segs = 24;
        const f6RoofSegs = 12; // 12 góc mái chia đều cho 4 hướng cửa, đồng điệu dáng mái 11 góc tầng dưới
        metaRadius = f6Radius;
        badgeOffsetR = f6RoofRadius;

        // Thân tường tròn thu nhẹ lên trên, cắm khít xuống mặt mái Tầng 5
        const bodyMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(f6Radius * 0.98, f6Radius, wallH, f6Segs),
          hiCount > 0 ? wallHiMat : isLockedPublic ? wallLockMat : wallMat
        );
        bodyMesh.position.y = wallCenterY;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        bodyMesh.userData = { type: "tier", floor: floorStr };
        tierGroup.add(bodyMesh);
        clickableMeshes.push(bodyMesh);

        // 8 cột trụ đỏ chia đều quanh tường tròn, cắm khít xuống mái Tầng 5
        for (let p = 0; p < 8; p++) {
          const pAng = ((p + 0.5) / 8) * Math.PI * 2;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, wallH, 8), pillarMat);
          pillar.position.set(
            Math.sin(pAng) * (f6Radius + 0.01),
            wallCenterY,
            Math.cos(pAng) * (f6Radius + 0.01)
          );
          tierGroup.add(pillar);
        }

        // 4 Cửa I, II, III, IV ứng với 4 Dãi A, B, C, D chia đều 4 hướng quanh tường tròn
        for (let i = 0; i < FLOOR6_ZONES.length; i++) {
          const faceAngle = i * (Math.PI / 2);
          const zone = FLOOR6_ZONES[i];
          const daiLetter = FLOOR6_DAI_BY_ZONE[zone] || "";
          const isZoneHi =
            highlightZones.has(`${floorStr}|${zone}`) ||
            (focusedLocation && String(focusedLocation.floor) === floorStr && focusedLocation.zone === zone);

          const doorW = clamp(f6Radius * 0.42, 0.70, 0.92);
          const doorH = thisTierH * 0.72;

          // Khung cửa gỗ sơn son ôm sát vào tường tròn để không hở mép hai bên
          const frameMesh = new THREE.Mesh(
            new THREE.BoxGeometry(doorW + 0.03, doorH + 0.03, 0.10),
            doorBackingMat
          );
          frameMesh.position.set(
            Math.sin(faceAngle) * (f6Radius - 0.018),
            yCenter - 0.03,
            Math.cos(faceAngle) * (f6Radius - 0.018)
          );
          frameMesh.rotation.y = faceAngle;
          tierGroup.add(frameMesh);

          const doorTex = makeDoorPlaqueTexture(THREE, zone, {
            highlight: isZoneHi,
            locked: isLockedPublic,
            subLabel: daiLetter ? `DÃI ${daiLetter}` : ""
          });
          const doorMat = new THREE.MeshStandardMaterial({
            map: doorTex,
            roughness: 0.42,
            metalness: 0.12,
            emissive: isZoneHi ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
            emissiveIntensity: isZoneHi ? 0.45 : 0
          });
          const doorMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
          const distOut = f6Radius + 0.035;
          doorMesh.position.set(Math.sin(faceAngle) * distOut, yCenter - 0.03, Math.cos(faceAngle) * distOut);
          doorMesh.rotation.y = faceAngle;
          doorMesh.userData = { type: "door", floor: floorStr, zone };
          tierGroup.add(doorMesh);
          clickableMeshes.push(doorMesh);

          doorsMap.set(zone, {
            angle: faceAngle,
            worldPos: new THREE.Vector3(
              Math.sin(faceAngle) * (f6Radius + 0.44),
              yCenter,
              Math.cos(faceAngle) * (f6Radius + 0.44)
            ),
            mesh: doorMesh
          });
        }

        // Mái đao tròn đa giác đỏ son viền vàng đồng bộ hoàn toàn với Tầng 1–5 (nhỏ gọn hơn Tầng 5)
        const roofMesh = new THREE.Mesh(
          new THREE.ConeGeometry(f6RoofRadius, thisRoofH, f6RoofSegs, 1, false),
          hiCount > 0 ? roofHiMat : roofMat
        );
        roofMesh.position.y = roofBaseY + thisRoofH * 0.45;
        roofMesh.castShadow = true;
        roofMesh.userData = { type: "tier", floor: floorStr };
        tierGroup.add(roofMesh);
        clickableMeshes.push(roofMesh);

        const trimRing = new THREE.Mesh(new THREE.TorusGeometry(f6RoofRadius * 0.99, 0.05, 8, f6RoofSegs), goldMat);
        trimRing.rotation.x = Math.PI / 2;
        trimRing.rotation.z = Math.PI / f6RoofSegs;
        trimRing.position.y = roofBaseY + 0.04;
        tierGroup.add(trimRing);

        for (let i = 0; i < f6RoofSegs; i++) {
          const a = (i / f6RoofSegs) * Math.PI * 2;
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), goldMat);
          tip.position.set(Math.sin(a) * f6RoofRadius, roofBaseY + 0.07, Math.cos(a) * f6RoofRadius);
          tierGroup.add(tip);
        }
      } else {
        // Thân tầng 11 cạnh (khớp 11 Cửa I..XI cho Tầng 1–5), chân tường cắm khít xuống mái tầng dưới
        const bodyGeo = new THREE.CylinderGeometry(radius * 0.98, radius, wallH, sides);
        const bodyMesh = new THREE.Mesh(
          bodyGeo,
          hiCount > 0 ? wallHiMat : isLockedPublic ? wallLockMat : wallMat
        );
        bodyMesh.position.y = wallCenterY;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        bodyMesh.userData = { type: "tier", floor: floorStr };
        tierGroup.add(bodyMesh);
        clickableMeshes.push(bodyMesh);

        // 11 Cột trụ đỏ ở các góc và 11 Cửa I..XI nằm chính giữa 11 mặt
        const apothem = radius * Math.cos(Math.PI / sides);

        for (let i = 0; i < sides; i++) {
          const cornerAngle = (i / sides) * Math.PI * 2;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, wallH, 8), pillarMat);
          pillar.position.set(
            Math.sin(cornerAngle) * (radius + 0.01),
            wallCenterY,
            Math.cos(cornerAngle) * (radius + 0.01)
          );
          tierGroup.add(pillar);

          const faceAngle = ((i + 0.5) / sides) * Math.PI * 2;
          const zone = ALL_ZONES[i] || String(i + 1);
          const isZoneHi =
            highlightZones.has(`${floorStr}|${zone}`) ||
            (focusedLocation && String(focusedLocation.floor) === floorStr && focusedLocation.zone === zone);

          const doorW = clamp((2 * radius * Math.sin(Math.PI / sides)) * 0.64, 0.52, 1.05);
          const doorH = tierH * 0.72;
          const doorTex = makeDoorPlaqueTexture(THREE, zone, {
            highlight: isZoneHi,
            locked: isLockedPublic
          });
          const doorMat = new THREE.MeshStandardMaterial({
            map: doorTex,
            roughness: 0.42,
            metalness: 0.12,
            emissive: isZoneHi ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
            emissiveIntensity: isZoneHi ? 0.45 : 0
          });
          const doorMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
          const distOut = apothem + 0.03;
          const dx = Math.sin(faceAngle) * distOut;
          const dz = Math.cos(faceAngle) * distOut;
          doorMesh.position.set(dx, yCenter - 0.04, dz);
          doorMesh.rotation.y = faceAngle;
          doorMesh.userData = { type: "door", floor: floorStr, zone };
          tierGroup.add(doorMesh);
          clickableMeshes.push(doorMesh);

          doorsMap.set(zone, {
            angle: faceAngle,
            worldPos: new THREE.Vector3(Math.sin(faceAngle) * (apothem + 0.45), yCenter, Math.cos(faceAngle) * (apothem + 0.45)),
            mesh: doorMesh
          });
        }

        // Mái đao cong đỏ son viền vàng
        const roofMesh = new THREE.Mesh(
          new THREE.ConeGeometry(roofRadius, roofH, sides, 1, false),
          hiCount > 0 ? roofHiMat : roofMat
        );
        roofMesh.position.y = roofBaseY + roofH * 0.45;
        roofMesh.castShadow = true;
        roofMesh.userData = { type: "tier", floor: floorStr };
        tierGroup.add(roofMesh);
        clickableMeshes.push(roofMesh);

        // Viền vàng mái ngói
        const trimRing = new THREE.Mesh(new THREE.TorusGeometry(roofRadius * 0.99, 0.052, 8, sides), goldMat);
        trimRing.rotation.x = Math.PI / 2;
        trimRing.rotation.z = Math.PI / sides;
        trimRing.position.y = roofBaseY + 0.04;
        tierGroup.add(trimRing);

        // Đao góc mái uốn nhẹ ánh vàng
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), goldMat);
          tip.position.set(Math.sin(a) * roofRadius, roofBaseY + 0.07, Math.cos(a) * roofRadius);
          tierGroup.add(tip);
        }
      }

      // Bảng tên tầng nổi bên cạnh (nhấn được trực tiếp!)
      const badgeTex = makeFloorBadgeTexture(THREE, floorNum, { hiCount, locked: isLockedPublic });
      const badgeSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false })
      );
      badgeSprite.scale.set(1.55, 0.56, 1);
      badgeSprite.position.set(-(badgeOffsetR + 0.72), yCenter + 0.12, 0);
      badgeSprite.userData = { type: "tier", floor: floorStr };
      tierGroup.add(badgeSprite);
      clickableMeshes.push(badgeSprite);

      tierMetaMap.set(floorStr, {
        floor: floorStr,
        yCenter,
        radius: metaRadius,
        roofY: roofBaseY + thisRoofH,
        doors: doorsMap
      });

      curY += thisTierH + thisRoofH * 0.62;
    });

    // Đỉnh tháp búp sen vàng (Spire) — chóp tròn đa giác ăn khớp mượt với mái Tầng 6
    const topCap = new THREE.Mesh(
      new THREE.ConeGeometry(1.42, 0.88, topFloorIsSpecial ? 12 : sides),
      roofMat
    );
    topCap.position.y = curY + 0.34;
    towerGroup.add(topCap);

    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.3, 16), goldMat);
    spireBase.position.y = curY + 0.85;
    towerGroup.add(spireBase);

    const spireOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 18), goldMat);
    spireOrb.position.y = curY + 1.25;
    towerGroup.add(spireOrb);

    const spireTip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 12), goldMat);
    spireTip.position.y = curY + 1.98;
    towerGroup.add(spireTip);

    // Cập nhật tầm nhìn mặc định theo tổng chiều cao tháp (gồm cả Tầng Trệt + các tầng trên)
    const totalH = curY + 2.5;
    if (!focusedLocation) {
      orbit.goalTargetY = totalH * 0.45;
      orbit.goalDist = clamp(totalH * 1.48, 16.5, 28);
    }

    updateBeaconPosition();
  }

  function buildBeacon() {
    beaconGroup = new THREE.Group();
    beaconGroup.visible = false;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 28), ringMat);
    ring.name = "beaconRing";
    beaconGroup.add(ring);

    const glowMat = new THREE.SpriteMaterial({
      map: makeBeaconSpriteTexture(THREE),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(2.4, 2.4, 1);
    glow.name = "beaconGlow";
    beaconGroup.add(glow);

    const arrowGeo = new THREE.ConeGeometry(0.24, 0.62, 12);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.6
    });
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.rotation.x = Math.PI;
    arrow.position.y = 0.85;
    arrow.name = "beaconArrow";
    beaconGroup.add(arrow);

    scene.add(beaconGroup);
  }

  function updateBeaconPosition() {
    if (!beaconGroup) return;
    if (!focusedLocation || focusedLocation.isGround || String(focusedLocation.floor) === "0") {
      beaconGroup.visible = false;
      return;
    }

    const tier = tierMetaMap.get(String(focusedLocation.floor));
    if (!tier) {
      beaconGroup.visible = false;
      return;
    }

    const door = focusedLocation.zone ? tier.doors.get(focusedLocation.zone) : null;
    if (door) {
      beaconGroup.position.copy(door.worldPos);
      beaconGroup.rotation.y = door.angle;
    } else {
      beaconGroup.position.set(0, tier.yCenter, tier.radius + 0.55);
      beaconGroup.rotation.y = 0;
    }
    beaconGroup.visible = true;
  }

  function buildAmbientParticles() {
    const count = 48;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.6 + Math.random() * 5.2;
      positions[i * 3] = Math.sin(ang) * rad;
      positions[i * 3 + 1] = 0.5 + Math.random() * 12;
      positions[i * 3 + 2] = Math.cos(ang) * rad;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.16,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    particles = new THREE.Points(geo, mat);
    scene.add(particles);
  }

  function raycastAt(clientX, clientY) {
    if (!ready || !renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickableMeshes, false);
    if (!hits.length) return null;
    return hits[0].object.userData || null;
  }

  function handleCanvasClick(clientX, clientY) {
    const info = raycastAt(clientX, clientY);
    if (!info || !info.floor) return;

    if (info.type === "ground" || String(info.floor) === "0") {
      focusLocation({ floor: "0", isGround: true });
      return;
    }

    if (!appStore.canEnterFloor(info.floor)) {
      focusLocation({
        floor: info.floor,
        zone: info.zone || null,
        isLocked: true
      });
      return;
    }

    // Nhấn lần 2 vào đúng Cửa đang chọn -> mở thẳng tủ chi tiết Cửa đó (giữ nguyên ô đang tìm nếu có)
    if (
      info.type === "door" &&
      info.zone &&
      focusedLocation &&
      String(focusedLocation.floor) === String(info.floor) &&
      focusedLocation.zone === info.zone
    ) {
      if (onSelectDoor) {
        onSelectDoor({ floor: info.floor, zone: info.zone, stt: focusedLocation.stt || "" });
      }
      return;
    }

    // Nhấn lần 2 vào đúng Tầng đang chọn (khi chưa chọn cửa) -> mở thẳng sơ đồ tầng
    if (
      info.type === "tier" &&
      focusedLocation &&
      String(focusedLocation.floor) === String(info.floor) &&
      !focusedLocation.zone
    ) {
      if (onOpenFloorDetail) {
        onOpenFloorDetail(info.floor);
      }
      return;
    }

    if (info.type === "door" && info.zone) {
      focusLocation({
        floor: info.floor,
        zone: info.zone
      });
    } else {
      focusLocation({
        floor: info.floor,
        zone: null
      });
    }
  }

  function bindPointerControls(canvas) {
    canvas.addEventListener("pointerdown", (e) => {
      orbit.dragging = true;
      orbit.moved = false;
      orbit.autoRotate = false;
      orbit.downX = e.clientX;
      orbit.downY = e.clientY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!orbit.dragging) {
        const hoverInfo = raycastAt(e.clientX, e.clientY);
        canvas.style.cursor = hoverInfo && hoverInfo.floor ? "pointer" : "grab";
        return;
      }
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      if (Math.hypot(e.clientX - orbit.downX, e.clientY - orbit.downY) > 9) {
        orbit.moved = true;
      }
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;

      orbit.goalYaw -= dx * 0.0085;
      orbit.goalPitch = clamp(orbit.goalPitch + dy * 0.0065, -0.18, 0.85);
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!orbit.dragging) return;
      orbit.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
      if (!orbit.moved) {
        handleCanvasClick(e.clientX, e.clientY);
      }
    });

    canvas.addEventListener("pointercancel", () => {
      orbit.dragging = false;
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        orbit.autoRotate = false;
        orbit.goalDist = clamp(orbit.goalDist + e.deltaY * 0.012, 6.2, 26);
      },
      { passive: false }
    );

    // Pinch-to-zoom 2 ngón trên điện thoại
    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          orbit.dragging = false;
          orbit.autoRotate = false;
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          orbit.pinchDist = Math.hypot(dx, dy);
        }
      },
      { passive: true }
    );

    canvas.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 2 && orbit.pinchDist > 0) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          const delta = orbit.pinchDist - dist;
          orbit.pinchDist = dist;
          orbit.goalDist = clamp(orbit.goalDist + delta * 0.045, 6.2, 26);
        }
      },
      { passive: true }
    );

    canvas.addEventListener("touchend", () => {
      orbit.pinchDist = 0;
    });
  }

  function resize() {
    if (!renderer || !camera || !mountEl) return;
    const w = Math.max(260, mountEl.clientWidth || 400);
    const h = Math.max(360, mountEl.clientHeight || 480);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Khi khung tìm kiếm đặt nổi ở góc trái trên (>= 700px), dịch khung hình Tháp 3D nhẹ sang phải cho cân đối
    if (window.innerWidth >= 700) {
      const shiftX = -Math.round(Math.min(145, w * 0.13));
      camera.setViewOffset(w, h, shiftX, 0, w, h);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!active || document.hidden || !renderer || !scene || !camera) return;

    const t = nowMs * 0.001;

    if (orbit.autoRotate && !orbit.dragging) {
      orbit.goalYaw += 0.0028;
    }

    // Mượt hóa chuyển động camera (fly-to)
    orbit.yaw += shortestAngleDiff(orbit.yaw, orbit.goalYaw) * 0.1;
    orbit.pitch += (orbit.goalPitch - orbit.pitch) * 0.1;
    orbit.dist += (orbit.goalDist - orbit.dist) * 0.1;
    orbit.targetY += (orbit.goalTargetY - orbit.targetY) * 0.1;

    const cosP = Math.cos(orbit.pitch);
    camera.position.set(
      Math.sin(orbit.yaw) * cosP * orbit.dist,
      orbit.targetY + Math.sin(orbit.pitch) * orbit.dist,
      Math.cos(orbit.yaw) * cosP * orbit.dist
    );
    camera.lookAt(0, orbit.targetY, 0);

    // Hiệu ứng tỏa sáng vị trí định vị
    if (beaconGroup && beaconGroup.visible) {
      const pulse = 1 + Math.sin(t * 4.5) * 0.16;
      const ring = beaconGroup.getObjectByName("beaconRing");
      const arrow = beaconGroup.getObjectByName("beaconArrow");
      if (ring) ring.scale.set(pulse, pulse, 1);
      if (arrow) arrow.position.y = 0.88 + Math.sin(t * 5) * 0.14;
    }

    // Hạt ánh sáng trầm hương bay nhẹ
    if (particles) {
      particles.rotation.y = t * 0.06;
    }

    renderer.render(scene, camera);
  }

  async function ensureInitialized() {
    if (ready || initStarted || disposed) return;
    initStarted = true;

    if (!supportsWebGL()) {
      mountEl.innerHTML = `<div class="stage-error">Trình duyệt không hỗ trợ WebGL 3D. Vui lòng chuyển sang chế độ <strong>Sơ đồ 2D</strong> ở thanh trên.</div>`;
      return;
    }

    mountEl.innerHTML = `<div class="stage-loading">🏯 Đang dựng mô hình Tháp Phổ Đồng 3D...</div>`;

    try {
      THREE = await loadThree();
      if (disposed) return;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xfaf4e8);
      scene.fog = new THREE.Fog(0xfaf4e8, 22, 46);

      const w = Math.max(260, mountEl.clientWidth || 400);
      const h = Math.max(360, mountEl.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);

      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      mountEl.innerHTML = "";
      renderer.domElement.className = "t3d-canvas";
      mountEl.appendChild(renderer.domElement);

      // Ánh sáng chùa ấm áp
      const hemi = new THREE.HemisphereLight(0xfffbeb, 0x8d6e63, 0.95);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff4d6, 1.35);
      sun.position.set(10, 18, 12);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      scene.add(sun);

      const fill = new THREE.DirectionalLight(0xfde68a, 0.45);
      fill.position.set(-9, 7, -8);
      scene.add(fill);

      towerGroup = new THREE.Group();
      scene.add(towerGroup);

      buildBeacon();
      buildAmbientParticles();
      buildPagodaScene();
      renderFloorRail();
      bindPointerControls(renderer.domElement);

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => resize());
        ro.observe(mountEl);
      }
      window.addEventListener("resize", resize);

      ready = true;
      if (pendingFocus) {
        const pf = pendingFocus;
        pendingFocus = null;
        focusLocation(pf);
      }
      rafId = requestAnimationFrame(animate);
    } catch (err) {
      initStarted = false;
      mountEl.innerHTML = `<div class="stage-error">Không tải được mô hình 3D (cần kết nối mạng lần đầu). Bạn có thể bấm <strong>Sơ đồ 2D</strong> ở trên để xem ngay.</div>`;
    }
  }

  function setActive(isActive) {
    active = Boolean(isActive);
    if (active) {
      ensureInitialized().then(() => resize());
    }
  }

  function resetView() {
    focusedLocation = null;
    hudShowZones = false;
    hudShowMore = false;
    hudSuppressed = false;
    orbit.autoRotate = true;
    const totalFloors = getTotalFloors();
    orbit.goalPitch = 0.22;
    orbit.goalTargetY = Math.max(4.6, totalFloors * 0.88 + 1.4);
    orbit.goalDist = clamp(totalFloors * 2.8 + 5.2, 16.5, 28);
    renderHud();
    if (ready) buildPagodaScene();
  }

  function hideHud() {
    hudSuppressed = true;
    renderHud();
  }

  function focusLocation(loc, { showHud = true } = {}) {
    if (!loc || !loc.floor) return;
    if (showHud && onInteract) onInteract();
    hudShowZones = false;
    hudShowMore = false;
    hudSuppressed = !showHud;
    const isGround = Boolean(loc.isGround) || String(loc.floor) === "0";
    focusedLocation = {
      floor: String(loc.floor),
      isGround,
      zone: !isGround && loc.zone ? String(loc.zone).toUpperCase() : null,
      stt: isGround ? "" : (loc.stt || ""),
      hoTen: isGround ? "" : (loc.hoTen || ""),
      phapDanh: isGround ? "" : (loc.phapDanh || ""),
      sheetName: isGround ? "Tầng Trệt" : (loc.sheetName || `Tầng ${loc.floor}`),
      isLocked: isGround ? false : Boolean(loc.isLocked),
      record: isGround ? null : (loc.record || null)
    };
    renderHud();

    if (!ready) {
      pendingFocus = focusedLocation;
      ensureInitialized();
      return;
    }

    buildPagodaScene();
    const tier = tierMetaMap.get(focusedLocation.floor);
    if (!tier) return;

    orbit.autoRotate = false;
    if (isGround) {
      orbit.goalYaw = 0.18;
      orbit.goalPitch = 0.12;
      orbit.goalDist = 11.4;
      orbit.goalTargetY = tier.yCenter;
      if (beaconGroup) beaconGroup.visible = false;
      return;
    }
    const door = focusedLocation.zone ? tier.doors.get(focusedLocation.zone) : null;
    if (door) {
      orbit.goalYaw = door.angle;
      orbit.goalPitch = 0.14;
      orbit.goalDist = 8.4;
      orbit.goalTargetY = tier.yCenter;
    } else {
      orbit.goalPitch = 0.18;
      orbit.goalDist = 11.2;
      orbit.goalTargetY = tier.yCenter;
    }
    updateBeaconPosition();
  }

  function setSearchHighlights(records = [], { clearFocus = true } = {}) {
    highlightFloors.clear();
    highlightZones.clear();
    records.forEach((rec) => {
      const loc = parseLocation(rec.khuVuc, rec.stt);
      if (!loc.tang) return;
      highlightFloors.set(loc.tang, (highlightFloors.get(loc.tang) || 0) + 1);
      if (loc.cua) {
        highlightZones.add(`${loc.tang}|${loc.cua}`);
      }
    });
    if (clearFocus) {
      focusedLocation = null;
      hudShowZones = false;
      hudShowMore = false;
      hudSuppressed = false;
      if (beaconGroup) beaconGroup.visible = false;
      renderHud();
    }
    if (ready) buildPagodaScene();
  }

  appStore.subscribe(() => {
    if (ready) buildPagodaScene();
    renderHud();
  });

  return {
    setActive,
    focusLocation,
    resetView,
    hideHud,
    setSearchHighlights,
    resize
  };
}
