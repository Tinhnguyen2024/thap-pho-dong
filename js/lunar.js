/**
 * Lịch Âm - Dương Việt Nam (Thuật toán Hồ Ngọc Đức, UTC+7, chạy 100% offline trên trình duyệt).
 * Giữ nguyên logic từ DangKy - v18.ahk để tự tính Ngày mất ÂL <-> DL và Tuổi mụ.
 */
const PI = Math.PI;
const CANS = ["CANH", "TÂN", "NHÂM", "QUÝ", "GIÁP", "ẤT", "BÍNH", "ĐINH", "MẬU", "KỶ"];
const CHIS = ["THÂN", "DẬU", "TUẤT", "HỢI", "TÝ", "SỬU", "DẦN", "MÃO", "THÌN", "TỴ", "NGỌ", "MÙI"];

function jdFromDate(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function jdToDate(jd) {
  let b, c;
  if (jd > 2299160) {
    const a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return { d: day, m: month, y: year };
}

function calcNewMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11
    ? (0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3)
    : (-0.000278 + 0.000265 * T + 0.000262 * T2);
  return jd1 + C1 - deltat;
}

function calcSunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * Math.floor(L / (PI * 2));
  return L;
}

function getNewMoonDay(k, timeZone = 7) {
  return Math.floor(calcNewMoon(k) + 0.5 + timeZone / 24);
}

function getSunLongitudeSector(dayNumber, timeZone = 7) {
  return Math.floor((calcSunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
}

function getLunarMonth11(yy, timeZone = 7) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  if (getSunLongitudeSector(nm, timeZone) >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11, timeZone = 7) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitudeSector(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitudeSector(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export function convertSolar2Lunar(dd, mm, yy, timeZone = 7) {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k, timeZone);

  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }

  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = 0;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = 1;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  return { d: lunarDay, m: lunarMonth, y: lunarYear, leap: lunarLeap };
}

export function convertLunar2Solar(lunarDay, lunarMonth, lunarYear, lunarLeap = 0, timeZone = 7) {
  let a11, b11;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (lunarLeap !== 0 && lunarMonth !== leapMonth) return null;
    if (lunarLeap !== 0 || off >= leapOff) off += 1;
  }
  const monthStart = getNewMoonDay(k + off, timeZone);
  return jdToDate(monthStart + lunarDay - 1);
}

export function namSangCanChi(year) {
  return `${CANS[year % 10]} ${CHIS[year % 12]}`;
}

export function timNamCanChi(chuoi, refYear) {
  const s = String(chuoi || "").toUpperCase().replace(/QUÍ/g, "QUÝ").replace(/TỊ/g, "TỴ");
  const canVal = CANS.findIndex((c) => s.includes(c));
  const chiVal = CHIS.findIndex((c) => s.includes(c));
  if (canVal === -1 || chiVal === -1) return null;

  const nowY = new Date().getFullYear();
  let minDiff = 9999;
  let bestYear = null;
  for (let i = 1; i <= 160; i++) {
    const y = nowY + 5 - i;
    if (y % 10 === canVal && y % 12 === chiVal) {
      if (Math.abs(y - refYear) < minDiff) {
        minDiff = Math.abs(y - refYear);
        bestYear = y;
      }
    }
  }
  return bestYear;
}

export function parseSolarDateStr(str) {
  const m = String(str || "").trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const y = parseInt(m[3], 10);
  if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1900 && y <= 2100) {
    return { d, m: mo, y };
  }
  return null;
}

export function parseLunarDateStr(str, refYear) {
  const m = String(str || "").trim().match(/^(\d{1,2})[/\-.](\d{1,2})(\s*\(?N(huận)?\)?)?[/\-.](.+)$/i);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const leap = m[3] && m[3].trim() ? 1 : 0;
  const yPart = m[5].trim();
  let y = 0;
  if (/^\d{4}$/.test(yPart)) {
    y = parseInt(yPart, 10);
  } else {
    const foundY = timNamCanChi(yPart, refYear);
    if (foundY) y = foundY;
  }
  if (d >= 1 && d <= 30 && mo >= 1 && mo <= 12 && y >= 1900 && y <= 2100) {
    return { d, m: mo, y, leap };
  }
  return null;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatSolarDateStr(d, m, y) {
  return `${pad2(d)}/${pad2(m)}/${y}`;
}

export function formatLunarDateStr(d, m, y, leap = 0, yearFormat = "CanChi") {
  const yPart = yearFormat === "Number" ? String(y) : namSangCanChi(y);
  return `${pad2(d)}/${pad2(m)}${leap ? "(N)" : ""}/${yPart}`;
}
