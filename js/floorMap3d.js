import * as ConfigModule from "./config.js?v=4.15";
import { clearAllCaches, fetchFloorMap } from "./api.js?v=4.14";
import { normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];
const FLOOR6_ZONES = ConfigModule.FLOOR6_ZONES || ["I", "II", "III", "IV"];
const FLOOR6_DAI_BY_ZONE = ConfigModule.FLOOR6_DAI_BY_ZONE || { I: "A", II: "B", III: "C", IV: "D" };

// Tọa độ phần trăm khớp 100% với ZONE_COORDS bản 2D (khung 640x445 -> 12.8m x 8.9m)
const ZONE_RECTS = {
  I:    { l: 2.4,  t: 2.7,  w: 25.5, h: 14.8, faceDir: "S" },
  II:   { l: 28.5, t: 2.7,  w: 25.5, h: 14.8, faceDir: "S" },
  III:  { l: 54.6, t: 2.7,  w: 25.5, h: 14.8, faceDir: "S" },
  IV:   { l: 80.8, t: 2.7,  w: 16.8, h: 27.4, faceDir: "W" },
  V:    { l: 80.8, t: 31.0, w: 16.8, h: 27.4, faceDir: "W" },
  VI:   { l: 80.8, t: 59.3, w: 16.8, h: 29.5, faceDir: "W" },
  VII:  { l: 54.6, t: 74.0, w: 25.5, h: 14.8, faceDir: "N" },
  VIII: { l: 28.5, t: 74.0, w: 25.5, h: 14.8, faceDir: "N" },
  IX:   { l: 2.4,  t: 74.0, w: 25.5, h: 14.8, faceDir: "N" },
  X:    { l: 2.4,  t: 57.4, w: 18.2, h: 15.6, faceDir: "E" },
  XI:   { l: 2.4,  t: 40.4, w: 21.8, h: 16.0, faceDir: "E" }
};

// Tầng 6: 4 Cửa tương ứng 4 Dãi (I-A, II-B, III-C, IV-D)
const ZONE_RECTS_F6 = {
  I:   { l: 20.5, t: 2.7,  w: 59.0, h: 15.2, faceDir: "S" },
  II:  { l: 80.8, t: 19.0, w: 16.8, h: 61.0, faceDir: "W" },
  III: { l: 20.5, t: 74.0, w: 59.0, h: 15.2, faceDir: "N" },
  IV:  { l: 2.4,  t: 40.4, w: 16.5, h: 48.0, faceDir: "E" }
};

const BOARD_W = 12.8;
const BOARD_D = 8.9;

// Đồ thị điểm đi bộ thực tế trên Lối Đi (tránh hoàn toàn Giếng Trời, Vách Tường và các tủ Cửa)
const WAYPOINTS = {
  STAIRS: { x: -4.25, z: -2.05, next: ["I"] },
  I:      { x: -3.85, z: -2.05, next: ["STAIRS", "II"], zone: "I", faceYaw: Math.PI },
  II:     { x: -1.10, z: -2.05, next: ["I", "III"], zone: "II", faceYaw: Math.PI },
  III:    { x:  1.95, z: -2.05, next: ["II", "NE"], zone: "III", faceYaw: Math.PI },
  NE:     { x:  3.32, z: -2.05, next: ["III", "IV"] },
  IV:     { x:  3.32, z: -1.75, next: ["NE", "V"], zone: "IV", faceYaw: Math.PI / 2 },
  V:      { x:  3.32, z:  0.00, next: ["IV", "VI"], zone: "V", faceYaw: Math.PI / 2 },
  VI:     { x:  3.32, z:  1.75, next: ["V", "SE"], zone: "VI", faceYaw: Math.PI / 2 },
  SE:     { x:  3.32, z:  2.05, next: ["VI", "VII"] },
  VII:    { x:  1.95, z:  2.05, next: ["SE", "VIII"], zone: "VII", faceYaw: 0 },
  VIII:   { x: -1.10, z:  2.05, next: ["VII", "IX"], zone: "VIII", faceYaw: 0 },
  IX:     { x: -3.25, z:  2.05, next: ["VIII", "X"], zone: "IX", faceYaw: 0 },
  X:      { x: -3.25, z:  1.45, next: ["IX", "XI"], zone: "X", faceYaw: -Math.PI / 2 },
  XI:     { x: -3.25, z:  0.85, next: ["X"], zone: "XI", faceYaw: -Math.PI / 2 }
};

