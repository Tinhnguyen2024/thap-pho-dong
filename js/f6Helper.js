/**
 * Bộ hàm tách Phẩm vị, Chữ gốc và dựng đường dẫn ảnh xem trước giống hệt DangKy - v22.ahk.
 */
function escapeCharClass(str) {
  return String(str || "").replace(/([\\\]\-\^])/g, "\\$1");
}

export function splitPipeList(pipeStr) {
  return String(pipeStr || "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

function sortPipeListDesc(pipeStr) {
  return splitPipeList(pipeStr).sort((a, b) => b.length - a.length);
}

export function parseNamePartsCustom(rawText, stripPV, pvPipeList, midSepChars, stripCG, cgPipeList) {
  const clean = String(rawText || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  const res = { phamVi: "", chuGoc: "", tenThat: clean };
  if (!clean) return res;

  const sepPat = midSepChars ? `[\\s${escapeCharClass(midSepChars)}]+` : "\\s+";
  const sepRe = new RegExp(`^${sepPat}(.+)$`);
  let rest = clean;

  if (stripPV) {
    const pvList = sortPipeListDesc(pvPipeList);
    const upperRest = rest.toUpperCase();
    for (const pv of pvList) {
      const upperPv = pv.toUpperCase();
      if (rest.length > upperPv.length && upperRest.slice(0, upperPv.length) === upperPv) {
        const afterPv = rest.slice(upperPv.length);
        const m = afterPv.match(sepRe);
        if (m) {
          res.phamVi = rest.slice(0, upperPv.length);
          rest = m[1].trim();
          break;
        }
      }
    }
  }

  if (stripCG && rest) {
    const cgList = sortPipeListDesc(cgPipeList);
    const upperRest = rest.toUpperCase();
    for (const cg of cgList) {
      const upperCg = cg.toUpperCase();
      if (rest.length > upperCg.length && upperRest.slice(0, upperCg.length) === upperCg) {
        const afterCg = rest.slice(upperCg.length);
        const m = afterCg.match(sepRe);
        if (m) {
          res.chuGoc = rest.slice(0, upperCg.length);
          rest = m[1].trim();
          break;
        }
      }
    }
  }

  res.tenThat = rest.trim();
  return res;
}

export function joinPhapHuy(phamVi, chuGoc, phapDanh) {
  return [phamVi, chuGoc, phapDanh]
    .map((v) => String(v || "").trim())
    .filter(Boolean)
    .join(" ");
}

function sanitizePart(str) {
  return String(str || "")
    .replace(/[\\/:*?"<>|\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatStt(hu, padZero) {
  const s = String(hu || "").trim();
  if (!s) return "";
  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return padZero ? String(n).padStart(2, "0") : String(n);
  }
  return s;
}

function applyTokens(pattern, vars) {
  return String(pattern || "")
    .replace(/\{TangFolder\}/gi, vars.tangFolder || "")
    .replace(/\{DaiFolder\}/gi,  vars.daiFolder || "")
    .replace(/\{HoTenGoc\}/gi,   vars.hoTenRaw || "")
    .replace(/\{HoTen\}/gi,      vars.hoTenClean || "")
    .replace(/\{PhamVi\}/gi,     vars.phamVi || "")
    .replace(/\{ChuGoc\}/gi,     vars.chuGoc || "")
    .replace(/\{PhapDanh\}/gi,   vars.phapDanh || "")
    .replace(/\{PhapHuy\}/gi,    vars.phapHuy || "")
    .replace(/\{STT\}/gi,        vars.sttNum || "")
    .replace(/\{Hu2\}/gi,        vars.hu2 || "")
    .replace(/\{Hu\}/gi,         vars.hu || "")
    .replace(/\{Sheet\}/gi,      vars.sheet || "")
    .replace(/\{Tang\}/gi,       vars.tang || "")
    .replace(/\{Cua\}/gi,        vars.cua || "")
    .replace(/\{Dai\}/gi,        vars.ke || "")
    .replace(/\{Ke\}/gi,         vars.ke || "");
}

export function buildF6PreviewPath({
  tang = "6",
  cua = "II",
  ke = "B",
  hu = "7",
  hoTenRaw = "",
  phapDanhRaw = "",
  explicitPV = "",
  explicitCG = "",
  includePV = false,
  includeCG = false,
  floorPrefix = "TẦNG",
  daiPrefix = "DÃI",
  subPathPattern = "{TangFolder}/{Cua}/{DaiFolder}",
  fileNamePattern = "{HoTen} {PhapDanh} {STT}",
  padZero = true,
  cleanHoTen = true,
  pvList = "TKT|HT|ĐĐ|DD|TT|TK|TĐ|TD|NS|NT|SC",
  midSep = ".,-/–—:",
  cgList = "THÍCH"
}) {
  const tangFolder = `${floorPrefix ? floorPrefix + " " : ""}${tang}`;
  const daiFolder = ke ? `${daiPrefix ? daiPrefix + " " : ""}${ke}` : "";
  const sttNum = formatStt(hu, padZero);

  let hoTenClean = String(hoTenRaw || "").trim();
  if (cleanHoTen && hoTenClean) {
    const htP = parseNamePartsCustom(hoTenClean, true, pvList, midSep, true, cgList);
    hoTenClean = joinPhapHuy(includePV ? htP.phamVi : "", includeCG ? htP.chuGoc : "", htP.tenThat);
  }

  let pv = String(explicitPV || "").trim();
  let cg = String(explicitCG || "").trim();
  let pd = String(phapDanhRaw || "").trim();
  let ph = pd;

  if (pv || cg) {
    if (pd) {
      const pSub = parseNamePartsCustom(pd, true, pvList, midSep, true, cgList);
      if (!pv && pSub.phamVi) pv = pSub.phamVi;
      if (!cg && pSub.chuGoc) cg = pSub.chuGoc;
      if ((!explicitPV && pSub.phamVi) || (!explicitCG && pSub.chuGoc)) pd = pSub.tenThat;
    }
    ph = joinPhapHuy(pv, cg, pd);
  } else {
    const sp = parseNamePartsCustom(pd, true, pvList, midSep, true, cgList);
    pv = sp.phamVi;
    cg = sp.chuGoc;
    pd = sp.tenThat;
  }

  const hasPvTk = /\{PhamVi\}/i.test(fileNamePattern);
  const hasCgTk = /\{ChuGoc\}/i.test(fileNamePattern);
  const pdForFile = joinPhapHuy(includePV && !hasPvTk ? pv : "", includeCG && !hasCgTk ? cg : "", pd);

  const vars = {
    tangFolder,
    daiFolder,
    tang: String(tang),
    sheet: `TANG ${tang}`,
    cua: String(cua || "").toUpperCase(),
    ke: String(ke || "").toUpperCase(),
    hu: String(hu || ""),
    hu2: formatStt(hu, true),
    sttNum,
    hoTenClean,
    hoTenRaw: String(hoTenRaw || "").trim(),
    phamVi: includePV ? pv : "",
    chuGoc: includeCG ? cg : "",
    phapDanh: pdForFile,
    phapHuy: ph
  };

  const sub = applyTokens(subPathPattern, vars).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  const fn = sanitizePart(
    applyTokens(fileNamePattern, vars).replace(/\s+,/g, ",").replace(/^[\s,\-]+|[\s,\-]+$/g, "")
  );
  return {
    fileName: fn ? `${fn}.jpg` : "",
    fullPath: sub && fn ? `${sub}/${fn}.jpg` : (fn ? `${fn}.jpg` : "")
  };
}

export function buildF15PreviewPath({
  tang = "5",
  cua = "I",
  ke = "A",
  hu = "3",
  hoTenRaw = "",
  phapDanhRaw = "",
  floorPrefix = "TẦNG",
  photoPathTemplate = "{TangFolder}/{Cua}/{Ke}/{HoTen} {STT}",
  padZero = true
}) {
  const tangFolder = `${floorPrefix ? floorPrefix + " " : ""}${tang}`;
  const sttNum = formatStt(hu, padZero);
  const vars = {
    tangFolder,
    daiFolder: ke,
    tang: String(tang),
    sheet: `TANG ${tang}`,
    cua: String(cua || "").toUpperCase(),
    ke: String(ke || "").toUpperCase(),
    hu: String(hu || ""),
    hu2: formatStt(hu, true),
    sttNum,
    hoTenClean: String(hoTenRaw || "").trim(),
    hoTenRaw: String(hoTenRaw || "").trim(),
    phamVi: "",
    chuGoc: "",
    phapDanh: String(phapDanhRaw || "").trim(),
    phapHuy: String(phapDanhRaw || "").trim()
  };
  const rendered = applyTokens(photoPathTemplate, vars).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  return rendered ? `${rendered}.jpg` : "";
}
