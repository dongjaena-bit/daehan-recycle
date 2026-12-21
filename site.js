
    "use strict";
    // 기존 Google Apps Script 웹 앱 URL: 단가표, 공지사항, 수거 신청에 그대로 사용합니다.
    const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbz9pM9iGG8gjyxFhFPISuJV-QZIqGtLmIMDFt2P9HSOTsWEu4DawSyWtVtTjih_fPC8/exec";
    // 실제 톡톡 채널 URL을 발급받으면 아래 빈 문자열에 붙여넣으세요.
    // 예: 네이버 톡톡 파트너센터에서 복사한 자신의 HTTPS 상담 링크
    const NAVER_TALK_URL = "";
    // 기존 Apps Script의 실제 저장 성공 응답 및 CORS 지원을 확인하기 전에는 false 유지.
    // true는 POST 응답 JSON의 success === true가 서버 저장 완료를 뜻할 때만 사용하세요.
    const VERIFY_RECEIPT = false;

    const $ = (id) => document.getElementById(id);
    const make = (tag, cls, value) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (value !== undefined) el.textContent = String(value ?? "");
      return el;
    };
    const form = $("pickupForm"), submitBtn = $("submitBtn"), formMessage = $("formMessage");
    let sending = false, lastSentPayload = "";

    function showMessage(type, text) {
      formMessage.className = "message " + type;
      formMessage.textContent = text;
      formMessage.hidden = false;
    }

    function validTalkURL(value) {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" && ["talk.naver.com","talk.naver.me"].includes(parsed.hostname) ? parsed.href : "";
      } catch { return ""; }
    }
    const talk = validTalkURL(NAVER_TALK_URL);
    if (talk) {
      document.querySelectorAll("[data-talk]").forEach(a => { a.href = talk; a.target = "_blank"; a.rel = "noopener noreferrer"; a.hidden = false; });
      if ($("talkPending")) $("talkPending").hidden = true;
      $("mobileMessage").href = talk;
      $("mobileMessage").textContent = "톡톡 상담";
      $("mobileMessage").target = "_blank";
      $("mobileMessage").rel = "noopener noreferrer";
    }

    document.querySelectorAll("[data-photo]").forEach(box => {
      const path = box.dataset.photo.trim(), img = box.querySelector("img"), placeholder = box.querySelector(".photo-placeholder");
      if (!path) return;
      img.addEventListener("load", () => { img.hidden = false; placeholder.hidden = true; }, {once:true});
      img.addEventListener("error", () => { img.hidden = true; placeholder.hidden = false; }, {once:true});
      img.src = path;
      if (img.complete && img.naturalWidth > 0) { img.hidden = false; placeholder.hidden = true; }
    });

    const modal = $("privacyModal");
    document.querySelectorAll("[data-privacy]").forEach(btn => btn.addEventListener("click", () => modal.showModal()));
    document.querySelectorAll("[data-close-privacy]").forEach(btn => btn.addEventListener("click", () => modal.close()));
    modal.addEventListener("click", e => { if (e.target === modal) modal.close(); });

    // 요청 데이터의 키는 원본과 동일합니다: name, phone, region, date, items.
    if (form && submitBtn && formMessage) form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (sending || !form.reportValidity()) return;
      const data = Object.fromEntries(["name","phone","region","date","items"].map(key => [key, String(form.elements[key].value).trim()]));
      if (!data.name || !data.region || !data.items || !data.phone) {
        showMessage("error", "필수 항목을 입력해 주세요."); return;
      }
      const digits = data.phone.replace(/[^0-9]/g, "");
      if (!/^[0-9+()\s-]+$/.test(data.phone) || digits.length < 8 || digits.length > 15) {
        showMessage("error", "연락 가능한 전화번호를 확인해 주세요."); $("phone").focus(); return;
      }
      if (!GOOGLE_SCRIPT_URL) { showMessage("error", "온라인 접수 연결이 준비되지 않았습니다. 전화 또는 문자로 문의해 주세요."); return; }
      const payload = JSON.stringify(data);
      if (lastSentPayload === payload) { showMessage("warning", "동일한 내용의 전송 요청을 이미 시도했습니다. 중복 신청 방지를 위해 전화 또는 문자로 접수 여부를 확인해 주세요."); return; }
      sending = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "신청 내용 전송 중...";
      showMessage("pending", "신청 내용을 전송하고 있습니다.");
      // 응답이 불투명하거나 연결이 끊겨도 실제 저장되었을 수 있으므로 자동 재시도하지 않습니다.
      lastSentPayload = payload;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(GOOGLE_SCRIPT_URL, {
          method: "POST",
          mode: VERIFY_RECEIPT ? "cors" : "no-cors",
          credentials: "omit",
          // text/plain은 단순 요청에 허용되는 유형이며 e.postData.contents JSON 파싱과 호환됩니다.
          headers: {"Content-Type":"text/plain;charset=UTF-8"},
          body: payload,
          signal: controller.signal
        });
        if (response.type === "opaque") {
          showMessage("warning", "신청 내용을 전송했습니다. 현재 서버의 저장 성공 여부는 확인할 수 없습니다. 담당자의 연락을 기다려 주시거나 010-7451-0186으로 접수 여부를 확인해 주세요.");
          return;
        }
        if (!response.ok) throw new Error("HTTP response error");
        const result = await response.json();
        if (result && result.success === true) {
          showMessage("success", "방문 매입 신청이 접수되었습니다. 확인 후 연락드리겠습니다.");
          form.reset();
        } else {
          showMessage("warning", "서버 접수 여부를 확인하지 못했습니다. 중복 신청하지 마시고 010-7451-0186으로 문의해 주세요.");
        }
      } catch (err) {
        showMessage("warning", "전송 중 연결 오류가 발생해 접수 여부를 확인할 수 없습니다. 입력 내용은 유지됩니다. 중복 신청하지 마시고 전화 또는 문자로 확인해 주세요.");
      } finally {
        clearTimeout(timer);
        sending = false;
        submitBtn.disabled = false;
        submitBtn.textContent = "방문 매입 신청하기";
      }
    });

    function priceMessage(text) {
      const row = make("tr"), td = make("td", "board-message", text);
      td.colSpan = 4; row.append(td); if ($("priceTableBody")) $("priceTableBody").replaceChildren(row);
    }
    function noticeMessage(text) { if ($("noticeList")) $("noticeList").replaceChildren(make("p", "notice-message", text)); }
    async function loadSheetBoards() {
      if (!GOOGLE_SCRIPT_URL) {
        priceMessage("매입 단가는 전화 또는 문자로 문의해 주세요.");
        noticeMessage("등록된 공지사항이 없습니다."); return;
      }
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(GOOGLE_SCRIPT_URL, {cache:"no-store", credentials:"omit", signal:controller.signal});
        if (!res.ok) throw new Error("HTTP response error");
        const json = await res.json();
        if (!json || typeof json !== "object") throw new Error("Unexpected response");
        // 시트에서 가져온 문자열도 HTML로 해석하지 않고 textContent로 표시합니다.
        if ($("priceTableBody") && Array.isArray(json.prices) && json.prices.length) {
          const fragment = document.createDocumentFragment();
          let previous = null;
          json.prices.forEach(row => {
            if (!row || typeof row !== "object") return;
            const values = ["item","spec","price","note"].map(key => String(row[key] ?? "").trim());
            if (values.every(v => !v || /^[-–—_=]+$/.test(v))) return;
            const item = values[0] || previous || "기타";
            if (item !== previous) {
              const heading = make("tr"), cell = make("td", "price-group-title", item + " 매입 단가");
              cell.colSpan = 4; cell.style.cssText = "background:#10213a;color:#fff;font-weight:700;text-align:left;padding:13px 16px";
              heading.append(cell); fragment.append(heading); previous = item;
            }
            const tr = make("tr");
            values[0] = item;
            if (/^\d+(?:,\d{3})*$/.test(values[2])) values[2] = Number(values[2].replace(/,/g, "")).toLocaleString("ko-KR") + "원";
            values.forEach((value,i) => tr.append(make("td", i === 2 ? "price-value" : "", value)));
            fragment.append(tr);
          });
          if (fragment.childNodes.length) $("priceTableBody").replaceChildren(fragment); else priceMessage("등록된 매입 기준 항목이 없습니다.");
        } else priceMessage("등록된 매입 기준 항목이 없습니다. 전화 또는 문자로 문의해 주세요.");
        if ($("noticeList") && Array.isArray(json.notices) && json.notices.length) {
          const fragment = document.createDocumentFragment();
          json.notices.forEach(n => {
            if (!n || typeof n !== "object") return;
            const detail = make("details"), summary = make("summary");
            summary.append(make("span","",n.title ?? "공지사항"), make("span","notice-date",n.date ?? ""));
            detail.append(summary, make("p","",n.content ?? ""));
            fragment.append(detail);
          });
          if (fragment.childNodes.length) $("noticeList").replaceChildren(fragment); else noticeMessage("등록된 공지사항이 없습니다.");
        } else noticeMessage("등록된 공지사항이 없습니다.");
      } catch (e) {
        priceMessage("기준표를 불러오지 못했습니다. 매입 단가는 전화 또는 문자로 문의해 주세요.");
        noticeMessage("공지사항을 불러오지 못했습니다. 필요한 내용은 전화 또는 문자로 확인해 주세요.");
      } finally { clearTimeout(timer); }
    }
    if (submitBtn) submitBtn.disabled = false;
    if ($("priceTableBody") || $("noticeList")) loadSheetBoards();
  
// 이전의 긴 단일 페이지 주소(#items 등)도 신규 독립 페이지로 안내합니다.
if (document.querySelector(".hero")) {
  const oldSections={"#items":"items.html","#gallery":"gallery.html","#prices":"prices.html","#partners":"partners.html","#notices":"notices.html","#faq":"faq.html","#apply":"apply.html"};
  if (Object.prototype.hasOwnProperty.call(oldSections,location.hash)) location.replace(oldSections[location.hash]);
}
