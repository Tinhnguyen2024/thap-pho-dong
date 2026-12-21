import * as ConfigModule from "./config.js?v=4.14";
import { clearAllCaches, fetchFloorMap } from "./api.js?v=4.14";
import { normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];

// Tọa độ phần trăm khớp 100% với ZONE_COORDS bản 2D (khung 640x445)
const ZONE_RECTS = {
  I:    { l: 2.4,  t: 2.7,  w: 25.5, h: 14.8 },
  II:   { l: 28.5, t: 2.7,  w: 25.5, h: 14.8 },
  III:  { l: 54.6, t: 2.7,  w: 25.5, h: 14.8 },
  IV:   { l: 80.8, t: 2.7,  w: 16.8, h: 27.4 },
  V:    { l: 80.8, t: 31.0, w: 16.8, h: 27.4 },
  VI:   { l: 80.8, t: 59.3, w: 16.8, h: 29.5 },
  VII:  { l: 54.6, t: 74.0, w: 25.5, h: 14.8 },
  VIII: { l: 28.5, t: 74.0, w: 25.5, h: 14.8 },
  IX:   { l: 2.4,  t: 74.0, w: 25.5, h: 14.8 },
  X:    { l: 2.4,  t: 57.4, w: 18.2, h: 15.6 },
  XI:   { l: 2.4,  t: 40.4, w: 21.8, h: 16.0 }
};

const BOARD_W = 12.8;
const BOARD_D = 8.9;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function pctRectToWorld({ l, t, w, h }) {
  const worldW = (w / 100) * BOARD_W;
  const worldD = (h / 100) * BOARD_D;
  const cx = ((l + w / 2) / 100 - 0.5) * BOARD_W;
  const cz = ((t + h / 2) / 100 - 0.5) * BOARD_D;
  return { cx, cz, worldW, worldD };
}