const WAYPOINTS_F6 = {
  STAIRS: { x: -4.25, z: -2.05, next: ["I"] },
  I:      { x:  0.00, z: -2.05, next: ["STAIRS", "NE"], zone: "I",   faceYaw: Math.PI },
  NE:     { x:  3.32, z: -2.05, next: ["I", "II"] },
  II:     { x:  3.32, z:  0.00, next: ["NE", "SE"],     zone: "II",  faceYaw: Math.PI / 2 },
  SE:     { x:  3.32, z:  2.05, next: ["II", "III"] },
  III:    { x:  0.00, z:  2.05, next: ["SE", "SW"],     zone: "III", faceYaw: 0 },
  SW:     { x: -3.48, z:  2.05, next: ["III", "IV"] },
  IV:     { x: -3.48, z:  1.05, next: ["SW"],           zone: "IV",  faceYaw: -Math.PI / 2 }
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function shortestAngleDiff(from, to) {
  let d = (to - from + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

function pctRectToWorld({ l, t, w, h }) {
  const worldW = (w / 100) * BOARD_W;
  const worldD = (h / 100) * BOARD_D;
  const cx = ((l + w / 2) / 100 - 0.5) * BOARD_W;
  const cz = ((t + h / 2) / 100 - 0.5) * BOARD_D;
  return { cx, cz, worldW, worldD };
}

function findNearestWaypointId(x, z, wpMap = WAYPOINTS) {
  let best = wpMap.I ? "I" : Object.keys(wpMap)[0];
  let bestD = Infinity;
  Object.entries(wpMap).forEach(([id, pt]) => {
    const d = Math.hypot(pt.x - x, pt.z - z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  });
  return best;
}

function findWaypointPath(startId, goalId, wpMap = WAYPOINTS) {
  if (startId === goalId) return [wpMap[goalId]];
  const queue = [[startId]];
  const visited = new Set([startId]);
  while (queue.length) {
    const path = queue.shift();
    const cur = path[path.length - 1];
    const node = wpMap[cur];
    if (!node) continue;
    for (const nxt of node.next) {
      if (nxt === goalId) {
        return [...path, nxt].map((id) => wpMap[id]);
      }
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push([...path, nxt]);
      }
    }
  }
  return [wpMap[goalId]];
}

/**
 * Kiểm tra tọa độ (x, z) có nằm trên vùng Lối Đi hợp lệ không (tránh Giếng trời, Vách tường, Tủ)
 */
function isWalkablePoint(x, z) {
  // Giới hạn biên hành lang bên trong 11 tủ
  if (x < -4.35 || x > 3.55 || z < -2.35 || z > 2.35) return false;
  // Giếng trời + Vách tường trung tâm: x in [-3.05, 2.75], z in [-1.55, 1.55]
  if (x > -3.05 && x < 2.75 && z > -1.55 && z < 1.55) return false;
  // Tủ XI & X bên trái chặn phía x < -3.05 khi z > 0.35 (chỉ chừa khe hành lang hẹp tại x ~ -3.25)
  if (x < -3.55 && z > -1.35) return false;
  return true;
}

function makeSpeechBubbleTexture(THREE, title, sub = "Nhấn để nói hoặc gõ tên") {
  const c = document.createElement("canvas");
  c.width = 920;
  c.height = 296;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 920, 296);

  ctx.fillStyle = "#fffdf5";
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(16, 14, 888, 218, 48);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#eab308";
  ctx.beginPath();
  ctx.moveTo(426, 232);
  ctx.lineTo(494, 232);
  ctx.lineTo(460, 284);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#7c1414";
  ctx.font = "bold 64px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title.slice(0, 28), 460, 92);

  ctx.fillStyle = "#5c4434";
  ctx.font = "700 42px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(sub.slice(0, 34), 460, 174);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCabinetTopTexture(THREE, zone, stats, { worldW, worldD, maxAniso = 8, daiLabel = "" }) {
  const aspect = worldW / Math.max(0.1, worldD);
  const c = document.createElement("canvas");
  if (aspect >= 1) {
    c.width = 880;
    c.height = Math.max(360, Math.round(880 / aspect));
  } else {
    c.height = 880;
    c.width = Math.max(400, Math.round(880 * aspect));
  }
  const W = c.width;
  const H = c.height;
  const ctx = c.getContext("2d");

  const isHi = stats.hi > 0;
  ctx.fillStyle = isHi ? "#8a2c0f" : "#5d2e17";
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = isHi ? "#fde047" : "#d99b26";
  ctx.lineWidth = isHi ? 22 : 14;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  if (zone === "I" && !daiLabel) {
    ctx.fillStyle = "#ffd700";
    ctx.font = "italic bold 42px Georgia, serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("Cửa", 34, 26);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (daiLabel) {
    const titleSize = Math.round(Math.min(W * 0.16, H * 0.24, 104));
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${titleSize}px Georgia, 'Times New Roman', serif`;
    if (aspect >= 1.2) {
      ctx.fillText(`Cửa ${zone} • ${daiLabel}`, W / 2, H * 0.32);
    } else {
      ctx.fillText(`Cửa ${zone}`, W / 2, H * 0.26);
      ctx.fillStyle = "#fde68a";
      ctx.font = `bold ${Math.round(titleSize * 0.72)}px 'Segoe UI', Roboto, sans-serif`;
      ctx.fillText(daiLabel, W / 2, H * 0.43);
    }
  } else {
    const titleSize = Math.round(Math.min(W * 0.28, H * 0.34, 144));
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${titleSize}px Georgia, 'Times New Roman', serif`;
    ctx.fillText(zone, W / 2, H * 0.34);
  }

  const subSize = Math.round(Math.min(W * 0.095, H * 0.135, 52));
  ctx.fillStyle = isHi ? "#fef08a" : "#ffeaa7";
  ctx.font = `bold ${subSize}px 'Segoe UI', Roboto, sans-serif`;
  const subTxt = isHi
    ? `★ ${stats.hi} | Trống: ${stats.g}`
    : `Trống: ${stats.g} / ${stats.total}`;
  ctx.fillText(subTxt, W / 2, H * 0.63);

  if (stats.total > 0) {
    const padX = Math.round(W * 0.08);
    const barW = W - padX * 2;
    const barH = Math.max(34, Math.round(H * 0.11));
    const barY = Math.round(H * 0.77);

    ctx.fillStyle = "#26140c";
    ctx.fillRect(padX, barY, barW, barH);

    const segs = [
      [stats.g, "#27ae60"],
      [stats.r, "#e74c3c"],
      [stats.b, "#2980b9"],
      [stats.y, "#f1c40f"],
      [stats.o, "#7f8c8d"]
    ];
    let curX = padX;
    segs.forEach(([cnt, col]) => {
      if (!cnt) return;
      const sw = (cnt / stats.total) * barW;
      ctx.fillStyle = col;
      ctx.fillRect(curX, barY, sw, barH);
      curX += sw;
    });

    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 4;
    ctx.strokeRect(padX, barY, barW, barH);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeCabinetFrontShelvesTexture(THREE, stats) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#471912";
  ctx.fillRect(0, 0, 256, 256);

  const rows = Math.max(1, Math.min(19, stats.numShelves || 1));
  const cols = Math.max(4, Math.min(16, stats.maxCol || 10));
  const pad = 10;
  const availW = 256 - pad * 2;
  const availH = 256 - pad * 2;
  const rowH = availH / rows;
  const colW = availW / cols;

  const total = Math.max(1, stats.total);
  const gEnd = stats.g / total;
  const rEnd = gEnd + stats.r / total;
  const bEnd = rEnd + stats.b / total;
  const yEnd = bEnd + stats.y / total;

  let idx = 0;
  const totalCells = rows * cols;
  for (let r = 0; r < rows; r++) {
    const py = pad + r * rowH;
    ctx.fillStyle = "#c8962e";
    ctx.fillRect(pad, py + rowH - 2, availW, 2);

    for (let col = 0; col < cols; col++) {
      const frac = idx / totalCells;
      ctx.fillStyle =
        frac < gEnd
          ? "#27ae60"
          : frac < rEnd
            ? "#c93b2f"
            : frac < bEnd
              ? "#2980b9"
              : frac < yEnd
                ? "#eab308"
                : "#7f8c8d";
      ctx.fillRect(pad + col * colW + 1.5, py + 1.5, Math.max(2, colW - 3), Math.max(2, rowH - 4));
      idx++;
    }
  }

  ctx.strokeStyle = "#d99b26";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

/**
 * Chú Tiểu 3D 1m70 có hoạt ảnh bước đi, vung tay áo, quay đầu & bong bóng hỏi "🙏 Thí chủ tìm ai?"
 */
function buildWalkwayMonk170(THREE, heightM = 1.70) {
  const outer = new THREE.Group();
  const rig = new THREE.Group();
  outer.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.6 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.5 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.76 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2 });

  const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.19), sandalMat);
  leftFoot.position.set(-0.08, 0.028, 0.02);
  rig.add(leftFoot);

  const rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.19), sandalMat);
  rightFoot.position.set(0.08, 0.028, 0.02);
  rig.add(rightFoot);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.82, 18), robeMat);
  lower.position.y = 0.46;
  lower.castShadow = true;
  rig.add(lower);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.43, 18), robeMat);
  upper.position.y = 1.08;
  upper.castShadow = true;
  rig.add(upper);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 12), robeMat);
  shoulders.scale.set(1.06, 0.52, 0.86);
  shoulders.position.y = 1.28;
  rig.add(shoulders);

  const colL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.03), sashMat);
  colL.position.set(-0.05, 1.22, 0.165);
  colL.rotation.z = -0.36;
  rig.add(colL);
  const colR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.03), sashMat);
  colR.position.set(0.05, 1.22, 0.165);
  colR.rotation.z = 0.36;
  rig.add(colR);

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.31, 6, 10), robeMat);
  leftArm.position.set(-0.20, 1.06, 0.08);
  leftArm.rotation.z = 0.25;
  leftArm.rotation.x = 0.35;
  rig.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.31, 6, 10), robeMat);
  rightArm.position.set(0.20, 1.06, 0.08);
  rightArm.rotation.z = -0.25;
  rightArm.rotation.x = 0.35;
  rig.add(rightArm);

  const hands = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), skinMat);
  hands.scale.set(0.85, 1.1, 0.7);
  hands.position.set(0, 1.04, 0.21);
  rig.add(hands);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.525;
  rig.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 18), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  [-0.055, 0.055].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), eyeMat);
    eye.position.set(ex, 0.015, 0.16);
    headGroup.add(eye);
  });

  [-0.09, 0.09].forEach((bx) => {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), blushMat);
    blush.scale.set(1.2, 0.7, 0.35);
    blush.position.set(bx, -0.025, 0.152);
    headGroup.add(blush);
  });

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.034, 0.006, 6, 12, Math.PI * 0.85),
    new THREE.MeshBasicMaterial({ color: 0x993d2b })
  );
  smile.position.set(0, -0.044, 0.162);
  smile.rotation.z = Math.PI * 1.075;
  headGroup.add(smile);

  rig.scale.setScalar(heightM / 1.70);

  // Bong bóng thoại "🙏 Thí chủ tìm ai?" nổi ngay trên đầu Chú Tiểu 1m7 (bấm được!)
  const bubbleTex = makeSpeechBubbleTexture(THREE, "🙏 Thí chủ tìm ai?");
  const bubbleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false, toneMapped: false })
  );
  bubbleSprite.scale.set(2.35, 0.76, 1);
  bubbleSprite.position.set(0, heightM + 0.56, 0);
  bubbleSprite.renderOrder = 25;
  outer.add(bubbleSprite);

  return { outer, rig, headGroup, leftFoot, rightFoot, leftArm, rightArm, bubbleSprite };
}

