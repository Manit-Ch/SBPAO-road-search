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

  // ========================================================================
  // Coordinate Checker (Lat/Lon + UTM 47N + GPS) & Interactive Leaflet Map
  // ========================================================================
  const tabSearchBtn = document.getElementById("tab-search");
  const tabMapBtn = document.getElementById("tab-map");
  const panelSearch = document.getElementById("panel-search");
  const panelMap = document.getElementById("panel-map");
  const coordForm = document.getElementById("coord-form");
  const coordInput = document.getElementById("coord-input");
  const clearCoordBtn = document.getElementById("clear-coord-btn");
  const gpsBtn = document.getElementById("gps-btn");
  const coordError = document.getElementById("coord-error");
  const coordResultEl = document.getElementById("coord-result");
  const roadMapEl = document.getElementById("road-map");
  const thresholdChips = Array.from(document.querySelectorAll(".threshold-chip"));

  // ตั้งค่า URL ของ Cloudflare Worker สำหรับคลายลิงก์ย่อ QR (เช่น https://sbpao-qr-resolver.xxx.workers.dev)
  const SHORT_URL_RESOLVER_ENDPOINT = "https://sbpao-qr-resolver.m-choosrijan.workers.dev";
  let coordThresholdMeters = 50;
  let lastCheckedCoord = null;
  let leafletMap = null;
  let roadLayersByCode = new Map();
  let checkMarker = null;
  let highlightedCode = null;

  const WGS84_A = 6378137.0;
  const WGS84_F = 1 / 298.257223563;
  const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
  const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
  const UTM47_LON0 = (99 * Math.PI) / 180;
  const UTM_K0 = 0.9996;

  function utm47ToLatLon(easting, northing) {
    const x = easting - 500000.0;
    const y = northing;
    const m = y / UTM_K0;
    const e2 = WGS84_E2;
    const e4 = e2 * e2;
    const e6 = e4 * e2;
    const mu = m / (WGS84_A * (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const phi1 =
      mu +
      ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
      ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
      ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
      ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

    const sinPhi1 = Math.sin(phi1);
    const cosPhi1 = Math.cos(phi1);
    const tanPhi1 = Math.tan(phi1);
    const n1 = WGS84_A / Math.sqrt(1 - e2 * sinPhi1 * sinPhi1);
    const t1 = tanPhi1 * tanPhi1;
    const c1 = WGS84_EP2 * cosPhi1 * cosPhi1;
    const r1 = (WGS84_A * (1 - e2)) / Math.pow(1 - e2 * sinPhi1 * sinPhi1, 1.5);
    const d = x / (n1 * UTM_K0);

    const latRad =
      phi1 -
      ((n1 * tanPhi1) / r1) *
        ((d * d) / 2 -
          ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * Math.pow(d, 4)) / 24 +
          ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * WGS84_EP2 - 3 * c1 * c1) * Math.pow(d, 6)) / 720);

    const lonRad =
      UTM47_LON0 +
      (d -
        ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
        ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) * Math.pow(d, 5)) / 120) /
        cosPhi1;

    return {
      lat: (latRad * 180) / Math.PI,
      lon: (lonRad * 180) / Math.PI,
    };
  }

  function latLonToUtm47(lat, lon) {
    const phi = (lat * Math.PI) / 180;
    const lam = (lon * Math.PI) / 180;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const tanPhi = Math.tan(phi);
    const e2 = WGS84_E2;
    const e4 = e2 * e2;
    const e6 = e4 * e2;
    const n = WGS84_A / Math.sqrt(1 - e2 * sinPhi * sinPhi);
    const t = tanPhi * tanPhi;
    const c = WGS84_EP2 * cosPhi * cosPhi;
    const a = cosPhi * (lam - UTM47_LON0);
    const m =
      WGS84_A *
      ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
        ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
        ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
        ((35 * e6) / 3072) * Math.sin(6 * phi));

    const easting =
      UTM_K0 *
        n *
        (a +
          ((1 - t + c) * Math.pow(a, 3)) / 6 +
          ((5 - 18 * t + t * t + 72 * c - 58 * WGS84_EP2) * Math.pow(a, 5)) / 120) +
      500000.0;
    const northing =
      UTM_K0 *
      (m +
        n *
          tanPhi *
          ((a * a) / 2 +
            ((5 - t + 9 * c + 4 * c * c) * Math.pow(a, 4)) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * WGS84_EP2) * Math.pow(a, 6)) / 720));

    return { easting: Math.round(easting), northing: Math.round(northing) };
  }

  function parseCoordinateInput(rawInput) {
    const text = String(rawInput ?? "").trim();
    if (!text) return null;

    // 1) Exact pin in Google Maps (!3dlat!4dlon) BEFORE camera center (@lat,lon), plus geo:/q=/ll=/query=
    const urlMatch =
      text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{2,3}\.\d+)/) ||
      text.match(/^geo:(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/i) ||
      text.match(/[?&](?:q|ll|query)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/i) ||
      text.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/);
    if (urlMatch) {
      const lat = Number(urlMatch[1]);
      const lon = Number(urlMatch[2]);
      if (lat >= 5 && lat <= 21 && lon >= 97 && lon <= 106) {
        return { lat, lon, inputType: "Google Maps" };
      }
    }

    // 1.5) DMS format (e.g. 14°37'15.2"N 100°45'27.0"E)
    const dmsMatch = text.match(
      /(\d{1,2})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]\s*([NS])[\s,+]+(\d{2,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]\s*([EW])/i
    );
    if (dmsMatch) {
      let lat = Number(dmsMatch[1]) + Number(dmsMatch[2]) / 60 + Number(dmsMatch[3]) / 3600;
      let lon = Number(dmsMatch[5]) + Number(dmsMatch[6]) / 60 + Number(dmsMatch[7]) / 3600;
      if (dmsMatch[4].toUpperCase() === "S") lat = -lat;
      if (dmsMatch[8].toUpperCase() === "W") lon = -lon;
      if (lat >= 5 && lat <= 21 && lon >= 97 && lon <= 106) {
        return { lat, lon, inputType: "DMS" };
      }
    }

    // 2) Generic two-number extraction (Lat/Lon or UTM 47N)
    const nums = text.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 2) return null;
    const a = Number(nums[0]);
    const b = Number(nums[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

    // UTM Zone 47N (large meter values)
    if (a > 100000 && b > 100000) {
      const easting = a < b ? a : b;
      const northing = a < b ? b : a;
      if (easting >= 160000 && easting <= 950000 && northing >= 500000 && northing <= 2500000) {
        const converted = utm47ToLatLon(easting, northing);
        if (converted.lat >= 5 && converted.lat <= 21 && converted.lon >= 97 && converted.lon <= 106) {
          return { lat: converted.lat, lon: converted.lon, inputType: "UTM 47N" };
        }
      }
      return null;
    }

    // Lat, Lon (auto-swap if user entered Lon, Lat)
    if (a >= 5 && a <= 21 && b >= 97 && b <= 106) {
      return { lat: a, lon: b, inputType: "Lat/Lon" };
    }
    if (b >= 5 && b <= 21 && a >= 97 && a <= 106) {
      return { lat: b, lon: a, inputType: "Lat/Lon" };
    }
    return null;
  }

  function pointToSegmentDistance(lat, lon, p1, p2) {
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
    const x1 = (p1[1] - lon) * mPerDegLon;
    const y1 = (p1[0] - lat) * mPerDegLat;
    const x2 = (p2[1] - lon) * mPerDegLon;
    const y2 = (p2[0] - lat) * mPerDegLat;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / lenSq));
    }
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const dist = Math.hypot(cx, cy);
    const closestLat = p1[0] + t * (p2[0] - p1[0]);
    const closestLon = p1[1] + t * (p2[1] - p1[1]);
    return { dist, closestPoint: [closestLat, closestLon] };
  }

  function findNearestRoads(lat, lon, limit = 3) {
    const geoMap = window.ROADS_GEO;
    if (!geoMap || typeof geoMap !== "object") return [];

    const roadByCode = new Map(allRoads.map((r) => [r.code, r]));
    const results = [];

    for (const [code, entry] of Object.entries(geoMap)) {
      if (!entry || !Array.isArray(entry.segments)) continue;
      let bestDist = Infinity;
      let bestPoint = null;

      for (const seg of entry.segments) {
        for (let i = 0; i < seg.length - 1; i++) {
          const res = pointToSegmentDistance(lat, lon, seg[i], seg[i + 1]);
          if (res.dist < bestDist) {
            bestDist = res.dist;
            bestPoint = res.closestPoint;
          }
        }
      }

      if (bestPoint) {
        results.push({
          code,
          road: roadByCode.get(code) || {
            code,
            name: code,
            district: "",
            subdistrict: "",
            length_km: "",
            owner: "",
            position: "",
            phone: "",
            phone_alt: "",
            note: "",
          },
          distMeters: bestDist,
          closestPoint: bestPoint,
        });
      }
    }

    results.sort((a, b) => a.distMeters - b.distMeters);
    return results.slice(0, limit);
  }

  function formatDistance(meters) {
    if (meters < 1000) {
      return `${Math.round(meters)} ม.`;
    }
    return `${(meters / 1000).toFixed(2)} กม.`;
  }

  function initRoadMap() {
    if (leafletMap || !roadMapEl || typeof L === "undefined") return;

    leafletMap = L.map(roadMapEl, {
      center: [14.5289, 100.9102],
      zoom: 10,
      zoomControl: true,
    });

    const satLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "ภาพถ่ายดาวเทียม Esri",
      }
    );
    const osmLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    });

    satLayer.addTo(leafletMap);
    L.control
      .layers(
        {
          "ภาพถ่ายดาวเทียม": satLayer,
          "แผนที่ถนน (OSM)": osmLayer,
        },
        null,
        { position: "topright" }
      )
      .addTo(leafletMap);

    const geoMap = window.ROADS_GEO || {};
    const roadByCode = new Map(allRoads.map((r) => [r.code, r]));

    for (const [code, entry] of Object.entries(geoMap)) {
      if (!entry || !Array.isArray(entry.segments)) continue;
      const road = roadByCode.get(code);
      const layer = L.polyline(entry.segments, {
        color: "#38bdf8",
        weight: 4,
        opacity: 0.9,
      }).addTo(leafletMap);

      const ownerName = road ? escapeHtml(road.owner || "-") : "-";
      const roadName = road ? escapeHtml(road.name || code) : escapeHtml(code);
      const phone = road ? road.phone : "";
      const telHref = sanitizeTelHref(phone);
      const callLink =
        phone && telHref
          ? `<br><a class="map-popup-call" href="${escapeHtml(telHref)}">โทร ${escapeHtml(phone)}</a>`
          : "";

      layer.bindPopup(
        `<div class="map-popup">
          <div class="map-popup-code">${escapeHtml(code)}</div>
          <div>${roadName}</div>
          <div>ผู้รับผิดชอบ: <strong>${ownerName}</strong></div>
          ${callLink}
        </div>`
      );
      roadLayersByCode.set(code, layer);
    }

    leafletMap.on("click", (ev) => {
      const lat = Number(ev.latlng.lat.toFixed(6));
      const lon = Number(ev.latlng.lng.toFixed(6));
      if (coordInput) {
        coordInput.value = `${lat}, ${lon}`;
        if (clearCoordBtn) clearCoordBtn.hidden = false;
      }
      runCoordinateCheck({ lat, lon, inputType: "แผนที่" });
    });
  }

  function updateMapOverlay(lat, lon, nearest) {
    if (!leafletMap || typeof L === "undefined") return;

    if (highlightedCode && roadLayersByCode.has(highlightedCode)) {
      roadLayersByCode.get(highlightedCode).setStyle({ color: "#38bdf8", weight: 4, opacity: 0.9 });
    }
    if (checkMarker) {
      leafletMap.removeLayer(checkMarker);
      checkMarker = null;
    }

    checkMarker = L.circleMarker([lat, lon], {
      radius: 8,
      color: "#ffffff",
      weight: 2.5,
      fillColor: "#ef4444",
      fillOpacity: 1,
    })
      .addTo(leafletMap)
      .bindPopup(`<strong>จุดที่ตรวจสอบ</strong><br>${lat.toFixed(6)}, ${lon.toFixed(6)}`)
      .openPopup();

    if (nearest && nearest.closestPoint) {
      highlightedCode = nearest.code;
      const layer = roadLayersByCode.get(nearest.code);
      if (layer) {
        layer.setStyle({ color: "#facc15", weight: 6, opacity: 1 });
        layer.bringToFront();
      }

      const bounds = L.latLngBounds([[lat, lon], nearest.closestPoint]);
      leafletMap.fitBounds(bounds.pad(0.45), { maxZoom: 17 });
    } else {
      leafletMap.setView([lat, lon], 15);
    }
  }

  function renderCoordinateResult(coord, nearestList) {
    if (!coordResultEl) return;
    const best = nearestList[0];
    const isNear = Boolean(best && best.distMeters <= coordThresholdMeters);
    const utm = latLonToUtm47(coord.lat, coord.lon);
    const gmapsUrl = `https://www.google.com/maps?q=${coord.lat.toFixed(6)},${coord.lon.toFixed(6)}`;

    const verdictTitle = best
      ? isNear
        ? `🟢 อยู่ในระยะใกล้สายทาง อบจ. (${formatDistance(best.distMeters)} ≤ ${coordThresholdMeters} ม.)`
        : `🟡 ไม่พบสายทาง อบจ. ในระยะ ${coordThresholdMeters} ม. (ใกล้สุด ${formatDistance(best.distMeters)})`
      : "ไม่พบข้อมูลเส้นทางในระบบ";

    const cardsHtml = nearestList
      .map((item, idx) => {
        const r = item.road;
        const nearBadgeClass = item.distMeters <= coordThresholdMeters ? "badge-distance is-near" : "badge-distance";
        const phoneHref = sanitizeTelHref(r.phone);
        const callBtn =
          r.phone && phoneHref
            ? `<a href="${escapeHtml(phoneHref)}" class="call-btn" aria-label="โทรหา ${escapeHtml(r.owner)} เบอร์ ${escapeHtml(r.phone)}">
                <span>โทร ${escapeHtml(r.phone)}</span>
              </a>
              <button type="button" class="copy-btn" data-copy-phone="${escapeHtml(r.phone)}">คัดลอก</button>`
            : "";

        return `
          <article class="road-card">
            <div class="card-badges">
              <span class="badge ${nearBadgeClass}">อันดับ ${idx + 1} • ห่าง ~${escapeHtml(formatDistance(item.distMeters))}</span>
              <span class="badge badge-code">${escapeHtml(r.code)}</span>
              ${r.district ? `<span class="badge badge-district">อ.${escapeHtml(r.district)}</span>` : ""}
            </div>
            <div class="card-title-block">
              <h3 class="road-title">${escapeHtml(r.name)}</h3>
            </div>
            <div class="owner-box">
              <span class="owner-label">ผู้รับผิดชอบสายทาง</span>
              <p class="owner-name">${escapeHtml(r.owner || "-")}</p>
            </div>
            <div class="card-contact">
              <div class="call-row">
                ${callBtn}
              </div>
              <button type="button" class="btn btn-secondary" data-focus-road="${escapeHtml(item.code)}">ดูสายทางนี้บนแผนที่</button>
            </div>
          </article>
        `;
      })
      .join("");

    coordResultEl.innerHTML = `
      <div class="verdict-card ${isNear ? "is-near" : ""}">
        <p class="verdict-title">${escapeHtml(verdictTitle)}</p>
        <div class="verdict-meta">
          <span>Lat, Lon: <strong>${coord.lat.toFixed(6)}, ${coord.lon.toFixed(6)}</strong></span>
          <span>UTM 47N: <strong>E ${utm.easting}, N ${utm.northing}</strong></span>
        </div>
        <p class="verdict-disclaimer">หมายเหตุ: คำนวณระยะจากแนวกึ่งกลางถนน (Centerline) เป็นการตรวจสอบเบื้องต้น กรุณาติดต่อช่างผู้รับผิดชอบเพื่อยืนยันแนวเขตทาง</p>
        <div class="verdict-actions">
          <a href="${escapeHtml(gmapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">เปิดจุดนี้ใน Google Maps</a>
        </div>
      </div>
      <div class="nearest-list">${cardsHtml}</div>
    `;
    coordResultEl.hidden = false;
  }

  function runCoordinateCheck(coord) {
    lastCheckedCoord = coord;
    if (coordError) coordError.hidden = true;
    const nearest = findNearestRoads(coord.lat, coord.lon, 3);
    renderCoordinateResult(coord, nearest);
    updateMapOverlay(coord.lat, coord.lon, nearest[0] || null);
  }

  function setActiveTab(tabName) {
    const isMap = tabName === "map";
    if (tabSearchBtn) tabSearchBtn.setAttribute("aria-selected", String(!isMap));
    if (tabMapBtn) tabMapBtn.setAttribute("aria-selected", String(isMap));
    if (panelSearch) panelSearch.hidden = isMap;
    if (panelMap) panelMap.hidden = !isMap;

    if (isMap) {
      initRoadMap();
      if (leafletMap) {
        setTimeout(() => leafletMap.invalidateSize(), 60);
      }
    } else {
      updateDistrictToggleUI();
    }
  }

  if (tabSearchBtn) {
    tabSearchBtn.addEventListener("click", () => setActiveTab("search"));
  }
  if (tabMapBtn) {
    tabMapBtn.addEventListener("click", () => setActiveTab("map"));
  }

  if (coordInput) {
    coordInput.addEventListener("input", () => {
      if (clearCoordBtn) clearCoordBtn.hidden = coordInput.value.length === 0;
      if (coordError) coordError.hidden = true;
    });
  }

  if (clearCoordBtn && coordInput) {
    clearCoordBtn.addEventListener("click", () => {
      coordInput.value = "";
      clearCoordBtn.hidden = true;
      if (coordError) coordError.hidden = true;
      coordInput.focus();
    });
  }

  if (coordForm && coordInput) {
    coordForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const parsed = parseCoordinateInput(coordInput.value);
      if (!parsed) {
        if (sanitizeHttpUrl(coordInput.value)) {
          resolveShortUrlAndCheck(coordInput.value);
          return;
        }
        if (coordError) {
          coordError.textContent = "รูปแบบพิกัดไม่ถูกต้อง กรุณากรอก Lat, Lon (เช่น 14.5289, 100.9102) หรือ UTM 47N (เช่น 705820, 1606850)";
          coordError.hidden = false;
        }
        coordInput.focus();
        return;
      }
      runCoordinateCheck(parsed);
    });
  }

  for (const chip of thresholdChips) {
    chip.addEventListener("click", () => {
      const val = Number(chip.getAttribute("data-threshold"));
      if (!Number.isFinite(val) || val <= 0) return;
      coordThresholdMeters = val;
      for (const el of thresholdChips) {
        el.setAttribute("aria-pressed", String(el === chip));
      }
      if (lastCheckedCoord) {
        runCoordinateCheck(lastCheckedCoord);
      }
    });
  }

  if (gpsBtn) {
    gpsBtn.addEventListener("click", () => {
      if (!navigator.geolocation) {
        showToast("อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS");
        return;
      }
      gpsBtn.disabled = true;
      showToast("กำลังค้นหาตำแหน่ง GPS...");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          gpsBtn.disabled = false;
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lon = Number(pos.coords.longitude.toFixed(6));
          if (coordInput) {
            coordInput.value = `${lat}, ${lon}`;
            if (clearCoordBtn) clearCoordBtn.hidden = false;
          }
          runCoordinateCheck({ lat, lon, inputType: "GPS" });
          showToast("ดึงพิกัด GPS เรียบร้อยแล้ว");
        },
        () => {
          gpsBtn.disabled = false;
          showToast("ไม่สามารถดึงพิกัด GPS ได้ กรุณาอนุญาตสิทธิ์ตำแหน่ง");
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  }

  if (coordResultEl) {
    coordResultEl.addEventListener("click", (event) => {
      const copyBtn = event.target.closest("[data-copy-phone]");
      if (copyBtn) {
        const phone = copyBtn.getAttribute("data-copy-phone");
        if (phone) copyPhoneNumber(phone);
        return;
      }
      const focusBtn = event.target.closest("[data-focus-road]");
      if (focusBtn && leafletMap) {
        const code = focusBtn.getAttribute("data-focus-road");
        const layer = roadLayersByCode.get(code);
        if (layer) {
          leafletMap.fitBounds(layer.getBounds().pad(0.2));
          layer.openPopup();
          roadMapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    });
  }

  // Map Fullscreen Toggle (CSS overlay — works on iOS Safari, Android Chrome, and PC)
  const mapCardEl = document.getElementById("map-card");
  const mapFullscreenBtn = document.getElementById("map-fullscreen-btn");
  let isMapFullscreen = false;

  function setMapFullscreen(nextState) {
    if (!mapCardEl || !mapFullscreenBtn) return;
    isMapFullscreen = Boolean(nextState);
    mapCardEl.classList.toggle("is-fullscreen", isMapFullscreen);
    document.body.classList.toggle("map-fullscreen-open", isMapFullscreen);
    mapFullscreenBtn.setAttribute("aria-pressed", String(isMapFullscreen));
    if (leafletMap) {
      setTimeout(() => leafletMap.invalidateSize(), 80);
    }
  }

  if (mapFullscreenBtn) {
    mapFullscreenBtn.addEventListener("click", () => {
      setMapFullscreen(!isMapFullscreen);
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isMapFullscreen) {
      setMapFullscreen(false);
    }
  });

  // QR Code Scanner (native BarcodeDetector with jsQR fallback + image upload)
  const scanQrBtn = document.getElementById("scan-qr-btn");
  const qrDialog = document.getElementById("qr-dialog");
  const closeQrBtn = document.getElementById("close-qr-btn");
  const cancelQrBtn = document.getElementById("cancel-qr-btn");
  const qrVideo = document.getElementById("qr-video");
  const qrStatus = document.getElementById("qr-status");
  const qrFileInput = document.getElementById("qr-file-input");

  let qrStream = null;
  let qrScanRaf = null;
  let qrDetector = null;
  let qrCanvas = null;
  let qrCanvasCtx = null;

  function stopQrScanner() {
    if (qrScanRaf) {
      cancelAnimationFrame(qrScanRaf);
      qrScanRaf = null;
    }
    if (qrStream) {
      for (const track of qrStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors.
        }
      }
      qrStream = null;
    }
    if (qrVideo) {
      qrVideo.srcObject = null;
    }
  }

  function closeQrDialog() {
    stopQrScanner();
    if (qrDialog && qrDialog.open) {
      qrDialog.close();
    }
  }

  async function resolveShortUrlAndCheck(rawUrl) {
    const safeShortUrl = sanitizeHttpUrl(rawUrl);
    if (!safeShortUrl) return false;

    if (SHORT_URL_RESOLVER_ENDPOINT) {
      if (coordError) coordError.hidden = true;
      showToast("กำลังคลายลิงก์ย่อเพื่อดึงพิกัด...");
      try {
        const apiUrl = `${SHORT_URL_RESOLVER_ENDPOINT.replace(/\/$/, "")}/?url=${encodeURIComponent(safeShortUrl)}`;
        const resp = await fetch(apiUrl, { method: "GET" });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.ok && Number.isFinite(data.lat) && Number.isFinite(data.lon)) {
            const lat = Number(data.lat.toFixed(6));
            const lon = Number(data.lon.toFixed(6));
            if (coordInput) {
              coordInput.value = `${lat}, ${lon}`;
              if (clearCoordBtn) clearCoordBtn.hidden = false;
            }
            runCoordinateCheck({ lat, lon, inputType: "QR Short URL" });
            showToast("ดึงพิกัดจาก QR ลิงก์ย่อเรียบร้อยแล้ว");
            return true;
          }
          if (data && data.ok && data.finalUrl) {
            const parsedFinal = parseCoordinateInput(data.finalUrl);
            if (parsedFinal) {
              if (coordInput) {
                coordInput.value = `${parsedFinal.lat.toFixed(6)}, ${parsedFinal.lon.toFixed(6)}`;
                if (clearCoordBtn) clearCoordBtn.hidden = false;
              }
              runCoordinateCheck(parsedFinal);
              showToast("ดึงพิกัดจาก QR ลิงก์ย่อเรียบร้อยแล้ว");
              return true;
            }
          }
        }
      } catch {
        // Fall through to manual open-link helper card.
      }
    }

    if (coordResultEl) {
      if (coordError) coordError.hidden = true;
      coordResultEl.innerHTML = `
        <div class="verdict-card">
          <p class="verdict-title">QR นี้เป็นลิงก์ย่อ (ไม่มีพิกัดในตัวลิงก์)</p>
          <p class="verdict-disclaimer">
            เว็บเบราว์เซอร์ไม่สามารถเปิดลิงก์ย่อ (เช่น <code>q.me-qr.com</code>, <code>maps.app.goo.gl</code>) แทนผู้ใช้ได้โดยตรง<br>
            1) แตะปุ่มด้านล่างเพื่อเปิดดูหมุดใน Google Maps<br>
            2) คัดลอกค่าพิกัด (เช่น <code>14.620878, 100.757498</code> หรือแบบ <code>14°37'15.2"N 100°45'27.0"E</code>) มาวางในช่องด้านบน
          </p>
          <div class="verdict-actions">
            <a href="${escapeHtml(safeShortUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">เปิดลิงก์ QR เพื่อดูพิกัด</a>
          </div>
        </div>
      `;
      coordResultEl.hidden = false;
      showToast("พบลิงก์ย่อ — แตะเปิดเพื่อดูพิกัดใน Google Maps");
    }
    return true;
  }

  function handleQrDecodedText(rawText) {
    const cleaned = String(rawText ?? "").trim();
    if (!cleaned) return false;
    closeQrDialog();
    if (coordInput) {
      coordInput.value = cleaned;
      if (clearCoordBtn) clearCoordBtn.hidden = false;
    }
    const parsed = parseCoordinateInput(cleaned);
    if (parsed) {
      runCoordinateCheck(parsed);
      showToast("สแกน QR พิกัดเรียบร้อยแล้ว");
    } else if (sanitizeHttpUrl(cleaned)) {
      resolveShortUrlAndCheck(cleaned);
    } else {
      if (coordError) {
        coordError.textContent = "พบข้อความจาก QR Code แต่ไม่พบพิกัดที่รองรับ (Lat/Lon, DMS, UTM 47N, Google Maps หรือ geo:)";
        coordError.hidden = false;
      }
      showToast("สแกน QR ได้ แต่ไม่ใช่รูปแบบพิกัด");
    }
    return true;
  }

  function ensureQrCanvas(width, height) {
    if (!qrCanvas) {
      qrCanvas = document.createElement("canvas");
      qrCanvasCtx = qrCanvas.getContext("2d", { willReadFrequently: true });
    }
    if (qrCanvas.width !== width || qrCanvas.height !== height) {
      qrCanvas.width = width;
      qrCanvas.height = height;
    }
    return qrCanvasCtx;
  }

  function decodeCanvasWithJsQr(width, height) {
    if (typeof jsQR !== "function" || !qrCanvasCtx) return null;
    const imageData = qrCanvasCtx.getImageData(0, 0, width, height);
    const result = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: "dontInvert",
    });
    return result && result.data ? result.data : null;
  }

  async function scanVideoFrame() {
    if (!qrDialog || !qrDialog.open || !qrVideo) return;
    if (qrVideo.readyState >= 2 && qrVideo.videoWidth > 0 && qrVideo.videoHeight > 0) {
      try {
        if (qrDetector) {
          const codes = await qrDetector.detect(qrVideo);
          if (codes.length > 0 && codes[0].rawValue) {
            handleQrDecodedText(codes[0].rawValue);
            return;
          }
        } else if (typeof jsQR === "function") {
          const w = qrVideo.videoWidth;
          const h = qrVideo.videoHeight;
          const ctx = ensureQrCanvas(w, h);
          if (ctx) {
            ctx.drawImage(qrVideo, 0, 0, w, h);
            const text = decodeCanvasWithJsQr(w, h);
            if (text) {
              handleQrDecodedText(text);
              return;
            }
          }
        }
      } catch {
        // Ignore single-frame detection errors and keep scanning.
      }
    }
    qrScanRaf = requestAnimationFrame(scanVideoFrame);
  }

  async function startQrScanner() {
    if (!qrDialog) return;
    if (qrStatus) qrStatus.textContent = "กำลังเปิดกล้องหลัง...";
    qrDialog.showModal();

    if ("BarcodeDetector" in window) {
      try {
        qrDetector = new BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        qrDetector = null;
      }
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (qrStatus) {
        qrStatus.textContent = "ไม่สามารถเปิดกล้องได้ (ต้องเปิดผ่าน https://) — กรุณากด “เลือกรูป QR จากเครื่อง” แทน";
      }
      return;
    }

    try {
      qrStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (qrVideo) {
        qrVideo.srcObject = qrStream;
        await qrVideo.play();
      }
      if (qrStatus) {
        qrStatus.textContent = "เล็งกล้องไปที่ QR Code พิกัด...";
      }
      qrScanRaf = requestAnimationFrame(scanVideoFrame);
    } catch {
      if (qrStatus) {
        qrStatus.textContent = "ไม่ได้รับสิทธิ์เปิดกล้อง — กด “เลือกรูป QR จากเครื่อง” เพื่อสแกนจากรูปภาพได้";
      }
    }
  }

  if (scanQrBtn) {
    scanQrBtn.addEventListener("click", () => {
      startQrScanner();
    });
  }
  if (closeQrBtn) {
    closeQrBtn.addEventListener("click", closeQrDialog);
  }
  if (cancelQrBtn) {
    cancelQrBtn.addEventListener("click", closeQrDialog);
  }
  if (qrDialog) {
    qrDialog.addEventListener("close", stopQrScanner);
    qrDialog.addEventListener("click", (event) => {
      if (event.target === qrDialog) closeQrDialog();
    });
  }

  if (qrFileInput) {
    qrFileInput.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (qrStatus) qrStatus.textContent = "กำลังอ่าน QR Code จากรูปภาพ...";
        let imgSource = null;
        let imgWidth = 0;
        let imgHeight = 0;
        let revokeUrl = null;
        try {
          if (typeof createImageBitmap === "function") {
            imgSource = await createImageBitmap(file);
            imgWidth = imgSource.width;
            imgHeight = imgSource.height;
          }
        } catch {
          imgSource = null;
        }
        if (!imgSource) {
          revokeUrl = URL.createObjectURL(file);
          imgSource = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = revokeUrl;
          });
          imgWidth = imgSource.naturalWidth || imgSource.width;
          imgHeight = imgSource.naturalHeight || imgSource.height;
        }

        let decoded = null;
        if (qrDetector) {
          try {
            const codes = await qrDetector.detect(imgSource);
            if (codes.length > 0 && codes[0].rawValue) decoded = codes[0].rawValue;
          } catch {
            // Fall through to jsQR.
          }
        }
        if (!decoded && typeof jsQR === "function" && imgWidth > 0 && imgHeight > 0) {
          const maxSide = 1280;
          const scale = Math.min(1, maxSide / Math.max(imgWidth, imgHeight));
          const w = Math.max(1, Math.round(imgWidth * scale));
          const h = Math.max(1, Math.round(imgHeight * scale));
          const ctx = ensureQrCanvas(w, h);
          if (ctx) {
            ctx.drawImage(imgSource, 0, 0, w, h);
            decoded = decodeCanvasWithJsQr(w, h);
          }
        }
        if (imgSource && typeof imgSource.close === "function") imgSource.close();
        if (revokeUrl) URL.revokeObjectURL(revokeUrl);
        if (decoded) {
          handleQrDecodedText(decoded);
        } else {
          if (qrStatus) qrStatus.textContent = "ไม่พบ QR Code ในรูปภาพนี้ กรุณาลองถ่ายให้ชัดขึ้น";
          showToast("ไม่พบ QR Code ในรูปภาพ");
        }
      } catch {
        if (qrStatus) qrStatus.textContent = "ไม่สามารถอ่านไฟล์รูปภาพนี้ได้";
      } finally {
        qrFileInput.value = "";
      }
    });
  }

  // Boot
  applyTheme(getSavedTheme());
  loadInitialData();
  updateStatusUI();
  renderDistrictChips();
  renderResults();
  syncBrandLogoSize();
})();