function makeCabinetTopTexture(THREE, zone, stats, { isHovered = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 192;
  const ctx = c.getContext("2d");

  const isHi = stats.hi > 0;
  ctx.fillStyle = isHi ? "#9a3412" : isHovered ? "#7c2d12" : "#5c1914";
  ctx.fillRect(0, 0, 320, 192);

  ctx.strokeStyle = isHi ? "#fde047" : isHovered ? "#facc15" : "#d99b26";
  ctx.lineWidth = isHi ? 12 : 8;
  ctx.strokeRect(6, 6, 308, 180);

  // Tiêu đề CỬA I..XI
  ctx.fillStyle = "#fef08a";
  ctx.font = "bold 56px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`CỬA ${zone}`, 160, 68);

  // Thống kê Trống / Tổng hoặc số kết quả tìm thấy
  ctx.fillStyle = isHi ? "#fef08a" : "#fde68a";
  ctx.font = "bold 24px 'Segoe UI', Roboto, sans-serif";
  const subTxt = isHi
    ? `★ ${stats.hi} khớp • Trống: ${stats.g}`
    : `Trống: ${stats.g} / ${stats.total}`;
  ctx.fillText(subTxt, 160, 122);

  // Thanh tỉ lệ màu trạng thái
  if (stats.total > 0) {
    const barX = 28;
    const barY = 148;
    const barW = 264;
    const barH = 18;
    ctx.fillStyle = "#29140e";
    ctx.fillRect(barX, barY, barW, barH);

    const segs = [
      [stats.g, "#27ae60"],
      [stats.r, "#e74c3c"],
      [stats.b, "#2980b9"],
      [stats.y, "#f1c40f"],
      [stats.o, "#7f8c8d"]
    ];
    let curX = barX;
    segs.forEach(([cnt, col]) => {
      if (!cnt) return;
      const w = (cnt / stats.total) * barW;
      ctx.fillStyle = col;
      ctx.fillRect(curX, barY, w, barH);
      curX += w;
    });
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barW, barH);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFloorTextTexture(THREE, text, { bg = null, fg = "#6e4e35", w = 320, h = 128, fontSize = 36 } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.clearRect(0, 0, w, h);
  }
  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize}px 'Segoe UI', Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = String(text).split("\n");
  const lineH = fontSize * 1.2;
  const startY = h / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, w / 2, startY + idx * lineH);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorMap3DController({
  mountEl,
  titleEl,
  floorSelectEl,
  backBtnEl,
  resetBtnEl,
  refreshBtnEl,
  statusEl,
  appStore,
  onBackToTower,
  onSelectDoor
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let floorGroup = null;
  let rafId = 0;
  let active = false;
  let ready = false;
  let initStarted = false;
  let disposed = false;

  const state = {
    floor: "1",
    sheetName: "Tầng 1",
    zoneStats: new Map(), // zone -> { total, g, r, b, y, o, hi }
    highlightKeys: new Set(),
    clickableZones: [],
    zoneMeshes: new Map(), // zone -> { group, topMesh, baseY }
    hoveredZone: null
  };

  // Góc nhìn 3D kiến trúc (nghiêng nhìn bao quát toàn bộ mặt bằng 11 Cửa + Giếng trời + Cầu thang)
  const orbit = {
    yaw: 0,
    pitch: 0.82,
    dist: 15.2,
    goalYaw: 0,
    goalPitch: 0.82,
    goalDist: 15.2,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pinchDist: 0
  };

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

  function renderFloorSelect() {
    if (!floorSelectEl) return;
    const snap = appStore.getSnapshot();
    const total = Math.max(1, Math.min(12, Number(snap.totalFloors) || 6));
    const opts = [];
    for (let f = 1; f <= total; f++) {
      if (!appStore.canEnterFloor(f)) continue;
      const fStr = String(f);
      opts.push(`<option value="${fStr}"${fStr === state.floor ? " selected" : ""}>Tầng ${fStr}</option>`);
    }
    floorSelectEl.innerHTML = opts.join("");
  }

  function computeZoneStats(sheetName, slots) {
    const map = new Map();
    ALL_ZONES.forEach((z) => map.set(z, { total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0 }));

    (slots || []).forEach((slot) => {
      const isCompact = Array.isArray(slot);
      const stt = isCompact ? String(slot[0] || "").trim() : String(slot.s || "").trim();
      const colorCode = isCompact ? String(slot[1] || "o").trim() : String(slot.c || "o").trim();
      if (!stt) return;
      const loc = parseLocation(sheetName, stt);
      if (!loc.isParsed || !map.has(loc.cua)) return;
      const entry = map.get(loc.cua);
      entry.total++;
      if (entry[colorCode] !== undefined) entry[colorCode]++;
      if (state.highlightKeys.has(normalizeSlotKey(state.floor, stt))) {
        entry.hi++;
      }
    });

    state.zoneStats = map;
  }

  function buildFloor3DScene() {
    if (!THREE || !floorGroup) return;
    clearGroup(floorGroup);
    state.clickableZones = [];
    state.zoneMeshes.clear();
    state.hoveredZone = null;

    // Vật liệu kiến trúc mặt bằng tầng
    const slabMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd9, roughness: 0.82 });
    const outerRimMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.58, metalness: 0.12 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.68 });
    const woodSideMat = new THREE.MeshStandardMaterial({ color: 0x6b211a, roughness: 0.52, metalness: 0.1 });
    const woodHiMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      emissive: 0xd97706,
      emissiveIntensity: 0.38,
      roughness: 0.4
    });
    const wallDarkMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.75 });
    const stairMat = new THREE.MeshStandardMaterial({ color: 0xd6c4a8, roughness: 0.78 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 });

    // 1. Sàn tầng chính (12.8m x 8.9m) + đường gạch lát nhẹ
    const slab = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.5, 0.32, BOARD_D + 0.5), slabMat);
    slab.position.y = -0.16;
    slab.receiveShadow = true;
    floorGroup.add(slab);

    const grid = new THREE.GridHelper(Math.max(BOARD_W, BOARD_D), 24, 0xd8c8b0, 0xe5d9c5);
    grid.scale.set(1, 1, BOARD_D / BOARD_W);
    grid.position.y = 0.005;
    floorGroup.add(grid);

    // Viền tường bao thấp quanh chu vi tầng
    const wallH = 0.42;
    [
      [BOARD_W + 0.5, wallH, 0.18, 0, wallH / 2, -(BOARD_D / 2 + 0.16)],
      [BOARD_W + 0.5, wallH, 0.18, 0, wallH / 2, BOARD_D / 2 + 0.16],
      [0.18, wallH, BOARD_D + 0.5, -(BOARD_W / 2 + 0.16), wallH / 2, 0],
      [0.18, wallH, BOARD_D + 0.5, BOARD_W / 2 + 0.16, wallH / 2, 0]
    ].forEach(([w, h, d, x, y, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), outerRimMat);
      m.position.set(x, y, z);
      floorGroup.add(m);
    });

    // 2. GIẾNG TRỜI trung tâm (left: 34.2%, top: 31.5%, width: 35.5%, height: 32.5%) có lan can 3D
    const sky = pctRectToWorld({ l: 34.2, t: 31.5, w: 35.5, h: 32.5 });
    const skyWellFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(sky.worldW, sky.worldD),
      new THREE.MeshStandardMaterial({
        color: 0xd9c5a7,
        emissive: 0xfef3c7,
        emissiveIntensity: 0.25,
        roughness: 0.9
      })
    );
    skyWellFloor.rotation.x = -Math.PI / 2;
    skyWellFloor.position.set(sky.cx, 0.015, sky.cz);
    floorGroup.add(skyWellFloor);

    // 4 thành lan can gỗ viền vàng quanh Giếng trời
    const rH = 0.55;
    [
      [sky.worldW, 0.08, 0.12, sky.cx, rH, sky.cz - sky.worldD / 2],
      [sky.worldW, 0.08, 0.12, sky.cx, rH, sky.cz + sky.worldD / 2],
      [0.12, 0.08, sky.worldD, sky.cx - sky.worldW / 2, rH, sky.cz],
      [0.12, 0.08, sky.worldD, sky.cx + sky.worldW / 2, rH, sky.cz]
    ].forEach(([w, h, d, x, y, z]) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
      rail.position.set(x, y, z);
      floorGroup.add(rail);
    });

    // Các trụ lan can xung quanh Giếng trời
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, rH, 8);
    const nx = 5;
    const nz = 3;
    for (let i = 0; i <= nx; i++) {
      const px = sky.cx - sky.worldW / 2 + (i / nx) * sky.worldW;
      [-sky.worldD / 2, sky.worldD / 2].forEach((dz) => {
        const post = new THREE.Mesh(postGeo, goldMat);
        post.position.set(px, rH / 2, sky.cz + dz);
        floorGroup.add(post);
      });
    }
    for (let j = 1; j < nz; j++) {
      const pz = sky.cz - sky.worldD / 2 + (j / nz) * sky.worldD;
      [-sky.worldW / 2, sky.worldW / 2].forEach((dx) => {
        const post = new THREE.Mesh(postGeo, goldMat);
        post.position.set(sky.cx + dx, rH / 2, pz);
        floorGroup.add(post);
      });
    }

    const skyLabelTex = makeFloorTextTexture(THREE, "GIẾNG\nTRỜI", { fg: "#5c341a", fontSize: 44 });
    const skyLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.15),
      new THREE.MeshBasicMaterial({ map: skyLabelTex, transparent: true })
    );
    skyLabel.rotation.x = -Math.PI / 2;
    skyLabel.position.set(sky.cx, 0.03, sky.cz);
    floorGroup.add(skyLabel);

    // 3. VÁCH TƯỜNG (left: 25.2%, top: 31.5%, width: 9%, height: 32.5%)
    const wallRect = pctRectToWorld({ l: 25.2, t: 31.5, w: 9.0, h: 32.5 });
    const wallBlockH = 1.35;
    const wallTopTex = makeFloorTextTexture(THREE, "VÁCH\nTƯỜNG", {
      bg: "#292524",
      fg: "#fef3c7",
      w: 256,
      h: 256,
      fontSize: 42
    });
    const wallMats = [
      wallDarkMat,
      wallDarkMat,
      new THREE.MeshStandardMaterial({ map: wallTopTex, roughness: 0.6 }),
      wallDarkMat,
      wallDarkMat,
      wallDarkMat
    ];
    const wallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(wallRect.worldW, wallBlockH, wallRect.worldD),
      wallMats
    );
    wallMesh.position.set(wallRect.cx, wallBlockH / 2, wallRect.cz);
    wallMesh.castShadow = true;
    floorGroup.add(wallMesh);

    // 4. CẦU THANG 3D bậc cấp (left: 3.5%, top: 19.5%, width: 13.5%, height: ~16%)
    const stairRect = pctRectToWorld({ l: 3.5, t: 19.5, w: 14.5, h: 17.5 });
    const numSteps = 7;
    const stepD = stairRect.worldD / numSteps;
    for (let s = 0; s < numSteps; s++) {
      const sh = 0.14 * (s + 1);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(stairRect.worldW, sh, stepD * 0.96),
        s % 2 === 0 ? stairMat : new THREE.MeshStandardMaterial({ color: 0xc4b090, roughness: 0.8 })
      );
      step.position.set(
        stairRect.cx,
        sh / 2,
        stairRect.cz - stairRect.worldD / 2 + (s + 0.5) * stepD
      );
      step.castShadow = true;
      floorGroup.add(step);
    }
    const stairLblTex = makeFloorTextTexture(THREE, "CẦU THANG", { fg: "#5c2e14", w: 280, h: 72, fontSize: 34 });
    const stairLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.5),
      new THREE.MeshBasicMaterial({ map: stairLblTex, transparent: true })
    );
    stairLbl.rotation.x = -Math.PI / 2;
    stairLbl.position.set(stairRect.cx, 1.05, stairRect.cz);
    floorGroup.add(stairLbl);

    // 5. Chữ LỐI ĐI trên sàn hành lang
    const walkTex = makeFloorTextTexture(THREE, "LỐI ĐI", { fg: "#9a7d5e", w: 260, h: 80, fontSize: 36 });
    const walkMat = new THREE.MeshBasicMaterial({ map: walkTex, transparent: true });
    [
      [0.45, -2.05, 0],
      [0.45, 2.05, 0],
      [3.35, 0, Math.PI / 2]
    ].forEach(([wx, wz, rotY]) => {
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.52), walkMat);
      wm.rotation.x = -Math.PI / 2;
      wm.rotation.z = rotY;
      wm.position.set(wx, 0.025, wz);
      floorGroup.add(wm);
    });

    // 6. 11 Khối Tủ Cửa 3D (I -> XI) đúng vị trí trên mặt bằng, nhấn trực tiếp để bước vào Cửa 3D!
    const cabH = 1.45;
    ALL_ZONES.forEach((zone) => {
      const rect = ZONE_RECTS[zone];
      if (!rect) return;
      const { cx, cz, worldW, worldD } = pctRectToWorld(rect);
      const stats = state.zoneStats.get(zone) || { total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0 };
      const isHi = stats.hi > 0;

      const zGroup = new THREE.Group();
      zGroup.position.set(cx, 0, cz);
      floorGroup.add(zGroup);

      const topTex = makeCabinetTopTexture(THREE, zone, stats);
      const sideMat = isHi ? woodHiMat : woodSideMat;
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.42,
        emissive: isHi ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
        emissiveIntensity: isHi ? 0.28 : 0
      });

      const cabMesh = new THREE.Mesh(
        new THREE.BoxGeometry(worldW, cabH, worldD),
        [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
      );
      cabMesh.position.y = cabH / 2;
      cabMesh.castShadow = true;
      cabMesh.receiveShadow = true;
      cabMesh.userData = { zone };
      zGroup.add(cabMesh);
      state.clickableZones.push(cabMesh);

      // Viền vàng mái tủ
      const capFrame = new THREE.Mesh(
        new THREE.BoxGeometry(worldW + 0.08, 0.07, worldD + 0.08),
        goldMat
      );
      capFrame.position.y = cabH - 0.02;
      zGroup.add(capFrame);

      // Mũi tên vàng nhấp nháy phía trên nếu Cửa này có hồ sơ tìm kiếm khớp
      if (isHi) {
        const pin = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.55, 10),
          new THREE.MeshStandardMaterial({
            color: 0xfacc15,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.75,
            roughness: 0.2
          })
        );
        pin.rotation.x = Math.PI;
        pin.position.y = cabH + 0.65;
        pin.name = "hiPin";
        zGroup.add(pin);
      }

      state.zoneMeshes.set(zone, { group: zGroup, mesh: cabMesh, baseY: 0, isHi });
    });
  }

  function raycastZone(clientX, clientY) {
    if (!ready || !renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(state.clickableZones, false);
    if (!hits.length) return null;
    return (hits[0].object.userData && hits[0].object.userData.zone) || null;
  }

  function bindPointerControls(canvas) {
    canvas.addEventListener("pointerdown", (e) => {
      orbit.dragging = true;
      orbit.moved = false;
      orbit.downX = e.clientX;
      orbit.downY = e.clientY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!orbit.dragging) {
        const hz = raycastZone(e.clientX, e.clientY);
        state.hoveredZone = hz;
        canvas.style.cursor = hz ? "pointer" : "grab";
        return;
      }
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      if (Math.hypot(e.clientX - orbit.downX, e.clientY - orbit.downY) > 9) {
        orbit.moved = true;
      }
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;

      orbit.goalYaw -= dx * 0.008;
      orbit.goalPitch = clamp(orbit.goalPitch + dy * 0.007, 0.32, 1.48);
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!orbit.dragging) return;
      orbit.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
      if (!orbit.moved) {
        const z = raycastZone(e.clientX, e.clientY);
        if (z && onSelectDoor) {
          onSelectDoor({ floor: state.floor, zone: z });
        }
      }
    });

    canvas.addEventListener("pointercancel", () => {
      orbit.dragging = false;
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        orbit.goalDist = clamp(orbit.goalDist + e.deltaY * 0.01, 8.5, 24);
      },
      { passive: false }
    );

    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          orbit.dragging = false;
          orbit.pinchDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
        }
      },
      { passive: true }
    );

    canvas.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 2 && orbit.pinchDist > 0) {
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          const delta = orbit.pinchDist - dist;
          orbit.pinchDist = dist;
          orbit.goalDist = clamp(orbit.goalDist + delta * 0.035, 8.5, 24);
        }
      },
      { passive: true }
    );

    canvas.addEventListener("touchend", () => {
      orbit.pinchDist = 0;
    });
  }

  function resetView() {
    orbit.goalYaw = 0;
    orbit.goalPitch = 0.82;
    orbit.goalDist = 15.2;
  }

  function resize() {
    if (!renderer || !camera || !mountEl) return;
    const w = Math.max(260, mountEl.clientWidth || 400);
    const h = Math.max(360, mountEl.clientHeight || 480);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!active || document.hidden || !renderer || !scene || !camera) return;

    const t = nowMs * 0.001;

    orbit.yaw += (orbit.goalYaw - orbit.yaw) * 0.12;
    orbit.pitch += (orbit.goalPitch - orbit.pitch) * 0.12;
    orbit.dist += (orbit.goalDist - orbit.dist) * 0.12;

    const cosP = Math.cos(orbit.pitch);
    camera.position.set(
      Math.sin(orbit.yaw) * cosP * orbit.dist,
      Math.sin(orbit.pitch) * orbit.dist,
      Math.cos(orbit.yaw) * cosP * orbit.dist
    );
    camera.lookAt(0, 0.35, 0);

    // Nhấc nhẹ khối Cửa khi rê chuột + nhún mũi tên vàng tìm kiếm
    state.zoneMeshes.forEach((info, zone) => {
      const targetY = state.hoveredZone === zone ? 0.18 : 0;
      info.group.position.y += (targetY - info.group.position.y) * 0.18;
      if (info.isHi) {
        const pin = info.group.getObjectByName("hiPin");
        if (pin) pin.position.y = 2.1 + Math.sin(t * 5) * 0.15;
      }
    });

    renderer.render(scene, camera);
  }

  async function ensureInitialized() {
    if (ready || initStarted || disposed) return;
    initStarted = true;

    if (!supportsWebGL()) {
      mountEl.innerHTML = `<div class="stage-error">Trình duyệt chưa hỗ trợ WebGL 3D.</div>`;
      return;
    }

    mountEl.innerHTML = `<div class="stage-loading">🗺️ Đang dựng Sơ đồ Tầng 3D...</div>`;

    try {
      THREE = await loadThree();
      if (disposed) return;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf7efe1);

      const w = Math.max(260, mountEl.clientWidth || 400);
      const h = Math.max(360, mountEl.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);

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

      const hemi = new THREE.HemisphereLight(0xfffbeb, 0x9c826d, 1.05);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff4d6, 1.25);
      sun.position.set(8, 16, 10);
      sun.castShadow = true;
      scene.add(sun);
      const fill = new THREE.DirectionalLight(0xfde68a, 0.42);
      fill.position.set(-8, 9, -8);
      scene.add(fill);

      floorGroup = new THREE.Group();
      scene.add(floorGroup);

      bindPointerControls(renderer.domElement);

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => resize());
        ro.observe(mountEl);
      }
      window.addEventListener("resize", resize);

      ready = true;
      rafId = requestAnimationFrame(animate);
    } catch {
      initStarted = false;
      mountEl.innerHTML = `<div class="stage-error">Không tải được thư viện 3D. Vui lòng kiểm tra kết nối mạng.</div>`;
    }
  }

  async function openFloor(floor, { forceRefresh = false } = {}) {
    state.floor = String(floor);
    state.sheetName = `Tầng ${state.floor}`;
    renderFloorSelect();
    if (titleEl) titleEl.textContent = `Sơ đồ 3D • ${state.sheetName}`;

    active = true;
    await ensureInitialized();
    resize();
    if (!ready) return;

    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = `⏳ Đang tải dữ liệu ${state.sheetName}...`;
    }

    try {
      const data = await fetchFloorMap(state.floor, { forceRefresh });
      if (data && data.settings) appStore.applyServerSettings(data.settings);
      if (!data || !data.ok) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = (data && data.msg) || "Không tải được dữ liệu tầng.";
        }
        return;
      }

      state.sheetName = data.sheetName || `Tầng ${state.floor}`;
      if (titleEl) titleEl.textContent = `Sơ đồ 3D • ${state.sheetName}`;
      if (statusEl) statusEl.hidden = true;

      computeZoneStats(state.sheetName, data.slots || []);
      buildFloor3DScene();
      resetView();
    } catch {
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = "Không kết nối được máy chủ tra cứu.";
      }
    }
  }

  if (backBtnEl) {
    backBtnEl.addEventListener("click", () => {
      active = false;
      if (onBackToTower) onBackToTower();
    });
  }
  if (resetBtnEl) {
    resetBtnEl.addEventListener("click", () => resetView());
  }
  if (refreshBtnEl) {
    refreshBtnEl.addEventListener("click", () => {
      clearAllCaches(state.floor);
      openFloor(state.floor, { forceRefresh: true });
    });
  }
  if (floorSelectEl) {
    floorSelectEl.addEventListener("change", () => {
      openFloor(floorSelectEl.value);
    });
  }

  return {
    openFloor,
    getCurrentFloor: () => state.floor,
    setActive(isActive) {
      active = Boolean(isActive);
      if (active && ready) resize();
    },
    setSearchHighlights(records = []) {
      state.highlightKeys.clear();
      records.forEach((rec) => {
        const loc = parseLocation(rec.khuVuc, rec.stt);
        if (!loc.tang) return;
        state.highlightKeys.add(normalizeSlotKey(loc.tang, rec.stt));
      });
    }
  };
}