export function createFloorMap3DController({
  mountEl,
  titleEl,
  floorSelectEl,
  backBtnEl,
  resetBtnEl,
  refreshBtnEl,
  statusEl,
  controlsEl,
  appStore,
  onBackToTower,
  onSelectDoor,
  onClickMonk
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let floorGroup = null;
  let monkActor = null;
  let rafId = 0;
  let active = false;
  let ready = false;
  let initStarted = false;
  let disposed = false;

  const state = {
    floor: "1",
    sheetName: "Tầng 1",
    isSpecialFloor: false,
    lastSlots: [],
    zoneStats: new Map(),
    highlightKeys: new Set(),
    clickableZones: [],
    clickableMonkMeshes: [],
    clickableStairs: [],
    floorPlaneMesh: null,
    zoneMeshes: new Map(),
    hoveredZone: null,
    nearZone: null
  };

  // Trạng thái di chuyển của Chú Tiểu 1m7 trên Lối Đi
  const walk = {
    x: -1.10,
    y: 0,
    z: -2.05,
    yaw: 0.4,
    targetYaw: 0.4,
    queue: [],
    onArrive: null,
    climbingDir: 0, // +1 lên tầng, -1 xuống tầng
    climbTimer: 0,
    keys: { up: false, down: false, left: false, right: false },
    isMoving: false
  };

  const orbit = {
    yaw: 0,
    pitch: 0.88,
    dist: 15.8,
    targetX: 0,
    targetZ: 0,
    goalYaw: 0,
    goalPitch: 0.88,
    goalDist: 15.8,
    goalTargetX: 0,
    goalTargetZ: 0,
    followMonk: false,
    userZoomed: false,
    userTilted: false,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pinchDist: 0
  };

  function setMonkBubble(title, sub = "Nhấn Chú Tiểu để hỏi") {
    if (!THREE || !monkActor || !monkActor.bubbleSprite) return;
    const mat = monkActor.bubbleSprite.material;
    if (mat.map) mat.map.dispose();
    mat.map = makeSpeechBubbleTexture(THREE, title, sub);
    mat.needsUpdate = true;
  }

  function getAdjacentAccessibleFloor(delta) {
    const snap = appStore.getSnapshot();
    const total = Math.max(1, Math.min(12, Number(snap.totalFloors) || 6));
    let cur = parseInt(state.floor, 10) || 1;
    let next = cur + delta;
    while (next >= 1 && next <= total) {
      if (appStore.canEnterFloor(next)) return String(next);
      next += delta;
    }
    return null;
  }

  function getActiveZones() {
    return state.isSpecialFloor ? FLOOR6_ZONES : ALL_ZONES;
  }

  function getActiveZoneRects() {
    return state.isSpecialFloor ? ZONE_RECTS_F6 : ZONE_RECTS;
  }

  function getActiveWaypoints() {
    return state.isSpecialFloor ? WAYPOINTS_F6 : WAYPOINTS;
  }

  function getZoneDaiLabel(zone, stats) {
    if (!state.isSpecialFloor) return "";
    const keys = stats && stats.shelves && stats.shelves.size ? Array.from(stats.shelves) : [];
    const letter = keys.length ? keys.join("/") : (FLOOR6_DAI_BY_ZONE[zone] || "");
    return letter ? `Dãi ${letter}` : "";
  }

  function updateControlsUi() {
    if (!controlsEl) return;
    const upFloor = getAdjacentAccessibleFloor(1);
    const downFloor = getAdjacentAccessibleFloor(-1);
    const nearBtn = controlsEl.querySelector("[data-f3d-enter-near]");
    const upBtn = controlsEl.querySelector("[data-f3d-floor-step='up']");
    const downBtn = controlsEl.querySelector("[data-f3d-floor-step='down']");

    if (nearBtn) {
      if (state.nearZone) {
        nearBtn.hidden = false;
        const daiLbl = getZoneDaiLabel(state.nearZone, state.zoneStats.get(state.nearZone));
        nearBtn.textContent = daiLbl
          ? `🚪 Vào Cửa ${state.nearZone} (${daiLbl})`
          : `🚪 Vào Cửa ${state.nearZone}`;
      } else {
        nearBtn.hidden = true;
      }
    }
    if (upBtn) {
      upBtn.disabled = !upFloor;
      upBtn.textContent = upFloor ? `⬆️ Lên T${upFloor}` : "⬆️ Đỉnh tháp";
    }
    if (downBtn) {
      downBtn.textContent = downFloor ? `⬇️ Xuống T${downFloor}` : "⬇️ Về Tháp 3D";
    }
  }

  function walkMonkToWaypoint(goalId, onArrive = null) {
    const wpMap = getActiveWaypoints();
    const startId = findNearestWaypointId(walk.x, walk.z, wpMap);
    const pts = findWaypointPath(startId, goalId, wpMap);
    walk.queue = pts.map((p) => ({ x: p.x, z: p.z, faceYaw: p.faceYaw }));
    walk.onArrive = onArrive;
    walk.climbingDir = 0;
    orbit.followMonk = true;
  }

  function walkMonkToDoor(zone, { autoEnter = true, focusStt = null } = {}) {
    const wpMap = getActiveWaypoints();
    if (!wpMap[zone]) {
      if (autoEnter && onSelectDoor) onSelectDoor({ floor: state.floor, zone, stt: focusStt });
      return;
    }
    const daiLbl = getZoneDaiLabel(zone, state.zoneStats.get(zone));
    setMonkBubble(`🚶 Đang đến Cửa ${zone}${daiLbl ? ` (${daiLbl})` : ""}...`, "Vui lòng chờ giây lát");
    walkMonkToWaypoint(zone, () => {
      setMonkBubble("🙏 Thí chủ tìm ai?", "Nhấn để nói hoặc gõ tên");
      if (autoEnter && onSelectDoor) {
        onSelectDoor({ floor: state.floor, zone, stt: focusStt });
      }
    });
  }

  function travelFloorViaStairs(delta) {
    const targetFloor = getAdjacentAccessibleFloor(delta);
    if (delta > 0 && !targetFloor) return;

    const label =
      delta > 0
        ? `⬆️ Đang lên Tầng ${targetFloor}...`
        : targetFloor
          ? `⬇️ Đang xuống Tầng ${targetFloor}...`
          : "⬇️ Xuống Tầng Trệt...";
    setMonkBubble(label, "Đi theo cầu thang");

    walkMonkToWaypoint("STAIRS", () => {
      walk.climbingDir = delta > 0 ? 1 : -1;
      walk.climbTimer = 0.45;
      setTimeout(() => {
        walk.climbingDir = 0;
        walk.y = 0;
        if (targetFloor) {
          openFloor(targetFloor, { spawnAtStairs: true });
        } else if (delta < 0 && onBackToTower) {
          active = false;
          onBackToTower();
        }
      }, 360);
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
    const zones = getActiveZones();
    zones.forEach((z) =>
      map.set(z, { total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0, shelves: new Set(), maxCol: 0 })
    );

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
      if (loc.ke) entry.shelves.add(loc.ke);
      if (loc.soNum && loc.soNum > entry.maxCol) entry.maxCol = loc.soNum;
      if (state.highlightKeys.has(normalizeSlotKey(state.floor, stt))) {
        entry.hi++;
      }
    });

    map.forEach((entry) => {
      entry.numShelves = entry.shelves.size;
    });

    state.zoneStats = map;
  }

  function buildFloor3DScene({ spawnAtStairs = false, preserveMonkPos = false } = {}) {
    if (!THREE || !floorGroup) return;
    clearGroup(floorGroup);
    state.clickableZones = [];
    state.clickableMonkMeshes = [];
    state.clickableStairs = [];
    state.floorPlaneMesh = null;
    state.zoneMeshes.clear();
    state.hoveredZone = null;

    const snap = appStore.getSnapshot();
    const personCm = Number(snap.personHeightCm) || 170;
    const shelfCm = Number(snap.shelfHeightCm) || 11;
    const baseCm = Number(snap.baseHeightCm) || 10;
    const personM = personCm / 100;

    const slabMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd9, roughness: 0.82 });
    const outerRimMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.58, metalness: 0.12 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.68 });
    const woodSideMat = new THREE.MeshStandardMaterial({ color: 0x5d2417, roughness: 0.55, metalness: 0.1 });
    const woodHiMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.4
    });
    const wallDarkMat = new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.78 });
    const stairLightMat = new THREE.MeshStandardMaterial({ color: 0xdfd0b8, roughness: 0.75 });
    const stairDarkMat = new THREE.MeshStandardMaterial({ color: 0xc2ae8e, roughness: 0.8 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 });

    // 1. Sàn tầng chính (click được vào Lối đi để dẫn Chú Tiểu bước tới!)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.5, 0.30, BOARD_D + 0.5), slabMat);
    slab.position.y = -0.15;
    slab.receiveShadow = true;
    floorGroup.add(slab);
    state.floorPlaneMesh = slab;

    const grid = new THREE.GridHelper(Math.max(BOARD_W, BOARD_D), 24, 0xd8c8b0, 0xe5d9c5);
    grid.scale.set(1, 1, BOARD_D / BOARD_W);
    grid.position.y = 0.005;
    floorGroup.add(grid);

    const rimH = 0.38;
    [
      [BOARD_W + 0.5, rimH, 0.18, 0, rimH / 2, -(BOARD_D / 2 + 0.16)],
      [BOARD_W + 0.5, rimH, 0.18, 0, rimH / 2, BOARD_D / 2 + 0.16],
      [0.18, rimH, BOARD_D + 0.5, -(BOARD_W / 2 + 0.16), rimH / 2, 0],
      [0.18, rimH, BOARD_D + 0.5, BOARD_W / 2 + 0.16, rimH / 2, 0]
    ].forEach(([w, h, d, x, y, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), outerRimMat);
      m.position.set(x, y, z);
      floorGroup.add(m);
    });

    // 2. GIẾNG TRỜI trung tâm + lan can
    const sky = pctRectToWorld({ l: 34.2, t: 31.5, w: 35.5, h: 32.5 });
    const skyShaft = new THREE.Mesh(
      new THREE.BoxGeometry(sky.worldW, 1.4, sky.worldD),
      new THREE.MeshStandardMaterial({ color: 0xcab596, roughness: 0.92 })
    );
    skyShaft.position.set(sky.cx, -0.71, sky.cz);
    floorGroup.add(skyShaft);

    const skyWellTop = new THREE.Mesh(
      new THREE.PlaneGeometry(sky.worldW, sky.worldD),
      new THREE.MeshStandardMaterial({
        color: 0xe6d6be,
        emissive: 0xfef3c7,
        emissiveIntensity: 0.22,
        roughness: 0.9
      })
    );
    skyWellTop.rotation.x = -Math.PI / 2;
    skyWellTop.position.set(sky.cx, 0.012, sky.cz);
    floorGroup.add(skyWellTop);

    const rH = 0.88;
    [
      [sky.worldW, 0.08, 0.11, sky.cx, rH, sky.cz - sky.worldD / 2],
      [sky.worldW, 0.08, 0.11, sky.cx, rH, sky.cz + sky.worldD / 2],
      [0.11, 0.08, sky.worldD, sky.cx - sky.worldW / 2, rH, sky.cz],
      [0.11, 0.08, sky.worldD, sky.cx + sky.worldW / 2, rH, sky.cz]
    ].forEach(([w, h, d, x, y, z]) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
      rail.position.set(x, y, z);
      floorGroup.add(rail);
    });

    const postGeo = new THREE.CylinderGeometry(0.04, 0.04, rH, 8);
    for (let i = 0; i <= 5; i++) {
      const px = sky.cx - sky.worldW / 2 + (i / 5) * sky.worldW;
      [-sky.worldD / 2, sky.worldD / 2].forEach((dz) => {
        const post = new THREE.Mesh(postGeo, goldMat);
        post.position.set(px, rH / 2, sky.cz + dz);
        floorGroup.add(post);
      });
    }
    for (let j = 1; j < 3; j++) {
      const pz = sky.cz - sky.worldD / 2 + (j / 3) * sky.worldD;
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
    skyLabel.position.set(sky.cx, 0.025, sky.cz);
    floorGroup.add(skyLabel);

    // 3. VÁCH TƯỜNG
    const wallRect = pctRectToWorld({ l: 25.2, t: 31.5, w: 9.0, h: 32.5 });
    const wallBlockH = 2.20;
    const wallTopTex = makeFloorTextTexture(THREE, "VÁCH\nTƯỜNG", {
      bg: "#262220",
      fg: "#fef3c7",
      w: 256,
      h: 256,
      fontSize: 44
    });
    const wallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(wallRect.worldW, wallBlockH, wallRect.worldD),
      [
        wallDarkMat,
        wallDarkMat,
        new THREE.MeshStandardMaterial({ map: wallTopTex, roughness: 0.6 }),
        wallDarkMat,
        wallDarkMat,
        wallDarkMat
      ]
    );
    wallMesh.position.set(wallRect.cx, wallBlockH / 2, wallRect.cz);
    wallMesh.castShadow = true;
    floorGroup.add(wallMesh);

    // 4. CẦU THANG 3D ĐI TỪ DƯỚI LÊN (nhấn trực tiếp để Chú Tiểu đi cầu thang xuống/lên tầng!)
    const stairRect = pctRectToWorld({ l: 3.2, t: 19.2, w: 15.5, h: 18.2 });
    const numSteps = 8;
    const stepD = stairRect.worldD / numSteps;
    const totalDrop = 1.60;

    const stairPit = new THREE.Mesh(
      new THREE.BoxGeometry(stairRect.worldW + 0.06, totalDrop + 0.1, stairRect.worldD + 0.06),
      new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 })
    );
    stairPit.position.set(stairRect.cx, -(totalDrop / 2) - 0.18, stairRect.cz);
    floorGroup.add(stairPit);

    for (let s = 0; s < numSteps; s++) {
      const topY = -totalDrop + ((s + 1) / numSteps) * totalDrop;
      const stepH = Math.max(0.18, totalDrop + topY);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(stairRect.worldW - 0.08, stepH, stepD * 0.95),
        s % 2 === 0 ? stairLightMat : stairDarkMat
      );
      step.position.set(
        stairRect.cx,
        topY - stepH / 2,
        stairRect.cz - stairRect.worldD / 2 + (s + 0.5) * stepD
      );
      step.receiveShadow = true;
      step.userData = { isStairs: true };
      floorGroup.add(step);
      state.clickableStairs.push(step);
    }

    const stairRailH = 0.85;
    [
      [stairRect.worldW + 0.12, 0.07, 0.08, stairRect.cx, stairRailH, stairRect.cz - stairRect.worldD / 2],
      [0.08, 0.07, stairRect.worldD, stairRect.cx - stairRect.worldW / 2, stairRailH, stairRect.cz]
    ].forEach(([w, h, d, x, y, z]) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
      r.position.set(x, y, z);
      floorGroup.add(r);
    });
    [
      [stairRect.cx - stairRect.worldW / 2, stairRect.cz - stairRect.worldD / 2],
      [stairRect.cx + stairRect.worldW / 2, stairRect.cz - stairRect.worldD / 2],
      [stairRect.cx - stairRect.worldW / 2, stairRect.cz + stairRect.worldD / 2]
    ].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, stairRailH, 8), goldMat);
      p.position.set(px, stairRailH / 2, pz);
      floorGroup.add(p);
    });

    const stairLblTex = makeFloorTextTexture(THREE, "CẦU THANG\n(TỪ DƯỚI LÊN ↓)", {
      fg: "#5c2e14",
      w: 320,
      h: 96,
      fontSize: 28
    });
    const stairLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 0.58),
      new THREE.MeshBasicMaterial({ map: stairLblTex, transparent: true })
    );
    stairLbl.rotation.x = -Math.PI / 2;
    stairLbl.position.set(stairRect.cx, 0.035, stairRect.cz + stairRect.worldD * 0.15);
    stairLbl.userData = { isStairs: true };
    floorGroup.add(stairLbl);
    state.clickableStairs.push(stairLbl);

    // 5. Chữ LỐI ĐI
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
      wm.position.set(wx, 0.02, wz);
      floorGroup.add(wm);
    });

    // 6. CHÚ TIỂU 3D 1M70 CÓ THỂ ĐIỀU KHIỂN ĐI ĐẾN CÁC CỬA, LÊN XUỐNG TẦNG & HỎI "🙏 THÍ CHỦ TÌM AI?"
    const wpMap = getActiveWaypoints();
    monkActor = buildWalkwayMonk170(THREE, personM);
    if (!preserveMonkPos) {
      if (spawnAtStairs) {
        walk.x = wpMap.STAIRS.x;
        walk.z = wpMap.STAIRS.z;
        walk.yaw = Math.PI / 2;
        walk.targetYaw = Math.PI / 2;
      } else {
        walk.x = state.isSpecialFloor ? 0.0 : -1.10;
        walk.z = -2.05;
        walk.yaw = 0.25;
        walk.targetYaw = 0.25;
      }
      walk.y = 0;
      walk.queue = [];
      walk.onArrive = null;
      walk.climbingDir = 0;
    }
    monkActor.outer.position.set(walk.x, walk.y, walk.z);
    monkActor.outer.rotation.y = walk.yaw;
    monkActor.outer.traverse((obj) => {
      if (obj.isMesh || obj.isSprite) {
        obj.userData = { isMonk: true };
        state.clickableMonkMeshes.push(obj);
      }
    });
    floorGroup.add(monkActor.outer);

    // 7. CÁC KHỐI TỦ CỬA 3D (Tầng 1–5: 11 Cửa I–XI • Tầng 6: 4 Cửa I–IV tương ứng 4 Dãi A–D)
    const activeZones = getActiveZones();
    const rectMap = getActiveZoneRects();
    activeZones.forEach((zone) => {
      const rect = rectMap[zone];
      if (!rect) return;
      const { cx, cz, worldW, worldD } = pctRectToWorld(rect);
      const stats = state.zoneStats.get(zone) || {
        total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0, numShelves: 0, maxCol: 0
      };
      const isHi = stats.hi > 0;
      const daiLabel = getZoneDaiLabel(zone, stats);

      const shelvesCount = stats.numShelves || (state.isSpecialFloor ? 1 : 19);
      const unitShelfM = state.isSpecialFloor ? 0.34 : (shelfCm / 100);
      const cabH = state.isSpecialFloor
        ? clamp(0.65 + shelvesCount * unitShelfM, 0.85, 1.35)
        : clamp((baseCm / 100) + shelvesCount * unitShelfM + 0.08, 0.70, 2.45);

      const zGroup = new THREE.Group();
      zGroup.position.set(cx, 0, cz);
      floorGroup.add(zGroup);

      const sideMat = isHi ? woodHiMat : woodSideMat;
      const frontShelvesTex = makeCabinetFrontShelvesTexture(THREE, stats);
      const frontMat = new THREE.MeshStandardMaterial({ map: frontShelvesTex, roughness: 0.52 });

      const faceMats = [sideMat, sideMat, sideMat, sideMat, sideMat, sideMat];
      if (rect.faceDir === "E") faceMats[0] = frontMat;
      else if (rect.faceDir === "W") faceMats[1] = frontMat;
      else if (rect.faceDir === "S") faceMats[4] = frontMat;
      else if (rect.faceDir === "N") faceMats[5] = frontMat;

      const cabMesh = new THREE.Mesh(new THREE.BoxGeometry(worldW, cabH, worldD), faceMats);
      cabMesh.position.y = cabH / 2;
      cabMesh.castShadow = true;
      cabMesh.receiveShadow = true;
      cabMesh.userData = { zone };
      zGroup.add(cabMesh);
      state.clickableZones.push(cabMesh);

      const maxAniso = renderer ? Math.min(16, renderer.capabilities.getMaxAnisotropy()) : 8;
      const topTex = makeCabinetTopTexture(THREE, zone, stats, { worldW, worldD, maxAniso, daiLabel });
      const topPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(worldW - 0.04, worldD - 0.04),
        new THREE.MeshBasicMaterial({ map: topTex, toneMapped: false })
      );
      topPlane.rotation.x = -Math.PI / 2;
      topPlane.position.y = cabH + 0.015;
      topPlane.userData = { zone };
      zGroup.add(topPlane);
      state.clickableZones.push(topPlane);

      const t = 0.055;
      [
        [worldW + 0.04, t, t, 0, cabH, -worldD / 2],
        [worldW + 0.04, t, t, 0, cabH, worldD / 2],
        [t, t, worldD + 0.04, -worldW / 2, cabH, 0],
        [t, t, worldD + 0.04, worldW / 2, cabH, 0]
      ].forEach(([bw, bh, bd, bx, by, bz]) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), goldMat);
        bar.position.set(bx, by, bz);
        zGroup.add(bar);
      });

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

      state.zoneMeshes.set(zone, { group: zGroup, mesh: cabMesh, cabH, isHi });
    });

    updateControlsUi();
  }

  function raycastTarget(clientX, clientY) {
    if (!ready || !renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);

    if (state.clickableMonkMeshes.length) {
      const mHits = raycaster.intersectObjects(state.clickableMonkMeshes, false);
      if (mHits.length) return { type: "monk" };
    }
    if (state.clickableZones.length) {
      const zHits = raycaster.intersectObjects(state.clickableZones, false);
      if (zHits.length) {
        const zone = (zHits[0].object.userData && zHits[0].object.userData.zone) || null;
        if (zone) return { type: "zone", zone };
      }
    }
    if (state.clickableStairs.length) {
      const sHits = raycaster.intersectObjects(state.clickableStairs, false);
      if (sHits.length) return { type: "stairs" };
    }
    if (state.floorPlaneMesh) {
      const fHits = raycaster.intersectObject(state.floorPlaneMesh, false);
      if (fHits.length && isWalkablePoint(fHits[0].point.x, fHits[0].point.z)) {
        return { type: "walk", point: fHits[0].point };
      }
    }
    return null;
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
        const hit = raycastTarget(e.clientX, e.clientY);
        state.hoveredZone = hit && hit.type === "zone" ? hit.zone : null;
        canvas.style.cursor = hit ? "pointer" : "grab";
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
      orbit.goalPitch = clamp(orbit.goalPitch + dy * 0.007, 0.25, 1.48);
      orbit.userTilted = true;
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!orbit.dragging) return;
      orbit.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
      if (!orbit.moved) {
        const hit = raycastTarget(e.clientX, e.clientY);
        if (!hit) return;
        if (hit.type === "monk") {
          if (onClickMonk) onClickMonk();
          return;
        }
        if (hit.type === "zone") {
          // Chú Tiểu đi dọc Lối đi đến đúng Cửa rồi bước vào Cửa 3D!
          walkMonkToDoor(hit.zone, { autoEnter: true });
          return;
        }
        if (hit.type === "stairs") {
          // Nhấn Cầu thang: ưu tiên đi xuống tầng dưới (hoặc lên nếu không có dưới)
          const downF = getAdjacentAccessibleFloor(-1);
          travelFloorViaStairs(downF ? -1 : 1);
          return;
        }
        if (hit.type === "walk" && hit.point) {
          // Nhấn vào điểm trên Lối đi -> Chú Tiểu bước tới đó & camera tự phóng gần theo
          walk.queue = [{ x: hit.point.x, z: hit.point.z }];
          walk.onArrive = null;
          orbit.followMonk = true;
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
        orbit.userZoomed = true;
        orbit.goalDist = clamp(orbit.goalDist + e.deltaY * 0.012, 4.5, 28);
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
          orbit.userZoomed = true;
          orbit.goalDist = clamp(orbit.goalDist + delta * 0.035, 4.5, 28);
        }
      },
      { passive: true }
    );

    canvas.addEventListener("touchend", () => {
      orbit.pinchDist = 0;
    });
  }

  // Điều khiển bằng phím mũi tên / WASD trên máy tính
  function handleKey(e, isDown) {
    if (!active) return;
    const tag = (e.target && e.target.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const k = e.key.toLowerCase();
    if (k === "arrowup" || k === "w") {
      walk.keys.up = isDown;
      if (isDown) { walk.queue = []; orbit.followMonk = true; e.preventDefault(); }
    } else if (k === "arrowdown" || k === "s") {
      walk.keys.down = isDown;
      if (isDown) { walk.queue = []; orbit.followMonk = true; e.preventDefault(); }
    } else if (k === "arrowleft" || k === "a") {
      walk.keys.left = isDown;
      if (isDown) { walk.queue = []; orbit.followMonk = true; e.preventDefault(); }
    } else if (k === "arrowright" || k === "d") {
      walk.keys.right = isDown;
      if (isDown) { walk.queue = []; orbit.followMonk = true; e.preventDefault(); }
    } else if (isDown && (k === "enter" || k === " ") && state.nearZone && onSelectDoor) {
      e.preventDefault();
      onSelectDoor({ floor: state.floor, zone: state.nearZone });
    }
  }
  window.addEventListener("keydown", (e) => handleKey(e, true));
  window.addEventListener("keyup", (e) => handleKey(e, false));

  // Điều khiển bằng bộ phím D-Pad & nút Lên/Xuống tầng trên màn hình (dùng được cả điện thoại & PC)
  if (controlsEl) {
    const bindHold = (dirAttr, keyName) => {
      const btn = controlsEl.querySelector(`[data-f3d-move="${dirAttr}"]`);
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        walk.queue = [];
        walk.onArrive = null;
        orbit.followMonk = true;
        walk.keys[keyName] = true;
      };
      const stop = () => {
        walk.keys[keyName] = false;
      };
      btn.addEventListener("pointerdown", start);
      btn.addEventListener("pointerup", stop);
      btn.addEventListener("pointerleave", stop);
      btn.addEventListener("pointercancel", stop);
    };
    bindHold("up", "up");
    bindHold("down", "down");
    bindHold("left", "left");
    bindHold("right", "right");

    controlsEl.addEventListener("click", (e) => {
      if (e.target.closest("[data-f3d-floor-step='up']")) {
        travelFloorViaStairs(1);
        return;
      }
      if (e.target.closest("[data-f3d-floor-step='down']")) {
        travelFloorViaStairs(-1);
        return;
      }
      if (e.target.closest("[data-f3d-enter-near]") && state.nearZone && onSelectDoor) {
        onSelectDoor({ floor: state.floor, zone: state.nearZone });
      }
    });
  }

  function resetView() {
    orbit.followMonk = false;
    orbit.userZoomed = false;
    orbit.userTilted = false;
    orbit.goalYaw = 0;
    orbit.goalPitch = 0.88;
    orbit.goalDist = 15.8;
    orbit.goalTargetX = 0;
    orbit.goalTargetZ = 0;
  }

  function resize() {
    if (!renderer || !camera || !mountEl) return;
    const w = Math.max(260, mountEl.clientWidth || 400);
    const h = Math.max(360, mountEl.clientHeight || 480);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let prevMs = 0;

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!active || document.hidden || !renderer || !scene || !camera) {
      prevMs = nowMs;
      return;
    }

    const dt = Math.min(0.05, prevMs ? (nowMs - prevMs) * 0.001 : 0.016);
    prevMs = nowMs;
    const t = nowMs * 0.001;

    // Camera chỉ bám theo tọa độ Chú Tiểu; tuyệt đối KHÔNG kéo ngược zoom/góc nghiêng khi người dùng tự lăn chuột hoặc kéo xoay!
    if (orbit.followMonk && monkActor) {
      orbit.goalTargetX = walk.x * 0.78;
      orbit.goalTargetZ = walk.z * 0.78;
      if (!orbit.dragging) {
        if (!orbit.userZoomed) {
          const desiredDist = state.nearZone ? 9.2 : 10.6;
          orbit.goalDist += (desiredDist - orbit.goalDist) * 0.05;
        }
        if (!orbit.userTilted) {
          orbit.goalPitch += (0.68 - orbit.goalPitch) * 0.05;
        }
      }
    }

    orbit.yaw += (orbit.goalYaw - orbit.yaw) * 0.12;
    orbit.pitch += (orbit.goalPitch - orbit.pitch) * 0.12;
    orbit.dist += (orbit.goalDist - orbit.dist) * 0.12;
    orbit.targetX += (orbit.goalTargetX - orbit.targetX) * 0.1;
    orbit.targetZ += (orbit.goalTargetZ - orbit.targetZ) * 0.1;

    const cosP = Math.cos(orbit.pitch);
    camera.position.set(
      orbit.targetX + Math.sin(orbit.yaw) * cosP * orbit.dist,
      Math.sin(orbit.pitch) * orbit.dist,
      orbit.targetZ + Math.cos(orbit.yaw) * cosP * orbit.dist
    );
    camera.lookAt(orbit.targetX, 0.75, orbit.targetZ);

    // Cập nhật chuyển động bước đi của Chú Tiểu 1m7 trên Lối đi
    if (monkActor && monkActor.outer) {
      walk.isMoving = false;

      if (walk.climbingDir !== 0) {
        walk.y += walk.climbingDir * 2.4 * dt;
        walk.isMoving = true;
      } else {
        // 1. Điều khiển bằng phím mũi tên / WASD / D-Pad (theo hướng camera hiện tại)
        const moveForward = (walk.keys.up ? 1 : 0) - (walk.keys.down ? 1 : 0);
        const moveRight = (walk.keys.right ? 1 : 0) - (walk.keys.left ? 1 : 0);
        if (moveForward !== 0 || moveRight !== 0) {
          const speed = 4.6;
          const sinY = Math.sin(orbit.yaw);
          const cosY = Math.cos(orbit.yaw);
          // Hướng tiến về trước của camera là (-sinY, -cosY), sang phải là (cosY, -sinY)
          let vx = -sinY * moveForward + cosY * moveRight;
          let vz = -cosY * moveForward - sinY * moveRight;
          const len = Math.hypot(vx, vz) || 1;
          vx = (vx / len) * speed * dt;
          vz = (vz / len) * speed * dt;

          const nx = walk.x + vx;
          const nz = walk.z + vz;
          if (isWalkablePoint(nx, nz)) {
            walk.x = nx;
            walk.z = nz;
          } else if (isWalkablePoint(nx, walk.z)) {
            walk.x = nx;
          } else if (isWalkablePoint(walk.x, nz)) {
            walk.z = nz;
          }
          walk.targetYaw = Math.atan2(vx, vz);
          walk.isMoving = true;
        } else if (walk.queue.length > 0) {
          // 2. Tự đi bộ mượt dọc theo đồ thị Lối Đi tới Cửa / Cầu thang đã chọn
          const wp = walk.queue[0];
          const dx = wp.x - walk.x;
          const dz = wp.z - walk.z;
          const dist = Math.hypot(dx, dz);
          const step = 6.8 * dt;
          if (dist <= step) {
            walk.x = wp.x;
            walk.z = wp.z;
            if (wp.faceYaw !== undefined) walk.targetYaw = wp.faceYaw;
            walk.queue.shift();
            if (walk.queue.length === 0 && walk.onArrive) {
              const cb = walk.onArrive;
              walk.onArrive = null;
              cb();
            }
          } else {
            walk.x += (dx / dist) * step;
            walk.z += (dz / dist) * step;
            walk.targetYaw = Math.atan2(dx, dz);
            walk.isMoving = true;
          }
        }
      }

      walk.yaw += shortestAngleDiff(walk.yaw, walk.targetYaw) * 0.2;
      monkActor.outer.position.set(walk.x, walk.y, walk.z);
      monkActor.outer.rotation.y = walk.yaw;

      // Hoạt ảnh nhịp chân & tay áo khi Chú Tiểu đang bước đi
      if (walk.isMoving) {
        const stride = Math.sin(t * 14);
        monkActor.rig.position.y = Math.abs(stride) * 0.05;
        monkActor.leftFoot.position.z = 0.02 + stride * 0.09;
        monkActor.rightFoot.position.z = 0.02 - stride * 0.09;
        monkActor.leftArm.rotation.x = 0.35 - stride * 0.35;
        monkActor.rightArm.rotation.x = 0.35 + stride * 0.35;
      } else {
        monkActor.rig.position.y *= 0.85;
        monkActor.leftFoot.position.z = 0.02;
        monkActor.rightFoot.position.z = 0.02;
        monkActor.leftArm.rotation.x = 0.35;
        monkActor.rightArm.rotation.x = 0.35;
        monkActor.headGroup.rotation.y = Math.sin(t * 1.1) * 0.14;
      }

      // Phát hiện Chú Tiểu đang đứng gần Cửa nào nhất để hiện nút "🚪 Vào Cửa X"
      let closestZone = null;
      let closestDist = state.isSpecialFloor ? 2.1 : 1.45;
      Object.values(getActiveWaypoints()).forEach((wp) => {
        if (!wp.zone) return;
        const d = Math.hypot(wp.x - walk.x, wp.z - walk.z);
        if (d < closestDist) {
          closestDist = d;
          closestZone = wp.zone;
        }
      });
      if (closestZone !== state.nearZone) {
        state.nearZone = closestZone;
        updateControlsUi();
      }
    }

    state.zoneMeshes.forEach((info, zone) => {
      const isHighlightLift = state.hoveredZone === zone || state.nearZone === zone;
      const targetY = isHighlightLift ? 0.16 : 0;
      info.group.position.y += (targetY - info.group.position.y) * 0.18;
      if (info.isHi) {
        const pin = info.group.getObjectByName("hiPin");
        if (pin) pin.position.y = info.cabH + 0.65 + Math.sin(t * 5) * 0.15;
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

    mountEl.innerHTML = `<div class="stage-loading">🏛️ Đang dựng không gian Tầng 3D...</div>`;

    try {
      THREE = await loadThree();
      if (disposed) return;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf7efe1);

      const w = Math.max(260, mountEl.clientWidth || 400);
      const h = Math.max(360, mountEl.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);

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

  function syncFloorHeaderLabels() {
    const doorDesc = state.isSpecialFloor ? "4 Cửa (4 Dãi)" : "11 Cửa";
    if (titleEl) titleEl.textContent = `${state.sheetName} • ${doorDesc}`;
    const stageRoot = mountEl && mountEl.closest(".floor-3d-stage");
    const tipEl = stageRoot && stageRoot.querySelector(".d3d-legend-tip");
    if (tipEl) {
      tipEl.textContent = state.isSpecialFloor
        ? "Kéo xoay 3D • Chạm trực tiếp vào 4 Cửa (I – IV / 4 Dãi) để bước vào tủ 3D"
        : "Kéo xoay 3D • Chạm trực tiếp vào Cửa I – XI để bước vào tủ 3D";
    }
  }

  async function openFloor(floor, { forceRefresh = false, spawnAtStairs = false, walkToZone = null, autoEnter = false, focusStt = null } = {}) {
    state.floor = String(floor);
    state.sheetName = `Tầng ${state.floor}`;
    state.isSpecialFloor = appStore.isSpecialFloor(state.floor);
    renderFloorSelect();
    syncFloorHeaderLabels();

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
      state.isSpecialFloor = Boolean(data.isSpecialFloor) || appStore.isSpecialFloor(state.floor);
      state.lastSlots = data.slots || [];
      syncFloorHeaderLabels();
      if (statusEl) statusEl.hidden = true;

      computeZoneStats(state.sheetName, state.lastSlots);
      buildFloor3DScene({ spawnAtStairs });
      resetView();

      const wpMap = getActiveWaypoints();
      if (walkToZone && wpMap[walkToZone]) {
        walkMonkToDoor(walkToZone, { autoEnter, focusStt });
      }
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
      openFloor(floorSelectEl.value, { spawnAtStairs: true });
    });
  }

  return {
    openFloor,
    walkMonkToDoor,
    travelFloorViaStairs,
    getCurrentFloor: () => state.floor,
    setActive(isActive) {
      active = Boolean(isActive);
      if (!active) {
        walk.keys.up = walk.keys.down = walk.keys.left = walk.keys.right = false;
      }
      if (active && ready) resize();
    },
    setSearchHighlights(records = []) {
      state.highlightKeys.clear();
      records.forEach((rec) => {
        const loc = parseLocation(rec.khuVuc, rec.stt);
        if (!loc.tang) return;
        state.highlightKeys.add(normalizeSlotKey(loc.tang, rec.stt));
      });
      if (ready && state.lastSlots && state.lastSlots.length) {
        computeZoneStats(state.sheetName, state.lastSlots);
        buildFloor3DScene({ preserveMonkPos: true });
      }
    }
  };
}
