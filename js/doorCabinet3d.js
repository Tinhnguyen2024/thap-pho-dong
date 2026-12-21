import * as ConfigModule from "./config.js?v=4.14";
import { fetchFloorMap } from "./api.js?v=4.14";
import { normalizeSlotKey, parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const ALL_ZONES = ConfigModule.ALL_ZONES || [
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"
];
const SHELVES_BOTTOM_TO_TOP = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

const STATUS_HEX = {
  g: 0x27ae60, // Trống
  r: 0xd94336, // Đã ĐK
  b: 0x2980b9, // Sinh phần
  y: 0xeab308, // Thủy táng
  o: 0x7f8c8d  // Khác
};

const STATUS_LABEL = {
  g: "Trống",
  r: "Đã đăng ký",
  b: "Sinh phần",
  y: "Thủy táng",
  o: "Khác"
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function formatCmToMeters(cm) {
  const n = Math.max(0, Math.round(Number(cm) || 0));
  const m = Math.floor(n / 100);
  const rem = n % 100;
  return `${m}m${String(rem).padStart(2, "0")}`;
}

function describeHeightVsPerson(slotCm, personCm) {
  const ratio = personCm > 0 ? slotCm / personCm : 0.5;
  const diff = Math.round(slotCm - personCm);
  if (diff > 18) return `Cao hơn đầu Chú Tiểu ${formatCmToMeters(personCm)} (+${diff}cm)`;
  if (diff >= -8) return `Ngang đầu Chú Tiểu ${formatCmToMeters(personCm)}`;
  if (ratio >= 0.80) return `Ngang vai / mắt Chú Tiểu ${formatCmToMeters(personCm)}`;
  if (ratio >= 0.65) return `Ngang ngực Chú Tiểu ${formatCmToMeters(personCm)}`;
  if (ratio >= 0.48) return `Ngang hông Chú Tiểu ${formatCmToMeters(personCm)}`;
  if (ratio >= 0.28) return `Ngang đầu gối Chú Tiểu ${formatCmToMeters(personCm)}`;
  return `Gần chân đế (thấp dưới gối)`;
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

function makeCabinetSignTexture(THREE, title, subtitle) {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 128;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#5c1414";
  ctx.fillRect(0, 0, 768, 128);
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 756, 116);

  ctx.fillStyle = "#fef08a";
  ctx.font = "bold 44px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 384, 48);

  ctx.fillStyle = "#fde68a";
  ctx.font = "600 22px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(subtitle, 384, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSmallLabelTexture(THREE, text, { bg = "#4a1212", fg = "#fef08a", border = "#d99b26", w = 96, h = 64, fontSize = 34 } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  }
  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize}px 'Segoe UI', Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSlotInfoCardTexture(THREE, { stt, hoTen, phapDanh, statusText, heightCm, personCm, isEmpty }) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 260;
  const ctx = c.getContext("2d");

  ctx.clearRect(0, 0, 640, 260);

  // Thẻ nổi màu kem viền vàng kim có đuôi mũi tên chỉ xuống ô
  ctx.fillStyle = "rgba(255, 253, 245, 0.97)";
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(10, 10, 620, 214, 24);
  ctx.fill();
  ctx.stroke();

  // Đuôi mũi tên dưới đáy thẻ
  ctx.fillStyle = "#eab308";
  ctx.beginPath();
  ctx.moveTo(298, 224);
  ctx.lineTo(342, 224);
  ctx.lineTo(320, 254);
  ctx.closePath();
  ctx.fill();

  // Dải tiêu đề trên
  ctx.fillStyle = isEmpty ? "#166534" : "#8b1e1e";
  ctx.beginPath();
  ctx.roundRect(14, 14, 612, 54, [20, 20, 0, 0]);
  ctx.fill();

  ctx.fillStyle = "#fef08a";
  ctx.font = "bold 28px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`📍 Ô ${stt}`, 34, 42);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`Cao ~${formatCmToMeters(heightCm)}`, 606, 42);

  // Tên người mất hoặc trạng thái ô
  ctx.textAlign = "center";
  if (isEmpty) {
    ctx.fillStyle = "#15803d";
    ctx.font = "bold 38px 'Segoe UI', Roboto, sans-serif";
    ctx.fillText("VỊ TRÍ CÒN TRỐNG", 320, 118);
  } else {
    ctx.fillStyle = "#6d1515";
    const displayName = (hoTen || phapDanh || statusText || "Đã đăng ký").toUpperCase();
    const fitFont = displayName.length > 24 ? 30 : displayName.length > 18 ? 34 : 38;
    ctx.font = `bold ${fitFont}px Georgia, 'Times New Roman', serif`;
    ctx.fillText(displayName.slice(0, 32), 320, 108);

    const sub = phapDanh && hoTen ? `Pháp danh: ${phapDanh}` : (statusText || "");
    if (sub) {
      ctx.fillStyle = "#4a3f38";
      ctx.font = "600 24px 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(sub.slice(0, 38), 320, 148);
    }
  }

  // So sánh chiều cao với Chú Tiểu 1m7
  const cmp = describeHeightVsPerson(heightCm, personCm);
  ctx.fillStyle = "#1e3a5f";
  ctx.font = "bold 23px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(`↕ ${cmp}`, 320, 192);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dựng mô hình Chú Tiểu 3D toàn thân đứng thẳng cao CHÍNH XÁC personHeightM (mặc định 1.70m)
 */
function buildStandingMonk3D(THREE, personHeightM = 1.70) {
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

  // Tỉ lệ cơ thể chuẩn 1.70m (chân ở y=0.00 -> đỉnh đầu y=1.70)
  // Đôi dép & bàn chân (y: 0 -> 0.06)
  [-0.085, 0.085].forEach((fx) => {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.22), sandalMat);
    foot.position.set(fx, 0.03, 0.03);
    foot.castShadow = true;
    rig.add(foot);
  });

  // Tà áo tràng nâu dài từ cổ chân tới vai (y: 0.06 -> 1.32)
  const lowerRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.29, 0.82, 20), robeMat);
  lowerRobe.position.y = 0.47;
  lowerRobe.castShadow = true;
  rig.add(lowerRobe);

  const upperRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.46, 20), robeMat);
  upperRobe.position.y = 1.10;
  upperRobe.castShadow = true;
  rig.add(upperRobe);

  // Đai áo quanh eo (~0.94m)
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.025, 8, 22), robeDarkMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.92;
  rig.add(belt);

  // Cổ áo chữ V màu vàng
  const colL = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.19, 0.03), sashMat);
  colL.position.set(-0.055, 1.24, 0.175);
  colL.rotation.z = -0.38;
  rig.add(colL);

  const colR = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.19, 0.03), sashMat);
  colR.position.set(0.055, 1.24, 0.175);
  colR.rotation.z = 0.38;
  rig.add(colR);

  // Chuỗi tràng hạt đeo cổ
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), beadMat);
    bead.position.set(Math.sin(a) * 0.17, 1.31 - Math.cos(a) * 0.06, Math.cos(a) * 0.17);
    rig.add(bead);
  }

  // Tay trái buông chắp trước ngực
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.22, 1.27, 0);
  rig.add(leftArmPivot);
  const leftSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.36, 6, 12), robeMat);
  leftSleeve.position.set(-0.02, -0.22, 0.08);
  leftSleeve.rotation.x = -0.42;
  leftSleeve.rotation.z = 0.18;
  leftArmPivot.add(leftSleeve);
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
  leftHand.position.set(0.04, -0.40, 0.18);
  leftArmPivot.add(leftHand);

  // Tay phải (có thể nâng lên chỉ về phía ô hũ cốt!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.22, 1.27, 0);
  rightArmPivot.name = "rightArmPivot";
  rig.add(rightArmPivot);
  const rightSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.38, 6, 12), robeMat);
  rightSleeve.position.set(0.02, -0.22, 0.05);
  rightSleeve.rotation.z = -0.15;
  rightArmPivot.add(rightSleeve);
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), skinMat);
  rightHand.position.set(0.04, -0.44, 0.08);
  rightArmPivot.add(rightHand);

  // Cổ & Đầu tròn dễ thương (tâm đầu ở y = 1.52, bán kính 0.18 -> đỉnh đầu đúng y = 1.70m!)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.08, 12), skinMat);
  neck.position.y = 1.35;
  rig.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.52, 0);
  headGroup.name = "headGroup";
  rig.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 22, 22), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  [-0.175, 0.175].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), skinMat);
    ear.scale.set(0.6, 1.15, 0.7);
    ear.position.set(ex, -0.01, 0);
    headGroup.add(ear);
  });

  // Đôi mắt, má hồng, nụ cười (hướng về phía mặt +Z hoặc xoay nhẹ về tủ)
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), eyeMat);
  eyeL.position.set(-0.06, 0.015, 0.165);
  eyeL.name = "eyeL";
  headGroup.add(eyeL);

  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), eyeMat);
  eyeR.position.set(0.06, 0.015, 0.165);
  eyeR.name = "eyeR";
  headGroup.add(eyeR);

  [-0.095, 0.095].forEach((bx) => {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), blushMat);
    blush.scale.set(1.2, 0.7, 0.35);
    blush.position.set(bx, -0.025, 0.158);
    headGroup.add(blush);
  });

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.006, 6, 12, Math.PI * 0.85),
    new THREE.MeshBasicMaterial({ color: 0x993d2b })
  );
  smile.position.set(0, -0.045, 0.168);
  smile.rotation.z = Math.PI * 1.075;
  headGroup.add(smile);

  // Chuẩn hóa tỉ lệ chính xác tuyệt đối bằng personHeightM (VD: 1.70m)
  const scaleFactor = personHeightM / 1.70;
  rig.scale.setScalar(scaleFactor);

  // Thước đo chiều cao 1m70 tinh tế ngay bên trái Chú Tiểu
  const rulerX = -0.34 * scaleFactor;
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.75 });
  const vBar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, personHeightM, 8), lineMat);
  vBar.position.set(rulerX, personHeightM / 2, 0);
  outer.add(vBar);

  const topTick = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 0.014), lineMat);
  topTick.position.set(rulerX + 0.12, personHeightM, 0);
  outer.add(topTick);

  const botTick = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.014), lineMat);
  botTick.position.set(rulerX + 0.05, 0.008, 0);
  outer.add(botTick);

  const hBadgeTex = makeSmallLabelTexture(THREE, formatCmToMeters(Math.round(personHeightM * 100)), {
    bg: "#1e3a8a",
    fg: "#ffffff",
    border: "#93c5fd",
    w: 148,
    h: 56,
    fontSize: 30
  });
  const hBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: hBadgeTex, transparent: true }));
  hBadge.scale.set(0.36, 0.14, 1);
  hBadge.position.set(rulerX, personHeightM + 0.12, 0);
  outer.add(hBadge);

  return { outer, rig, headGroup, rightArmPivot, eyeL, eyeR };
}

