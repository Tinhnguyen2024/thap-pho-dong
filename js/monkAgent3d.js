import { searchRecords } from "./api.js?v=4.14";
import { parseLocation } from "./locationParser.js?v=4.14";
import { escapeHtml } from "./ui.js?v=4.14";
import { loadThree, supportsWebGL } from "./threeLoader.js?v=5.0";

const BUSY_REPLIES = [
  "🙏 A Di Đà Phật, thí chủ hoan hỷ! Tiểu tăng đang bận tu tập, chỉ xin phép hỗ trợ tìm người và dẫn đến vị trí trong Tháp Phổ Đồng thôi ạ.",
  "🙏 Mô Phật! Tiểu tăng đang bận tu tập nên xin phép không bàn việc khác. Thí chủ cần tìm vị trí của ai trong Tháp ạ?",
  "🙏 A Di Đà Phật! Chuyện ngoài Tháp tiểu tăng xin phép không trả lời vì đang bận tu tập. Thí chủ hãy gõ hoặc nói họ tên, pháp danh hay mã vị trí cần tìm nhé."
];

let busyReplyIdx = 0;

function removeDiacritics(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function isLocationCodeLike(raw) {
  const s = String(raw || "").trim().toUpperCase();
  return /^([IVXLCDM]+)\s*[.\-\s/]?\s*([A-Z])\s*[.\-\s/]*\s*(\d+[A-Z0-9]*)$/.test(s);
}

function isPhoneLike(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 12;
}

const NUM_TO_ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

function parseZoneToken(tok) {
  const s = String(tok || "").trim().toUpperCase();
  if (NUM_TO_ROMAN.includes(s) && s !== "") return s;
  const n = parseInt(s, 10);
  if (!isNaN(n) && n >= 1 && n <= 11) return NUM_TO_ROMAN[n];
  return null;
}

/**
 * Phân loại ý định người dùng:
 * - "greeting": chào hỏi đơn thuần
 * - "navigate": điều khiển Chú Tiểu đi đến Cửa / lên xuống Tầng
 * - "offtopic": hỏi việc ngoài phạm vi tra cứu -> trả lời "đang bận tu tập"
 * - "search": tra cứu tên / pháp danh / mã vị trí / SĐT (tự tách bộ lọc tầng/năm nếu có)
 */
export function analyzeUserMessage(rawText) {
  const original = String(rawText || "").replace(/\s+/g, " ").trim();
  const norm = removeDiacritics(original);
  const normClean = norm.replace(/[?!.,;:()[\]"'`~]+/g, " ").replace(/\s+/g, " ").trim();

  if (!normClean) {
    return { type: "greeting" };
  }

  // 1. Mã vị trí (VD: II.L15) hoặc số điện thoại -> chắc chắn là tra cứu
  if (isLocationCodeLike(original) || isPhoneLike(original)) {
    return { type: "search", tuKhoa: original, locThem: "", explicitLookup: true };
  }

  // 1b. Lệnh điều khiển Chú Tiểu đi lên/xuống tầng hoặc đi đến Cửa cụ thể
  if (/^(len|di len|len tang tren|tang tren|len 1 tang|len mot tang)$/.test(normClean)) {
    return { type: "navigate", delta: 1 };
  }
  if (/^(xuong|di xuong|xuong tang duoi|tang duoi|xuong 1 tang|xuong mot tang)$/.test(normClean)) {
    return { type: "navigate", delta: -1 };
  }
  const navFloorDoor = normClean.match(
    /^(?:(?:di|len|xuong|vao|den|toi|qua|mo|xem|dan den)\s+)*(?:tang\s*(\d{1,2}))?(?:\s*(?:cua)\s*([ivx]{1,4}|\d{1,2}))?$/i
  );
  if (navFloorDoor && (navFloorDoor[1] || navFloorDoor[2])) {
    const floor = navFloorDoor[1] ? String(parseInt(navFloorDoor[1], 10)) : null;
    const zone = navFloorDoor[2] ? parseZoneToken(navFloorDoor[2]) : null;
    if (floor || zone) {
      return { type: "navigate", floor, zone };
    }
  }

  // 2. Lời chào đơn thuần
  if (
    /^(xin chao|chao)(\s+(chu tieu|thay|ban|chu|su|nha chua))?$|^(hello|hi|hey|a di da phat|nam mo a di da phat|mo phat|aloha|alo)$/.test(
      normClean
    )
  ) {
    return { type: "greeting" };
  }

  // 3. Phát hiện rõ các chủ đề NGOÀI phạm vi tra cứu Tháp Phổ Đồng
  const offTopicPatterns = [
    /\b(thoi tiet|troi mua|troi nang|nhiet do|du bao)\b/,
    /\b(may gio|gio giac|hom nay ngay may|thu may|lich am hom nay|ngay tot|ngay xau|xem boi|tu vi|phong thuy)\b/,
    /\b(gia vang|gia xang|chung khoan|co phieu|bitcoin|crypto|ty gia|usd|ngoai te)\b/,
    /\b(xo so|vietlott|lo de|ket qua bong da|bong da|world cup|the thao|ca do)\b/,
    /\b(chinh tri|chien tranh|bau cu|tong thong|thu tuong|phap luat|tin tuc the gioi)\b/,
    /\b(an gi|nau an|mon ngon|cong thuc|tra sua|ca phe|quan an|nha hang|du lich|khach san)\b/,
    /\b(lap trinh|code|python|javascript|html|css|chatgpt|gemini|openai|ai la gi|tri tue nhan tao)\b/,
    /\b(ke chuyen|chuyen cuoi|truyen cuoi|hat di|hat mot bai|lam tho|viet bai|viet van|dich sang|tieng anh|english)\b/,
    /\b(tinh yeu|nguoi yeu|chia tay|ket hon|ban gai|ban trai|co don|buon qua|tam su)\b/,
    /\b(benh vien|thuoc gi|dau bung|dau dau|chua benh|suc khoe|giam can)\b/,
    /\b(ban la ai|chu tieu ten gi|chu tieu bao nhieu tuoi|may tuoi|ai tao ra|ban o dau|chua o dau|may gio mo cua|gui cot bao nhieu tien|le phi bao nhieu|gia bao nhieu)\b/,
    /\b(tai sao|vi sao|lam sao de|huong dan cach|cach lam|la gi|nghia la gi|giai thich|so sanh|phan tich|tom tat|tinh giup|giai toan)\b/
  ];

  const hasExplicitLookupVerb =
    /\b(tim|tra cuu|tra|kiem|vi tri|so do|hu cot|linh cot|sinh phan|phap danh|phap huy|the danh|tang\s*\d+|cua\s*[ivx]+)\b/.test(
      normClean
    );

  // Biểu thức toán học (VD: 1+1, 25*4)
  if (/^\s*\d+\s*[+\-*/x×÷=^]\s*\d+/.test(norm)) {
    return { type: "offtopic" };
  }

  for (const rx of offTopicPatterns) {
    if (rx.test(normClean)) {
      return { type: "offtopic" };
    }
  }

  // Câu hỏi tổng quát có dấu "?" nhưng không hề mang ý định tìm người/vị trí
  const words = normClean.split(" ").filter(Boolean);
  if (original.includes("?") && !hasExplicitLookupVerb && words.length >= 4) {
    return { type: "offtopic" };
  }

  // Câu trò chuyện quá dài (> 8 từ) mà không có từ khóa tìm kiếm
  if (!hasExplicitLookupVerb && words.length > 8) {
    return { type: "offtopic" };
  }

  // 4. Tách tên / từ khóa tìm kiếm và bộ lọc thêm (tầng, năm) từ câu nói tự nhiên
  let query = original;
  let locThem = "";

  // Bóc mã vị trí nếu nằm trong câu (VD: "dẫn đến vị trí II.L15")
  const codeInSentence = original.match(/\b([IVXLCDM]{1,4}\s*[.\-/]\s*[A-Z]\s*\d+[A-Z0-9]*)\b/i);
  if (codeInSentence) {
    return {
      type: "search",
      tuKhoa: codeInSentence[1].replace(/\s+/g, "").toUpperCase(),
      locThem: "",
      explicitLookup: true
    };
  }

  // Bóc SĐT nếu nằm trong câu
  const phoneInSentence = original.match(/\b(0\d{8,10})\b/);
  if (phoneInSentence) {
    return {
      type: "search",
      tuKhoa: phoneInSentence[1],
      locThem: "",
      explicitLookup: true
    };
  }

  // Tách "ở tầng X" / "tầng X" làm bộ lọc thêm nếu có tên đi kèm
  const floorMatch = query.match(/(?:ở\s+|tai\s+|tại\s+)?(?:tầng|tang)\s*(\d{1,2})\b/i);
  if (floorMatch) {
    const withoutFloor = query.replace(floorMatch[0], " ").replace(/\s+/g, " ").trim();
    if (withoutFloor.length >= 2) {
      locThem = `Tầng ${floorMatch[1]}`;
      query = withoutFloor;
    }
  }

  // Tách năm (VD: "mất năm 2021" hoặc "sinh 1950")
  const yearMatch = query.match(/(?:mất\s+|mat\s+|sinh\s+)?(?:năm\s+|nam\s+)?\b((?:19|20)\d{2})\b/i);
  if (yearMatch) {
    const withoutYear = query.replace(yearMatch[0], " ").replace(/\s+/g, " ").trim();
    if (withoutYear.length >= 2) {
      locThem = locThem ? `${locThem} ${yearMatch[1]}` : yearMatch[1];
      query = withoutYear;
    }
  }

  // Bỏ các cụm mở đầu giao tiếp tự nhiên (tiếng Việt có dấu & không dấu)
  const leadingPhrases = [
    /^(?:a\s*di\s*đà\s*phật|a\s*di\s*da\s*phat|mô\s*phật|mo\s*phat|chú\s*tiểu\s*ơi|chu\s*tieu\s*oi|chú\s*ơi|chu\s*oi|thầy\s*ơi|thay\s*oi|xin\s*chào|xin\s*chao)[,!\s]*/i,
    /^(?:tôi\s+muốn|toi\s+muon|mình\s+muốn|minh\s+muon|con\s+muốn|con\s+muon|em\s+muốn|em\s+muon|cho\s+tôi|cho\s+toi|cho\s+mình|cho\s+minh|cho\s+con|nhờ\s+chú\s+tiểu|nho\s+chu\s+tieu|nhờ|nho|giúp\s+tôi|giup\s+toi|làm\s+ơn|lam\s+on)\s+/i,
    /^(?:tìm\s+giúp\s+(?:tôi|mình|con|em)|tim\s+giup\s+(?:toi|minh|con|em)|tìm\s+hộ\s+(?:tôi|mình|con|em)|tim\s+ho\s+(?:toi|minh|con|em)|tìm\s+dùm\s+(?:tôi|mình|con|em)|tim\s+dum\s+(?:toi|minh|con|em)|tìm\s+giúp|tim\s+giup|tìm\s+hộ|tim\s+ho|tìm\s+dùm|tim\s+dum|tìm\s+kiếm|tim\s+kiem|tra\s+cứu|tra\s+cuu|dẫn\s+đến|dan\s+den|chỉ\s+đường\s+đến|chi\s+duong\s+den|xem\s+vị\s+trí|xem\s+vi\s+tri|tìm\s+vị\s+trí|tim\s+vi\s+tri|tìm|tim|tra|kiếm|kiem)\s+/i,
    /^(?:vị\s+trí\s+của|vi\s+tri\s+cua|hồ\s+sơ\s+của|ho\s+so\s+cua|hũ\s+cốt\s+của|hu\s+cot\s+cua|linh\s+cốt\s+của|linh\s+cot\s+cua|thông\s+tin\s+của|thong\s+tin\s+cua|của|cua)\s+/i,
    /^(?:người\s+tên|nguoi\s+ten|tên\s+là|ten\s+la|tên|ten|pháp\s+danh|phap\s+danh|pháp\s+húy|phap\s+huy)\s+/i,
    /^(?:cụ\s+ông|cu\s+ong|cụ\s+bà|cu\s+ba|hương\s+linh|huong\s+linh|phật\s+tử|phat\s+tu|cố|co|ông|ong|bà|ba|cụ|cu|bác|bac|chú|chu|cô|co|anh|chị|chi)\s+/i
  ];

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const rx of leadingPhrases) {
      const next = query.replace(rx, "").trim();
      if (next !== query) {
        query = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Bỏ từ đệm cuối câu (ạ, nhé, nha, với, giùm, giúp, ở đâu, nằm ở đâu) — lưu ý KHÔNG bỏ chữ "A" trong tên!
  query = query
    .replace(/\s+(?:nằm\s+ở\s+đâu|nam\s+o\s+dau|ở\s+đâu|o\s+dau|chỗ\s+nào|cho\s+nao|tầng\s+nào|tang\s+nao|giúp\s+tôi|giup\s+toi|giúp|giup|giùm|gium|dùm|dum|với|voi|nhé|nhe|nha|ạ|đi|di)[?!.\s]*$/i, "")
    .replace(/^[?!.,;:\s]+|[?!.,;:\s]+$/g, "")
    .trim();

  if (!query) {
    return { type: "greeting" };
  }

  // Nếu sau khi tách vẫn là câu dài bất thường không giống tên người
  const qWords = query.split(/\s+/).filter(Boolean);
  if (qWords.length > 6 && !hasExplicitLookupVerb) {
    return { type: "offtopic" };
  }

  return {
    type: "search",
    tuKhoa: query,
    locThem,
    explicitLookup: hasExplicitLookupVerb
  };
}

function createMonkAvatar3D(canvasMountEl) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let root = null;
  let headGroup = null;
  let leftEye = null;
  let rightEye = null;
  let leftClosedEye = null;
  let rightClosedEye = null;
  let rightArm = null;
  let leftArm = null;
  let handsGroup = null;
  let haloRing = null;
  let lotusGroup = null;
  let rafId = 0;
  let mood = "idle"; // idle | listening | thinking | guiding | meditating
  let moodUntil = 0;
  let blinkNext = 2.5;
  let paused = false;
  let disposed = false;

  function renderFallbackSvg() {
    canvasMountEl.innerHTML = `
      <div class="monk-svg-fallback" aria-hidden="true">
        <svg viewBox="0 0 120 130" width="94" height="104">
          <ellipse cx="60" cy="112" rx="34" ry="11" fill="#f9a8d4" opacity="0.85"/>
          <path d="M28 106 Q60 92 92 106 Q78 118 60 118 Q42 118 28 106 Z" fill="#f472b6"/>
          <path d="M32 104 C32 72 88 72 88 104 Z" fill="#8d5524"/>
          <path d="M47 76 L60 92 L73 76 Z" fill="#f59e0b"/>
          <circle cx="60" cy="46" r="24" fill="#fde2c4" stroke="#e5b78c" stroke-width="1.5"/>
          <circle cx="51" cy="45" r="2.8" fill="#2d1e15"/>
          <circle cx="69" cy="45" r="2.8" fill="#2d1e15"/>
          <circle cx="44" cy="51" r="3.5" fill="#f9a8a8" opacity="0.6"/>
          <circle cx="76" cy="51" r="3.5" fill="#f9a8a8" opacity="0.6"/>
          <path d="M53 54 Q60 60 67 54" fill="none" stroke="#8b3a2b" stroke-width="2" stroke-linecap="round"/>
          <ellipse cx="60" cy="88" rx="6" ry="9" fill="#fde2c4"/>
        </svg>
      </div>
    `;
  }

  async function init() {
    if (!supportsWebGL()) {
      renderFallbackSvg();
      return;
    }

    try {
      THREE = await loadThree();
      if (disposed) return;

      const w = canvasMountEl.clientWidth || 112;
      const h = canvasMountEl.clientHeight || 128;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
      camera.position.set(0, 1.05, 4.35);
      camera.lookAt(0, 0.85, 0);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      canvasMountEl.innerHTML = "";
      renderer.domElement.className = "monk-3d-canvas";
      canvasMountEl.appendChild(renderer.domElement);

      // Ánh sáng dịu ấm
      const hemi = new THREE.HemisphereLight(0xfffbeb, 0x9c7b63, 1.1);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xfff4d6, 1.35);
      key.position.set(2.5, 4.2, 3.8);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xfde68a, 0.55);
      rim.position.set(-2.5, 2.2, -2.5);
      scene.add(rim);

      root = new THREE.Group();
      scene.add(root);

      // Vật liệu chú tiểu
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.62, metalness: 0.02 });
      const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.55 });
      const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.75, metalness: 0.04 });
      const robeDarkMat = new THREE.MeshStandardMaterial({ color: 0x6f3e16, roughness: 0.78 });
      const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.25 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2, metalness: 0.1 });
      const beadMat = new THREE.MeshStandardMaterial({ color: 0x5c2c12, roughness: 0.35, metalness: 0.2 });
      const lotusPetalMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45, metalness: 0.08 });
      const lotusInnerMat = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.4 });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.7
      });

      // 1. Đài sen nổi bên dưới
      lotusGroup = new THREE.Group();
      lotusGroup.position.y = 0.16;
      root.add(lotusGroup);

      const lotusCore = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.16, 18), goldMat);
      lotusGroup.add(lotusCore);

      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), i % 2 === 0 ? lotusPetalMat : lotusInnerMat);
        petal.scale.set(0.75, 0.45, 1.35);
        petal.position.set(Math.sin(ang) * 0.62, 0.02, Math.cos(ang) * 0.62);
        petal.rotation.y = ang;
        petal.rotation.x = 0.28;
        lotusGroup.add(petal);
      }

      // 2. Thân áo nâu sòng chú tiểu
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 0.86, 22), robeMat);
      torso.position.y = 0.64;
      root.add(torso);

      // Cổ áo chữ V màu vàng nhẹ
      const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), sashMat);
      collarL.position.set(-0.11, 0.92, 0.35);
      collarL.rotation.z = -0.45;
      root.add(collarL);

      const collarR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), sashMat);
      collarR.position.set(0.11, 0.92, 0.35);
      collarR.rotation.z = 0.45;
      root.add(collarR);

      // Dải yếm/đai áo
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.045, 8, 24), robeDarkMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = 0.56;
      root.add(belt);

      // Chuỗi tràng hạt đeo cổ
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), beadMat);
        bead.position.set(Math.sin(a) * 0.35, 1.03 - Math.cos(a) * 0.08, Math.cos(a) * 0.34);
        root.add(bead);
      }

      // Hai cánh tay & đôi bàn tay chắp niệm Phật
      leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), robeMat);
      leftArm.position.set(-0.34, 0.78, 0.2);
      leftArm.rotation.z = -0.58;
      leftArm.rotation.x = 0.45;
      root.add(leftArm);

      rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), robeMat);
      rightArm.position.set(0.34, 0.78, 0.2);
      rightArm.rotation.z = 0.58;
      rightArm.rotation.x = 0.45;
      root.add(rightArm);

      handsGroup = new THREE.Group();
      handsGroup.position.set(0, 0.76, 0.48);
      root.add(handsGroup);

      const palmL = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), skinMat);
      palmL.scale.set(0.55, 1.2, 0.85);
      palmL.position.set(-0.045, 0, 0);
      palmL.rotation.z = -0.15;
      handsGroup.add(palmL);

      const palmR = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), skinMat);
      palmR.scale.set(0.55, 1.2, 0.85);
      palmR.position.set(0.045, 0, 0);
      palmR.rotation.z = 0.15;
      handsGroup.add(palmR);

      // 3. Đầu chú tiểu tròn bầu bĩnh dễ thương
      headGroup = new THREE.Group();
      headGroup.position.set(0, 1.46, 0.02);
      root.add(headGroup);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 26), skinMat);
      headGroup.add(head);

      // Đôi tai tròn
      const earL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), skinMat);
      earL.scale.set(0.65, 1.15, 0.7);
      earL.position.set(-0.44, -0.02, -0.02);
      headGroup.add(earL);

      const earR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), skinMat);
      earR.scale.set(0.65, 1.15, 0.7);
      earR.position.set(0.44, -0.02, -0.02);
      headGroup.add(earR);

      // Đôi mắt mở long lanh
      leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeMat);
      leftEye.position.set(-0.15, 0.03, 0.42);
      headGroup.add(leftEye);

      rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeMat);
      rightEye.position.set(0.15, 0.03, 0.42);
      headGroup.add(rightEye);

      // Đôi mắt nhắm an nhiên (khi nháy mắt hoặc đang tu tập/thiền)
      const closedMat = new THREE.MeshBasicMaterial({ color: 0x3b2314 });
      leftClosedEye = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12, Math.PI), closedMat);
      leftClosedEye.position.set(-0.15, 0.02, 0.435);
      leftClosedEye.rotation.z = Math.PI;
      leftClosedEye.visible = false;
      headGroup.add(leftClosedEye);

      rightClosedEye = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12, Math.PI), closedMat);
      rightClosedEye.position.set(0.15, 0.02, 0.435);
      rightClosedEye.rotation.z = Math.PI;
      rightClosedEye.visible = false;
      headGroup.add(rightClosedEye);

      // Đôi má hồng
      const blushL = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), blushMat);
      blushL.scale.set(1.2, 0.75, 0.35);
      blushL.position.set(-0.24, -0.06, 0.39);
      headGroup.add(blushL);

      const blushR = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), blushMat);
      blushR.scale.set(1.2, 0.75, 0.35);
      blushR.position.set(0.24, -0.06, 0.39);
      headGroup.add(blushR);

      // Nụ cười hiền hòa
      const smile = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.014, 6, 14, Math.PI * 0.85),
        new THREE.MeshBasicMaterial({ color: 0x993d2b })
      );
      smile.position.set(0, -0.11, 0.425);
      smile.rotation.z = Math.PI * 1.075;
      headGroup.add(smile);

      // Chấm trắng nhẹ giữa trán (Bạch hào)
      const bindi = new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      bindi.position.set(0, 0.16, 0.445);
      headGroup.add(bindi);

      // Vầng hào quang nhẹ sau đầu (tỏa sáng rõ hơn khi lắng nghe / dẫn đường)
      haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.026, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.42 })
      );
      haloRing.position.set(0, 1.46, -0.22);
      root.add(haloRing);

      rafId = requestAnimationFrame(animate);
    } catch {
      renderFallbackSvg();
    }
  }

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (paused || document.hidden || !renderer || !scene || !camera || !root) return;

    const t = nowMs * 0.001;
    if (moodUntil && t > moodUntil && mood !== "listening") {
      mood = "idle";
      moodUntil = 0;
    }

    // Nhịp thở bay nhẹ của đài sen & chú tiểu
    root.position.y = Math.sin(t * 2.1) * 0.045;
    if (lotusGroup) lotusGroup.rotation.y = t * 0.25;

    // Nháy mắt tự nhiên hoặc nhắm mắt khi đang tu tập (meditating)
    const isBlinking = t >= blinkNext && t <= blinkNext + 0.14;
    if (t > blinkNext + 0.14) {
      blinkNext = t + 2.6 + Math.random() * 2.6;
    }
    const eyesClosed = mood === "meditating" || isBlinking;
    if (leftEye && rightEye && leftClosedEye && rightClosedEye) {
      leftEye.visible = !eyesClosed;
      rightEye.visible = !eyesClosed;
      leftClosedEye.visible = eyesClosed;
      rightClosedEye.visible = eyesClosed;
    }

    // Biểu cảm đầu & tay theo trạng thái AI Agent
    if (headGroup && handsGroup && haloRing) {
      if (mood === "listening") {
        headGroup.rotation.z = Math.sin(t * 4) * 0.09 + 0.08;
        headGroup.rotation.x = 0.08;
        headGroup.rotation.y = Math.sin(t * 2) * 0.12;
        handsGroup.position.y = 0.78 + Math.sin(t * 4) * 0.02;
        haloRing.material.opacity = 0.65 + Math.sin(t * 6) * 0.25;
        const sc = 1.05 + Math.sin(t * 6) * 0.07;
        haloRing.scale.set(sc, sc, 1);
      } else if (mood === "thinking") {
        headGroup.rotation.z = -0.1;
        headGroup.rotation.x = -0.05 + Math.sin(t * 3.2) * 0.05;
        headGroup.rotation.y = Math.sin(t * 1.8) * 0.18;
        haloRing.material.opacity = 0.55;
        haloRing.scale.set(1, 1, 1);
      } else if (mood === "guiding") {
        // Gật đầu hoan hỷ & vẫy tay chỉ đường
        headGroup.rotation.x = Math.sin(t * 7) * 0.12;
        headGroup.rotation.z = Math.sin(t * 3.5) * 0.06;
        headGroup.rotation.y = -0.18;
        handsGroup.position.y = 0.82 + Math.sin(t * 7) * 0.04;
        haloRing.material.opacity = 0.85;
        const sc = 1.08 + Math.sin(t * 5) * 0.06;
        haloRing.scale.set(sc, sc, 1);
      } else if (mood === "meditating") {
        // Nhắm mắt ngồi thiền an nhiên ("đang bận tu tập")
        headGroup.rotation.x = 0.12;
        headGroup.rotation.z = 0;
        headGroup.rotation.y = Math.sin(t * 0.7) * 0.05;
        handsGroup.position.y = 0.72;
        haloRing.material.opacity = 0.32 + Math.sin(t * 1.5) * 0.1;
        haloRing.scale.set(0.96, 0.96, 1);
      } else {
        // Idle thân thiện
        headGroup.rotation.x = Math.sin(t * 1.3) * 0.04;
        headGroup.rotation.z = Math.sin(t * 0.9) * 0.05;
        headGroup.rotation.y = Math.sin(t * 0.65) * 0.14;
        handsGroup.position.y = 0.76 + Math.sin(t * 2.1) * 0.015;
        haloRing.material.opacity = 0.36;
        haloRing.scale.set(1, 1, 1);
      }
    }

    renderer.render(scene, camera);
  }

  function setMood(nextMood, durationSec = 0) {
    mood = nextMood || "idle";
    moodUntil = durationSec > 0 ? performance.now() * 0.001 + durationSec : 0;
  }

  init();

  return {
    setMood,
    setPaused(v) {
      paused = Boolean(v);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (renderer) renderer.dispose();
    }
  };
}

