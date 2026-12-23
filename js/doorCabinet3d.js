import * as ConfigModule from "./config.js?v=4.15";
import { fetchFloorMap } from "./api.js?v=4.14";
import { normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];
const FLOOR6_ZONES = ConfigModule.FLOOR6_ZONES || ["I", "II", "III", "IV"];
const FLOOR6_DAI_BY_ZONE = ConfigModule.FLOOR6_DAI_BY_ZONE || { I: "A", II: "B", III: "C", IV: "D" };
const SHELVES_BOTTOM_TO_TOP = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

const STATUS_STYLE = {
  g: { fill: "#27ae60", border: "#1e8449", text: "#ffffff", label: "Trống" },
  r: { fill: "#d94336", border: "#a93226", text: "#ffffff", label: "Đã đăng ký" },
  b: { fill: "#2980b9", border: "#1f618d", text: "#ffffff", label: "Sinh phần" },
  y: { fill: "#f1c40f", border: "#b7950b", text: "#1f2937", label: "Thủy táng" },
  o: { fill: "#7f8c8d", border: "#566573", text: "#ffffff", label: "Khác" }
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function unpackCompactSlot(sheetName, isSpecialFloor, row, currentYear) {
  const stt = String(row[0] || "").trim();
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
  const hoTen = String(row[2] || "");
  const status = String(row[3] || "");
  const phapDanh = String(row[4] || "");
  const tuoi = String(row[5] || "");
  const matAL = String(row[6] || "");
  const matDL = String(row[7] || "");
  const ngayGui = String(row[8] || "");
  const phiStr = String(row[9] || "");
  const viengCot = String(row[10] || "");
  const photoId = String(row[11] || "");
  const photoMod = String(row[12] || "");
  const photoSig = String(row[13] || "");
  const phiNum = parseInt(phiStr, 10);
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

function makeCabinetSignTexture(THREE, title, subtitle, maxAniso = 8) {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 200;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#5c1414";
  ctx.fillRect(0, 0, 1280, 200);
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 1260, 180);

  ctx.fillStyle = "#fef08a";
  ctx.font = "bold 74px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 640, 76);

  ctx.fillStyle = "#fde68a";
  ctx.font = "600 36px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(subtitle, 640, 146);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeSmallLabelTexture(THREE, text, { bg = "#4a1212", fg = "#fef08a", border = "#d99b26", w = 160, h = 112, fontSize = 62, maxAniso = 8 } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }
  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize}px 'Segoe UI', Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Vẽ toàn bộ mặt lưới các ô (A1..S19) siêu sắc nét (2x HiDPI)
 */
function buildCabinetGridFaceTexture(THREE, { activeShelves, maxCol, shelfMap, floor, highlightKeys, focusNorm, maxAniso = 8 }) {
  const cellPxW = maxCol > 24 ? 92 : 128;
  const cellPxH = 88;
  const gapPx = 6;
  const padPx = 10;
  const numShelves = activeShelves.length;

  const canvasW = padPx * 2 + maxCol * cellPxW + (maxCol - 1) * gapPx;
  const canvasH = padPx * 2 + numShelves * cellPxH + (numShelves - 1) * gapPx;

  const c = document.createElement("canvas");
  c.width = Math.min(4096, canvasW);
  c.height = Math.min(4096, canvasH);
  const scaleX = c.width / canvasW;
  const scaleY = c.height / canvasH;
  const ctx = c.getContext("2d");
  ctx.scale(scaleX, scaleY);

  ctx.fillStyle = "#3b120e";
  ctx.fillRect(0, 0, canvasW, canvasH);

  for (let shelfIdx = 0; shelfIdx < numShelves; shelfIdx++) {
    const ke = activeShelves[shelfIdx];
    const rowFromTop = numShelves - 1 - shelfIdx;
    const py = padPx + rowFromTop * (cellPxH + gapPx);
    const colMap = shelfMap.get(ke);

    for (let col = 1; col <= maxCol; col++) {
      const px = padPx + (col - 1) * (cellPxW + gapPx);
      if (!colMap || !colMap.has(col)) {
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(px, py, cellPxW, cellPxH);
        continue;
      }

      const rawSlot = colMap.get(col);
      const slotKey = normalizeSlotKey(floor, rawSlot.stt);
      const isFocus = (focusNorm && slotKey === focusNorm) || highlightKeys.has(slotKey);
      const st = STATUS_STYLE[rawSlot.colorCode] || STATUS_STYLE.o;

      ctx.fillStyle = isFocus ? "#facc15" : st.fill;
      ctx.beginPath();
      ctx.roundRect(px, py, cellPxW, cellPxH, 9);
      ctx.fill();

      ctx.strokeStyle = isFocus ? "#fffbeb" : st.border;
      ctx.lineWidth = isFocus ? 7 : 3;
      ctx.stroke();

      ctx.fillStyle = isFocus ? "#7c1414" : st.text;
      const label = `${ke}${col}`;
      ctx.font = `bold ${label.length >= 4 ? 32 : 38}px 'Segoe UI', Roboto, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, px + cellPxW / 2, py + cellPxH / 2 + 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Thẻ tên nhỏ gọn nổi trên đúng ô người cần tìm (độ phân giải cao sắc nét)
 */
function makeCompactNameTagTexture(THREE, { stt, hoTen, phapDanh }) {
  const c = document.createElement("canvas");
  c.width = 960;
  c.height = 300;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, 960, 300);

  ctx.fillStyle = "#fffdf5";
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.roundRect(14, 12, 932, 232, 34);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#eab308";
  ctx.beginPath();
  ctx.moveTo(450, 244);
  ctx.lineTo(510, 244);
  ctx.lineTo(480, 290);
  ctx.closePath();
  ctx.fill();

  const title = (hoTen || phapDanh || stt).toUpperCase();
  ctx.fillStyle = "#7c1414";
  const fontSz = title.length > 24 ? 44 : title.length > 18 ? 50 : 56;
  ctx.font = `800 ${fontSz}px 'Segoe UI', Roboto, Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title.slice(0, 30), 480, 96);

  const subParts = [`Ô ${stt}`];
  if (phapDanh && hoTen) subParts.push(`PD: ${phapDanh}`);
  ctx.fillStyle = "#4a3f38";
  ctx.font = "700 38px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(subParts.join(" • ").slice(0, 38), 480, 182);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMonkBubbleTexture(THREE, title = "🙏 Thí chủ tìm ai?", sub = "Chạm để gõ hoặc nói tên") {
  const c = document.createElement("canvas");
  c.width = 880;
  c.height = 280;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 880, 280);

  ctx.fillStyle = "#fffdf5";
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(16, 14, 848, 206, 44);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#eab308";
  ctx.beginPath();
  ctx.moveTo(408, 220);
  ctx.lineTo(472, 220);
  ctx.lineTo(440, 268);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#7c1414";
  ctx.font = "bold 62px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 440, 88);

  ctx.fillStyle = "#5c4434";
  ctx.font = "700 40px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(sub, 440, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dựng Chú Tiểu 3D toàn thân đứng thẳng bên cạnh tủ (không che ô, không vẽ thước số xanh)
 * Đỉnh đầu được căn chỉnh chính xác bằng targetTopY (ngang kệ N) + bong bóng thoại "🙏 Thí chủ tìm ai?"
 */
function buildStandingMonk3D(THREE, targetTopY) {
  const outer = new THREE.Group();
  const rig = new THREE.Group();
  outer.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.6 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.5 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.76 });
  const robeDarkMat = new THREE.MeshStandardMaterial({ color: 0x6b3b14, roughness: 0.8 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.25 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2 });
  const beadMat = new THREE.MeshStandardMaterial({ color: 0x5c2c12, roughness: 0.35, metalness: 0.2 });

  // Dựng theo chiều cao chuẩn 1.70 đơn vị (y = 0.00 -> đỉnh đầu y = 1.70)
  const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.055, 0.20), sandalMat);
  leftFoot.position.set(-0.08, 0.028, 0.03);
  leftFoot.castShadow = true;
  rig.add(leftFoot);

  const rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.055, 0.20), sandalMat);
  rightFoot.position.set(0.08, 0.028, 0.03);
  rightFoot.castShadow = true;
  rig.add(rightFoot);

  // Thân áo tràng nâu mềm mại
  const lowerRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.265, 0.82, 22), robeMat);
  lowerRobe.position.y = 0.465;
  lowerRobe.castShadow = true;
  rig.add(lowerRobe);

  const upperRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.175, 0.43, 22), robeMat);
  upperRobe.position.y = 1.08;
  upperRobe.castShadow = true;
  rig.add(upperRobe);

  // Vai bo tròn tự nhiên (tránh đỉnh trụ sắc cạnh)
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.205, 20, 14), robeMat);
  shoulders.scale.set(1.08, 0.52, 0.88);
  shoulders.position.y = 1.28;
  rig.add(shoulders);

  // Đai áo quanh eo
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 22), robeDarkMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.91;
  rig.add(belt);

  // Cổ áo chữ V màu vàng
  const colL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.03), sashMat);
  colL.position.set(-0.052, 1.22, 0.168);
  colL.rotation.z = -0.36;
  rig.add(colL);

  const colR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.03), sashMat);
  colR.position.set(0.052, 1.22, 0.168);
  colR.rotation.z = 0.36;
  rig.add(colR);

  // Chuỗi tràng hạt đeo cổ
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), beadMat);
    bead.position.set(Math.sin(a) * 0.155, 1.30 - Math.cos(a) * 0.055, Math.cos(a) * 0.155);
    rig.add(bead);
  }

  // Hai tay chắp niệm Phật trang nghiêm trước ngực (vung nhẹ khi bước đi)
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.33, 6, 12), robeMat);
  leftArm.position.set(-0.18, 1.07, 0.10);
  leftArm.rotation.z = -0.36;
  leftArm.rotation.x = 0.45;
  rig.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.33, 6, 12), robeMat);
  rightArm.position.set(0.18, 1.07, 0.10);
  rightArm.rotation.z = 0.36;
  rightArm.rotation.x = 0.45;
  rig.add(rightArm);

  const handsGroup = new THREE.Group();
  handsGroup.position.set(0, 1.04, 0.24);
  rig.add(handsGroup);
  [-0.025, 0.025].forEach((hx) => {
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
    palm.scale.set(0.55, 1.2, 0.85);
    palm.position.set(hx, 0, 0);
    handsGroup.add(palm);
  });

  // Cổ & Đầu tròn hiền hòa (tâm y = 1.525, bán kính 0.175 -> đỉnh đầu đúng y = 1.70)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.08, 12), skinMat);
  neck.position.y = 1.355;
  rig.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.525, 0);
  rig.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 22, 22), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  [-0.17, 0.17].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), skinMat);
    ear.scale.set(0.6, 1.15, 0.7);
    ear.position.set(ex, -0.01, 0);
    headGroup.add(ear);
  });

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), eyeMat);
  eyeL.position.set(-0.058, 0.015, 0.16);
  headGroup.add(eyeL);

  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), eyeMat);
  eyeR.position.set(0.058, 0.015, 0.16);
  headGroup.add(eyeR);

  [-0.092, 0.092].forEach((bx) => {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), blushMat);
    blush.scale.set(1.2, 0.7, 0.35);
    blush.position.set(bx, -0.025, 0.153);
    headGroup.add(blush);
  });

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.035, 0.006, 6, 12, Math.PI * 0.85),
    new THREE.MeshBasicMaterial({ color: 0x993d2b })
  );
  smile.position.set(0, -0.044, 0.163);
  smile.rotation.z = Math.PI * 1.075;
  headGroup.add(smile);

  // Co giãn toàn thân sao cho đỉnh đầu Chú Tiểu (1m7) ngang chính xác targetTopY (Kệ N)
  const scaleFactor = targetTopY / 1.70;
  rig.scale.setScalar(scaleFactor);

  // Bong bóng thoại "🙏 Thí chủ tìm ai?" gọn sắc nét, KHÔNG chạm vào trụ kệ S/R/Q và không bị cắt mép trái
  const bubbleTex = makeMonkBubbleTexture(THREE, "🙏 Thí chủ tìm ai?", "Chạm để gõ hoặc nói tên");
  const bubbleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false, toneMapped: false })
  );
  bubbleSprite.scale.set(0.76, 0.245, 1);
  bubbleSprite.position.set(0, targetTopY + 0.25, 0.08);
  bubbleSprite.renderOrder = 22;
  outer.add(bubbleSprite);

  return { outer, rig, headGroup, leftFoot, rightFoot, leftArm, rightArm, bubbleSprite };
}

