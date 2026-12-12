/**
 * Tách thông tin Tầng - Cửa - Kệ - Số từ tên sheet và mã cột A (VD: "TANG 1", "I.C11" hoặc "VIII.C1").
 */
export function parseLocation(sheetName, rawCode) {
  const sheetText = String(sheetName || "").trim();
  const codeText  = String(rawCode || "").trim().toUpperCase();

  // 1. Tách số tầng từ tên sheet (VD: "TANG 1" -> "1", "Tầng 3" -> "3")
  const floorMatch = sheetText.match(/\d+/);
  const tang = floorMatch ? String(parseInt(floorMatch[0], 10)) : sheetText;

  // 2. Tách Cửa (La Mã) - Kệ (Chữ cái A-Z) - Số hũ (Số) từ cột A
  let codeMatch = codeText.match(/^([IVXLCDM]+)\s*[.\-\s/]+\s*([A-Z])\s*[.\-\s/]*\s*(\d+[A-Z0-9]*)$/);
  if (!codeMatch) {
    codeMatch = codeText.match(/^([IVXLCDM]+)([A-Z])(\d+[A-Z0-9]*)$/);
  }

  if (codeMatch) {
    const cua = codeMatch[1];
    const ke  = codeMatch[2];
    const so  = codeMatch[3];
    const soNum = parseInt(so, 10);

    return {
      isParsed: true,
      tang,
      cua,
      ke,
      so,
      soNum: isNaN(soNum) ? 0 : soNum,
      rawCode: codeText,
      rawSheet: sheetText,
      displayText: `Tầng: ${tang} - Cửa: ${cua} - Kệ: ${ke} - Số: ${so}`
    };
  }

  return {
    isParsed: false,
    tang,
    cua: "",
    ke: "",
    so: "",
    soNum: 0,
    rawCode: codeText,
    rawSheet: sheetText,
    displayText: `Tầng: ${tang || "—"} - Vị trí: ${codeText || "—"}`
  };
}

export function normalizeSlotKey(floor, rawCode) {
  const f = String(floor || "").replace(/\D/g, "");
  const c = String(rawCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return `${f}|${c}`;
}

export const COLOR_MAP = {
  g: { cls: "c-green",  label: "Trống" },
  r: { cls: "c-red",    label: "Đã đăng ký" },
  b: { cls: "c-blue",   label: "Sinh phần" },
  y: { cls: "c-yellow", label: "Thủy táng" },
  o: { cls: "c-gray",   label: "Khác" }
};
