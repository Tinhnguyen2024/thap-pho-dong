import {
  adminDeleteSlot,
  adminGetSlotFull,
  adminSaveSlot,
  clearAllCaches
} from "./api.js?v=4.4";
import {
  convertLunar2Solar,
  convertSolar2Lunar,
  formatLunarDateStr,
  formatSolarDateStr,
  parseLunarDateStr,
  parseSolarDateStr,
  timNamCanChi
} from "./lunar.js?v=4.4";
import { escapeHtml } from "./ui.js?v=4.4";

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

/**
 * Xoay và nén gọn ảnh chọn từ máy tính/điện thoại về tối đa 600x800 (JPEG 90%) bằng Canvas
 */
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
  formEl,
  applicantGroupEl,
  extraApplicantRowEl,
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
  getAdminToken,
  onUnauthorized,
  onSaved
}) {
  let sourceSlot = null;      // Thông tin gốc khi mở form
  let currentImgObj = null;   // Đối tượng Image đang xem trước (để xoay)
  let rotationDeg = 0;
  let imageAction = "keep";   // "keep" | "upload" | "delete"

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

  function updatePhotoUiState() {
    const noPhotoSt = isNoPhotoStatusVal(inputs.trangThai.value);
    const skipFloor = Boolean(sourceSlot && sourceSlot.skipPhoto);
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
      photoNoteEl.textContent = "Tầng này được cấu hình để ảnh trống trong tab Ảnh & Đường dẫn.";
      return;
    }
    if (notReady) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Chưa gắn thư mục ảnh Drive</span>`;
      photoNoteEl.textContent = "Hãy điền ID thư mục ảnh Drive trong tab Ảnh & Đường dẫn.";
      return;
    }

    if (imageAction === "delete" || !currentImgObj) {
      photoPreviewEl.innerHTML = `<span class="editor-no-photo">Không có ảnh</span>`;
      photoNoteEl.textContent = imageAction === "delete"
        ? "Ảnh cũ sẽ bị xóa khi bấm Lưu thông tin."
        : "Bấm 'Chọn' để tải ảnh chân dung lên Google Drive.";
      return;
    }

    const previewSrc = rotationDeg !== 0
      ? renderRotatedImageDataUrl(currentImgObj, rotationDeg, 360, 480)
      : currentImgObj.src;
    photoPreviewEl.innerHTML = `<img src="${previewSrc}" alt="Xem trước ảnh">`;
    photoNoteEl.textContent = imageAction === "upload"
      ? "Ảnh mới sẽ lưu đúng thư mục & tên chuẩn lên Drive khi bấm Lưu."
      : (sourceSlot && sourceSlot.photoFileName ? `Ảnh hiện tại: ${sourceSlot.photoFileName}` : "Ảnh sẵn sàng.");
  }

  // Tự động tính Tuổi mụ & Chuyển đổi Âm-Dương lịch giống DangKy - v18.ahk
  function autoCalculate(trigger = "MANUAL") {
    const ageOffset = 1; // Tuổi mụ mặc định như DangKyHuCot_Config.ini
    if (trigger === "MANUAL" || trigger === "SAVE") {
      inputs.hoTen.value = inputs.hoTen.value.trim().toUpperCase();
      inputs.phapDanh.value = inputs.phapDanh.value.trim().toUpperCase();
    }

    if (!inputs.ngayDK.value.trim() && !isNoPhotoStatusVal(inputs.trangThai.value)) {
      inputs.ngayDK.value = todayVnStr();
    }
    const namDK = extractYearFromDate(inputs.ngayDK.value);
    if (!inputs.phi.value.trim()) inputs.phi.value = namDK;
    if (!inputs.viengCot.value.trim()) inputs.viengCot.value = namDK;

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
      const newAl = formatLunarDateStr(lun.d, lun.m, lun.y, lun.leap);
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
        if (nsCalc >= 1850 && nsCalc <= namMat) {
          inputs.namSinh.value = String(nsCalc);
          changed.push(`NS=${nsCalc}`);
        }
      }
    }

    if (changed.length > 0) {
      calcHintEl.textContent = `✔ Tự tính: ${changed.join(", ")}`;
    } else if (trigger === "MANUAL") {
      calcHintEl.textContent = "✔ Đã chuẩn hóa chữ & kiểm tra ngày";
    }
  }

  inputs.trangThai.addEventListener("change", updatePhotoUiState);
  inputs.namSinh.addEventListener("blur", () => autoCalculate("NAMSINH"));
  inputs.tuoi.addEventListener("blur", () => autoCalculate("TUOI"));
  inputs.ngayMatDL.addEventListener("blur", () => autoCalculate("DL"));
  inputs.ngayMatAL.addEventListener("blur", () => autoCalculate("AL"));
  inputs.hoTen.addEventListener("blur", () => { inputs.hoTen.value = inputs.hoTen.value.trim().toUpperCase(); });
  inputs.phapDanh.addEventListener("blur", () => { inputs.phapDanh.value = inputs.phapDanh.value.trim().toUpperCase(); });
  autoCalcBtn.addEventListener("click", () => autoCalculate("MANUAL"));

  // Chọn / Xoay / Xóa ảnh
  pickPhotoBtn.addEventListener("click", () => {
    photoFileInput.value = "";
    photoFileInput.click();
  });

  photoFileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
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

  // Mở form tải dữ liệu đầy đủ của 1 ô từ Google Sheets
  async function openForSlot({ sheetName, floor, stt }) {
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

    titleEl.textContent = `✏️ Hồ sơ vị trí ${stt} (${sheetName || ("Tầng " + floor)})`;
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

      const s = res.slot;
      sourceSlot = s;

      inputs.nguoiLamDon.value = s.nguoiLamDon || "";
      inputs.sdt.value = s.sdt || "";
      inputs.diaChi.value = s.diaChi || "";
      inputs.sinhNgayNam.value = s.sinhNgayNam || "";
      inputs.soCCCD.value = s.soCCCD || "";
      inputs.capNgayCCCD.value = s.capNgayCCCD || "";

      // Nếu ô đang là TRỐNG thì mặc định form sang chế độ nhập cốt mới (trạng thái "") cho tiện thao tác
      const rawSt = String(s.trangThai || "").trim();
      const isCurrentlyEmpty = rawSt.toUpperCase() === "TRỐNG" && !s.hoTen;
      if (isCurrentlyEmpty) {
        inputs.trangThai.value = "";
      } else {
        // Nếu có giá trị trạng thái lạ không có trong select -> thêm tạm option
        const optExists = Array.from(inputs.trangThai.options).some((o) => o.value === rawSt);
        if (rawSt && !optExists) {
          const opt = document.createElement("option");
          opt.value = rawSt;
          opt.textContent = rawSt;
          inputs.trangThai.appendChild(opt);
        }
        inputs.trangThai.value = rawSt;
      }

      inputs.tang.value = s.tang || floor || "";
      inputs.cua.value = s.cua || "";
      inputs.ke.value = s.ke || "";
      inputs.hu.value = s.hu || "";
      inputs.hoTen.value = s.hoTen || "";
      inputs.phapDanh.value = s.phapDanh || "";
      inputs.tuoi.value = s.tuoi || "";
      inputs.namSinh.value = s.namSinh || "";
      inputs.ngayDK.value = s.ngayDK || todayVnStr();
      inputs.ngayMatDL.value = s.ngayMatDL || "";
      inputs.ngayMatAL.value = s.ngayMatAL || "";
      inputs.ghiChu.value = s.ghiChu || "";

      const namDK = extractYearFromDate(inputs.ngayDK.value);
      inputs.phi.value = s.phi || (s.isFloor6Style ? "" : namDK);
      inputs.viengCot.value = s.viengCot || (s.isFloor6Style ? "" : namDK);
      inputs.thayTruc.value = s.thayTruc || (s.isFloor6Style ? "" : "THÍCH TỊNH NGHĨA");

      extraApplicantRowEl.hidden = Boolean(s.isFloor6Style);
      feeRowEl.hidden = Boolean(s.isFloor6Style);

      if (s.photoDataUrl) {
        try {
          currentImgObj = await loadImageElement(s.photoDataUrl);
        } catch (e) {
          currentImgObj = null;
        }
      }

      updatePhotoUiState();
      loadingBoxEl.hidden = true;
      formEl.hidden = false;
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

    const newName = inputs.hoTen.value.trim();
    const oldName = (sourceSlot.hoTen || "").trim();
    if (!confirmSwap && oldName && newName && oldName.toUpperCase() !== newName.toUpperCase()) {
      const okRename = window.confirm(
        `Ô này đang có tên [${oldName}].\nBạn muốn đổi thành [${newName}]?`
      );
      if (!okRename) return;
    }

    let uploadDataUrl = "";
    if (imageAction === "upload" && currentImgObj && !isNoPhotoStatusVal(inputs.trangThai.value)) {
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
          trangThai: inputs.trangThai.value,
          hoTen: newName,
          phapDanh: inputs.phapDanh.value.trim(),
          tuoi: inputs.tuoi.value.trim(),
          namSinh: inputs.namSinh.value.trim(),
          ngayMatDL: inputs.ngayMatDL.value.trim(),
          ngayMatAL: inputs.ngayMatAL.value.trim(),
          ngayDK: inputs.ngayDK.value.trim(),
          diaChi: inputs.diaChi.value.trim(),
          sdt: inputs.sdt.value.trim(),
          nguoiLamDon: inputs.nguoiLamDon.value.trim(),
          sinhNgayNam: inputs.sinhNgayNam.value.trim(),
          soCCCD: inputs.soCCCD.value.trim(),
          capNgayCCCD: inputs.capNgayCCCD.value.trim(),
          ghiChu: inputs.ghiChu.value.trim(),
          phi: inputs.phi.value.trim(),
          viengCot: inputs.viengCot.value.trim(),
          thayTruc: inputs.thayTruc.value.trim()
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
          `Vị trí đích (${res.targetInfo}) ĐÃ CÓ hồ sơ: [${res.targetName}].\n\nBạn có chắc chắn muốn HOÁN ĐỔI 2 vị trí này không?`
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

      clearAllCaches();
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
      clearAllCaches();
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