export function createDoorCabinet3DController({
  stageEl,
  mountEl,
  titleEl,
  zoneSelectEl,
  backBtnEl,
  resetBtnEl,
  hudEl,
  appStore,
  onBackToTower,
  onOpenSlotCard
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let cabinetGroup = null;
  let monkObj = null;
  let infoSprite = null;
  let highlightFrame = null;
  let heightBeam = null;
  let rafId = 0;
  let active = false;
  let ready = false;
  let initStarted = false;
  let disposed = false;

  const state = {
    floor: null,
    sheetName: "",
    zone: "I",
    isSpecialFloor: false,
    slotsByKey: new Map(), // normalizedKey -> { stt, ke, soNum, colorCode, detail, x, y, heightCm, mesh }
    clickableSlots: [],
    selectedKey: null,
    highlightKeys: new Set(),
    cabWidth: 2.8,
    cabHeight: 2.3,
    personHeightM: 1.7
  };

  // Camera đứng ngay trước cửa (nhìn trực diện vào tủ + chú tiểu 1m7)
  const view = {
    x: 0,
    y: 1.25,
    z: 3.3,
    goalX: 0,
    goalY: 1.25,
    goalZ: 3.3,
    yaw: 0,
    goalYaw: 0,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
    monkGoalX: -1.1,
    monkCurX: -1.1,
    monkLookY: 1.4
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

  function renderZoneSelect() {
    if (!zoneSelectEl) return;
    zoneSelectEl.innerHTML = ALL_ZONES.map(
      (z) => `<option value="${z}"${z === state.zone ? " selected" : ""}>Cửa ${z}</option>`
    ).join("");
  }

  function renderHud() {
    if (!hudEl) return;
    const item = state.selectedKey ? state.slotsByKey.get(state.selectedKey) : null;
    if (!item) {
      hudEl.hidden = true;
      hudEl.innerHTML = "";
      return;
    }

    const snap = appStore.getSnapshot();
    const personCm = Number(snap.personHeightCm) || 170;
    const rec = item.detail && item.detail.record ? item.detail.record : null;
    const isEmpty = !item.detail || item.detail.isEmpty;
    const titleText = isEmpty
      ? `Ô ${item.stt} • Còn trống`
      : `${(rec && (rec.hoTen || rec.phapDanh)) || STATUS_LABEL[item.colorCode] || "Đã đăng ký"}`;
    const subParts = [
      `Ô ${item.stt}`,
      rec && rec.phapDanh && rec.hoTen ? `PD: ${rec.phapDanh}` : "",
      `Cao ~${formatCmToMeters(item.heightCm)}`,
      describeHeightVsPerson(item.heightCm, personCm)
    ].filter(Boolean);

    hudEl.hidden = false;
    hudEl.innerHTML = `
      <div class="d3d-hud-card">
        <div class="d3d-hud-info">
          <div class="d3d-hud-title">${escapeHtml(titleText)}</div>
          <div class="d3d-hud-sub">${escapeHtml(subParts.join(" • "))}</div>
        </div>
        <div class="d3d-hud-btns">
          <button type="button" class="t3d-hud-btn primary" data-d3d-open-card="true">📋 Xem thẻ &amp; ảnh</button>
          <button type="button" class="t3d-hud-close" data-d3d-close-hud="true" aria-label="Đóng">✕</button>
        </div>
      </div>
    `;
  }

  if (hudEl) {
    hudEl.addEventListener("click", (e) => {
      if (e.target.closest("[data-d3d-close-hud]")) {
        hudEl.hidden = true;
        return;
      }
      if (e.target.closest("[data-d3d-open-card]") && state.selectedKey) {
        const item = state.slotsByKey.get(state.selectedKey);
        if (item && onOpenSlotCard) {
          onOpenSlotCard({
            floor: state.floor,
            sheetName: state.sheetName,
            stt: item.stt,
            detail: item.detail
          });
        }
      }
    });
  }

  function updateFocusVisuals(item, { moveCamera = true } = {}) {
    if (!THREE || !scene) return;

    if (infoSprite) {
      scene.remove(infoSprite);
      if (infoSprite.material.map) infoSprite.material.map.dispose();
      infoSprite.material.dispose();
      infoSprite = null;
    }

    if (!item) {
      if (highlightFrame) highlightFrame.visible = false;
      if (heightBeam) heightBeam.visible = false;
      renderHud();
      return;
    }

    const snap = appStore.getSnapshot();
    const personCm = Number(snap.personHeightCm) || 170;
    const rec = item.detail && item.detail.record ? item.detail.record : null;
    const isEmpty = !item.detail || item.detail.isEmpty;

    // 1. Khung viền vàng phát sáng ôm quanh đúng ô được chọn
    if (highlightFrame) {
      highlightFrame.position.set(item.x, item.y, 0.065);
      highlightFrame.visible = true;
    }

    // 2. Đặt Chú Tiểu 1m7 đứng ngay cạnh cột đó (lệch trái/phải 0.55m để không che ô!)
    const preferLeft = item.x - 0.58 >= -state.cabWidth / 2 - 0.35;
    view.monkGoalX = preferLeft ? item.x - 0.58 : item.x + 0.58;
    view.monkLookY = item.y;

    // 3. Tia so sánh độ cao nằm ngang từ ô sang vị trí Chú Tiểu 1m7
    if (heightBeam) {
      const span = Math.abs(item.x - view.monkGoalX);
      heightBeam.scale.set(Math.max(0.15, span), 1, 1);
      heightBeam.position.set((item.x + view.monkGoalX) / 2, item.y, 0.24);
      heightBeam.visible = true;
    }

    // 4. Thẻ thông tin 3D nổi ngay trên ô (hiện tên người cần tìm + chiều cao so với 1m7)
    const tex = makeSlotInfoCardTexture(THREE, {
      stt: item.stt,
      hoTen: rec ? rec.hoTen : "",
      phapDanh: rec ? rec.phapDanh : "",
      statusText: STATUS_LABEL[item.colorCode] || "",
      heightCm: item.heightCm,
      personCm,
      isEmpty
    });
    const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    infoSprite = new THREE.Sprite(spMat);
    infoSprite.scale.set(1.18, 0.48, 1);
    infoSprite.position.set(item.x, item.y + 0.33, 0.34);
    infoSprite.renderOrder = 20;
    scene.add(infoSprite);

    // 5. Camera tiến mượt lại nhìn rõ cả ô + Chú Tiểu 1m7 đang đứng cạnh
    if (moveCamera) {
      view.goalX = (item.x + view.monkGoalX) * 0.5;
      view.goalY = clamp(item.y * 0.55 + state.personHeightM * 0.36, 0.85, state.cabHeight + 0.3);
      view.goalZ = clamp(2.35, 1.85, 4.2);
      view.goalYaw = 0;
    }

    renderHud();
  }

  function resetCameraToFullCabinet() {
    view.goalX = 0;
    view.goalY = clamp(Math.max(state.cabHeight, state.personHeightM) * 0.54, 1.0, 2.2);
    const fitW = (state.cabWidth + 1.4) * 0.92;
    const fitH = (Math.max(state.cabHeight, state.personHeightM) + 0.7) * 1.42;
    view.goalZ = clamp(Math.max(fitW, fitH), 2.8, 7.5);
    view.goalYaw = 0;
  }

  function buildCabinet3D(slots, focusStt = null) {
    if (!THREE || !cabinetGroup) return;
    clearGroup(cabinetGroup);
    state.slotsByKey.clear();
    state.clickableSlots = [];
    state.selectedKey = null;

    const snap = appStore.getSnapshot();
    const personCm = Number(snap.personHeightCm) || 170;
    const shelfHeightCm = Number(snap.shelfHeightCm) || 11;
    const baseHeightCm = Number(snap.baseHeightCm) || 10;
    state.personHeightM = personCm / 100;

    // Lọc các ô thuộc đúng Cửa hiện tại
    const shelfMap = new Map(); // ke -> Map<soNum, { stt, colorCode, detail }>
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
    const cabW = maxCol * cellW + 0.28;
    const cabH = baseM + numShelves * shelfM + 0.14;
    state.cabWidth = cabW;
    state.cabHeight = cabH;

    // Sàn gạch chùa ấm áp & vách tường phía sau
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xe9dfd0, roughness: 0.82 });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(16, cabW + 10), 10), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, 0, 2.5);
    floorMesh.receiveShadow = true;
    cabinetGroup.add(floorMesh);

    // Đường kẻ gạch nhẹ trên sàn để có cảm giác không gian đứng trước cửa
    const gridHelper = new THREE.GridHelper(Math.max(14, cabW + 8), 28, 0xd4c3aa, 0xe0d2bd);
    gridHelper.position.set(0, 0.002, 2.0);
    cabinetGroup.add(gridHelper);

    const backWallMat = new THREE.MeshStandardMaterial({ color: 0xf7efe1, roughness: 0.9 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(16, cabW + 10), Math.max(5.5, cabH + 2.5)), backWallMat);
    backWall.position.set(0, Math.max(2.7, cabH * 0.6), -0.18);
    cabinetGroup.add(backWall);

    // Khung tủ gỗ sơn son thếp vàng
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c1914, roughness: 0.55, metalness: 0.12 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.7 });
    const backBoardMat = new THREE.MeshStandardMaterial({ color: 0x3b120e, roughness: 0.78 });

    // Tấm hậu tủ
    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.08), backBoardMat);
    backBoard.position.set(0, cabH / 2, -0.05);
    cabinetGroup.add(backBoard);

    // Chân đế tủ (cao chính xác baseHeightCm)
    if (baseM > 0.01) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.12, baseM, 0.22), woodMat);
      plinth.position.set(0, baseM / 2, 0.02);
      plinth.castShadow = true;
      cabinetGroup.add(plinth);
    }

    // 2 Cột trụ đỏ hai bên tủ + mái viền vàng trên đỉnh
    const pillarGeo = new THREE.BoxGeometry(0.14, cabH + 0.08, 0.24);
    [-cabW / 2 - 0.04, cabW / 2 + 0.04].forEach((px) => {
      const p = new THREE.Mesh(pillarGeo, woodMat);
      p.position.set(px, cabH / 2, 0.03);
      p.castShadow = true;
      cabinetGroup.add(p);
    });

    const topLintel = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.34, 0.14, 0.28), woodMat);
    topLintel.position.set(0, cabH + 0.06, 0.04);
    cabinetGroup.add(topLintel);

    const topGold = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.38, 0.035, 0.30), goldMat);
    topGold.position.set(0, cabH + 0.14, 0.04);
    cabinetGroup.add(topGold);

    // Bảng tên Cửa phía trên tủ
    const signW = clamp(cabW * 0.72, 1.5, 3.2);
    const signTex = makeCabinetSignTexture(
      THREE,
      `CỬA ${state.zone} • ${state.sheetName.toUpperCase()}`,
      isVerticalCabinet
        ? `Kệ A (dưới) ➔ Kệ ${activeShelves[numShelves - 1]} (trên) • Đối chiếu Chú Tiểu ${formatCmToMeters(personCm)}`
        : `${state.sheetName} • Cửa ${state.zone}`
    );
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(signW, 0.34, 0.06),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.38 })
    );
    signMesh.position.set(0, cabH + 0.36, 0.08);
    cabinetGroup.add(signMesh);

    // Vật liệu ô theo trạng thái màu
    const cellMats = {};
    Object.entries(STATUS_HEX).forEach(([code, hex]) => {
      cellMats[code] = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.45,
        metalness: 0.08
      });
    });
    const hiCellMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.3
    });

    const cellGeo = new THREE.BoxGeometry(cellW * 0.88, shelfM * 0.82, 0.065);
    const ledgeGeo = new THREE.BoxGeometry(cabW - 0.12, 0.012, 0.10);
    const startX = -((maxCol - 1) * cellW) / 2;

    let focusTargetItem = null;
    const focusNorm = focusStt ? normalizeSlotKey(state.floor, focusStt) : null;

    activeShelves.forEach((ke, shelfIdx) => {
      const y = baseM + (shelfIdx + 0.5) * shelfM;
      const heightCm = Math.round(baseHeightCm + (shelfIdx + 0.5) * shelfHeightCm);

      // Thanh kệ gỗ viền vàng ngang
      const ledge = new THREE.Mesh(ledgeGeo, goldMat);
      ledge.position.set(0, baseM + shelfIdx * shelfM, 0.02);
      cabinetGroup.add(ledge);

      // Nhãn chữ Kệ (A..S) trên trụ trái
      const keTex = makeSmallLabelTexture(THREE, ke, { w: 64, h: 64, fontSize: 38 });
      const kePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, Math.min(0.11, shelfM * 0.92)),
        new THREE.MeshBasicMaterial({ map: keTex })
      );
      kePlane.position.set(-cabW / 2 - 0.04, y, 0.155);
      cabinetGroup.add(kePlane);

      const colMap = shelfMap.get(ke);
      for (let col = 1; col <= maxCol; col++) {
        if (!colMap.has(col)) continue;
        const rawSlot = colMap.get(col);
        const x = startX + (col - 1) * cellW;
        const slotKey = normalizeSlotKey(state.floor, rawSlot.stt);
        const isHi = state.highlightKeys.has(slotKey) || (focusNorm && slotKey === focusNorm);

        const mesh = new THREE.Mesh(cellGeo, isHi ? hiCellMat : (cellMats[rawSlot.colorCode] || cellMats.o));
        mesh.position.set(x, y, isHi ? 0.04 : 0.015);
        mesh.userData = { slotKey };
        cabinetGroup.add(mesh);
        state.clickableSlots.push(mesh);

        const entry = {
          slotKey,
          stt: rawSlot.stt,
          ke,
          soNum: col,
          colorCode: rawSlot.colorCode,
          detail: rawSlot.detail,
          x,
          y,
          heightCm,
          mesh
        };
        state.slotsByKey.set(slotKey, entry);

        if (focusNorm && slotKey === focusNorm) {
          focusTargetItem = entry;
        } else if (!focusTargetItem && isHi) {
          focusTargetItem = entry;
        }
      }
    });

    // Nhãn số cột (1..N) dưới chân tủ (cách đều để dễ đọc)
    const stepCol = maxCol > 24 ? 2 : 1;
    for (let col = 1; col <= maxCol; col += stepCol) {
      const x = startX + (col - 1) * cellW;
      const numTex = makeSmallLabelTexture(THREE, String(col), {
        bg: "#3b120e",
        fg: "#fde68a",
        border: null,
        w: 64,
        h: 48,
        fontSize: 30
      });
      const numMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(cellW * 0.8, 0.085),
        new THREE.MeshBasicMaterial({ map: numTex })
      );
      numMesh.position.set(x, Math.max(0.045, baseM * 0.5), 0.135);
      cabinetGroup.add(numMesh);
    }

    // Dựng mô hình Chú Tiểu 3D cao chính xác personHeightM (1m70) đứng trước cửa tủ!
    if (monkObj && monkObj.outer) {
      scene.remove(monkObj.outer);
    }
    monkObj = buildStandingMonk3D(THREE, state.personHeightM);
    const defaultMonkX = -cabW / 2 - 0.55;
    view.monkCurX = defaultMonkX;
    view.monkGoalX = defaultMonkX;
    monkObj.outer.position.set(defaultMonkX, 0, 0.62);
    monkObj.outer.rotation.y = 0.42; // Xoay nhẹ mặt hướng về tủ và người xem
    scene.add(monkObj.outer);

    // Khung phát sáng cho ô đang chọn
    if (!highlightFrame) {
      highlightFrame = new THREE.Mesh(
        new THREE.BoxGeometry(cellW * 1.05, shelfM * 1.06, 0.03),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, wireframe: false, transparent: true, opacity: 0.42 })
      );
      highlightFrame.visible = false;
      scene.add(highlightFrame);
    } else {
      highlightFrame.geometry.dispose();
      highlightFrame.geometry = new THREE.BoxGeometry(cellW * 1.05, shelfM * 1.06, 0.03);
      highlightFrame.visible = false;
    }

    // Tia ngang so sánh độ cao từ ô sang Chú Tiểu 1m70
    if (!heightBeam) {
      heightBeam = new THREE.Mesh(
        new THREE.BoxGeometry(1, 0.012, 0.012),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 })
      );
      heightBeam.visible = false;
      scene.add(heightBeam);
    } else {
      heightBeam.visible = false;
    }

    if (focusTargetItem) {
      state.selectedKey = focusTargetItem.slotKey;
      updateFocusVisuals(focusTargetItem, { moveCamera: true });
    } else {
      resetCameraToFullCabinet();
      updateFocusVisuals(null, { moveCamera: false });
    }
  }

  function raycastSlot(clientX, clientY) {
    if (!ready || !renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(state.clickableSlots, false);
    if (!hits.length) return null;
    const key = hits[0].object.userData && hits[0].object.userData.slotKey;
    return key ? state.slotsByKey.get(key) : null;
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
        const hover = raycastSlot(e.clientX, e.clientY);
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
      const maxX = Math.max(1.5, state.cabWidth * 0.58);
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
        const hitItem = raycastSlot(e.clientX, e.clientY);
        if (hitItem) {
          if (state.selectedKey === hitItem.slotKey && onOpenSlotCard) {
            onOpenSlotCard({
              floor: state.floor,
              sheetName: state.sheetName,
              stt: hitItem.stt,
              detail: hitItem.detail
            });
          } else {
            state.selectedKey = hitItem.slotKey;
            updateFocusVisuals(hitItem, { moveCamera: true });
          }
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
        view.goalZ = clamp(view.goalZ + e.deltaY * 0.004, 1.35, 8.0);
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
          view.goalZ = clamp(view.goalZ + delta * 0.015, 1.35, 8.0);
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

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!active || document.hidden || !renderer || !scene || !camera) return;

    const t = nowMs * 0.001;

    // Camera trượt mượt
    view.x += (view.goalX - view.x) * 0.12;
    view.y += (view.goalY - view.y) * 0.12;
    view.z += (view.goalZ - view.z) * 0.12;
    camera.position.set(view.x, view.y, view.z);
    camera.lookAt(view.x, view.y * 0.94, 0);

    // Chú Tiểu 1m7 bước mượt đứng cạnh cột được chọn và ngước nhìn / chỉ tay về phía ô!
    if (monkObj && monkObj.outer) {
      view.monkCurX += (view.monkGoalX - view.monkCurX) * 0.08;
      monkObj.outer.position.x = view.monkCurX;

      const selected = state.selectedKey ? state.slotsByKey.get(state.selectedKey) : null;
      if (selected) {
        const dirToSlot = selected.x >= view.monkCurX ? 1 : -1;
        const targetRotY = dirToSlot > 0 ? 0.65 : -0.65;
        monkObj.outer.rotation.y += (targetRotY - monkObj.outer.rotation.y) * 0.1;

        // Ngước đầu lên / cúi đầu xuống nhìn đúng độ cao của ô
        const headY = state.personHeightM * 0.89;
        const lookAngle = clamp((selected.y - headY) * 0.55, -0.45, 0.55);
        if (monkObj.headGroup) {
          monkObj.headGroup.rotation.x += (-lookAngle - monkObj.headGroup.rotation.x) * 0.1;
        }
        // Nâng tay phải chỉ nhẹ hướng về độ cao ô
        if (monkObj.rightArmPivot) {
          const armPitch = clamp(-1.05 - (selected.y - 1.2) * 0.65, -2.1, -0.35);
          monkObj.rightArmPivot.rotation.x += (armPitch - monkObj.rightArmPivot.rotation.x) * 0.1;
        }
      } else {
        monkObj.outer.rotation.y += (0.35 - monkObj.outer.rotation.y) * 0.08;
        if (monkObj.headGroup) {
          monkObj.headGroup.rotation.x += (Math.sin(t * 1.4) * 0.04 - monkObj.headGroup.rotation.x) * 0.08;
        }
        if (monkObj.rightArmPivot) {
          monkObj.rightArmPivot.rotation.x += (0 - monkObj.rightArmPivot.rotation.x) * 0.08;
        }
      }
    }

    if (highlightFrame && highlightFrame.visible) {
      const pulse = 1 + Math.sin(t * 5) * 0.08;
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
      scene.fog = new THREE.Fog(0xf6efe2, 9, 20);

      const w = Math.max(260, mountEl.clientWidth || 400);
      const h = Math.max(360, mountEl.clientHeight || 480);
      camera = new THREE.PerspectiveCamera(44, w / h, 0.05, 40);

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

  let cachedFloorData = null;

  async function openDoor({ floor, zone = "I", focusStt = null, forceRefresh = false } = {}) {
    state.floor = String(floor);
    state.zone = ALL_ZONES.includes(String(zone || "").toUpperCase())
      ? String(zone).toUpperCase()
      : "I";
    state.sheetName = `Tầng ${state.floor}`;
    renderZoneSelect();
    if (titleEl) {
      titleEl.textContent = `Tầng ${state.floor} • Cửa ${state.zone}`;
    }

    active = true;
    await ensureInitialized();
    resize();

    if (!ready) return;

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
      if (titleEl) {
        titleEl.textContent = `${state.sheetName} • Cửa ${state.zone}`;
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

  if (resetBtnEl) {
    resetBtnEl.addEventListener("click", () => resetCameraToFullCabinet());
  }

  if (zoneSelectEl) {
    zoneSelectEl.addEventListener("change", () => {
      state.zone = zoneSelectEl.value;
      if (titleEl) {
        titleEl.textContent = `${state.sheetName || "Tầng " + state.floor} • Cửa ${state.zone}`;
      }
      if (cachedFloorData && cachedFloorData.ok) {
        buildCabinet3D(cachedFloorData.slots || [], null);
      } else if (state.floor) {
        openDoor({ floor: state.floor, zone: state.zone });
      }
    });
  }

  return {
    openDoor,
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