export function createDoorCabinet3DController({
  stageEl,
  mountEl,
  titleEl,
  zoneSelectEl,
  prevZoneBtnEl,
  nextZoneBtnEl,
  floorUpBtnEl,
  floorDownBtnEl,
  backBtnEl,
  backFloorBtnEl,
  resetBtnEl,
  controlsEl,
  hudEl,
  appStore,
  onBackToTower,
  onBackToFloor,
  onOpenSlotCard,
  onClickMonk,
  onMonkPresenceChange
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let cabinetGroup = null;
  let monkObj = null;
  let infoSprite = null;
  let infoSpritePop = 1;
  let highlightFrame = null;
  let rafId = 0;
  let active = false;
  let ready = false;
  let initStarted = false;
  let disposed = false;
  let cachedFloorData = null;

  const state = {
    floor: null,
    sheetName: "",
    zone: "I",
    isSpecialFloor: false,
    slotsByKey: new Map(),
    clickableSlots: [],
    clickableMonkMeshes: [],
    floorMesh: null,
    gridMesh: null,
    activeShelves: [],
    maxCol: 1,
    shelfMap: null,
    focusNorm: null,
    hasStandingMonk: false,
    highlightKeys: new Set(),
    cabWidth: 2.8,
    cabHeight: 2.3,
    monkTopY: 1.7
  };

  const view = {
    x: -0.36,
    y: 1.25,
    z: 3.6,
    goalX: -0.36,
    goalY: 1.25,
    goalZ: 3.6,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
    lookTargetY: 1.4
  };

  // Trạng thái bước đi của Chú Tiểu 1m7 trước tủ Cửa 3D (đi lại gần = tự phóng to, lùi ra = thu nhỏ!)
  const monkWalk = {
    x: -2.0,
    z: 0.08,
    homeX: -2.0,
    homeZ: 0.08,
    yaw: 0.25,
    targetYaw: 0.25,
    arriveYaw: null,
    lookAtY: null,
    targetPos: null,
    onArrive: null,
    runningToSlot: false,
    arrivedAtSlot: false,
    focusItem: null,
    camZoom: 0, // 0 = toàn cảnh tủ, 1 = phóng sát rõ từng ô
    followActive: false,
    keys: { up: false, down: false, left: false, right: false }
  };

  function getActiveZones(floorVal = state.floor) {
    const isSpec = state.isSpecialFloor || appStore.isSpecialFloor(floorVal);
    return isSpec ? FLOOR6_ZONES : ALL_ZONES;
  }

  function getZoneTitleLabel(zone = state.zone, floorVal = state.floor) {
    const isSpec = state.isSpecialFloor || appStore.isSpecialFloor(floorVal);
    const dai = isSpec ? FLOOR6_DAI_BY_ZONE[zone] : "";
    return dai ? `Cửa ${zone} (Dãi ${dai})` : `Cửa ${zone}`;
  }

  function setMonkBubbleVisible(visible) {
    if (!monkObj || !monkObj.bubbleSprite) return;
    monkObj.bubbleSprite.visible = Boolean(visible);
  }

  function setMonkBubble(title = "🙏 Thí chủ tìm ai?", sub = "Chạm để gõ hoặc nói tên") {
    if (!THREE || !monkObj || !monkObj.bubbleSprite) return;
    const mat = monkObj.bubbleSprite.material;
    if (mat.map) mat.map.dispose();
    mat.map = makeMonkBubbleTexture(THREE, title, sub);
    mat.needsUpdate = true;
  }

  function syncMonkBubbleForFoundState() {
    if (!monkObj || !monkObj.bubbleSprite) return;
    if (!monkWalk.arrivedAtSlot) return;
    const silent = appStore.getSnapshot().monkSilentAfterFound !== false;
    if (silent) {
      setMonkBubbleVisible(false);
    } else {
      setMonkBubble("🙏 Thí chủ tìm ai?", "Chạm để tìm tên khác");
      setMonkBubbleVisible(true);
    }
  }

  function refreshCabinetGridTexture(focusNorm = null) {
    if (!THREE || !state.gridMesh || !state.shelfMap || !state.activeShelves.length) return;
    state.focusNorm = focusNorm;
    const maxAniso = renderer ? Math.min(16, renderer.capabilities.getMaxAnisotropy()) : 8;
    const newTex = buildCabinetGridFaceTexture(THREE, {
      activeShelves: state.activeShelves,
      maxCol: state.maxCol,
      shelfMap: state.shelfMap,
      floor: state.floor,
      highlightKeys: state.highlightKeys,
      focusNorm,
      maxAniso
    });
    const mat = state.gridMesh.material;
    if (mat.map) mat.map.dispose();
    mat.map = newTex;
    mat.needsUpdate = true;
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

  function renderZoneSelect() {
    if (!zoneSelectEl) return;
    const zones = getActiveZones();
    const isSpec = state.isSpecialFloor || appStore.isSpecialFloor(state.floor);
    zoneSelectEl.innerHTML = zones
      .map((z) => {
        const dai = isSpec && FLOOR6_DAI_BY_ZONE[z] ? ` (Dãi ${FLOOR6_DAI_BY_ZONE[z]})` : "";
        return `<option value="${z}"${z === state.zone ? " selected" : ""}>Cửa ${z}${dai}</option>`;
      })
      .join("");
  }

  function clearFocusTag() {
    if (infoSprite && scene) {
      scene.remove(infoSprite);
      if (infoSprite.material.map) infoSprite.material.map.dispose();
      infoSprite.material.dispose();
      infoSprite = null;
    }
    if (highlightFrame) highlightFrame.visible = false;
    monkWalk.runningToSlot = false;
    monkWalk.arrivedAtSlot = false;
    monkWalk.focusItem = null;
    monkWalk.onArrive = null;
    monkWalk.arriveYaw = null;
    monkWalk.lookAtY = null;
    setMonkBubble("🙏 Thí chủ tìm ai?", "Chạm để gõ hoặc nói tên");
    setMonkBubbleVisible(true);
  }

  function getFullCabinetDist() {
    const totalW = state.cabWidth + (state.isSpecialFloor ? 1.0 : 2.15);
    const fitW = totalW * 0.90;
    const fitH = (state.cabHeight + 0.72) * 1.44;
    return clamp(Math.max(fitW, fitH), 2.9, 8.2);
  }

  function showSearchedSlotTag(item) {
    if (infoSprite && scene) {
      scene.remove(infoSprite);
      if (infoSprite.material.map) infoSprite.material.map.dispose();
      infoSprite.material.dispose();
      infoSprite = null;
    }
    if (!item || !THREE || !scene) return;

    const rec = item.detail && item.detail.record ? item.detail.record : null;
    if (highlightFrame) {
      highlightFrame.position.set(item.x, item.y, 0.045);
      highlightFrame.visible = true;
    }

    if (rec && (rec.hoTen || rec.phapDanh)) {
      const tex = makeCompactNameTagTexture(THREE, {
        stt: item.stt,
        hoTen: rec.hoTen,
        phapDanh: rec.phapDanh
      });
      infoSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })
      );
      infoSpritePop = 0.05;
      infoSprite.scale.set(0.92 * infoSpritePop, 0.29 * infoSpritePop, 1);
      infoSprite.position.set(item.x, item.y + 0.24, 0.22);
      infoSprite.renderOrder = 20;
      scene.add(infoSprite);
    }

    view.lookTargetY = item.y;
  }

  function zoomCameraToSlot(item, standX = null) {
    if (!item) return;
    const aspect = camera && camera.aspect ? camera.aspect : 1.3;
    const zoomZ = aspect < 1.0 ? 2.45 : 1.95;
    const maxX = Math.max(1.5, state.cabWidth * 0.62);
    const desiredX =
      standX !== null && state.hasStandingMonk
        ? (item.x * 0.68 + standX * 0.32)
        : item.x;
    view.goalX = clamp(desiredX, -maxX, maxX);
    view.goalY = clamp(item.y + 0.08, 0.58, Math.max(1.2, state.cabHeight + 0.05));
    view.goalZ = zoomZ;
    const fullDist = getFullCabinetDist();
    monkWalk.camZoom = clamp((fullDist - zoomZ) / Math.max(0.5, fullDist - 1.85), 0, 1);
  }

  function runMonkToSlotAndZoom(item) {
    if (!item || !THREE || !scene) return;

    // Hiện khung phát sáng ở ô đích ngay để thí chủ thấy Chú Tiểu đang chạy tới đúng ô nào
    if (highlightFrame) {
      highlightFrame.position.set(item.x, item.y, 0.045);
      highlightFrame.visible = true;
    }

    if (!state.hasStandingMonk || !monkObj) {
      showSearchedSlotTag(item);
      zoomCameraToSlot(item, null);
      return;
    }

    // Nếu bật im lặng sau khi tìm thấy thì bong bóng sẽ ẩn đi nên đứng gọn gần ô; nếu giữ bong bóng thì nhích ra thêm khi ngang đầu
    const silentAfterFound = appStore.getSnapshot().monkSilentAfterFound !== false;
    const nearHeadHeight = !silentAfterFound && Math.abs(item.y + 0.24 - (state.monkTopY + 0.25)) < 0.38;
    const sideOffset = nearHeadHeight ? 0.72 : 0.54;
    const minX = -state.cabWidth / 2 - 0.88;
    const maxX = state.cabWidth / 2 + 0.78;
    let standX = item.x - sideOffset;
    let standSide = -1; // đứng bên trái ô
    if (standX < minX) {
      standX = clamp(item.x + sideOffset, minX, maxX);
      standSide = 1; // đứng bên phải ô
    }
    const standZ = 0.36;
    const arriveYaw = standSide < 0 ? 0.58 : -0.58;

    monkWalk.runningToSlot = true;
    monkWalk.arrivedAtSlot = false;
    monkWalk.focusItem = item;
    monkWalk.followActive = false;
    monkWalk.arriveYaw = arriveYaw;
    monkWalk.lookAtY = item.y;
    monkWalk.targetPos = { x: standX, z: standZ };

    const shortLabel = `${item.ke}${item.soNum}`;
    setMonkBubble(`🏃 Đang chạy tới ô ${shortLabel}...`, "Vui lòng chờ giây lát");
    setMonkBubbleVisible(true);

    // Nếu camera đang phóng quá sát chỗ cũ thì hơi lùi nhẹ để nhìn rõ Chú Tiểu chạy sang ô mới
    const fullDist = getFullCabinetDist();
    const runViewDist = clamp(fullDist * 0.78, 2.8, fullDist);
    if (view.goalZ < runViewDist - 0.15) {
      view.goalZ = runViewDist;
    }
    view.goalY = clamp(state.cabHeight * 0.52, 0.95, 2.0);

    monkWalk.onArrive = () => {
      monkWalk.runningToSlot = false;
      monkWalk.arrivedAtSlot = true;
      monkWalk.targetYaw = arriveYaw;
      syncMonkBubbleForFoundState();
      showSearchedSlotTag(item);
      zoomCameraToSlot(item, standX);
    };
  }

  function resetCameraToFullCabinet({ snapImmediate = false } = {}) {
    monkWalk.followActive = false;
    monkWalk.runningToSlot = false;
    monkWalk.arrivedAtSlot = false;
    monkWalk.focusItem = null;
    monkWalk.onArrive = null;
    monkWalk.arriveYaw = null;
    monkWalk.lookAtY = null;
    monkWalk.targetPos = null;
    monkWalk.camZoom = 0;
    monkWalk.x = monkWalk.homeX;
    monkWalk.z = monkWalk.homeZ;
    monkWalk.targetYaw = 0.25;
    if (monkObj && monkObj.outer) {
      monkObj.outer.position.set(monkWalk.x, 0, monkWalk.z);
    }
    setMonkBubble("🙏 Thí chủ tìm ai?", "Chạm để gõ hoặc nói tên");
    setMonkBubbleVisible(true);
    // Căn chỉnh gọn đủ cả Chú Tiểu 1m7 + bong bóng thoại bên trái lẫn toàn bộ tủ không cắt mép
    view.goalX = state.isSpecialFloor ? 0 : -0.36;
    view.goalY = clamp(state.cabHeight * 0.54, 0.95, 2.2);
    view.goalZ = getFullCabinetDist();
    if (snapImmediate) {
      view.x = view.goalX;
      view.y = view.goalY;
      view.z = view.goalZ;
    }
  }

  function buildCabinet3D(slots, focusStt = null) {
    if (!THREE || !cabinetGroup) return;
    clearGroup(cabinetGroup);
    state.gridMesh = null;
    clearFocusTag();
    state.slotsByKey.clear();
    state.clickableSlots = [];

    if (hudEl) {
      hudEl.hidden = true;
      hudEl.innerHTML = "";
    }

    const snap = appStore.getSnapshot();
    const shelfHeightCm = Number(snap.shelfHeightCm) || 11;
    const baseHeightCm = Number(snap.baseHeightCm) || 10;

    // Lọc các ô thuộc đúng Cửa hiện tại
    const shelfMap = new Map();
    let maxCol = 0;
    const currentYear = new Date().getFullYear();

    (slots || []).forEach((slot) => {
      const isCompact = Array.isArray(slot);
      const stt = isCompact ? String(slot[0] || "").trim() : String(slot.s || "").trim();
      const colorCode = isCompact ? String(slot[1] || "o").trim() : String(slot.c || "o").trim();
      if (!stt) return;
      const loc = parseLocation(state.sheetName, stt);
      if (!loc.isParsed || loc.cua !== state.zone || !loc.soNum) return;

      if (loc.soNum > maxCol) maxCol = loc.soNum;
      if (!shelfMap.has(loc.ke)) shelfMap.set(loc.ke, new Map());
      shelfMap.get(loc.ke).set(loc.soNum, {
        stt,
        colorCode,
        detail: isCompact ? unpackCompactSlot(state.sheetName, state.isSpecialFloor, slot, currentYear) : null
      });
    });

    const activeShelves = [];
    SHELVES_BOTTOM_TO_TOP.forEach((ke) => {
      if (shelfMap.has(ke)) activeShelves.push(ke);
    });
    shelfMap.forEach((_, ke) => {
      if (!activeShelves.includes(ke)) activeShelves.push(ke);
    });

    const numShelves = Math.max(1, activeShelves.length);
    maxCol = Math.max(1, maxCol);

    const isVerticalCabinet = !state.isSpecialFloor && numShelves > 1;
    const baseM = baseHeightCm / 100;
    const shelfM = isVerticalCabinet ? Math.max(0.095, shelfHeightCm / 100) : 0.24;
    const cellW = maxCol > 24 ? 0.135 : 0.155;
    const gridW = maxCol * cellW;
    const gridH = numShelves * shelfM;
    const cabW = gridW + 0.24;
    const cabH = baseM + gridH + 0.12;
    state.cabWidth = cabW;
    state.cabHeight = cabH;

    // Sàn gạch chùa & vách tường phía sau
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xe9dfd0, roughness: 0.84 });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(16, cabW + 10), 10), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, 0, 2.5);
    floorMesh.receiveShadow = true;
    cabinetGroup.add(floorMesh);
    state.floorMesh = floorMesh;

    const gridHelper = new THREE.GridHelper(Math.max(14, cabW + 8), 28, 0xd4c3aa, 0xe0d2bd);
    gridHelper.position.set(0, 0.002, 2.0);
    cabinetGroup.add(gridHelper);

    const backWallMat = new THREE.MeshStandardMaterial({ color: 0xf7efe1, roughness: 0.92 });
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(16, cabW + 10), Math.max(5.5, cabH + 2.5)),
      backWallMat
    );
    backWall.position.set(0, Math.max(2.7, cabH * 0.6), -0.18);
    cabinetGroup.add(backWall);

    // Khung tủ gỗ sơn son thếp vàng
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c1914, roughness: 0.55, metalness: 0.12 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.7 });
    const backBoardMat = new THREE.MeshStandardMaterial({ color: 0x3b120e, roughness: 0.78 });

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.08), backBoardMat);
    backBoard.position.set(0, cabH / 2, -0.04);
    cabinetGroup.add(backBoard);

    if (baseM > 0.01) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.10, baseM, 0.20), woodMat);
      plinth.position.set(0, baseM / 2, 0.02);
      plinth.castShadow = true;
      cabinetGroup.add(plinth);
    }

    // 2 Cột trụ đỏ hai bên tủ + mái viền vàng trên đỉnh
    const pillarGeo = new THREE.BoxGeometry(0.14, cabH + 0.08, 0.22);
    [-cabW / 2 - 0.04, cabW / 2 + 0.04].forEach((px) => {
      const p = new THREE.Mesh(pillarGeo, woodMat);
      p.position.set(px, cabH / 2, 0.02);
      p.castShadow = true;
      cabinetGroup.add(p);
    });

    const topLintel = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.34, 0.13, 0.26), woodMat);
    topLintel.position.set(0, cabH + 0.055, 0.03);
    cabinetGroup.add(topLintel);

    const topGold = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.38, 0.032, 0.28), goldMat);
    topGold.position.set(0, cabH + 0.13, 0.03);
    cabinetGroup.add(topGold);

    const maxAniso = renderer ? Math.min(16, renderer.capabilities.getMaxAnisotropy()) : 8;

    // Bảng tên Cửa phía trên tủ
    const signW = clamp(cabW * 0.70, 1.45, 3.1);
    const daiTitle = !isVerticalCabinet && activeShelves.length
      ? `DÃI ${activeShelves.join("/")}`
      : (state.isSpecialFloor && FLOOR6_DAI_BY_ZONE[state.zone] ? `DÃI ${FLOOR6_DAI_BY_ZONE[state.zone]}` : "");
    const signTex = makeCabinetSignTexture(
      THREE,
      daiTitle
        ? `CỬA ${state.zone} (${daiTitle}) • ${state.sheetName.toUpperCase()}`
        : `CỬA ${state.zone} • ${state.sheetName.toUpperCase()}`,
      isVerticalCabinet
        ? `Kệ A (dưới) ➔ Kệ ${activeShelves[numShelves - 1]} (trên) • Nhấn vào ô để xem chi tiết`
        : `${state.sheetName} • Cửa ${state.zone}${daiTitle ? ` (${daiTitle})` : ""} • Nhấn vào ô để xem chi tiết`,
      maxAniso
    );
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(signW, 0.32, 0.055),
      new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false })
    );
    signMesh.position.set(0, cabH + 0.34, 0.06);
    cabinetGroup.add(signMesh);

    const focusNorm = focusStt ? normalizeSlotKey(state.floor, focusStt) : null;
    state.activeShelves = activeShelves;
    state.maxCol = maxCol;
    state.shelfMap = shelfMap;
    state.focusNorm = focusNorm;

    // Mặt lưới ô siêu sắc nét (toneMapped: false để màu & chữ luôn trong trẻo)
    const gridTex = buildCabinetGridFaceTexture(THREE, {
      activeShelves,
      maxCol,
      shelfMap,
      floor: state.floor,
      highlightKeys: state.highlightKeys,
      focusNorm,
      maxAniso
    });
    const gridPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(gridW, gridH),
      new THREE.MeshBasicMaterial({ map: gridTex, toneMapped: false })
    );
    gridPlane.position.set(0, baseM + gridH / 2, 0.018);
    cabinetGroup.add(gridPlane);
    state.gridMesh = gridPlane;

    // Nhãn chữ Kệ (A..S) trên trụ trái + hitbox trong suốt cho từng ô để click mở chi tiết ngay
    const hitGeo = new THREE.PlaneGeometry(cellW * 0.94, shelfM * 0.92);
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const startX = -((maxCol - 1) * cellW) / 2;

    let focusTargetItem = null;

    activeShelves.forEach((ke, shelfIdx) => {
      const y = baseM + (shelfIdx + 0.5) * shelfM;

      const keTex = makeSmallLabelTexture(THREE, ke, { w: 128, h: 128, fontSize: 74, maxAniso });
      const kePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.105, Math.min(0.105, shelfM * 0.92)),
        new THREE.MeshBasicMaterial({ map: keTex, toneMapped: false })
      );
      kePlane.position.set(-cabW / 2 - 0.04, y, 0.135);
      cabinetGroup.add(kePlane);

      const colMap = shelfMap.get(ke);
      for (let col = 1; col <= maxCol; col++) {
        if (!colMap.has(col)) continue;
        const rawSlot = colMap.get(col);
        const x = startX + (col - 1) * cellW;
        const slotKey = normalizeSlotKey(state.floor, rawSlot.stt);

        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.set(x, y, 0.025);
        hitMesh.userData = { slotKey };
        cabinetGroup.add(hitMesh);
        state.clickableSlots.push(hitMesh);

        const entry = {
          slotKey,
          stt: rawSlot.stt,
          ke,
          soNum: col,
          colorCode: rawSlot.colorCode,
          detail: rawSlot.detail,
          x,
          y
        };
        state.slotsByKey.set(slotKey, entry);

        const isHi = state.highlightKeys.has(slotKey);
        if (focusNorm && slotKey === focusNorm) {
          focusTargetItem = entry;
        } else if (!focusTargetItem && isHi) {
          focusTargetItem = entry;
        }
      }
    });

    // Nhãn số cột (1..N) dưới chân tủ
    const stepCol = maxCol > 24 ? 2 : 1;
    for (let col = 1; col <= maxCol; col += stepCol) {
      const x = startX + (col - 1) * cellW;
      const numTex = makeSmallLabelTexture(THREE, String(col), {
        bg: "#3b120e",
        fg: "#fde68a",
        border: null,
        w: 128,
        h: 96,
        fontSize: 60,
        maxAniso
      });
      const numMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(cellW * 0.82, 0.082),
        new THREE.MeshBasicMaterial({ map: numTex, toneMapped: false })
      );
      numMesh.position.set(x, Math.max(0.045, baseM * 0.5), 0.125);
      cabinetGroup.add(numMesh);
    }

    // Dựng Chú Tiểu 3D (1m7) đứng GỌN BÊN CẠNH TRÁI TỦ (KHÔNG che bất kỳ ô nào!)
    // Đầu Chú Tiểu căn chỉnh chính xác ngang Kệ N!
    if (monkObj && monkObj.outer) {
      scene.remove(monkObj.outer);
      monkObj = null;
    }
    state.clickableMonkMeshes = [];
    state.hasStandingMonk = false;

    if (isVerticalCabinet) {
      // Chuẩn Chú Tiểu 1m70: đỉnh đầu luôn tương ứng đúng cao độ Kệ N (kệ thứ 14 kể từ A)
      // kể cả khi cửa đó ít hơn 14 kệ (tủ thấp hơn Chú Tiểu) hay đủ 19 kệ A..S (tủ cao hơn Chú Tiểu)!
      const targetTopY = baseM + 13.92 * shelfM;
      state.monkTopY = targetTopY;

      monkObj = buildStandingMonk3D(THREE, targetTopY);
      // Đứng cách trụ trái đủ thoáng để bong bóng thoại không chạm chữ kệ S/R/Q và không bị cắt mép
      monkWalk.homeX = -cabW / 2 - 0.72;
      monkWalk.homeZ = 0.08;
      monkWalk.x = monkWalk.homeX;
      monkWalk.z = monkWalk.homeZ;
      monkWalk.yaw = 0.25;
      monkWalk.targetYaw = 0.25;
      monkWalk.targetPos = null;
      monkWalk.camZoom = 0;
      monkWalk.followActive = false;
      monkObj.outer.position.set(monkWalk.x, 0, monkWalk.z);
      monkObj.outer.rotation.y = monkWalk.yaw;
      monkObj.outer.traverse((obj) => {
        if (obj.isMesh || obj.isSprite) {
          obj.userData = { isMonk: true };
          state.clickableMonkMeshes.push(obj);
        }
      });
      scene.add(monkObj.outer);
      state.hasStandingMonk = true;
    }
    if (onMonkPresenceChange) onMonkPresenceChange(state.hasStandingMonk);

    // Khung phát sáng mảnh cho ô người cần tìm
    if (!highlightFrame) {
      highlightFrame = new THREE.Mesh(
        new THREE.BoxGeometry(cellW * 1.04, shelfM * 1.06, 0.025),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 })
      );
      highlightFrame.visible = false;
      scene.add(highlightFrame);
    } else {
      highlightFrame.geometry.dispose();
      highlightFrame.geometry = new THREE.BoxGeometry(cellW * 1.04, shelfM * 1.06, 0.025);
      highlightFrame.visible = false;
    }

    resetCameraToFullCabinet({ snapImmediate: Boolean(focusTargetItem) });

    // Khi tìm thấy tên ở 1 ô cụ thể: Chú Tiểu chạy tới đứng cạnh ô rồi phóng to camera vào ô!
    if (focusTargetItem) {
      runMonkToSlotAndZoom(focusTargetItem);
    }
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
      const visibleMonkMeshes = state.clickableMonkMeshes.filter((obj) => obj.visible);
      const monkHits = visibleMonkMeshes.length ? raycaster.intersectObjects(visibleMonkMeshes, false) : [];
      if (monkHits.length) return { type: "monk" };
    }
    const hits = raycaster.intersectObjects(state.clickableSlots, false);
    if (hits.length) {
      const key = hits[0].object.userData && hits[0].object.userData.slotKey;
      const item = key ? state.slotsByKey.get(key) : null;
      if (item) return { type: "slot", item };
    }
    if (state.hasStandingMonk && state.floorMesh) {
      const fHits = raycaster.intersectObject(state.floorMesh, false);
      if (fHits.length && fHits[0].point.z >= 0.05 && fHits[0].point.z <= 3.5) {
        return { type: "walk", point: fHits[0].point };
      }
    }
    return null;
  }

  function bindPointerControls(canvas) {
    canvas.addEventListener("pointerdown", (e) => {
      view.dragging = true;
      view.moved = false;
      view.downX = e.clientX;
      view.downY = e.clientY;
      view.lastX = e.clientX;
      view.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!view.dragging) {
        const hover = raycastTarget(e.clientX, e.clientY);
        canvas.style.cursor = hover ? "pointer" : "grab";
        return;
      }
      const dx = e.clientX - view.lastX;
      const dy = e.clientY - view.lastY;
      if (Math.hypot(e.clientX - view.downX, e.clientY - view.downY) > 8) {
        view.moved = true;
      }
      view.lastX = e.clientX;
      view.lastY = e.clientY;

      const panSpeed = view.goalZ * 0.0017;
      const maxX = Math.max(1.5, state.cabWidth * 0.62);
      if (monkWalk.runningToSlot) {
        monkWalk.runningToSlot = false;
      }
      view.goalX = clamp(view.goalX - dx * panSpeed, -maxX, maxX);
      view.goalY = clamp(view.goalY + dy * panSpeed, 0.35, Math.max(2.6, state.cabHeight + 0.6));
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!view.dragging) return;
      view.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
      if (!view.moved) {
        const hit = raycastTarget(e.clientX, e.clientY);
        if (!hit) return;
        if (hit.type === "monk") {
          if (onClickMonk) onClickMonk();
          return;
        }
        // Nhấn trực tiếp vào bất kỳ ô nào -> mở ngay thẻ chi tiết giống như bản 2D!
        if (hit.type === "slot" && hit.item && onOpenSlotCard) {
          onOpenSlotCard({
            floor: state.floor,
            sheetName: state.sheetName,
            stt: hit.item.stt,
            detail: hit.item.detail
          });
          return;
        }
        if (hit.type === "walk" && hit.point) {
          const minX = -state.cabWidth / 2 - 0.95;
          const maxX = state.cabWidth / 2 + 0.85;
          monkWalk.runningToSlot = false;
          monkWalk.onArrive = null;
          monkWalk.arriveYaw = null;
          monkWalk.lookAtY = null;
          monkWalk.targetPos = {
            x: clamp(hit.point.x, minX, maxX),
            z: clamp(hit.point.z, 0.08, 2.2)
          };
          monkWalk.followActive = false;
        }
      }
    });

    canvas.addEventListener("pointercancel", () => {
      view.dragging = false;
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        view.goalZ = clamp(view.goalZ + e.deltaY * 0.004, 1.15, 9.0);
        const fullDist = clamp(Math.max((state.cabWidth + 2.15) * 0.9, (state.cabHeight + 0.72) * 1.44), 3.0, 8.2);
        monkWalk.camZoom = clamp((fullDist - view.goalZ) / Math.max(0.5, fullDist - 1.85), 0, 1);
      },
      { passive: false }
    );

    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          view.dragging = false;
          view.pinchDist = Math.hypot(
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
        if (e.touches.length === 2 && view.pinchDist > 0) {
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          const delta = view.pinchDist - dist;
          view.pinchDist = dist;
          view.goalZ = clamp(view.goalZ + delta * 0.015, 1.15, 9.0);
          const fullDist = clamp(Math.max((state.cabWidth + 2.15) * 0.9, (state.cabHeight + 0.72) * 1.44), 3.0, 8.2);
          monkWalk.camZoom = clamp((fullDist - view.goalZ) / Math.max(0.5, fullDist - 1.85), 0, 1);
        }
      },
      { passive: true }
    );

    canvas.addEventListener("touchend", () => {
      view.pinchDist = 0;
    });
  }

  function resize() {
    if (!renderer || !camera || !mountEl) return;
    const w = Math.max(260, mountEl.clientWidth || 400);
    const h = Math.max(360, mountEl.clientHeight || 480);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // Điều khiển Chú Tiểu 1m7 đi dọc trước tủ (▲ tiến gần tủ = phóng to rõ ô, ▼ lùi ra = thu nhỏ toàn cảnh)
  function handleKey(e, isDown) {
    if (!active || !state.hasStandingMonk) return;
    const tag = (e.target && e.target.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const k = e.key.toLowerCase();
    if (k === "arrowup" || k === "w") {
      monkWalk.keys.up = isDown;
      if (isDown) { monkWalk.targetPos = null; monkWalk.runningToSlot = false; monkWalk.onArrive = null; monkWalk.arriveYaw = null; monkWalk.lookAtY = null; monkWalk.followActive = true; e.preventDefault(); }
    } else if (k === "arrowdown" || k === "s") {
      monkWalk.keys.down = isDown;
      if (isDown) { monkWalk.targetPos = null; monkWalk.runningToSlot = false; monkWalk.onArrive = null; monkWalk.arriveYaw = null; monkWalk.lookAtY = null; monkWalk.followActive = true; e.preventDefault(); }
    } else if (k === "arrowleft" || k === "a") {
      monkWalk.keys.left = isDown;
      if (isDown) { monkWalk.targetPos = null; monkWalk.runningToSlot = false; monkWalk.onArrive = null; monkWalk.arriveYaw = null; monkWalk.lookAtY = null; monkWalk.followActive = true; e.preventDefault(); }
    } else if (k === "arrowright" || k === "d") {
      monkWalk.keys.right = isDown;
      if (isDown) { monkWalk.targetPos = null; monkWalk.runningToSlot = false; monkWalk.onArrive = null; monkWalk.arriveYaw = null; monkWalk.lookAtY = null; monkWalk.followActive = true; e.preventDefault(); }
    }
  }
  window.addEventListener("keydown", (e) => handleKey(e, true));
  window.addEventListener("keyup", (e) => handleKey(e, false));

  if (controlsEl) {
    const bindHold = (dirAttr, keyName) => {
      const btn = controlsEl.querySelector(`[data-d3d-move="${dirAttr}"]`);
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        monkWalk.targetPos = null;
        monkWalk.runningToSlot = false;
        monkWalk.onArrive = null;
        monkWalk.arriveYaw = null;
        monkWalk.lookAtY = null;
        monkWalk.followActive = true;
        monkWalk.keys[keyName] = true;
      };
      const stop = () => {
        monkWalk.keys[keyName] = false;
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

    // Cập nhật bước đi của Chú Tiểu 1m7 (bằng phím D-pad/WASD hoặc click trực tiếp lên nền gạch!)
    if (monkObj && monkObj.outer) {
      const moveX = (monkWalk.keys.right ? 1 : 0) - (monkWalk.keys.left ? 1 : 0);
      const moveZ = (monkWalk.keys.down ? 1 : 0) - (monkWalk.keys.up ? 1 : 0); // ▲ tiến sát tủ (-Z), ▼ lùi ra (+Z)
      let isMoving = false;

      if (moveX !== 0 || moveZ !== 0) {
        isMoving = true;
        const speed = 1.85;
        const len = Math.hypot(moveX, moveZ) || 1;
        const vx = (moveX / len) * speed * dt;
        const vz = (moveZ / len) * speed * dt;

        const minX = -state.cabWidth / 2 - 0.95;
        const maxX = state.cabWidth / 2 + 0.85;
        monkWalk.x = clamp(monkWalk.x + vx, minX, maxX);
        monkWalk.z = clamp(monkWalk.z + vz, 0.08, 2.2);
        if (moveZ !== 0) {
          monkWalk.camZoom = clamp(monkWalk.camZoom - moveZ * 0.85 * dt, 0, 1);
        }
        monkWalk.targetYaw = Math.atan2(vx, vz);

        if (monkWalk.followActive) {
          const fullDist = clamp(Math.max((state.cabWidth + 2.15) * 0.9, (state.cabHeight + 0.72) * 1.44), 3.0, 8.2);
          const zoomDist = fullDist - monkWalk.camZoom * (fullDist - 1.85);
          const focusX = clamp(monkWalk.x + 0.42, -state.cabWidth * 0.48, state.cabWidth * 0.48);
          view.goalX = focusX;
          view.goalZ = clamp(zoomDist, 1.8, fullDist);
          view.goalY = clamp(state.cabHeight * 0.52, 0.95, 2.0);
        }
      } else if (monkWalk.targetPos) {
        const dx = monkWalk.targetPos.x - monkWalk.x;
        const dz = monkWalk.targetPos.z - monkWalk.z;
        const dist = Math.hypot(dx, dz);
        const speed = monkWalk.runningToSlot ? 2.85 : 2.4;
        const step = speed * dt;
        if (dist <= step) {
          monkWalk.x = monkWalk.targetPos.x;
          monkWalk.z = monkWalk.targetPos.z;
          monkWalk.targetPos = null;
          if (monkWalk.onArrive) {
            const cb = monkWalk.onArrive;
            monkWalk.onArrive = null;
            cb();
          }
        } else {
          monkWalk.x += (dx / dist) * step;
          monkWalk.z += (dz / dist) * step;
          monkWalk.targetYaw = Math.atan2(dx, dz);
          isMoving = true;
          // Khi Chú Tiểu đang chạy tới ô tìm thấy, camera lia mượt bám theo bước chạy trước khi phóng to!
          if (monkWalk.runningToSlot && !view.dragging) {
            const maxX = Math.max(1.5, state.cabWidth * 0.62);
            const targetItemX = monkWalk.focusItem ? monkWalk.focusItem.x : monkWalk.x;
            view.goalX = clamp(monkWalk.x * 0.7 + targetItemX * 0.3, -maxX, maxX);
          }
        }
      }

      if (isMoving) {
        const freq = monkWalk.runningToSlot ? 17 : 14;
        const bounce = monkWalk.runningToSlot ? 0.044 : 0.032;
        const stride = Math.sin(t * freq);
        monkObj.rig.position.y = Math.abs(stride) * bounce;
        if (monkObj.leftFoot && monkObj.rightFoot) {
          monkObj.leftFoot.position.z = 0.03 + stride * 0.085;
          monkObj.rightFoot.position.z = 0.03 - stride * 0.085;
        }
        if (monkObj.leftArm && monkObj.rightArm) {
          monkObj.leftArm.rotation.x = 0.45 - stride * 0.36;
          monkObj.rightArm.rotation.x = 0.45 + stride * 0.36;
        }
      } else {
        monkObj.rig.position.y *= 0.85;
        if (monkObj.leftFoot && monkObj.rightFoot) {
          monkObj.leftFoot.position.z = 0.03;
          monkObj.rightFoot.position.z = 0.03;
        }
        if (monkObj.leftArm && monkObj.rightArm) {
          monkObj.leftArm.rotation.x = 0.45;
          monkObj.rightArm.rotation.x = 0.45;
        }
        if (monkObj.headGroup) {
          monkObj.headGroup.rotation.y = Math.sin(t * 0.9) * 0.10;
          if (monkWalk.lookAtY !== null) {
            const eyeY = state.monkTopY - 0.16;
            const tiltX = clamp((eyeY - monkWalk.lookAtY) * 0.28, -0.35, 0.35);
            monkObj.headGroup.rotation.x += (tiltX - monkObj.headGroup.rotation.x) * 0.12;
          } else {
            monkObj.headGroup.rotation.x = Math.sin(t * 1.4) * 0.03;
          }
        }
        // Khi dừng bước, hướng mặt về phía ô đang tìm (hoặc xoay nhẹ về tủ và người xem)
        monkWalk.targetYaw =
          monkWalk.arriveYaw !== null
            ? monkWalk.arriveYaw
            : monkWalk.x > 0
              ? -0.32
              : 0.28;
      }

      let diffY = (monkWalk.targetYaw - monkWalk.yaw + Math.PI) % (Math.PI * 2);
      if (diffY < 0) diffY += Math.PI * 2;
      monkWalk.yaw += (diffY - Math.PI) * 0.16;

      monkObj.outer.position.set(monkWalk.x, 0, monkWalk.z);
      monkObj.outer.rotation.y = monkWalk.yaw;
    }

    if (infoSprite && infoSpritePop < 1) {
      infoSpritePop = Math.min(1, infoSpritePop + dt * 5.2);
      const ease = 1 - Math.pow(1 - infoSpritePop, 3);
      infoSprite.scale.set(0.92 * ease, 0.29 * ease, 1);
    }

    view.x += (view.goalX - view.x) * 0.12;
    view.y += (view.goalY - view.y) * 0.12;
    view.z += (view.goalZ - view.z) * 0.12;
    camera.position.set(view.x, view.y, view.z);
    camera.lookAt(view.x, view.y * 0.96, 0);

    if (highlightFrame && highlightFrame.visible) {
      const pulse = 1 + Math.sin(t * 5) * 0.07;
      highlightFrame.scale.set(pulse, pulse, 1);
    }

    renderer.render(scene, camera);
  }

  async function ensureInitialized() {
    if (ready || initStarted || disposed) return;
    initStarted = true;

    if (!supportsWebGL()) {
      mountEl.innerHTML = `<div class="stage-error">Trình duyệt chưa hỗ trợ WebGL 3D.</div>`;
      return;
    }

    mountEl.innerHTML = `<div class="stage-loading">🚪 Đang mở mô hình Cửa 3D...</div>`;

    try {
      THREE = await loadThree();
      if (disposed) return;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf6efe2);

      const w = Math.max(260, mountEl.clientWidth || 400);
      const h = Math.max(360, mountEl.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 40);

      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;

      mountEl.innerHTML = "";
      renderer.domElement.className = "t3d-canvas";
      mountEl.appendChild(renderer.domElement);

      const hemi = new THREE.HemisphereLight(0xfffbeb, 0x9c826d, 1.05);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xfff5dc, 1.2);
      key.position.set(2.5, 4.5, 4.8);
      key.castShadow = true;
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xfde68a, 0.45);
      fill.position.set(-3, 2.5, 3);
      scene.add(fill);

      cabinetGroup = new THREE.Group();
      scene.add(cabinetGroup);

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

  async function openDoor({ floor, zone = "I", focusStt = null, forceRefresh = false } = {}) {
    const nextFloor = String(floor);
    const isSpecNext = appStore.isSpecialFloor(nextFloor);
    const validZones = isSpecNext ? FLOOR6_ZONES : ALL_ZONES;
    const rawZone = String(zone || "").toUpperCase();
    const nextZone = validZones.includes(rawZone) ? rawZone : "I";

    // Nếu đang đứng sẵn trước ĐÚNG Cửa & Tầng này và tìm ô mới: không dựng lại cả tủ,
    // chỉ xóa dấu cũ rồi cho Chú Tiểu chạy thẳng từ vị trí hiện tại tới ô mới và phóng to!
    const sameDoorLoaded =
      !forceRefresh &&
      ready &&
      cachedFloorData &&
      cachedFloorData.ok &&
      state.floor === nextFloor &&
      state.zone === nextZone &&
      state.slotsByKey.size > 0;

    state.floor = nextFloor;
    state.zone = nextZone;
    state.isSpecialFloor = isSpecNext;
    renderZoneSelect();
    if (titleEl) {
      titleEl.textContent = `${state.sheetName || "Tầng " + state.floor} • ${getZoneTitleLabel(state.zone, state.floor)}`;
    }
    if (backFloorBtnEl) {
      backFloorBtnEl.textContent = `🏛️ Tầng ${state.floor}`;
    }

    active = true;
    await ensureInitialized();
    resize();

    if (!ready) return;

    if (sameDoorLoaded) {
      if (hudEl) {
        hudEl.hidden = true;
        hudEl.innerHTML = "";
      }
      clearFocusTag();
      const focusNorm = focusStt ? normalizeSlotKey(state.floor, focusStt) : null;
      refreshCabinetGridTexture(focusNorm);
      let targetItem = focusNorm ? state.slotsByKey.get(focusNorm) || null : null;
      if (!targetItem && !focusNorm) {
        for (const [k, entry] of state.slotsByKey.entries()) {
          if (state.highlightKeys.has(k)) {
            targetItem = entry;
            break;
          }
        }
      }
      if (targetItem) {
        runMonkToSlotAndZoom(targetItem);
      } else {
        resetCameraToFullCabinet();
      }
      return;
    }

    state.sheetName = `Tầng ${state.floor}`;
    if (titleEl) {
      titleEl.textContent = `Tầng ${state.floor} • ${getZoneTitleLabel(state.zone, state.floor)}`;
    }

    if (hudEl) {
      hudEl.hidden = false;
      hudEl.innerHTML = `<div class="d3d-hud-card"><div class="d3d-hud-sub">⏳ Đang tải dữ liệu tủ Tầng ${escapeHtml(state.floor)} • Cửa ${escapeHtml(state.zone)}...</div></div>`;
    }

    try {
      const data = await fetchFloorMap(state.floor, { forceRefresh });
      if (data && data.settings) appStore.applyServerSettings(data.settings);
      if (!data || !data.ok) {
        if (hudEl) {
          hudEl.innerHTML = `<div class="d3d-hud-card"><div class="d3d-hud-sub" style="color:#b91c1c;">${escapeHtml((data && data.msg) || "Không tải được dữ liệu cửa này.")}</div></div>`;
        }
        return;
      }

      cachedFloorData = data;
      state.sheetName = data.sheetName || `Tầng ${state.floor}`;
      state.isSpecialFloor = Boolean(data.isSpecialFloor) || appStore.isSpecialFloor(state.floor);
      renderZoneSelect();
      if (titleEl) {
        titleEl.textContent = `${state.sheetName} • ${getZoneTitleLabel(state.zone, state.floor)}`;
      }
      buildCabinet3D(data.slots || [], focusStt);
    } catch {
      if (hudEl) {
        hudEl.innerHTML = `<div class="d3d-hud-card"><div class="d3d-hud-sub" style="color:#b91c1c;">Không thể kết nối máy chủ để tải dữ liệu cửa.</div></div>`;
      }
    }
  }

  if (backBtnEl) {
    backBtnEl.addEventListener("click", () => {
      active = false;
      if (onBackToTower) onBackToTower();
    });
  }

  if (backFloorBtnEl) {
    backFloorBtnEl.addEventListener("click", () => {
      active = false;
      if (onBackToFloor && state.floor) onBackToFloor(state.floor);
    });
  }

  if (resetBtnEl) {
    resetBtnEl.addEventListener("click", () => resetCameraToFullCabinet());
  }

  function stepZone(delta) {
    const zones = getActiveZones();
    const idx = Math.max(0, zones.indexOf(state.zone));
    const nextIdx = (idx + delta + zones.length) % zones.length;
    state.zone = zones[nextIdx];
    renderZoneSelect();
    if (titleEl) titleEl.textContent = `${state.sheetName || "Tầng " + state.floor} • ${getZoneTitleLabel(state.zone, state.floor)}`;
    if (cachedFloorData && cachedFloorData.ok) {
      buildCabinet3D(cachedFloorData.slots || [], null);
    } else if (state.floor) {
      openDoor({ floor: state.floor, zone: state.zone });
    }
  }

  function stepFloor(delta) {
    const snap = appStore.getSnapshot();
    const total = Math.max(1, Math.min(12, Number(snap.totalFloors) || 6));
    let next = (parseInt(state.floor, 10) || 1) + delta;
    while (next >= 1 && next <= total) {
      if (appStore.canEnterFloor(next)) {
        const nextZones = appStore.isSpecialFloor(next) ? FLOOR6_ZONES : ALL_ZONES;
        const targetZone = nextZones.includes(state.zone) ? state.zone : "I";
        openDoor({ floor: String(next), zone: targetZone });
        return;
      }
      next += delta;
    }
    if (delta < 0 && onBackToTower) {
      active = false;
      onBackToTower();
    }
  }

  if (prevZoneBtnEl) prevZoneBtnEl.addEventListener("click", () => stepZone(-1));
  if (nextZoneBtnEl) nextZoneBtnEl.addEventListener("click", () => stepZone(1));
  if (floorUpBtnEl) floorUpBtnEl.addEventListener("click", () => stepFloor(1));
  if (floorDownBtnEl) floorDownBtnEl.addEventListener("click", () => stepFloor(-1));

  if (zoneSelectEl) {
    zoneSelectEl.addEventListener("change", () => {
      state.zone = zoneSelectEl.value;
      if (titleEl) {
        titleEl.textContent = `${state.sheetName || "Tầng " + state.floor} • ${getZoneTitleLabel(state.zone, state.floor)}`;
      }
      if (cachedFloorData && cachedFloorData.ok) {
        buildCabinet3D(cachedFloorData.slots || [], null);
      } else if (state.floor) {
        openDoor({ floor: state.floor, zone: state.zone });
      }
    });
  }

  appStore.subscribe(() => {
    if (monkWalk.arrivedAtSlot) {
      syncMonkBubbleForFoundState();
    }
  });

  return {
    openDoor,
    hasStandingMonk: () => Boolean(state.hasStandingMonk),
    setActive(isActive) {
      active = Boolean(isActive);
      if (!active) {
        monkWalk.keys.up = monkWalk.keys.down = monkWalk.keys.left = monkWalk.keys.right = false;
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
      // Xóa ngay thẻ tên nổi & khung sáng của lần tìm cũ và vẽ lại lưới tủ hiện tại
      clearFocusTag();
      if (ready && state.gridMesh && state.shelfMap) {
        refreshCabinetGridTexture(null);
      }
    }
  };
}
