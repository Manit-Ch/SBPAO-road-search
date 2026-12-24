(() => {
  "use strict";

  const STORAGE_KEY = "sbpao_roads_custom_v1";
  const BANNER_DISMISSED_KEY = "sbpao_sample_banner_dismissed";
  const THEME_KEY = "sbpao_theme";
  const THEME_COLORS = {
    dark: "#0b1220",
    light: "#0f2b5b",
  };

  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  const searchForm = document.getElementById("search-form");
  const searchInput = document.getElementById("search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const districtChipsEl = document.getElementById("district-chips");
  const toggleDistrictsBtn = document.getElementById("toggle-districts-btn");
  const resultsHeading = document.getElementById("results-heading");
  const resultsCount = document.getElementById("results-count");
  const sourceBadge = document.getElementById("data-source-badge");
  const resultsGrid = document.getElementById("results-grid");
  const emptyState = document.getElementById("empty-state");
  const resetFiltersBtn = document.getElementById("reset-filters-btn");
  const sampleBanner = document.getElementById("sample-banner");
  const dismissBannerBtn = document.getElementById("dismiss-banner-btn");
  const footerUpdated = document.getElementById("footer-updated");
  const copyDevLineBtn = document.getElementById("copy-dev-line-btn");
  const orderBar = document.getElementById("order-bar");
  const orderBarText = document.getElementById("order-bar-text");
  const orderPdfLink = document.getElementById("order-pdf-link");
  const toastEl = document.getElementById("toast");

  // Dialog elements
  const managerDialog = document.getElementById("manager-dialog");
  const openManagerBtn = document.getElementById("open-manager-btn");
  const closeManagerBtn = document.getElementById("close-manager-btn");
  const orderMetaForm = document.getElementById("order-meta-form");
  const metaOrderTitle = document.getElementById("meta-order-title");
  const metaOrderDate = document.getElementById("meta-order-date");
  const metaOrderUrl = document.getElementById("meta-order-url");
  const orderMetaError = document.getElementById("order-meta-error");
  const csvImportInput = document.getElementById("csv-import-input");
  const downloadTemplateBtn = document.getElementById("download-template-btn");
  const exportJsBtn = document.getElementById("export-js-btn");
  const exportCsvBtn = document.getElementById("export-csv-btn");
  const resetDefaultBtn = document.getElementById("reset-default-btn");
  const addRoadForm = document.getElementById("add-road-form");
  const addFormError = document.getElementById("add-form-error");

  let allRoads = [];
  let dataMeta = {
    isSample: false,
    updatedAt: "",
    orderTitle: "",
    orderDate: "",
    orderUrl: "",
    source: "",
  };
  let isCustomData = false;
  let selectedDistrict = "ทั้งหมด";
  let isDistrictsExpanded = false;
  let toastTimer = null;

  function getSavedTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  }

  function applyTheme(theme, { persist = false } = {}) {
    const resolved = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", resolved);

    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute("content", resolved);
    }
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", THEME_COLORS[resolved]);
    }
    if (themeToggleBtn) {
      const isDark = resolved === "dark";
      const nextActionLabel = isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด";
      themeToggleBtn.setAttribute("aria-pressed", String(isDark));
      themeToggleBtn.setAttribute("aria-label", nextActionLabel);
      themeToggleBtn.setAttribute("title", nextActionLabel);
    }

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, resolved);
      } catch {
        // Ignore storage errors so theme still updates in the current session.
      }
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function normalizeText(value) {
    return String(value ?? "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function sanitizeTelHref(phone) {
    const cleaned = String(phone ?? "").replace(/[^0-9+*#]/g, "");
    return cleaned ? `tel:${cleaned}` : "";
  }

  function sanitizeHttpUrl(rawUrl) {
    const trimmed = String(rawUrl ?? "").trim();
    if (!trimmed) return "";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch {
      // Invalid URL
    }
    return "";
  }

  function normalizeRoadRecord(raw) {
    return {
      code: String(raw.code ?? raw["รหัสสายทาง"] ?? "").trim(),
      name: String(raw.name ?? raw["ชื่อสายทาง"] ?? "").trim(),
      district: String(raw.district ?? raw["อำเภอ"] ?? "").trim(),
      subdistrict: String(raw.subdistrict ?? raw["ตำบล"] ?? "").trim(),
      length_km: String(raw.length_km ?? raw["ระยะทาง_กม"] ?? raw["ระยะทาง"] ?? "").trim(),
      owner: String(raw.owner ?? raw["ผู้รับผิดชอบ"] ?? raw["ช่างผู้รับผิดชอบสายทาง"] ?? "").trim(),
      position: String(raw.position ?? raw["ตำแหน่ง"] ?? raw["ฝ่าย"] ?? "").trim(),
      phone: String(raw.phone ?? raw["เบอร์โทร"] ?? raw["เบอร์ติดต่อ"] ?? raw["เบอร์โทรศัพท์"] ?? "").trim(),
      phone_alt: String(raw.phone_alt ?? raw["เบอร์สำรอง"] ?? raw["โทรศัพท์สำนักงาน"] ?? "").trim(),
      note: String(raw.note ?? raw["หมายเหตุ"] ?? "").trim(),
    };
  }

  function loadInitialData() {
    const defaultRoads = Array.isArray(window.ROADS_DATA)
      ? window.ROADS_DATA.map(normalizeRoadRecord)
      : [];
    const defaultMeta = {
      isSample: false,
      updatedAt: "",
      orderTitle: "",
      orderDate: "",
      orderUrl: "",
      source: "",
      ...(window.ROADS_META || {}),
    };

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.roads) && parsed.roads.length > 0) {
          allRoads = parsed.roads.map(normalizeRoadRecord);
          dataMeta = {
            ...defaultMeta,
            ...(parsed.meta && typeof parsed.meta === "object" ? parsed.meta : {}),
            isSample: false,
            updatedAt: parsed.updatedAt || defaultMeta.updatedAt || "",
          };
          isCustomData = true;
          return;
        }
      }
    } catch {
      // Ignore storage errors and fall back to bundled data.
    }

    allRoads = defaultRoads;
    dataMeta = defaultMeta;
    isCustomData = false;
  }

  function buildOrderSourceText(meta) {
    const title = String(meta.orderTitle ?? "").trim();
    const date = String(meta.orderDate ?? "").trim();
    if (title && date) return `แนบท้าย${title} ลงวันที่ ${date}`;
    if (title) return `แนบท้าย${title}`;
    return String(meta.source ?? "").trim();
  }

  function saveCustomData(roads, metaOverrides = null) {
    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const nextMeta = {
      ...dataMeta,
      ...(metaOverrides && typeof metaOverrides === "object" ? metaOverrides : {}),
      isSample: false,
      updatedAt,
    };
    if (metaOverrides && ("orderTitle" in metaOverrides || "orderDate" in metaOverrides)) {
      nextMeta.source = buildOrderSourceText(nextMeta);
    }
    const payload = { roads, updatedAt, meta: nextMeta };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors (e.g., restricted/private mode) and keep in-memory state.
    }
    allRoads = roads;
    isCustomData = true;
    dataMeta = nextMeta;
    updateStatusUI();
    renderDistrictChips();
    renderResults();
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2400);
  }

  function updateStatusUI() {
    const showSample = Boolean(dataMeta.isSample) && !isCustomData;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(BANNER_DISMISSED_KEY) === "1";
    } catch {
      dismissed = false;
    }
    sampleBanner.hidden = !(showSample && !dismissed);

    if (showSample) {
      sourceBadge.textContent = "ข้อมูลตัวอย่าง";
      sourceBadge.className = "source-badge is-sample";
    } else if (isCustomData) {
      sourceBadge.textContent = "ข้อมูลที่บันทึกในเครื่อง";
      sourceBadge.className = "source-badge is-custom";
    } else {
      sourceBadge.textContent = dataMeta.source || "ข้อมูลสายทาง อบจ.สระบุรี";
      sourceBadge.className = "source-badge";
    }

    const footerParts = [];
    if (dataMeta.source) footerParts.push(dataMeta.source);
    footerParts.push(`ทั้งหมด ${allRoads.length} สายทาง`);
    footerUpdated.textContent = footerParts.join(" • ");

    // Official order reference bar
    const orderDisplayText =
      dataMeta.orderTitle && dataMeta.orderDate
        ? `${dataMeta.orderTitle} (${dataMeta.orderDate})`
        : dataMeta.orderTitle || dataMeta.source || "";
    const safeOrderUrl = sanitizeHttpUrl(dataMeta.orderUrl);

    if (orderBar) {
      if (orderDisplayText || safeOrderUrl) {
        orderBar.hidden = false;
        if (orderBarText) {
          orderBarText.textContent = orderDisplayText || "คำสั่งเฝ้าระวังชี้แนวเขตสายทาง อบจ.สระบุรี";
        }
        if (orderPdfLink) {
          if (safeOrderUrl) {
            orderPdfLink.setAttribute("href", safeOrderUrl);
            orderPdfLink.hidden = false;
          } else {
            orderPdfLink.setAttribute("href", "#");
            orderPdfLink.hidden = true;
          }
        }
      } else {
        orderBar.hidden = true;
      }
    }
  }

  function splitDistricts(districtText) {
    return String(districtText ?? "")
      .split(/\s*[-/,]\s*/)
      .map((part) => part.replace(/^อ\./, "").trim())
      .filter(Boolean);
  }

  function getDistricts() {
    const set = new Set();
    for (const road of allRoads) {
      for (const d of splitDistricts(road.district)) {
        set.add(d);
      }
    }
    const list = Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
    return ["ทั้งหมด", ...list];
  }

  function updateDistrictToggleUI() {
    if (!toggleDistrictsBtn || !districtChipsEl) return;
    const chips = Array.from(districtChipsEl.querySelectorAll(".chip"));
    if (chips.length === 0) {
      toggleDistrictsBtn.hidden = true;
      districtChipsEl.style.maxBlockSize = "";
      districtChipsEl.removeAttribute("data-collapsed");
      return;
    }

    // Measure distinct wrapped rows cleanly with no clipping
    districtChipsEl.style.maxBlockSize = "";
    districtChipsEl.removeAttribute("data-collapsed");

    const rowTops = [];
    const chipRowIndex = new Map();
    for (const chip of chips) {
      const top = chip.offsetTop;
      let rowIdx = rowTops.findIndex((t) => Math.abs(t - top) < 8);
      if (rowIdx === -1) {
        rowTops.push(top);
        rowIdx = rowTops.length - 1;
      }
      chipRowIndex.set(chip, rowIdx);
    }

    if (rowTops.length <= 1) {
      toggleDistrictsBtn.hidden = true;
      toggleDistrictsBtn.setAttribute("aria-expanded", "false");
      return;
    }

    toggleDistrictsBtn.hidden = false;
    toggleDistrictsBtn.setAttribute("aria-expanded", String(isDistrictsExpanded));

    if (isDistrictsExpanded) {
      toggleDistrictsBtn.textContent = "▲ ย่อรายการอำเภอ";
      return;
    }

    const firstRowTop = rowTops[0];
    let firstRowBottom = 0;
    let hiddenCount = 0;
    let selectedHidden = false;
    for (const chip of chips) {
      const rIdx = chipRowIndex.get(chip);
      if (rIdx < 1) {
        firstRowBottom = Math.max(
          firstRowBottom,
          chip.offsetTop + chip.offsetHeight - firstRowTop
        );
      } else {
        hiddenCount++;
        if (chip.textContent === selectedDistrict) {
          selectedHidden = true;
        }
      }
    }

    if (firstRowBottom > 0) {
      // +2px breathing room so bottom chip borders/shadows are never clipped
      districtChipsEl.style.maxBlockSize = `${firstRowBottom + 2}px`;
      districtChipsEl.setAttribute("data-collapsed", "true");
    }

    toggleDistrictsBtn.textContent = selectedHidden
      ? `▼ แสดงเพิ่ม (+${hiddenCount} • เลือก: ${selectedDistrict})`
      : `▼ แสดงอำเภอทั้งหมด (+${hiddenCount})`;
  }

  function renderDistrictChips() {
    const districts = getDistricts();
    if (!districts.includes(selectedDistrict)) {
      selectedDistrict = "ทั้งหมด";
    }

    const fragment = document.createDocumentFragment();
    for (const dist of districts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = dist;
      btn.setAttribute("aria-pressed", String(dist === selectedDistrict));
      btn.addEventListener("click", () => {
        selectedDistrict = dist;
        for (const el of districtChipsEl.querySelectorAll(".chip")) {
          el.setAttribute("aria-pressed", String(el.textContent === dist));
        }
        updateDistrictToggleUI();
        renderResults();
      });
      fragment.appendChild(btn);
    }
    districtChipsEl.replaceChildren(fragment);
    updateDistrictToggleUI();
  }

  function getQueryTokens() {
    const raw = normalizeText(searchInput.value);
    return raw ? raw.split(" ").filter(Boolean) : [];
  }

  function highlightText(text, tokens) {
    const raw = String(text ?? "");
    if (!tokens.length || !raw) return escapeHtml(raw);
    const pattern = tokens.map(escapeRegex).sort((a, b) => b.length - a.length).join("|");
    if (!pattern) return escapeHtml(raw);
    const regex = new RegExp(`(${pattern})`, "gi");
    let result = "";
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtml(raw.slice(lastIndex, match.index));
      }
      result += `<mark class="hl">${escapeHtml(match[0])}</mark>`;
      lastIndex = regex.lastIndex;
      if (match[0].length === 0) regex.lastIndex++;
    }
    if (lastIndex < raw.length) {
      result += escapeHtml(raw.slice(lastIndex));
    }
    return result;
  }

  function filterRoads(tokens) {
    return allRoads.filter((road) => {
      if (selectedDistrict !== "ทั้งหมด") {
        const roadDistricts = splitDistricts(road.district);
        if (!roadDistricts.includes(selectedDistrict)) {
          return false;
        }
      }
      if (!tokens.length) return true;
      const haystack = normalizeText(
        [
          road.code,
          road.name,
          road.district,
          road.subdistrict,
          road.owner,
          road.position,
          road.phone,
          road.phone.replace(/[^0-9]/g, ""),
          road.phone_alt,
          road.phone_alt.replace(/[^0-9]/g, ""),
          road.note,
        ].join(" ")
      );
      return tokens.every((tok) => {
        const cleanTok = tok.replace(/[^0-9]/g, "");
        return haystack.includes(tok) || (cleanTok.length >= 3 && haystack.includes(cleanTok));
      });
    });
  }

  function buildCardHtml(road, tokens) {
    const phoneHref = sanitizeTelHref(road.phone);
    const phoneAltHref = sanitizeTelHref(road.phone_alt);

    const codeBadge = road.code
      ? `<span class="badge badge-code">${highlightText(road.code, tokens)}</span>`
      : "";
    const districtBadge = road.district
      ? `<span class="badge badge-district">อ.${highlightText(road.district, tokens)}</span>`
      : "";
    const lengthBadge = road.length_km
      ? `<span class="badge badge-length">${escapeHtml(road.length_km)} กม.</span>`
      : "";

    const subdistrictHtml = road.subdistrict
      ? `<p class="road-subdistrict">พื้นที่: ต.${highlightText(road.subdistrict, tokens)}</p>`
      : "";

    const positionHtml = road.position
      ? `<p class="owner-position">${highlightText(road.position, tokens)}</p>`
      : "";

    const noteHtml = road.note
      ? `<p class="road-note">${highlightText(road.note, tokens)}</p>`
      : "";

    const phoneSvg = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
    const copySvg = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;
    const userSvg = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

    const primaryCallRow = road.phone && phoneHref
      ? `<div class="call-row">
          <a href="${escapeHtml(phoneHref)}" class="call-btn" aria-label="โทรหา ${escapeHtml(road.owner || "ผู้รับผิดชอบ")} เบอร์ ${escapeHtml(road.phone)}">
            ${phoneSvg}
            <span class="call-number">โทร ${escapeHtml(road.phone)}</span>
          </a>
          <button type="button" class="copy-btn" data-copy-phone="${escapeHtml(road.phone)}" aria-label="คัดลอกเบอร์ ${escapeHtml(road.phone)}">
            ${copySvg}
            <span>คัดลอก</span>
          </button>
        </div>`
      : "";

    const altCallRow = road.phone_alt && phoneAltHref
      ? `<div class="call-row">
          <a href="${escapeHtml(phoneAltHref)}" class="call-btn call-btn-alt" aria-label="โทรเบอร์สำรอง ${escapeHtml(road.phone_alt)}">
            ${phoneSvg}
            <span class="call-number">เบอร์สำรอง ${escapeHtml(road.phone_alt)}</span>
          </a>
          <button type="button" class="copy-btn copy-btn-alt" data-copy-phone="${escapeHtml(road.phone_alt)}" aria-label="คัดลอกเบอร์ ${escapeHtml(road.phone_alt)}">
            ${copySvg}
            <span>คัดลอก</span>
          </button>
        </div>`
      : "";

    return `
      <article class="road-card">
        <div class="card-badges">
          ${codeBadge}
          ${districtBadge}
          ${lengthBadge}
        </div>
        <div class="card-title-block">
          <h3 class="road-title">${highlightText(road.name, tokens)}</h3>
          ${subdistrictHtml}
        </div>
        <div class="owner-box">
          <span class="owner-label">${userSvg}<span>ผู้รับผิดชอบ</span></span>
          <p class="owner-name">${highlightText(road.owner || "-", tokens)}</p>
          ${positionHtml}
        </div>
        ${noteHtml}
        <div class="card-contact">
          ${primaryCallRow}
          ${altCallRow}
        </div>
      </article>
    `;
  }

  function renderResults() {
    const tokens = getQueryTokens();
    clearSearchBtn.hidden = searchInput.value.length === 0;

    const matched = filterRoads(tokens);
    resultsCount.textContent = `พบ ${matched.length} จาก ${allRoads.length} สายทาง`;

    if (matched.length === 0) {
      resultsGrid.innerHTML = "";
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    resultsGrid.innerHTML = matched.map((road) => buildCardHtml(road, tokens)).join("");
  }

  async function copyPhoneNumber(phone) {
    try {
      await navigator.clipboard.writeText(phone);
      showToast(`คัดลอกเบอร์ ${phone} แล้ว`);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = phone;
      temp.style.position = "fixed";
      temp.style.left = "-9999px";
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand("copy");
        showToast(`คัดลอกเบอร์ ${phone} แล้ว`);
      } catch {
        showToast("ไม่สามารถคัดลอกอัตโนมัติได้");
      }
      temp.remove();
    }
  }

  // RFC-4180-compatible CSV parser
  function parseCSV(text) {
    const cleanText = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < cleanText.length; i++) {
      const ch = cleanText[i];
      const next = cleanText[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field.trim());
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && next === "\n") i++;
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) {
          rows.push(row);
        }
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }

    if (rows.length < 2) return [];
    const headerRowIndex = rows.findIndex((cols) =>
      cols.some((c) => {
        const t = c.trim().toLowerCase();
        return t === "ชื่อสายทาง" || t === "รหัสสายทาง" || t === "name" || t === "code";
      })
    );
    const startIdx = headerRowIndex >= 0 ? headerRowIndex : 0;
    const headers = rows[startIdx].map((h) => h.trim());
    return rows.slice(startIdx + 1).map((cols) => {
      const obj = {};
      headers.forEach((header, idx) => {
        obj[header] = cols[idx] ?? "";
      });
      return normalizeRoadRecord(obj);
    }).filter((r) => r.name || r.code);
  }

  function toCSVCell(value) {
    const str = String(value ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  }

  function buildCSVContent(roads) {
    const headers = [
      "รหัสสายทาง",
      "ชื่อสายทาง",
      "อำเภอ",
      "ตำบล",
      "ระยะทาง_กม",
      "ผู้รับผิดชอบ",
      "ตำแหน่ง",
      "เบอร์โทร",
      "เบอร์สำรอง",
      "หมายเหตุ",
    ];
    const lines = [headers.join(",")];
    for (const r of roads) {
      lines.push(
        [
          r.code,
          r.name,
          r.district,
          r.subdistrict,
          r.length_km,
          r.owner,
          r.position,
          r.phone,
          r.phone_alt,
          r.note,
        ].map(toCSVCell).join(",")
      );
    }
    return "\uFEFF" + lines.join("\r\n");
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // Event listeners
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next, { persist: true });
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) {
      applyTheme(event.newValue === "light" ? "light" : "dark");
    }
  });

  searchInput.addEventListener("input", () => {
    renderResults();
  });

  // IME-safe Enter handling for Thai typing
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      searchForm.requestSubmit();
    }
  });

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    renderResults();
    resultsHeading.focus({ preventScroll: false });
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    renderResults();
    searchInput.focus();
  });

  resetFiltersBtn.addEventListener("click", () => {
    searchInput.value = "";
    selectedDistrict = "ทั้งหมด";
    renderDistrictChips();
    renderResults();
    searchInput.focus();
  });

  resultsGrid.addEventListener("click", (event) => {
    const copyBtn = event.target.closest("[data-copy-phone]");
    if (!copyBtn) return;
    const phone = copyBtn.getAttribute("data-copy-phone");
    if (phone) copyPhoneNumber(phone);
  });

  dismissBannerBtn.addEventListener("click", () => {
    sampleBanner.hidden = true;
    try {
      sessionStorage.setItem(BANNER_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  });

  const copyDevLineBtns = [
    document.getElementById("header-copy-dev-line-btn"),
    document.getElementById("copy-dev-line-btn"),
  ].filter(Boolean);
  if (toggleDistrictsBtn) {
    toggleDistrictsBtn.addEventListener("click", () => {
      isDistrictsExpanded = !isDistrictsExpanded;
      updateDistrictToggleUI();
    });
  }

  const brandLogoEl = document.querySelector(".brand-logo");
  const brandTextEl = document.querySelector(".brand-text");
  let lastBrandLogoSize = 0;

  function syncBrandLogoSize() {
    if (!brandLogoEl || !brandTextEl) return;
    const rawHeight = Math.round(brandTextEl.getBoundingClientRect().height);
    if (!rawHeight) return;
    const clamped = Math.max(56, Math.min(112, rawHeight));
    if (lastBrandLogoSize && Math.abs(clamped - lastBrandLogoSize) <= 2) {
      return;
    }
    lastBrandLogoSize = clamped;
    brandLogoEl.style.setProperty("--brand-logo-size", `${clamped}px`);
  }

  let resizeRaf = null;
  window.addEventListener("resize", () => {
    if (typeof requestAnimationFrame !== "function") {
      updateDistrictToggleUI();
      syncBrandLogoSize();
      return;
    }
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null;
      updateDistrictToggleUI();
      syncBrandLogoSize();
    });
  });

  if (brandTextEl && typeof ResizeObserver === "function") {
    const brandResizeObserver = new ResizeObserver(() => {
      syncBrandLogoSize();
    });
    brandResizeObserver.observe(brandTextEl);
  }

  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
    document.fonts.ready.then(() => {
      updateDistrictToggleUI();
      syncBrandLogoSize();
    });
  }

  for (const btn of copyDevLineBtns) {
    btn.addEventListener("click", () => {
      const linePhone = btn.getAttribute("data-copy-phone");
      if (linePhone) copyPhoneNumber(linePhone);
    });
  }

  openManagerBtn.addEventListener("click", () => {
    addFormError.hidden = true;
    if (orderMetaError) orderMetaError.hidden = true;
    if (metaOrderTitle) metaOrderTitle.value = dataMeta.orderTitle || "";
    if (metaOrderDate) metaOrderDate.value = dataMeta.orderDate || "";
    if (metaOrderUrl) metaOrderUrl.value = dataMeta.orderUrl || "";
    managerDialog.showModal();
  });

  if (orderMetaForm) {
    orderMetaForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const nextTitle = metaOrderTitle.value.trim();
      const nextDate = metaOrderDate.value.trim();
      const rawUrl = metaOrderUrl.value.trim();

      if (rawUrl && !sanitizeHttpUrl(rawUrl)) {
        orderMetaError.textContent = "กรุณาระบุลิงก์ที่ขึ้นต้นด้วย https:// หรือ http:// เท่านั้น";
        orderMetaError.hidden = false;
        metaOrderUrl.focus();
        return;
      }

      orderMetaError.hidden = true;
      saveCustomData(allRoads, {
        orderTitle: nextTitle,
        orderDate: nextDate,
        orderUrl: rawUrl ? sanitizeHttpUrl(rawUrl) : "",
      });
      showToast("บันทึกข้อมูลคำสั่งและลิงก์ PDF แล้ว");
    });
  }

  closeManagerBtn.addEventListener("click", () => {
    managerDialog.close();
  });

  managerDialog.addEventListener("click", (event) => {
    if (event.target === managerDialog) {
      managerDialog.close();
    }
  });

  csvImportInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const roads = parseCSV(text);
      if (roads.length === 0) {
        showToast("ไม่พบข้อมูลสายทางในไฟล์ CSV");
        return;
      }
      saveCustomData(roads);
      showToast(`นำเข้าข้อมูลสำเร็จ ${roads.length} สายทาง`);
      managerDialog.close();
    } catch {
      showToast("อ่านไฟล์ CSV ไม่สำเร็จ กรุณาบันทึกเป็น UTF-8");
    } finally {
      csvImportInput.value = "";
    }
  });

  downloadTemplateBtn.addEventListener("click", () => {
    const template = buildCSVContent([
      {
        code: "สบ.ถ. 1-0001",
        name: "สายบ้านตัวอย่าง - บ้านทดสอบ",
        district: "เมืองสระบุรี",
        subdistrict: "ปากเพรียว",
        length_km: "4.50",
        owner: "นายสมชาย ใจดี",
        position: "นายช่างโยธาชำนาญงาน",
        phone: "081-234-5678",
        phone_alt: "036-222-111",
        note: "หมายเหตุเพิ่มเติม",
      },
    ]);
    downloadFile("roads_template.csv", template, "text/csv;charset=utf-8");
    showToast("ดาวน์โหลดไฟล์ต้นแบบ CSV แล้ว");
  });

  exportJsBtn.addEventListener("click", () => {
    const now = new Date();
    const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const meta = {
      isSample: false,
      updatedAt,
      orderTitle: dataMeta.orderTitle || "",
      orderDate: dataMeta.orderDate || "",
      orderUrl: sanitizeHttpUrl(dataMeta.orderUrl),
      source: buildOrderSourceText(dataMeta) || "ข้อมูลสายทาง อบจ.สระบุรี",
    };
    const content = `// ข้อมูลสายทาง อบจ.สระบุรี\nwindow.ROADS_META = ${JSON.stringify(meta, null, 2)};\n\nwindow.ROADS_DATA = ${JSON.stringify(allRoads, null, 2)};\n`;
    downloadFile("roads-data.js", content, "application/javascript;charset=utf-8");
    showToast("ส่งออก roads-data.js แล้ว");
  });

  exportCsvBtn.addEventListener("click", () => {
    const csv = buildCSVContent(allRoads);
    downloadFile("sbpao_roads.csv", csv, "text/csv;charset=utf-8");
    showToast("ส่งออกไฟล์ CSV แล้ว");
  });

  resetDefaultBtn.addEventListener("click", () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    loadInitialData();
    updateStatusUI();
    renderDistrictChips();
    renderResults();
    showToast("รีเซ็ตกลับเป็นข้อมูลหลักจากไฟล์แล้ว");
    managerDialog.close();
  });

  addRoadForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = addRoadForm.name.value.trim();
    const district = addRoadForm.district.value.trim();
    const owner = addRoadForm.owner.value.trim();
    const phone = addRoadForm.phone.value.trim();

    if (!district || !name || !owner || !phone) {
      addFormError.textContent = "กรุณากรอกข้อมูลที่มีเครื่องหมาย * ให้ครบ (อำเภอ, ชื่อสายทาง, ผู้รับผิดชอบ, เบอร์โทรศัพท์หลัก)";
      addFormError.hidden = false;
      const firstEmpty = [addRoadForm.district, addRoadForm.name, addRoadForm.owner, addRoadForm.phone]
        .find((el) => !el.value.trim());
      if (firstEmpty) firstEmpty.focus();
      return;
    }

    addFormError.hidden = true;
    const newRoad = normalizeRoadRecord({
      code: addRoadForm.code.value,
      name,
      district,
      subdistrict: addRoadForm.subdistrict.value,
      length_km: addRoadForm.length_km.value,
      owner,
      position: addRoadForm.position.value,
      phone,
      phone_alt: addRoadForm.phone_alt.value,
      note: addRoadForm.note.value,
    });

    const nextRoads = [newRoad, ...allRoads];
    saveCustomData(nextRoads);
    addRoadForm.reset();
    showToast(`เพิ่มสายทาง “${newRoad.name}” แล้ว`);
    managerDialog.close();
  });

  // Boot
  applyTheme(getSavedTheme());
  loadInitialData();
  updateStatusUI();
  renderDistrictChips();
  renderResults();
  syncBrandLogoSize();
})();
