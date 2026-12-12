/**
 * Tách thông tin Tầng - Cửa - Kệ - Số từ tên sheet và mã cột A (VD: "TANG 1", "I.C11" hoặc "VIII.C1").
 * Trả về object có cấu trúc sẵn sàng để hiển thị thẻ và kết nối sơ đồ 2D/3D sau này.
 */
export function parseLocation(sheetName, rawCode) {
  const sheetText = String(sheetName || "").trim();
  const codeText  = String(rawCode || "").trim().toUpperCase();

  // 1. Tách số tầng từ tên sheet (VD: "TANG 1" -> "1", "Tầng 3" -> "3")
  const floorMatch = sheetText.match(/\d+/);
  const tang = floorMatch ? floorMatch[0] : sheetText;

  // 2. Tách Cửa (La Mã) - Kệ (Chữ cái A-Z) - Số hũ (Số) từ cột A
  // Ưu tiên mẫu có dấu ngăn cách (VD: "I.C11", "VII.C5", "VIII.C.1", "II-A-03")
  let codeMatch = codeText.match(/^([IVXLCDM]+)\s*[.\-\s/]+\s*([A-Z])\s*[.\-\s/]*\s*(\d+[A-Z0-9]*)$/);

  // Dự phòng nếu mã cột A viết liền không dấu chấm (VD: "IC11", "VIIC5")
  if (!codeMatch) {
    codeMatch = codeText.match(/^([IVXLCDM]+)([A-Z])(\d+[A-Z0-9]*)$/);
  }

  if (codeMatch) {
    const cua = codeMatch[1];
    const ke  = codeMatch[2];
    const so  = codeMatch[3];

    return {
      isParsed: true,
      tang,
      cua,
      ke,
      so,
      rawCode: codeText,
      rawSheet: sheetText,
      displayText: `Tầng: ${tang} - Cửa: ${cua} - Kệ: ${ke} - Số: ${so}`
    };
  }

  // Fallback an toàn nếu gặp mã đặc biệt ngoài quy tắc
  return {
    isParsed: false,
    tang,
    cua: "",
    ke: "",
    so: "",
    rawCode: codeText,
    rawSheet: sheetText,
    displayText: `Tầng: ${tang || "—"} - Vị trí: ${codeText || "—"}`
  };
}
