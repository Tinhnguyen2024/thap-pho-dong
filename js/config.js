export const CONFIG = {
  // DÁN ĐÚNG LINK /exec CỦA APPS SCRIPT VÀO ĐÂY (KHÔNG KÈM ?action=sync...)
  API_URL: "https://script.google.com/macros/s/AKfycbw0_Mlw4JHzoEFbFeYb9t86KBc4QH_5gdabE1E0xiHfFczZrFwBR2_pU_THQu0JKIVevw/exec",
  SITE_TITLE: "THÁP PHỔ ĐỒNG",
  SITE_SUBTITLE: "Cổng Thông Tin, Tra Cứu & Sơ Đồ 2D Trực Tuyến",
  TOTAL_FLOORS: 6,

  // Cài đặt mặc định cho chế độ ảnh trên Web:
  SHOW_PHOTOS_DEFAULT: true,       // true = Mặc định hiện ảnh | false = Mặc định ẩn ảnh
  PHOTO_SCOPE_DEFAULT: "all",      // "all" = Cả tìm kiếm & Sơ đồ 2D | "search_only" = Chỉ hiện khi tìm kiếm
  ALLOW_USER_PHOTO_TOGGLE: true,   // true = Hiện nút ⚙️ Cài đặt cho phép bật/tắt ảnh trên web

  // Đường dẫn ảnh biểu tượng Phật góc trên trái thẻ (để "" sẽ dùng biểu tượng hoa sen vàng mặc định)
  // Nếu muốn dùng hình thật, đặt file vào thư mục images/phat.png rồi điền "images/phat.png"
  BUDDHA_ICON_URL: ""
};

export const ALL_ZONES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

export const DEFAULT_SHELVES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
  "K", "L", "M", "N", "O", "P", "Q", "R", "S"
];

export const NEWS_ITEMS = [
  {
    date: "THÔNG BÁO",
    title: "Hướng dẫn tra cứu vị trí & xem sơ đồ Tháp 6 tầng",
    body: "Quý Phật tử có thể tra cứu nhanh bằng Họ tên (không cần dấu) ở ô tìm kiếm, hoặc nhấn trực tiếp vào từng Tầng trên mô hình Tháp 6 tầng 2D -> chọn Cửa (I - XI) -> nhấn vào từng ô để xem thẻ thông tin chi tiết. Có thể bấm nút ⚙️ Cài đặt ở góc trên để bật/tắt hiển thị ảnh."
  }
];
