import * as ConfigModule from "./config.js?v=4.14";
import { parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function makeDoorPlaqueTexture(THREE, label, { highlight = false, locked = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext("2d");

  // Khung cửa vòm gỗ sơn son thếp vàng
  ctx.fillStyle = highlight ? "#7c2d12" : locked ? "#374151" : "#4a1212";
  ctx.fillRect(0, 0, 128, 160);

  // Viền vàng
  ctx.strokeStyle = highlight ? "#fde047" : locked ? "#9ca3af" : "#d99b26";
  ctx.lineWidth = highlight ? 9 : 6;
  ctx.strokeRect(7, 7, 114, 146);

  // Ô vòm cửa bên trong
  ctx.fillStyle = highlight ? "#fef08a" : locked ? "#4b5563" : "#6d1818";
  ctx.beginPath();
  ctx.moveTo(22, 142);
  ctx.lineTo(22, 66);
  ctx.arc(64, 66, 42, Math.PI, 0, false);
  ctx.lineTo(106, 142);
  ctx.closePath();
  ctx.fill();

  // Chữ số La Mã Cửa I..XI
  ctx.fillStyle = highlight ? "#7c1414" : "#fef3c7";
  ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 64, 92);

  if (locked) {
    ctx.font = "26px sans-serif";
    ctx.fillText("🔒", 64, 130);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorBadgeTexture(THREE, floorNum, { hiCount = 0, locked = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 92;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, 256, 92);
  const bg = hiCount > 0 ? "#ea580c" : locked ? "#92400e" : "#7c1818";
  const border = hiCount > 0 ? "#fef08a" : "#f5c542";

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(8, 10, 240, 72, 36);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fffdf5";
  ctx.font = "bold 32px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = hiCount > 0
    ? `TẦNG ${floorNum} ★${hiCount}`
    : locked
      ? `TẦNG ${floorNum} 🔒`
      : `TẦNG ${floorNum}`;
  ctx.fillText(text, 128, 47);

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
  let hudSuppressed = false;

  // Tham số camera quỹ đạo (orbit + smooth fly-to)
  const orbit = {
    yaw: 0.45,
    pitch: 0.24,
    dist: 17.5,
    targetY: 4.5,
    goalYaw: 0.45,
    goalPitch: 0.24,
    goalDist: 17.5,
    goalTargetY: 4.5,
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

    const { floor, zone, stt, hoTen, phapDanh, sheetName, isLocked, record } = focusedLocation;
    const locObj = parseLocation(sheetName || `Tầng ${floor}`, stt || "");
    const posParts = [`Tầng ${floor}`];
    if (zone) posParts.push(`Cửa ${zone}`);
    if (locObj.isParsed && locObj.ke) posParts.push(`Kệ ${locObj.ke}`);
    if (locObj.isParsed && locObj.so) posParts.push(`Ô ${locObj.so}`);
    else if (stt) posParts.push(stt);

    const nameLine = hoTen
      ? `<div class="t3d-hud-name">${escapeHtml(hoTen)}${phapDanh ? ` <span class="t3d-hud-pd">(${escapeHtml(phapDanh)})</span>` : ""}</div>`
      : "";

    const snap = appStore.getSnapshot();
    const lockMsg = String(snap.lockedNoticeMsg || "").trim() || "Tăng Chúng Chùa mới được xem.";

    // Chỉ hiện dải 11 Cửa khi người dùng chọn trực tiếp 1 tầng (chưa có hồ sơ) hoặc tự bấm "Đổi Cửa"
    const showZoneStrip = !isLocked && (hudShowZones || (!hoTen && !zone));
    const zonePillsHtml = isLocked
      ? `<div class="t3d-hud-lock-msg">🔒 ${escapeHtml(lockMsg)}</div>`
      : showZoneStrip
        ? `<div class="t3d-zone-strip" aria-label="Chọn Cửa Tầng ${escapeHtml(floor)}">
            ${ALL_ZONES.map((z) => {
              const activeCls = zone === z ? " active" : "";
              const hiCls = highlightZones.has(`${floor}|${z}`) ? " is-hi" : "";
              return `<button type="button" class="t3d-zone-pill${activeCls}${hiCls}" data-t3d-pick-zone="${z}" title="Xoay tới Cửa ${z}">${z}</button>`;
            }).join("")}
          </div>`
        : "";

    const openDetailLabel = zone
      ? `📂 Mở tủ Cửa ${escapeHtml(zone)}`
      : `📂 Mở sơ đồ Tầng ${escapeHtml(floor)}`;

    const actionBtns = isLocked
      ? `<button type="button" class="t3d-hud-btn secondary" data-t3d-reset="true">🔄 Toàn cảnh</button>`
      : `
        ${record ? `<button type="button" class="t3d-hud-btn primary" data-t3d-open-card="true">📋 Chi tiết</button>` : ""}
        <button type="button" class="t3d-hud-btn ${record ? "secondary" : "primary"}" data-t3d-open-door="true">${openDetailLabel}</button>
        ${!showZoneStrip ? `<button type="button" class="t3d-hud-btn ghost" data-t3d-toggle-zones="true">🚪 Đổi Cửa</button>` : ""}
        <button type="button" class="t3d-hud-btn ghost" data-t3d-reset="true">🔄 Toàn cảnh</button>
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
      if (e.target.closest("[data-t3d-open-door]") && focusedLocation) {
        if (focusedLocation.zone && onSelectDoor) {
          onSelectDoor({
            floor: focusedLocation.floor,
            zone: focusedLocation.zone,
            stt: focusedLocation.stt
          });
        } else if (onOpenFloorDetail) {
          onOpenFloorDetail(focusedLocation.floor);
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
    const wallLockMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc4, roughness: 0.85 });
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

    // Sân đá & Bệ Tháp
    const courtyard = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.22, 44), stoneMat);
    courtyard.position.y = -0.11;
    courtyard.receiveShadow = true;
    towerGroup.add(courtyard);

    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.75, 0.36, sides), stoneTrimMat);
    step1.position.y = 0.18;
    step1.receiveShadow = true;
    towerGroup.add(step1);

    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.2, 0.36, sides), stoneMat);
    step2.position.y = 0.54;
    step2.receiveShadow = true;
    towerGroup.add(step2);

    // Viền vàng quanh bệ
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(4.06, 0.06, 10, 44), goldMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.72;
    towerGroup.add(baseRing);

    // Các cánh sen trang trí quanh chân tháp
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 5), lotusMat);
      petal.position.set(Math.sin(ang) * 4.22, 0.48, Math.cos(ang) * 4.22);
      petal.rotation.z = -Math.sin(ang) * 0.55;
      petal.rotation.x = Math.cos(ang) * 0.55;
      towerGroup.add(petal);
    }

    let curY = baseY;
    const count = Math.max(1, visibleFloors.length);

    visibleFloors.forEach((floorNum, idx) => {
      const floorStr = String(floorNum);
      const t = count > 1 ? idx / (count - 1) : 0;
      const radius = 3.35 - t * 1.18; // Tầng 1 rộng 3.35 -> Tầng trên gọn 2.17
      const roofRadius = radius + 0.88 - t * 0.12;
      const hiCount = highlightFloors.get(floorStr) || 0;
      const isLockedPublic = appStore.isFloorLockedForPublic(floorNum) && !isAdmin;

      const yCenter = curY + tierH * 0.5;
      const tierGroup = new THREE.Group();
      towerGroup.add(tierGroup);

      // Thân tầng 11 cạnh (khớp 11 Cửa I..XI)
      const bodyGeo = new THREE.CylinderGeometry(radius * 0.98, radius, tierH, sides);
      const bodyMesh = new THREE.Mesh(
        bodyGeo,
        hiCount > 0 ? wallHiMat : isLockedPublic ? wallLockMat : wallMat
      );
      bodyMesh.position.y = yCenter;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData = { type: "tier", floor: floorStr };
      tierGroup.add(bodyMesh);
      clickableMeshes.push(bodyMesh);

      // 11 Cột trụ đỏ ở các góc và 11 Cửa I..XI nằm chính giữa 11 mặt
      const doorsMap = new Map();
      const apothem = radius * Math.cos(Math.PI / sides);

      for (let i = 0; i < sides; i++) {
        // Góc của đỉnh trụ
        const cornerAngle = (i / sides) * Math.PI * 2;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, tierH, 8), pillarMat);
        pillar.position.set(
          Math.sin(cornerAngle) * (radius + 0.01),
          yCenter,
          Math.cos(cornerAngle) * (radius + 0.01)
        );
        tierGroup.add(pillar);

        // Mặt cửa nằm giữa 2 góc trụ (tâm mặt phẳng)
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
      const roofBaseY = curY + tierH;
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

      // Bảng tên tầng nổi bên cạnh (nhấn được trực tiếp!)
      const badgeTex = makeFloorBadgeTexture(THREE, floorNum, { hiCount, locked: isLockedPublic });
      const badgeSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false })
      );
      badgeSprite.scale.set(1.55, 0.56, 1);
      badgeSprite.position.set(-(roofRadius + 0.72), yCenter + 0.12, 0);
      badgeSprite.userData = { type: "tier", floor: floorStr };
      tierGroup.add(badgeSprite);
      clickableMeshes.push(badgeSprite);

      tierMetaMap.set(floorStr, {
        floor: floorStr,
        yCenter,
        radius,
        roofY: roofBaseY + roofH,
        doors: doorsMap
      });

      curY += tierH + roofH * 0.62;
    });

    // Đỉnh tháp búp sen vàng (Spire)
    const topCap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.9, sides), roofMat);
    topCap.position.y = curY + 0.35;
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

    // Cập nhật tầm nhìn mặc định theo tổng chiều cao tháp
    const totalH = curY + 2.5;
    if (!focusedLocation) {
      orbit.goalTargetY = totalH * 0.44;
      orbit.goalDist = clamp(totalH * 1.48, 13.5, 24);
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
    if (!focusedLocation) {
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

    if (!appStore.canEnterFloor(info.floor)) {
      focusLocation({
        floor: info.floor,
        zone: info.zone || null,
        isLocked: true
      });
      return;
    }

    // Nhấn lần 2 vào đúng Cửa đang chọn -> mở thẳng tủ chi tiết Cửa đó
    if (
      info.type === "door" &&
      info.zone &&
      focusedLocation &&
      String(focusedLocation.floor) === String(info.floor) &&
      focusedLocation.zone === info.zone
    ) {
      if (onSelectDoor) {
        onSelectDoor({ floor: info.floor, zone: info.zone, stt: "" });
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
    hudSuppressed = false;
    orbit.autoRotate = true;
    const totalFloors = getTotalFloors();
    orbit.goalPitch = 0.24;
    orbit.goalTargetY = Math.max(3.5, totalFloors * 0.85);
    orbit.goalDist = clamp(totalFloors * 2.75 + 2.5, 14, 24);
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
    hudSuppressed = !showHud;
    focusedLocation = {
      floor: String(loc.floor),
      zone: loc.zone ? String(loc.zone).toUpperCase() : null,
      stt: loc.stt || "",
      hoTen: loc.hoTen || "",
      phapDanh: loc.phapDanh || "",
      sheetName: loc.sheetName || `Tầng ${loc.floor}`,
      isLocked: Boolean(loc.isLocked),
      record: loc.record || null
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

  function setSearchHighlights(records = []) {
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
