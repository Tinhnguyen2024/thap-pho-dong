export const CONFIG = {
  // DÁN ĐÚNG LINK /exec CỦA APPS SCRIPT VÀO ĐÂY (KHÔNG KÈM ?action=sync...)
  API_URL: "https://script.google.com/macros/s/AKfycbw0_Mlw4JHzoEFbFeYb9t86KBc4QH_5gdabE1E0xiHfFczZrFwBR2_pU_THQu0JKIVevw/exec",
  SITE_TITLE: "THÁP PHỔ ĐỒNG",
  SITE_SUBTITLE: "Cổng Thông Tin, Tra Cứu & Sơ Đồ 2D Trực Tuyến",
  TOTAL_FLOORS: 6
};

// Danh sách 11 Cửa chuẩn theo sơ đồ Tháp Phổ Đồng
export const ALL_ZONES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

// Thứ tự các kệ từ A -> S
export const DEFAULT_SHELVES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

// Danh sách thông báo tĩnh (thêm mục mới lên đầu mảng để hiện trước)
export const NEWS_ITEMS = [
  {
    date: "THÔNG BÁO",
    title: "Hướng dẫn tra cứu vị trí & xem sơ đồ Tháp 6 tầng",
    body: "Quý Phật tử có thể tra cứu nhanh bằng Họ tên (không cần dấu) ở ô tìm kiếm, hoặc nhấn trực tiếp vào từng Tầng trên mô hình Tháp 6 tầng 2D -> chọn Cửa (I - XI) -> nhấn vào từng ô để xem thẻ thông tin chi tiết."
  }
];
