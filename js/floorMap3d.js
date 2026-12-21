import * as ConfigModule from "./config.js?v=4.14";
import { clearAllCaches, fetchFloorMap } from "./api.js?v=4.14";
import { normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];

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

/**
 * Vẽ mặt trên của mỗi khối Cửa 3D theo đúng tỉ lệ ngang/dọc thật:
 * - Tên CỬA I..XI
 * - Số ô Trống / Tổng (hoặc ★ khớp tìm kiếm)
 * - Biểu đồ thanh màu Trống / Đã ĐK / Sinh phần / Thủy táng / Khác y hệt bản 2D!
 */
function makeCabinetTopTexture(THREE, zone, stats, { worldW, worldD }) {
  const aspect = worldW / Math.max(0.1, worldD);
  const c = document.createElement("canvas");
  if (aspect >= 1) {
    c.width = 440;
    c.height = Math.max(200, Math.round(440 / aspect));
  } else {
    c.height = 440;
    c.width = Math.max(220, Math.round(440 * aspect));
  }
  const W = c.width;
  const H = c.height;
  const ctx = c.getContext("2d");

  const isHi = stats.hi > 0;
  ctx.fillStyle = isHi ? "#8a2c0f" : "#5d2e17";
  ctx.fillRect(0, 0, W, H);

  // Khung viền nổi bật
  ctx.strokeStyle = isHi ? "#fde047" : "#d99b26";
  ctx.lineWidth = isHi ? 12 : 8;
  ctx.strokeRect(5, 5, W - 10, H - 10);

  // Chữ "Cửa" nhỏ góc trên trái ở Cửa I giống 2D
  if (zone === "I") {
    ctx.fillStyle = "#ffd700";
    ctx.font = "italic bold 22px Georgia, serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("Cửa", 18, 14);
  }

  // Số La Mã Cửa I..XI lớn rõ
  const titleSize = Math.round(Math.min(W * 0.28, H * 0.34, 72));
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${titleSize}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(zone, W / 2, H * 0.34);

  // Dòng thống kê Trống / Tổng
  const subSize = Math.round(Math.min(W * 0.095, H * 0.135, 26));
  ctx.fillStyle = isHi ? "#fef08a" : "#ffeaa7";
  ctx.font = `bold ${subSize}px 'Segoe UI', Roboto, sans-serif`;
  const subTxt = isHi
    ? `★ ${stats.hi} | Trống: ${stats.g}`
    : `Trống: ${stats.g} / ${stats.total}`;
  ctx.fillText(subTxt, W / 2, H * 0.63);

  // Thanh biểu đồ 5 màu (Trống / Đã ĐK / Sinh phần / Thủy táng / Khác) y hệt 2D
  if (stats.total > 0) {
    const padX = Math.round(W * 0.08);
    const barW = W - padX * 2;
    const barH = Math.max(18, Math.round(H * 0.11));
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

    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, barY, barW, barH);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Vẽ mặt tiền tủ (hướng ra Lối đi) thể hiện trực quan các hàng kệ thực tế của Cửa đó
 */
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

  // Tỉ lệ màu thực tế của cửa để tô các ô thu nhỏ
  const total = Math.max(1, stats.total);
  const gEnd = stats.g / total;
  const rEnd = gEnd + stats.r / total;
  const bEnd = rEnd + stats.b / total;
  const yEnd = bEnd + stats.y / total;

  let idx = 0;
  const totalCells = rows * cols;
  for (let r = 0; r < rows; r++) {
    const py = pad + r * rowH;
    // Thanh kệ vàng mảnh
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
 * Chú Tiểu 3D chuẩn chiều cao 1m70 đứng trên Lối đi để làm chuẩn tỉ lệ với toàn bộ 11 tủ Cửa trên tầng
 */
function buildWalkwayMonk170(THREE, heightM = 1.70) {
  const grp = new THREE.Group();
  const rig = new THREE.Group();
  grp.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.6 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.76 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2 });

  [-0.08, 0.08].forEach((fx) => {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.19), sandalMat);
    foot.position.set(fx, 0.028, 0.02);
    rig.add(foot);
  });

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

  const hands = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), skinMat);
  hands.scale.set(0.85, 1.1, 0.7);
  hands.position.set(0, 1.04, 0.21);
  rig.add(hands);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 18), skinMat);
  head.position.y = 1.525;
  head.castShadow = true;
  rig.add(head);

  [-0.055, 0.055].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), eyeMat);
    eye.position.set(ex, 1.54, 0.16);
    rig.add(eye);
  });

  rig.scale.setScalar(heightM / 1.70);
  return grp;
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
  onSelectDoor,
  onClickMonk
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
    isSpecialFloor: false,
    zoneStats: new Map(), // zone -> { total, g, r, b, y, o, hi, numShelves, maxCol }
    highlightKeys: new Set(),
    clickableZones: [],
    clickableMonkMeshes: [],
    zoneMeshes: new Map(),
    hoveredZone: null
  };

  const orbit = {
    yaw: 0,
    pitch: 0.90,
    dist: 15.8,
    goalYaw: 0,
    goalPitch: 0.90,
    goalDist: 15.8,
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
    ALL_ZONES.forEach((z) =>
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

  function buildFloor3DScene() {
    if (!THREE || !floorGroup) return;
    clearGroup(floorGroup);
    state.clickableZones = [];
    state.clickableMonkMeshes = [];
    state.zoneMeshes.clear();
    state.hoveredZone = null;

    const snap = appStore.getSnapshot();
    const personCm = Number(snap.personHeightCm) || 170;
    const shelfCm = Number(snap.shelfHeightCm) || 11;
    const baseCm = Number(snap.baseHeightCm) || 10;
    const personM = personCm / 100; // Chuẩn Chú Tiểu 1m70 (1.70 đơn vị)

    // Vật liệu kiến trúc mặt bằng tầng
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

    // 1. Sàn tầng chính (12.8m x 8.9m)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.5, 0.30, BOARD_D + 0.5), slabMat);
    slab.position.y = -0.15;
    slab.receiveShadow = true;
    floorGroup.add(slab);

    const grid = new THREE.GridHelper(Math.max(BOARD_W, BOARD_D), 24, 0xd8c8b0, 0xe5d9c5);
    grid.scale.set(1, 1, BOARD_D / BOARD_W);
    grid.position.y = 0.005;
    floorGroup.add(grid);

    // Viền tường bao thấp quanh chu vi tầng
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

    // 2. GIẾNG TRỜI trung tâm (mở sâu xuống dưới + lan can gỗ viền vàng)
    const sky = pctRectToWorld({ l: 34.2, t: 31.5, w: 35.5, h: 32.5 });
    const skyShaftMat = new THREE.MeshStandardMaterial({ color: 0xcab596, roughness: 0.92 });
    const skyShaft = new THREE.Mesh(new THREE.BoxGeometry(sky.worldW, 1.4, sky.worldD), skyShaftMat);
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

    // Lan can cao 0.90m (tỉ lệ thực so với Chú Tiểu 1m70!)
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

    // 3. VÁCH TƯỜNG (cao ~2.25m theo chuẩn Chú Tiểu 1m70)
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

    // 4. CẦU THANG 3D ĐI TỪ DƯỚI LÊN (hố cầu thang âm dưới sàn y = -1.6m -> bước lên mặt sàn y = 0.0m!)
    const stairRect = pctRectToWorld({ l: 3.2, t: 19.2, w: 15.5, h: 18.2 });
    const numSteps = 8;
    const stepD = stairRect.worldD / numSteps;
    const totalDrop = 1.60;

    // Giếng hố cầu thang tối nhẹ bên dưới sàn để thấy rõ bậc đi từ tầng dưới lên
    const stairPit = new THREE.Mesh(
      new THREE.BoxGeometry(stairRect.worldW + 0.06, totalDrop + 0.1, stairRect.worldD + 0.06),
      new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 })
    );
    stairPit.position.set(stairRect.cx, -(totalDrop / 2) - 0.18, stairRect.cz);
    floorGroup.add(stairPit);

    // Các bậc thang đi TỪ DƯỚI (s = 0 sâu nhất -1.45m) LÊN TỚI SÀN TẦNG NÀY (s = numSteps-1 tại y = 0.0m)
    for (let s = 0; s < numSteps; s++) {
      const topY = -totalDrop + ((s + 1) / numSteps) * totalDrop; // bậc cuối = 0.00m bằng mặt sàn!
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
      floorGroup.add(step);
    }

    // Lan can bảo vệ mép hố cầu thang (trừ lối bước lên ở phía dưới/phải)
    const stairRailH = 0.85;
    [
      [stairRect.worldW + 0.12, 0.07, 0.08, stairRect.cx, stairRailH, stairRect.cz - stairRect.worldD / 2],
      [0.08, 0.07, stairRect.worldD, stairRect.cx - stairRect.worldW / 2, stairRailH, stairRect.cz]
    ].forEach(([w, h, d, x, y, z]) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
      r.position.set(x, y, z);
      floorGroup.add(r);
    });
    // Cột lan can cầu thang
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
      wm.position.set(wx, 0.02, wz);
      floorGroup.add(wm);
    });

    // 6. CHÚ TIỂU 3D CHUẨN CHIỀU CAO 1m70 ĐỨNG TRÊN LỐI ĐI (thay thế Chú Tiểu góc phải & nhấn để hỏi!)
    const walkwayMonk = buildWalkwayMonk170(THREE, personM);
    walkwayMonk.position.set(-1.35, 0, -2.05);
    walkwayMonk.rotation.y = 0.55;
    walkwayMonk.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData = { isMonk: true };
        state.clickableMonkMeshes.push(obj);
      }
    });
    floorGroup.add(walkwayMonk);

    // 7. 11 KHỐI TỦ CỬA 3D (I -> XI) — CHIỀU CAO MỖI TỦ TÍNH ĐÚNG THEO SỐ KỆ THỰC TẾ SO VỚI CHÚ TIỂU 1m70!
    // (1m70 tương ứng Kệ N = kệ thứ 14; tủ 19 kệ A..S cao ~2.19m, tủ ít kệ thấp hơn tương ứng!)
    ALL_ZONES.forEach((zone) => {
      const rect = ZONE_RECTS[zone];
      if (!rect) return;
      const { cx, cz, worldW, worldD } = pctRectToWorld(rect);
      const stats = state.zoneStats.get(zone) || {
        total: 0, g: 0, r: 0, b: 0, y: 0, o: 0, hi: 0, numShelves: 0, maxCol: 0
      };
      const isHi = stats.hi > 0;

      // Chiều cao thực tế của tủ theo số kệ có (lấy Chú Tiểu 1m7 = Kệ N làm chuẩn!)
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

      // BoxGeometry faces: [+X (East), -X (West), +Y (Top), -Y (Bottom), +Z (South), -Z (North)]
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

      // MẶT TRÊN TỦ: hiển thị RÕ RÀNG tên Cửa + Trống/Tổng + Biểu đồ thanh 5 màu (KHÔNG bị mái vàng đè lên!)
      const topTex = makeCabinetTopTexture(THREE, zone, stats, { worldW, worldD });
      const topPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(worldW - 0.04, worldD - 0.04),
        new THREE.MeshBasicMaterial({ map: topTex })
      );
      topPlane.rotation.x = -Math.PI / 2;
      topPlane.position.y = cabH + 0.015;
      topPlane.userData = { zone };
      zGroup.add(topPlane);
      state.clickableZones.push(topPlane);

      // 4 thanh viền vàng mảnh bọc quanh mép trên tủ (rỗng giữa nên không bao giờ che bảng biểu đồ!)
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

      // Mũi tên vàng nhấp nháy phía trên nếu Cửa này có kết quả tìm kiếm khớp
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
    const hits = raycaster.intersectObjects(state.clickableZones, false);
    if (!hits.length) return null;
    const zone = (hits[0].object.userData && hits[0].object.userData.zone) || null;
    return zone ? { type: "zone", zone } : null;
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
      orbit.goalPitch = clamp(orbit.goalPitch + dy * 0.007, 0.30, 1.48);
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
        if (hit.type === "zone" && onSelectDoor) {
          onSelectDoor({ floor: state.floor, zone: hit.zone });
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
        orbit.goalDist = clamp(orbit.goalDist + e.deltaY * 0.01, 8.5, 25);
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
          orbit.goalDist = clamp(orbit.goalDist + delta * 0.035, 8.5, 25);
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
    orbit.goalPitch = 0.90;
    orbit.goalDist = 15.8;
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
    camera.lookAt(0, 0.55, 0);

    state.zoneMeshes.forEach((info, zone) => {
      const targetY = state.hoveredZone === zone ? 0.18 : 0;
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
      state.isSpecialFloor = Boolean(data.isSpecialFloor) || appStore.isSpecialFloor(state.floor);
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
