import { CONFIG, NEWS_ITEMS } from "./config.js";
import { searchRecords } from "./api.js";
import { renderError, renderNews, renderResults } from "./ui.js";

const elements = {
  siteTitle: document.getElementById("siteTitle"),
  siteSubtitle: document.getElementById("siteSubtitle"),
  tabButtons: document.querySelectorAll(".tab-btn"),
  sections: document.querySelectorAll(".section"),
  form: document.getElementById("searchForm"),
  tuKhoa: document.getElementById("tuKhoa"),
  locThem: document.getElementById("locThem"),
  btnSubmit: document.getElementById("btnSubmit"),
  errorBox: document.getElementById("errorBox"),
  resultArea: document.getElementById("resultArea"),
  newsArea: document.getElementById("newsArea")
};

function initHeaderAndNews() {
  elements.siteTitle.textContent = CONFIG.SITE_TITLE;
  elements.siteSubtitle.textContent = CONFIG.SITE_SUBTITLE;
  renderNews(elements.newsArea, NEWS_ITEMS);
}

function initTabs() {
  elements.tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.tab;
      elements.sections.forEach((sec) => sec.classList.toggle("active", sec.id === targetId));
      elements.tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
    });
  });
}

function initSearchForm() {
  elements.form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const tuKhoa = elements.tuKhoa.value.trim();
    const locThem = elements.locThem.value.trim();

    elements.btnSubmit.disabled = true;
    elements.btnSubmit.textContent = "Đang tra cứu hồ sơ...";
    elements.errorBox.innerHTML = "";
    elements.resultArea.innerHTML = "";

    try {
      const data = await searchRecords({ tuKhoa, locThem });
      if (!data.ok) {
        renderError(elements.errorBox, data.msg);
        return;
      }
      renderResults(elements.resultArea, data);
    } catch (err) {
      renderError(
        elements.errorBox,
        "Không thể kết nối máy chủ tra cứu. Vui lòng kiểm tra mạng và thử lại."
      );
    } finally {
      elements.btnSubmit.disabled = false;
      elements.btnSubmit.textContent = "Tra cứu thông tin";
    }
  });
}

initHeaderAndNews();
initTabs();
initSearchForm();
