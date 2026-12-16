import {
  adminDeleteSlot,
  adminGetSlotFull,
  adminSaveSlot,
  clearAllCaches
} from "./api.js?v=4.12";
import {
  buildF15PreviewPath,
  buildF6PreviewPath,
  splitPipeList
} from "./f6Helper.js?v=4.12";
import {
  convertLunar2Solar,
  convertSolar2Lunar,
  formatLunarDateStr,
  formatSolarDateStr,
  parseLunarDateStr,
  parseSolarDateStr,
  timNamCanChi
} from "./lunar.js?v=4.12";
import { escapeHtml } from "./ui.js?v=4.12";

function isNoPhotoStatusVal(val) {
  const s = String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase()
    .trim();
  return s === "trong" || s.includes("sinh phan") || s.includes("sanh phan");
}

function todayVnStr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function extractYearFromDate(str) {
  const m = String(str || "").match(/\b(\d{4})\b/);
  return m ? m[1] : String(new Date().getFullYear());
}

function renderRotatedImageDataUrl(imgEl, rotationDeg, maxW = 600, maxH = 800) {
  const rot = ((rotationDeg % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const srcW = imgEl.naturalWidth || imgEl.width;
  const srcH = imgEl.naturalHeight || imgEl.height;

  const logicalW = swap ? srcH : srcW;
  const logicalH = swap ? srcW : srcH;
  const scale = Math.min(1, maxW / logicalW, maxH / logicalH);
  const outW = Math.max(1, Math.round(logicalW * scale));
  const outH = Math.max(1, Math.round(logicalH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rot * Math.PI) / 180);

  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);
  ctx.drawImage(imgEl, -drawW / 2, -drawH / 2, drawW, drawH);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function createRecordEditorController({
  modalEl,
  titleEl,
  closeBtn,
  loadingBoxEl,
  statusMsgEl,
  swapBannerEl,
  formEl,
  deceasedLegendEl,
  trangThaiRowEl,
  locRowEl,
  lblEdKe,
  lblEdHu,
  lblEdHoTen,
  lblEdPhapDanh,
  lblEdTuoi,
  f6PvRowEl,
  dlF6PhamVi,
  dlF6ChuGoc,
  dlThayTruc,
  ngayDKWrapEl,
  feeRowEl,
  photoBoxEl,
  photoPreviewEl,
  photoFileInput,
  pickPhotoBtn,
  rotLeftBtn,
  rotRightBtn,
  deletePhotoBtn,
  photoNoteEl,
  autoCalcBtn,
  calcHintEl,
  saveBtn,
  deleteBtn,
  inputs,
  appStore,
  getAdminToken,
  onUnauthorized,
  onSaved
}) {
  let sourceSlot = null;
  let admCfg = null;
  let currentImgObj = null;
  let rotationDeg = 0;
  let imageAction = "keep";

  function showMsg(msg, isError = false) {
    if (!msg) {
      statusMsgEl.innerHTML = "";
      return;
    }
    const cls = isError ? "msg-error" : "msg-success";
    statusMsgEl.innerHTML = `<div class="${cls}" style="margin-top:0;margin-bottom:10px;">${escapeHtml(msg)}</div>`;
  }

  function closeModal() {
    modalEl.hidden = true;
    sourceSlot = null;
    currentImgObj = null;
  }

  closeBtn.addEventListener("click", closeModal);
  modalEl.addEventListener("click", (e) => {
    if (e.target.dataset.closeEditor === "true") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalEl.hidden) closeModal();
  });

  function isTargetSpecialFloor() {
    const tStr = String(inputs.tang.value || (sourceSlot && sourceSlot.tang) || "").trim();
    if (admCfg && Array.isArray(admCfg.specialFloors)) {
      return admCfg.specialFloors.includes(tStr);
    }
    return appStore.isSpecialFloor(tStr);
  }

  function applyFloorModeLayout() {
    const isF6 = isTargetSpecialFloor();
    trangThaiRowEl.hidden = isF6;
    f6PvRowEl.hidden = !isF6;
    ngayDKWrapEl.hidden = isF6;
    feeRowEl.hidden = isF6;

    deceasedLegendEl.textContent = isF6
      ? `2. Hồ sơ Tầng ${inputs.tang.value || "6"} (tích Phẩm vị / Chữ gốc để thêm vào tên ảnh)`
      : "2. Thông tin hũ cốt / Vị trí & Hình ảnh";
    lblEdKe.textContent = isF6 ? "Dãi" : "Kệ";
    lblEdHu.textContent = isF6 ? "STT" : "Hũ";
    lblEdHoTen.textContent = isF6 ? "Thế danh" : "Họ và Tên";
    lblEdPhapDanh.textContent = isF6 ? "Pháp danh (tên thật)" : "Pháp danh";
    lblEdTuoi.textContent = isF6 ? "Trụ thế" : "Tuổi";

    updateLiveImgPathPreview();
    updatePhotoUiState();
  }

  function populateDatalists() {
    const cfg = admCfg || appStore.getSnapshot().adminSettings || {};
    const pvArr = splitPipeList(cfg.f6PhamViList || "TKT|HT|ĐĐ|DD|TT|TK|TĐ|TD|NS|NT|SC");
    const cgArr = splitPipeList(cfg.f6ChuGocList || "THÍCH");
    const ttArr = splitPipeList(cfg.thayTrucList || "THÍCH TỊNH NGHĨA");

    dlF6PhamVi.innerHTML = pvArr.map((v) => `<option value="${escapeHtml(v)}">`).join("");
    dlF6ChuGoc.innerHTML = cgArr.map((v) => `<option value="${escapeHtml(v)}">`).join("");
    dlThayTruc.innerHTML = ttArr.map((v) => `<option value="${escapeHtml(v)}">`).join("");

    // Nạp danh sách Trạng thái cho 5 tầng dưới
    const stArr = splitPipeList(cfg.trangThaiList || "TRỐNG|SINH PHẦN|đã đký thủy táng");
    const prevVal = inputs.trangThai.value;
    const opts = [`<option value="">Đã có cốt (LINH CỐT)</option>`];
    stArr.forEach((st) => {
      const lbl = st === "SINH PHẦN"
        ? "SINH PHẦN (không dùng ảnh)"
        : (st === "TRỐNG" ? "TRỐNG (Xóa hồ sơ)" : st);
      opts.push(`<option value="${escapeHtml(st)}">${escapeHtml(lbl)}</option>`);
    });
    inputs.trangThai.innerHTML = opts.join("");
    inputs.trangThai.value = prevVal;
  }

  function updateLiveImgPathPreview() {
    const cfg = admCfg || appStore.getSnapshot().adminSettings || {};
    const tang = String(inputs.tang.value || "").trim();
    const cua  = String(inputs.cua.value || "").trim().toUpperCase();
    const ke   = String(inputs.ke.value || "").trim().toUpperCase();
    const hu   = String(inputs.hu.value || "").trim();
    const hoTen = String(inputs.hoTen.value || "").trim();
    const phapDanh = String(inputs.phapDanh.value || "").trim();
    const isF6 = isTargetSpecialFloor();

    if (!isF6 && isNoPhotoStatusVal(inputs.trangThai.value)) {
      inputs.liveImgPath.value = "(Trạng thái SINH PHẦN / TRỐNG không lưu ảnh)";
      return;
    }

    const skipList = Array.isArray(cfg.skipPhotoFloors) ? cfg.skipPhotoFloors : [];
    if (tang && skipList.includes(tang)) {
      inputs.liveImgPath.value = `(Tầng ${tang} đang được cài đặt bỏ qua map ảnh)`;
      return;
    }

    if (!tang || !cua || !ke || !hu || (!hoTen && !(isF6 && phapDanh))) {
      inputs.liveImgPath.value = "Đang chờ đủ Vị trí & Tên hợp lệ...";
      return;
    }

    if (isF6) {
      const res = buildF6PreviewPath({
        tang,
        cua,
        ke,
        hu,
        hoTenRaw: hoTen,
        phapDanhRaw: phapDanh,
        explicitPV: inputs.phamVi.value.trim(),
        explicitCG: inputs.chuGoc.value.trim(),
        includePV: inputs.imgIncludePV.checked,
        includeCG: inputs.imgIncludeCG.checked,
        floorPrefix: cfg.floorFolderPrefix || "TẦNG",
        daiPrefix: cfg.f6DaiPrefix !== undefined ? cfg.f6DaiPrefix : "DÃI",
        subPathPattern: cfg.f6SubPathPattern || "{TangFolder}/{Cua}/{DaiFolder}",
        fileNamePattern: cfg.f6FileNamePattern || "{HoTen} {PhapDanh} {STT}",
        padZero: cfg.f6PadZero !== false,
        cleanHoTen: cfg.f6CleanHoTen !== false,
        pvList: cfg.f6PhamViList || "TKT|HT|ĐĐ|DD|TT|TK|TĐ|TD|NS|NT|SC",
        midSep: cfg.f6MidSep !== undefined ? cfg.f6MidSep : ".,-/–—:",
        cgList: cfg.f6ChuGocList || "THÍCH"
      });
      inputs.liveImgPath.value = res.fullPath || "—";
    } else {
      inputs.liveImgPath.value = buildF15PreviewPath({
        tang,
        cua,
        ke,
        hu,
        hoTenRaw: hoTen,
        phapDanhRaw: phapDanh,
        floorPrefix: cfg.floorFolderPrefix || "TẦNG",
        photoPathTemplate: cfg.photoPathTemplate || "{TangFolder}/{Cua}/{Ke}/{HoTen} {STT}",
        padZero: cfg.f15PadZero !== false
      }) || "—";
    }
  }

  function updatePhotoUiState() {
    const cfg = admCfg || appStore.getSnapshot().adminSettings || {};
    const isF6 = isTargetSpecialFloor();
    const noPhotoSt = !isF6 && isNoPhotoStatusVal(inputs.trangThai.value);
    const skipList = Array.isArray(cfg.skipPhotoFloors) ? cfg.skipPhotoFloors : [];
    const skipFloor = Boolean(inputs.tang.value && skipList.includes(String(inputs.tang.value).trim()));
    const notReady = Boolean(sourceSlot && !sourceSlot.photoFolderReady);
    const disabled = noPhotoSt || skipFloor || notReady;

    photoBoxEl.classList.toggle("is-disabled", disabled);
    pickPhotoBtn.disabled = disabled;
    rotLeftBtn.disabled = disabled || !currentImgObj;
    rotRightBtn.disabled = disabled || !currentImgObj;
    deletePhotoBtn.disabled = !currentImgObj && !(sourceSlot && sourceSlot.photoFileName);

    if (noPhotoSt) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Trạng thái SINH PHẦN / TRỐNG không dùng ảnh</span>`;
      photoNoteEl.textContent = "Đổi sang 'Đã có cốt (LINH CỐT)' để tải ảnh chân dung.";
      return;
    }
    if (skipFloor) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Tầng này đang bỏ qua ảnh</span>`;
      photoNoteEl.textContent = "Bật lại map ảnh tầng này trong Quản trị → Ảnh 1–5 nếu muốn lưu ảnh.";
      return;
    }
    if (notReady) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Chưa gắn thư mục ảnh Drive</span>`;
      photoNoteEl.textContent = "Hãy điền ID thư mục ảnh Drive trong Quản trị.";
      return;
    }

    if (imageAction === "delete" || !currentImgObj) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Kéo ảnh vào đây</span>`;
      photoNoteEl.textContent = imageAction === "delete"
        ? "Ảnh cũ sẽ bị xóa khi bấm Lưu thông tin."
        : "Kéo thả ảnh vào khung hoặc bấm 'Chọn' để tải lên Drive.";
      return;
    }

    const previewSrc = rotationDeg !== 0
      ? renderRotatedImageDataUrl(currentImgObj, rotationDeg, 360, 480)
      : currentImgObj.src;
    photoPreviewEl.innerHTML = `<img src="${previewSrc}" alt="Xem trước ảnh">`;
    photoNoteEl.textContent = imageAction === "upload"
      ? "Ảnh mới sẽ lưu đúng đường dẫn dự kiến lên Drive khi bấm Lưu."
      : (sourceSlot && sourceSlot.photoFileName ? `Ảnh hiện tại: ${sourceSlot.photoFileName}` : "Ảnh sẵn sàng.");
  }

  function autoCalculate(trigger = "MANUAL") {
    const cfg = admCfg || appStore.getSnapshot().adminSettings || {};
    const ageOffset = cfg.ageAddOne === false ? 0 : 1;
    const lunarFmt = cfg.lunarYearFormat === "Number" ? "Number" : "CanChi";
    const isF6 = isTargetSpecialFloor();

    if (trigger === "MANUAL" || trigger === "SAVE") {
      inputs.hoTen.value = inputs.hoTen.value.trim().toUpperCase();
      inputs.phapDanh.value = inputs.phapDanh.value.trim().toUpperCase();
      inputs.nguoiLamDon.value = inputs.nguoiLamDon.value.trim().toUpperCase();
      if (isF6) {
        inputs.phamVi.value = inputs.phamVi.value.trim().toUpperCase();
        inputs.chuGoc.value = inputs.chuGoc.value.trim().toUpperCase();
      }
    }

    if (!isF6 && !inputs.ngayDK.value.trim() && !isNoPhotoStatusVal(inputs.trangThai.value)) {
      inputs.ngayDK.value = todayVnStr();
    }
    if (!isF6) {
      const namDK = extractYearFromDate(inputs.ngayDK.value);
      if (!inputs.phi.value.trim()) inputs.phi.value = namDK;
      if (!inputs.viengCot.value.trim()) inputs.viengCot.value = namDK;
    }

    let nsStr = inputs.namSinh.value.trim();
    let tuoiStr = inputs.tuoi.value.trim().replace(/\.0*$/, "");
    let dlStr = inputs.ngayMatDL.value.trim();
    let alStr = inputs.ngayMatAL.value.trim();

    let refYear = new Date().getFullYear();
    if (/^\d{4}$/.test(nsStr) && /^\d+$/.test(tuoiStr)) {
      refYear = parseInt(nsStr, 10) + parseInt(tuoiStr, 10) - ageOffset;
    }

    let dlObj = parseSolarDateStr(dlStr);
    if (dlObj) refYear = dlObj.y;
    let alObj = parseLunarDateStr(alStr, refYear);

    const changed = [];

    if (dlObj && (!alStr || trigger === "DL")) {
      const newDl = formatSolarDateStr(dlObj.d, dlObj.m, dlObj.y);
      if (newDl !== dlStr) inputs.ngayMatDL.value = newDl;
      const lun = convertSolar2Lunar(dlObj.d, dlObj.m, dlObj.y, 7);
      const newAl = formatLunarDateStr(lun.d, lun.m, lun.y, lun.leap, lunarFmt);
      if (newAl !== alStr) {
        inputs.ngayMatAL.value = newAl;
        alStr = newAl;
        alObj = lun;
        changed.push("ÂL");
      }
    } else if (alObj && (!dlStr || trigger === "AL")) {
      const sol = convertLunar2Solar(alObj.d, alObj.m, alObj.y, alObj.leap, 7);
      if (sol) {
        const newDl = formatSolarDateStr(sol.d, sol.m, sol.y);
        if (newDl !== dlStr) {
          inputs.ngayMatDL.value = newDl;
          dlStr = newDl;
          dlObj = sol;
          changed.push("DL");
        }
      }
    }

    let namMat = 0;
    if (dlObj) namMat = dlObj.y;
    else if (alObj) namMat = alObj.y;
    else if (/\b(\d{4})\b/.test(dlStr)) namMat = parseInt(dlStr.match(/\b(\d{4})\b/)[1], 10);
    else if (/\b(\d{4})\b/.test(alStr)) namMat = parseInt(alStr.match(/\b(\d{4})\b/)[1], 10);
    else if (alStr) {
      const yCC = timNamCanChi(alStr, refYear);
      if (yCC) namMat = yCC;
    }

    if (namMat > 0) {
      if (/^\d{4}$/.test(nsStr) && (!tuoiStr || trigger === "NAMSINH" || trigger === "DL" || trigger === "AL")) {
        const tCalc = namMat - parseInt(nsStr, 10) + ageOffset;
        if (tCalc > 0 && tCalc < 150) {
          inputs.tuoi.value = String(tCalc);
          changed.push(`Tuổi=${tCalc}`);
        }
      } else if (/^\d+$/.test(tuoiStr) && (!nsStr || trigger === "TUOI")) {
        const nsCalc = namMat - parseInt(tuoiStr, 10) + ageOffset;
        if (nsCalc >= 1800 && nsCalc <= namMat) {
          inputs.namSinh.value = String(nsCalc);
          changed.push(`NS=${nsCalc}`);
        }
      }
    }

    updateLiveImgPathPreview();
    if (changed.length > 0) {
      calcHintEl.textContent = `✔ Tự tính: ${changed.join(", ")}`;
    } else if (trigger === "MANUAL") {
      calcHintEl.textContent = "✔ Đã chuẩn hóa chữ & kiểm tra ngày";
    }
  }

  // Live bindings
  inputs.tang.addEventListener("input", applyFloorModeLayout);
  inputs.trangThai.addEventListener("change", () => {
    updateLiveImgPathPreview();
    updatePhotoUiState();
  });
  [inputs.cua, inputs.ke, inputs.hu, inputs.hoTen, inputs.phapDanh, inputs.phamVi, inputs.chuGoc]
    .forEach((el) => el.addEventListener("input", updateLiveImgPathPreview));
  [inputs.imgIncludePV, inputs.imgIncludeCG]
    .forEach((el) => el.addEventListener("change", updateLiveImgPathPreview));

  inputs.namSinh.addEventListener("blur", () => autoCalculate("NAMSINH"));
  inputs.tuoi.addEventListener("blur", () => autoCalculate("TUOI"));
  inputs.ngayMatDL.addEventListener("blur", () => autoCalculate("DL"));
  inputs.ngayMatAL.addEventListener("blur", () => autoCalculate("AL"));
  inputs.hoTen.addEventListener("blur", () => { inputs.hoTen.value = inputs.hoTen.value.trim().toUpperCase(); updateLiveImgPathPreview(); });
  inputs.phapDanh.addEventListener("blur", () => { inputs.phapDanh.value = inputs.phapDanh.value.trim().toUpperCase(); updateLiveImgPathPreview(); });
  autoCalcBtn.addEventListener("click", () => autoCalculate("MANUAL"));

  // Chọn / Kéo thả / Xoay / Xóa ảnh
  function handlePickedImageFile(file) {
    if (!file) return;
    if (!/^image\//i.test(file.type || "")) {
      showMsg("Vui lòng chỉ chọn file hình ảnh (JPG, PNG, BMP, WEBP).", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        currentImgObj = await loadImageElement(reader.result);
        rotationDeg = 0;
        imageAction = "upload";
        updatePhotoUiState();
      } catch (err) {
        showMsg("Không thể đọc file ảnh đã chọn.", true);
      }
    };
    reader.readAsDataURL(file);
  }

  pickPhotoBtn.addEventListener("click", () => {
    photoFileInput.value = "";
    photoFileInput.click();
  });
  photoFileInput.addEventListener("change", (e) => {
    handlePickedImageFile(e.target.files && e.target.files[0]);
  });

  photoPreviewEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (!pickPhotoBtn.disabled) photoPreviewEl.classList.add("drag-over");
  });
  photoPreviewEl.addEventListener("dragleave", () => photoPreviewEl.classList.remove("drag-over"));
  photoPreviewEl.addEventListener("drop", (e) => {
    e.preventDefault();
    photoPreviewEl.classList.remove("drag-over");
    if (pickPhotoBtn.disabled) return;
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handlePickedImageFile(f);
  });

  rotLeftBtn.addEventListener("click", () => {
    if (!currentImgObj) return;
    rotationDeg = (rotationDeg - 90 + 360) % 360;
    imageAction = "upload";
    updatePhotoUiState();
  });
  rotRightBtn.addEventListener("click", () => {
    if (!currentImgObj) return;
    rotationDeg = (rotationDeg + 90) % 360;
    imageAction = "upload";
    updatePhotoUiState();
  });
  deletePhotoBtn.addEventListener("click", () => {
    currentImgObj = null;
    rotationDeg = 0;
    imageAction = "delete";
    updatePhotoUiState();
  });

  async function openForSlot({ sheetName, floor, stt, mode = "edit" }) {
    const token = getAdminToken();
    if (!token) {
      if (onUnauthorized) onUnauthorized("Vui lòng đăng nhập Quản trị trước khi chỉnh sửa hồ sơ.");
      return;
    }

    showMsg("");
    calcHintEl.textContent = "";
    sourceSlot = null;
    currentImgObj = null;
    rotationDeg = 0;
    imageAction = "keep";

    const isSwapMode = mode === "swap";
    swapBannerEl.hidden = !isSwapMode;
    locRowEl.classList.toggle("swap-focus", isSwapMode);

    const titlePrefix = mode === "sinhphan"
      ? "🟦 Đăng ký Sinh phần"
      : (mode === "nhapcot" ? "📥 Nhập cốt vào tháp" : (isSwapMode ? "🔄 Hoán đổi vị trí" : "✏️ Hồ sơ vị trí"));
    titleEl.textContent = `${titlePrefix} ${stt} (${sheetName || ("Tầng " + floor)})`;
    loadingBoxEl.hidden = false;
    formEl.hidden = true;
    modalEl.hidden = false;

    try {
      const res = await adminGetSlotFull({ token, floor, sheetName, stt });
      if (res && res.unauthorized) {
        closeModal();
        if (onUnauthorized) onUnauthorized(res.msg);
        return;
      }
      if (!res || !res.ok || !res.slot) {
        loadingBoxEl.hidden = true;
        showMsg((res && res.msg) || "Không tải được dữ liệu vị trí.", true);
        return;
      }

      if (res.adminSettings) {
        admCfg = res.adminSettings;
        appStore.applyAdminSettings(res.adminSettings);
      } else {
        admCfg = appStore.getSnapshot().adminSettings || {};
      }

      populateDatalists();

      const s = res.slot;
      sourceSlot = s;

      inputs.nguoiLamDon.value = s.nguoiLamDon || "";
      inputs.sdt.value = s.sdt || "";
      inputs.diaChi.value = s.diaChi || "";
      inputs.quanHe.value = s.quanHe || "";
      inputs.sinhNgayNam.value = s.sinhNgayNam || "";
      inputs.soCCCD.value = s.soCCCD || "";
      inputs.capNgayCCCD.value = s.capNgayCCCD || "";

      // Xác định trạng thái ban đầu theo nút bấm (giống menu chọn trong DangKy - v22.ahk)
      if (!s.isSpecialFloor) {
        let initSt = String(s.trangThai || "").trim();
        if (mode === "sinhphan") {
          initSt = "SINH PHẦN";
        } else if (mode === "nhapcot" || mode === "register" || (initSt.toUpperCase() === "TRỐNG" && !s.hoTen)) {
          initSt = "";
        }
        const optExists = Array.from(inputs.trangThai.options).some((o) => o.value === initSt);
        if (initSt && !optExists) {
          const opt = document.createElement("option");
          opt.value = initSt;
          opt.textContent = initSt;
          inputs.trangThai.appendChild(opt);
        }
        inputs.trangThai.value = initSt;
      } else {
        inputs.trangThai.value = "";
      }

      inputs.tang.value = s.tang || floor || "";
      inputs.cua.value = s.cua || "";
      inputs.ke.value = s.ke || "";
      inputs.hu.value = s.hu || "";
      inputs.hoTen.value = s.hoTen || "";
      inputs.phamVi.value = s.phamVi || "";
      inputs.chuGoc.value = s.chuGoc || "";
      inputs.imgIncludePV.checked = Boolean(s.imgIncludePV);
      inputs.imgIncludeCG.checked = Boolean(s.imgIncludeCG);
      inputs.phapDanh.value = s.phapDanh || "";
      inputs.tuoi.value = s.tuoi || "";
      inputs.namSinh.value = s.namSinh || "";
      inputs.ngayDK.value = s.ngayDK || (s.isSpecialFloor ? "" : todayVnStr());
      inputs.ngayMatDL.value = s.ngayMatDL || "";
      inputs.ngayMatAL.value = s.ngayMatAL || "";
      inputs.ghiChu.value = s.ghiChu || "";

      const namDK = extractYearFromDate(inputs.ngayDK.value);
      inputs.phi.value = s.phi || (s.isSpecialFloor ? "" : namDK);
      inputs.viengCot.value = s.viengCot || (s.isSpecialFloor ? "" : namDK);
      const defThay = splitPipeList((admCfg && admCfg.thayTrucList) || "THÍCH TỊNH NGHĨA")[0] || "THÍCH TỊNH NGHĨA";
      inputs.thayTruc.value = s.thayTruc || (s.isSpecialFloor ? "" : defThay);

      if (s.photoDataUrl) {
        try { currentImgObj = await loadImageElement(s.photoDataUrl); } catch (e) { currentImgObj = null; }
      }

      applyFloorModeLayout();
      loadingBoxEl.hidden = true;
      formEl.hidden = false;

      if (isSwapMode) {
        setTimeout(() => { inputs.tang.focus(); inputs.tang.select(); }, 50);
      }
    } catch (err) {
      loadingBoxEl.hidden = true;
      showMsg("Không kết nối được máy chủ để tải hồ sơ.", true);
    }
  }

  async function submitSave(confirmSwap = false) {
    if (!sourceSlot) return;
    const token = getAdminToken();
    if (!token) {
      closeModal();
      if (onUnauthorized) onUnauthorized("Phiên quản trị đã hết hạn.");
      return;
    }

    autoCalculate("SAVE");

    const isTargetF6 = isTargetSpecialFloor();
    const newName = inputs.hoTen.value.trim();
    const oldName = (sourceSlot.hoTen || "").trim();
    if (!confirmSwap && oldName && newName && oldName.toUpperCase() !== newName.toUpperCase()) {
      const okRename = window.confirm(`Ô này đang có tên [${oldName}].\nBạn muốn đổi thành [${newName}]?`);
      if (!okRename) return;
    }

    let uploadDataUrl = "";
    if (imageAction === "upload" && currentImgObj && (isTargetF6 || !isNoPhotoStatusVal(inputs.trangThai.value))) {
      uploadDataUrl = renderRotatedImageDataUrl(currentImgObj, rotationDeg, 600, 800);
    }

    saveBtn.disabled = true;
    deleteBtn.disabled = true;
    saveBtn.textContent = "⏳ Đang lưu lên Google Sheets & Drive...";
    showMsg("");

    try {
      const res = await adminSaveSlot({
        token,
        confirmSwap,
        source: {
          sheetName: sourceSlot.sheetName,
          floor: sourceSlot.tang,
          stt: sourceSlot.stt
        },
        target: {
          floor: inputs.tang.value.trim(),
          cua: inputs.cua.value.trim().toUpperCase(),
          ke: inputs.ke.value.trim().toUpperCase(),
          hu: inputs.hu.value.trim()
        },
        data: {
          trangThai: isTargetF6 ? "" : inputs.trangThai.value,
          hoTen: newName,
          phamVi: isTargetF6 ? inputs.phamVi.value.trim() : "",
          chuGoc: isTargetF6 ? inputs.chuGoc.value.trim() : "",
          imgIncludePV: isTargetF6 ? inputs.imgIncludePV.checked : false,
          imgIncludeCG: isTargetF6 ? inputs.imgIncludeCG.checked : false,
          phapDanh: inputs.phapDanh.value.trim(),
          tuoi: inputs.tuoi.value.trim(),
          namSinh: inputs.namSinh.value.trim(),
          ngayMatDL: inputs.ngayMatDL.value.trim(),
          ngayMatAL: inputs.ngayMatAL.value.trim(),
          ngayDK: isTargetF6 ? "" : inputs.ngayDK.value.trim(),
          diaChi: inputs.diaChi.value.trim(),
          sdt: inputs.sdt.value.trim(),
          nguoiLamDon: inputs.nguoiLamDon.value.trim(),
          quanHe: inputs.quanHe.value.trim(),
          sinhNgayNam: inputs.sinhNgayNam.value.trim(),
          soCCCD: inputs.soCCCD.value.trim(),
          capNgayCCCD: inputs.capNgayCCCD.value.trim(),
          ghiChu: inputs.ghiChu.value.trim(),
          phi: isTargetF6 ? "" : inputs.phi.value.trim(),
          viengCot: isTargetF6 ? "" : inputs.viengCot.value.trim(),
          thayTruc: isTargetF6 ? "" : inputs.thayTruc.value.trim()
        },
        imageAction,
        imageDataUrl: uploadDataUrl
      });

      if (res && res.unauthorized) {
        closeModal();
        if (onUnauthorized) onUnauthorized(res.msg);
        return;
      }

      if (res && res.needSwapConfirm) {
        const okSwap = window.confirm(
          `Vị trí đích (${res.targetInfo}) ĐÃ CÓ hồ sơ: [${res.targetName}].\n\nBạn có chắc chắn muốn HOÁN ĐỔI 2 vị trí này (cả thông tin & ảnh) không?`
        );
        if (okSwap) {
          saveBtn.disabled = false;
          deleteBtn.disabled = false;
          saveBtn.textContent = "💾 Lưu thông tin";
          await submitSave(true);
        }
        return;
      }

      if (!res || !res.ok) {
        showMsg((res && res.msg) || "Không lưu được dữ liệu.", true);
        return;
      }

      clearAllCaches(undefined, { includePhotos: true });
      showMsg(res.msg || "Đã lưu thành công!");
      if (onSaved) onSaved(res);
      setTimeout(() => closeModal(), 900);
    } catch (err) {
      showMsg("Lỗi kết nối khi lưu hồ sơ. Vui lòng thử lại.", true);
    } finally {
      saveBtn.disabled = false;
      deleteBtn.disabled = false;
      saveBtn.textContent = "💾 Lưu thông tin";
    }
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    submitSave(false);
  });

  deleteBtn.addEventListener("click", async () => {
    if (!sourceSlot) return;
    const okDel = window.confirm(
      `⚠️ CẢNH BÁO: Xóa sạch dữ liệu và ảnh của vị trí ${sourceSlot.stt} (${sourceSlot.sheetName}) về TRỐNG?`
    );
    if (!okDel) return;

    const token = getAdminToken();
    saveBtn.disabled = true;
    deleteBtn.disabled = true;
    deleteBtn.textContent = "⏳ Đang xóa...";
    showMsg("");

    try {
      const res = await adminDeleteSlot({
        token,
        sheetName: sourceSlot.sheetName,
        floor: sourceSlot.tang,
        stt: sourceSlot.stt
      });
      if (res && res.unauthorized) {
        closeModal();
        if (onUnauthorized) onUnauthorized(res.msg);
        return;
      }
      if (!res || !res.ok) {
        showMsg((res && res.msg) || "Không xóa được dữ liệu.", true);
        return;
      }
      clearAllCaches(undefined, { includePhotos: true });
      showMsg(res.msg || "Đã xóa sạch dữ liệu.");
      if (onSaved) onSaved(res);
      setTimeout(() => closeModal(), 800);
    } catch (err) {
      showMsg("Lỗi kết nối khi xóa dữ liệu.", true);
    } finally {
      saveBtn.disabled = false;
      deleteBtn.disabled = false;
      deleteBtn.textContent = "🗑️ Xóa dữ liệu";
    }
  });

  return { openForSlot };
}