export function createMonkAgentController({
  widgetEl,
  avatarMountEl,
  avatarBtnEl,
  bubbleEl,
  bubbleCloseBtn,
  panelEl,
  panelCloseBtn,
  clearBtnEl,
  voiceToggleBtn,
  messagesEl,
  formEl,
  inputEl,
  micBtnEl,
  micStatusEl,
  appStore,
  onPanelOpen,
  onNavigate,
  onSearchStart,
  onClearSearch,
  onSearchResults,
  onGuideToLocation,
  onOpenDetailCard
}) {
  const avatar3d = createMonkAvatar3D(avatarMountEl);
  let isOpen = false;
  let voiceReplyEnabled = true;
  let isListening = false;
  let recognition = null;
  let lastMatchedRecords = [];
  let isSearching = false;
  let lastSearchWasSingleAutoGuided = false;

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  if (!SpeechRec && micBtnEl) {
    micBtnEl.title = "Trình duyệt chưa hỗ trợ nhận diện giọng nói";
  }

  let cachedVoices = [];
  function refreshVoicesCache() {
    if (!("speechSynthesis" in window)) return [];
    try {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length) cachedVoices = list;
    } catch {}
    return cachedVoices;
  }
  if ("speechSynthesis" in window) {
    refreshVoicesCache();
    try {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoicesCache);
    } catch {
      window.speechSynthesis.onvoiceschanged = refreshVoicesCache;
    }
  }

  function pickWarmMaleVietnameseVoice() {
    const voices = refreshVoicesCache();
    const viVoices = voices.filter(
      (v) => /^vi\b/i.test(String(v.lang || "").trim()) || /vietnam/i.test(String(v.name || ""))
    );
    if (!viVoices.length) return { voice: null, isMale: false };

    const maleRegex =
      /\b(namminh|nam\s*minh|microsoft\s+an|an|minh|hung|duy|tuan|hoang|nam|male|man|boy)\b|vi-vn-x-(vid|vif)/i;
    const femaleRegex =
      /\b(hoaimy|hoai\s*my|linh|mai|lan|chi|huong|thao|ngoc|trang|female|woman|girl|nu)\b|vi-vn-x-(gft|vic|vie)/i;

    const scoreVoice = (v) => {
      const combined = `${v.name || ""} ${v.voiceURI || ""}`;
      let score = 0;
      if (/namminh|nam\s*minh/i.test(combined)) score += 130;
      else if (/vi-vn-x-(vid|vif)/i.test(combined)) score += 120;
      else if (/microsoft\s+an\b/i.test(combined)) score += 110;
      else if (maleRegex.test(combined) && !femaleRegex.test(combined)) score += 95;

      if (/natural|neural|wavenet|studio/i.test(combined)) score += 22;
      if (/online/i.test(combined)) score += 8;
      if (femaleRegex.test(combined)) score -= 90;
      return score;
    };

    const ranked = [...viVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    const best = ranked[0];
    const bestCombined = `${best.name || ""} ${best.voiceURI || ""}`;
    const isMale = maleRegex.test(bestCombined) && !femaleRegex.test(bestCombined);
    return { voice: best, isMale };
  }

  function speakVietnamese(text) {
    if (!voiceReplyEnabled || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = String(text || "")
        .replace(/[🙏📍✨🗿📋🔎🎙️🔊🔇•★]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!clean) return;
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = "vi-VN";
      const { voice, isMale } = pickWarmMaleVietnameseVoice();
      if (voice) utter.voice = voice;
      // Giọng nam rõ và ấm (nếu máy chỉ có sẵn giọng nữ thì hạ trầm pitch xuống ấm hơn)
      utter.rate = isMale ? 0.96 : 0.94;
      utter.pitch = isMale ? 0.94 : 0.78;
      utter.volume = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {
      // Bỏ qua nếu trình duyệt chặn TTS
    }
  }

  function syncVoiceBtnUi() {
    if (!voiceToggleBtn) return;
    voiceToggleBtn.textContent = voiceReplyEnabled ? "🔊" : "🔇";
    voiceToggleBtn.title = voiceReplyEnabled ? "Đang bật giọng nói chú tiểu (nhấn để tắt)" : "Đang tắt giọng nói (nhấn để bật)";
    voiceToggleBtn.setAttribute("aria-pressed", String(voiceReplyEnabled));
  }
  syncVoiceBtnUi();

  function appendMessage(role, htmlContent) {
    const row = document.createElement("div");
    row.className = `monk-msg monk-msg-${role}`;
    row.innerHTML = `<div class="monk-msg-bubble">${htmlContent}</div>`;
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function buildRecordMiniCardHtml(rec, idx) {
    const loc = parseLocation(rec.khuVuc, rec.stt);
    const isSpecialF = Boolean(rec.isSpecialFloor) || (loc.tang && appStore.isSpecialFloor(loc.tang));
    const locParts = [];
    if (loc.tang) locParts.push(`Tầng ${loc.tang}`);
    if (loc.cua) locParts.push(`Cửa ${loc.cua}`);
    if (loc.ke) locParts.push(`${isSpecialF ? "Dãi" : "Kệ"} ${loc.ke}`);
    if (loc.so) locParts.push(`Ô ${loc.so}`);
    const locText = locParts.length ? locParts.join(" • ") : `${rec.khuVuc || ""} ${rec.stt || ""}`.trim();

    const metaParts = [];
    if (rec.phapDanh) metaParts.push(`PD: ${rec.phapDanh}`);
    if (rec.matAL) metaParts.push(`Mất ÂL: ${rec.matAL}`);
    else if (rec.matDL) metaParts.push(`Mất DL: ${rec.matDL}`);
    if (rec.tuoi) metaParts.push(`Tuổi: ${rec.tuoi}`);

    return `
      <div class="monk-rec-card" data-monk-rec-idx="${idx}">
        <div class="monk-rec-name">${escapeHtml(rec.hoTen || rec.phapDanh || "(Chưa rõ tên)")}</div>
        ${metaParts.length ? `<div class="monk-rec-meta">${escapeHtml(metaParts.join(" • "))}</div>` : ""}
        <div class="monk-rec-loc">📍 ${escapeHtml(locText)}</div>
        <div class="monk-rec-actions">
          <button type="button" class="monk-rec-btn primary" data-monk-guide-idx="${idx}">🗿 Dẫn lên Tháp 3D</button>
          <button type="button" class="monk-rec-btn secondary" data-monk-card-idx="${idx}">📋 Chi tiết</button>
        </div>
      </div>
    `;
  }

  function guideRecordOnTower(rec, { openCard = false } = {}) {
    if (!rec) return;
    const loc = parseLocation(rec.khuVuc, rec.stt);
    avatar3d.setMood("guiding", 5);
    if (onGuideToLocation && loc.tang) {
      onGuideToLocation({
        floor: loc.tang,
        zone: loc.cua || null,
        stt: rec.stt || "",
        hoTen: rec.hoTen || "",
        phapDanh: rec.phapDanh || "",
        sheetName: rec.khuVuc || `Tầng ${loc.tang}`,
        record: rec
      });
    }
    if (openCard && onOpenDetailCard) {
      onOpenDetailCard(rec);
    }
  }

  function hideBubble() {
    if (bubbleEl) bubbleEl.hidden = true;
  }

  function resetChatToGreeting() {
    messagesEl.innerHTML = "";
    lastMatchedRecords = [];
    lastSearchWasSingleAutoGuided = false;
    appendMessage(
      "bot",
      `🙏 <strong>A Di Đà Phật! Thí chủ tìm ai?</strong><br>Thí chủ hãy gõ hoặc nhấn <strong>🎤</strong> để nói họ tên, pháp danh, mã vị trí (VD: <code>II.L15</code>) hoặc SĐT. Tiểu tăng sẽ hiển thị thông tin và dẫn đến đúng vị trí trên <strong>Tháp 3D</strong> ạ.`
    );
  }

  function openPanel({ focusInput = false } = {}) {
    if (lastSearchWasSingleAutoGuided) {
      resetChatToGreeting();
    }
    isOpen = true;
    panelEl.hidden = false;
    hideBubble();
    widgetEl.classList.add("is-open");
    if (onPanelOpen) onPanelOpen();
    if (focusInput && inputEl) {
      setTimeout(() => inputEl.focus(), 80);
    }
  }

  function closePanel() {
    isOpen = false;
    panelEl.hidden = true;
    widgetEl.classList.remove("is-open");
    stopListening();
  }

  function stopListening() {
    isListening = false;
    if (micBtnEl) micBtnEl.classList.remove("is-listening");
    if (micStatusEl) micStatusEl.hidden = true;
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
    }
    avatar3d.setMood("idle");
  }

  function startListening() {
    if (!SpeechRec) {
      appendMessage(
        "bot",
        "🙏 Trình duyệt hiện tại chưa hỗ trợ nhập bằng giọng nói. Thí chủ vui lòng gõ tên vào ô bên dưới (hoặc mở bằng Chrome / Safari mới nhất) ạ."
      );
      return;
    }

    if (isListening) {
      stopListening();
      return;
    }

    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      if (inputEl) inputEl.value = "";
      recognition = new SpeechRec();
      recognition.lang = "vi-VN";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      isListening = true;
      if (micBtnEl) micBtnEl.classList.add("is-listening");
      if (micStatusEl) {
        micStatusEl.textContent = "🎙️ Tiểu tăng đang nghe... thí chủ hãy nói tên cần tìm";
        micStatusEl.hidden = false;
      }
      avatar3d.setMood("listening");

      let finalTranscript = "";

      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += t;
          else interim += t;
        }
        const preview = (finalTranscript + interim).trim();
        if (preview && inputEl) {
          inputEl.value = preview;
        }
        if (micStatusEl && preview) {
          micStatusEl.textContent = `🎙️ "${preview}"`;
        }
      };

      recognition.onerror = (e) => {
        const code = e && e.error;
        stopListening();
        if (code === "not-allowed" || code === "service-not-allowed") {
          appendMessage("bot", "🙏 Thí chủ vui lòng cho phép quyền sử dụng Micro trên trình duyệt để nói chuyện với tiểu tăng ạ.");
        } else if (code === "no-speech") {
          appendMessage("bot", "🙏 Tiểu tăng chưa nghe rõ. Thí chủ bấm 🎤 nói lại hoặc gõ tên nhé.");
        }
      };

      recognition.onend = () => {
        const spoken = (finalTranscript || (inputEl ? inputEl.value : "")).trim();
        stopListening();
        if (spoken) {
          if (inputEl) inputEl.value = "";
          handleUserInput(spoken, { fromVoice: true });
        }
      };

      recognition.start();
    } catch {
      stopListening();
      appendMessage("bot", "🙏 Không bật được Micro. Thí chủ vui lòng gõ tên trực tiếp nhé.");
    }
  }

  async function handleUserInput(rawText, { fromVoice = false } = {}) {
    const text = String(rawText || "").trim();
    if (!text || isSearching) return;

    const intent = analyzeUserMessage(text);

    if (intent.type === "search") {
      // Xóa sạch lịch sử & kết quả của tên cũ trước khi bắt đầu tìm tên mới
      messagesEl.innerHTML = "";
      lastMatchedRecords = [];
      lastSearchWasSingleAutoGuided = false;
      if (onSearchStart) onSearchStart();
    }

    openPanel();
    appendMessage("user", escapeHtml(text));

    if (intent.type === "greeting") {
      avatar3d.setMood("idle");
      const reply =
        "🙏 A Di Đà Phật! Thí chủ tìm ai trong Tháp Phổ Đồng ạ? Thí chủ có thể gõ hoặc bấm 🎤 nói họ tên, pháp danh, mã vị trí (VD: II.L15) hoặc bảo tiểu tăng đi tới Tầng / Cửa cần xem.";
      appendMessage("bot", escapeHtml(reply));
      if (fromVoice) speakVietnamese("A Di Đà Phật! Thí chủ tìm ai trong Tháp Phổ Đồng ạ?");
      return;
    }

    if (intent.type === "navigate") {
      avatar3d.setMood("guiding", 4);
      const destParts = [];
      if (intent.delta === 1) destParts.push("tầng trên");
      else if (intent.delta === -1) destParts.push("tầng dưới");
      if (intent.floor) destParts.push(`Tầng ${intent.floor}`);
      if (intent.zone) destParts.push(`Cửa ${intent.zone}`);
      const destStr = destParts.join(" • ") || "vị trí yêu cầu";
      const reply = `🙏 A Di Đà Phật! Tiểu tăng mời thí chủ đi tới ${destStr} ạ.`;
      appendMessage("bot", escapeHtml(reply));
      closePanel();
      if (onNavigate) onNavigate(intent);
      if (fromVoice) speakVietnamese(`A Di Đà Phật! Tiểu tăng mời thí chủ tới ${destStr} ạ.`);
      return;
    }

    if (intent.type === "offtopic") {
      avatar3d.setMood("meditating", 7);
      const reply = BUSY_REPLIES[busyReplyIdx % BUSY_REPLIES.length];
      busyReplyIdx++;
      appendMessage("bot", escapeHtml(reply));
      if (fromVoice) speakVietnamese(reply);
      return;
    }

    // Thực hiện tra cứu trong Tháp Phổ Đồng
    isSearching = true;
    avatar3d.setMood("thinking");
    const loadingRow = appendMessage(
      "bot",
      `<span class="monk-typing">🔍 Tiểu tăng đang tra hồ sơ cho "<strong>${escapeHtml(intent.tuKhoa)}</strong>"${intent.locThem ? ` (${escapeHtml(intent.locThem)})` : ""}...</span>`
    );

    try {
      const data = await searchRecords({ tuKhoa: intent.tuKhoa, locThem: intent.locThem });
      if (data && data.settings) {
        appStore.applyServerSettings(data.settings);
      } else if (data && data.photoServerMode) {
        appStore.applyServerSettings({ photoMode: data.photoServerMode });
      }

      loadingRow.remove();

      const rawRecords = data && data.ok && Array.isArray(data.records) ? data.records : [];
      const visibleRecords = rawRecords.filter((rec) => {
        const m = String(rec.khuVuc || "").match(/\d+/);
        return !m || appStore.canEnterFloor(parseInt(m[0], 10));
      });

      if (!data || !data.ok || visibleRecords.length === 0) {
        const looksConversational = !intent.explicitLookup && text.split(/\s+/).length >= 4;
        if (looksConversational) {
          avatar3d.setMood("meditating", 6);
          const reply =
            "🙏 A Di Đà Phật! Tiểu tăng không thấy hồ sơ nào khớp — nếu thí chủ hỏi việc khác thì tiểu tăng đang bận tu tập ạ. Thí chủ vui lòng nói hoặc gõ ngắn gọn họ tên / mã vị trí nhé.";
          appendMessage("bot", escapeHtml(reply));
          if (fromVoice) speakVietnamese("A Di Đà Phật! Tiểu tăng đang bận tu tập, thí chủ vui lòng nói ngắn gọn họ tên cần tìm ạ.");
        } else {
          avatar3d.setMood("idle");
          const reply = `🙏 A Di Đà Phật! Tiểu tăng chưa tìm thấy hồ sơ cho "${intent.tuKhoa}". Thí chủ thử gõ ngắn hơn (1–2 chữ trong tên, không cần dấu) hoặc mã vị trí như II.L15 nhé.`;
          appendMessage("bot", escapeHtml(reply));
          if (fromVoice) speakVietnamese(`Tiểu tăng chưa tìm thấy hồ sơ cho ${intent.tuKhoa}. Thí chủ thử nói ngắn gọn lại nhé.`);
        }
        return;
      }

      // Đồng bộ kết quả ra giao diện chính
      if (onSearchResults) {
        onSearchResults(
          { ...data, records: visibleRecords, totalFound: visibleRecords.length },
          { tuKhoa: intent.tuKhoa, locThem: intent.locThem }
        );
      }

      lastMatchedRecords = visibleRecords;
      avatar3d.setMood("guiding", 6);

      if (visibleRecords.length === 1) {
        const rec = visibleRecords[0];
        const loc = parseLocation(rec.khuVuc, rec.stt);
        const isSpecialF = Boolean(rec.isSpecialFloor) || (loc.tang && appStore.isSpecialFloor(loc.tang));
        const locSpoken = [
          loc.tang ? `Tầng ${loc.tang}` : rec.khuVuc,
          loc.cua ? `Cửa ${loc.cua}` : "",
          loc.ke ? `${isSpecialF ? "Dãi" : "Kệ"} ${loc.ke}` : "",
          loc.so ? `Ô số ${loc.so}` : ""
        ]
          .filter(Boolean)
          .join(", ");

        const intro = `🙏 A Di Đà Phật! Đã dẫn tới vị trí trên Tháp 3D:`;
        appendMessage("bot", `<div>${escapeHtml(intro)}</div>${buildRecordMiniCardHtml(rec, 0)}`);
        lastSearchWasSingleAutoGuided = true;

        // Thu gọn hộp thoại & ẩn bong bóng thoại để CHỈ hiện đúng 1 thẻ vị trí duy nhất, không chồng chéo!
        closePanel();
        hideBubble();

        // Tự động dẫn đến đúng Tầng & Cửa trên Tháp 3D
        guideRecordOnTower(rec);

        if (fromVoice) {
          speakVietnamese(`A Di Đà Phật! Đã tìm thấy ${rec.hoTen || rec.phapDanh} tại ${locSpoken}. Tiểu tăng đang dẫn lên Tháp 3D ạ.`);
        }
      } else {
        const shown = visibleRecords.slice(0, 6);
        const cardsHtml = shown.map((rec, idx) => buildRecordMiniCardHtml(rec, idx)).join("");
        const moreNote =
          visibleRecords.length > shown.length
            ? `<div class="monk-more-note">Còn ${visibleRecords.length - shown.length} hồ sơ nữa.</div>`
            : "";
        appendMessage(
          "bot",
          `<div>🙏 A Di Đà Phật! Tìm thấy <strong>${visibleRecords.length} hồ sơ</strong>. Thí chủ chọn 1 vị để tiểu tăng dẫn lên Tháp 3D:</div>${cardsHtml}${moreNote}`
        );

        if (fromVoice) {
          speakVietnamese(`A Di Đà Phật! Tiểu tăng tìm thấy ${visibleRecords.length} hồ sơ phù hợp. Thí chủ chọn trên màn hình để xem vị trí trên Tháp 3D ạ.`);
        }
      }
    } catch {
      loadingRow.remove();
      avatar3d.setMood("idle");
      appendMessage("bot", "🙏 Không kết nối được máy chủ tra cứu lúc này. Thí chủ kiểm tra mạng rồi thử lại giúp tiểu tăng nhé.");
    } finally {
      isSearching = false;
    }
  }

  // Tin nhắn chào mở đầu
  resetChatToGreeting();

  // Sự kiện UI
  avatarBtnEl.addEventListener("click", () => {
    if (isOpen) closePanel();
    else openPanel({ focusInput: window.innerWidth >= 700 });
  });

  if (clearBtnEl) {
    clearBtnEl.addEventListener("click", () => {
      stopListening();
      if (inputEl) inputEl.value = "";
      resetChatToGreeting();
      if (onClearSearch) onClearSearch();
      if (inputEl) inputEl.focus();
    });
  }

  if (bubbleEl) {
    bubbleEl.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-monk-bubble]")) {
        bubbleEl.hidden = true;
        return;
      }
      openPanel({ focusInput: true });
    });
  }

  if (bubbleCloseBtn) {
    bubbleCloseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (bubbleEl) bubbleEl.hidden = true;
    });
  }

  if (panelCloseBtn) {
    panelCloseBtn.addEventListener("click", closePanel);
  }

  if (voiceToggleBtn) {
    voiceToggleBtn.addEventListener("click", () => {
      voiceReplyEnabled = !voiceReplyEnabled;
      syncVoiceBtnUi();
      if (!voiceReplyEnabled && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    });
  }

  if (micBtnEl) {
    micBtnEl.addEventListener("click", () => {
      openPanel();
      startListening();
    });
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = inputEl.value.trim();
    if (!val) return;
    inputEl.value = "";
    handleUserInput(val, { fromVoice: false });
  });

  messagesEl.addEventListener("click", (e) => {
    const guideBtn = e.target.closest("[data-monk-guide-idx]");
    if (guideBtn) {
      const idx = parseInt(guideBtn.dataset.monkGuideIdx, 10);
      const rec = lastMatchedRecords[idx];
      if (rec) {
        closePanel();
        hideBubble();
        guideRecordOnTower(rec, { openCard: false });
      }
      return;
    }

    const cardBtn = e.target.closest("[data-monk-card-idx]");
    if (cardBtn) {
      const idx = parseInt(cardBtn.dataset.monkCardIdx, 10);
      const rec = lastMatchedRecords[idx];
      if (rec) {
        closePanel();
        guideRecordOnTower(rec, { openCard: true });
      }
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen) closePanel();
  });

  const launcherEl = widgetEl ? widgetEl.querySelector(".monk-launcher") : null;
  let cornerHidden = false;

  function setCornerHidden(hidden) {
    cornerHidden = Boolean(hidden);
    if (launcherEl) launcherEl.hidden = cornerHidden;
    avatar3d.setPaused(cornerHidden);
  }

  return {
    openPanel,
    closePanel,
    hideBubble,
    setCornerHidden,
    setMood: (m, sec) => avatar3d.setMood(m, sec)
  };
}
