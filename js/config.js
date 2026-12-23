export const CONFIG = {
  // DÁN ĐÚNG LINK /exec CỦA APPS SCRIPT VÀO ĐÂY (KHÔNG KÈM ?action=sync...)
  API_URL: "https://script.google.com/macros/s/AKfycbw0_Mlw4JHzoEFbFeYb9t86KBc4QH_5gdabE1E0xiHfFczZrFwBR2_pU_THQu0JKIVevw/exec",

  // Giá trị hiển thị dự phòng trước khi tải xong cài đặt từ Google Sheets
  SITE_TITLE: "THÁP PHỔ ĐỒNG",
  SITE_SUBTITLE: "Cổng Thông Tin, Tra Cứu & Sơ Đồ 2D Trực Tuyến",
  TOTAL_FLOORS: 6,

  // Ảnh biểu tượng Phật góc trên trái thẻ (để "" sẽ dùng biểu tượng mặc định)
  BUDDHA_ICON_URL: ""
};

export const ALL_ZONES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

// Tầng 6 (tầng cấu trúc đặc biệt) chỉ có 4 Cửa tương ứng 4 Dãi (I-A, II-B, III-C, IV-D)
export const FLOOR6_ZONES = ["I", "II", "III", "IV"];
export const FLOOR6_DAI_BY_ZONE = {
  I: "A",
  II: "B",
  III: "C",
  IV: "D"
};

export const DEFAULT_SHELVES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

// Thông báo dự phòng nếu sheet THONG_BAO chưa có nội dung
export const FALLBACK_NEWS = [
  {
    date: "THÔNG BÁO",
    title: "Hướng dẫn tra cứu vị trí & xem sơ đồ Tháp 6 tầng",
    body: "Quý Phật tử có thể tra cứu nhanh bằng Họ tên (không cần dấu) ở ô tìm kiếm, hoặc nhấn trực tiếp vào từng Tầng trên mô hình Tháp 2D -> chọn Cửa (I - XI) -> nhấn vào từng ô để xem thẻ thông tin chi tiết."
  }
];

// Giữ tương thích ngược với các bản config.js trước
export const NEWS_ITEMS = FALLBACK_NEWS;
