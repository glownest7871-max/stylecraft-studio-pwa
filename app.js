/**
 * StyleCraft Studio — PWA Main Logic (Audited: 10 Motion Graphics Styles + 1-Click Presets)
 */

const STORAGE_KEYS = {
  apiUrl: "sc_api_url",
  pin: "sc_studio_pin",
  theme: "sc_ui_theme",
};

const DEFAULT_API_URL = "https://stylecraft-api.sanlinnaung4523.workers.dev";
const VALID_MODES = new Set(["do_dont", "wardrobe_3looks", "zoom_detail"]);
const VALID_THEMES = new Set([
  "orange_black",
  "editorial_minimal",
  "warm_luxury",
  "cyber_slate",
]);
const VALID_LAYOUTS = new Set([
  "rounded-card-blur",
  "fullscreen-kenburns",
  "3d-tilt-float",
  "zoom-spotlight",
  "split-scanner",
  "3d-card-flip",
  "magazine-editorial",
  "bento-grid",
  "film-polaroid",
  "blueprint-hud",
]);
const COMPARE_LAYOUTS = new Set([
  "split-scanner",
  "3d-card-flip",
  "film-polaroid",
  "blueprint-hud",
]);
const VALID_TEXT_MOTIONS = new Set([
  "mask-slide-up",
  "kinetic-word-pop",
  "badges-callouts",
  "highlight-box",
  "blur-3d-flip",
]);
const VALID_TRANSITIONS = new Set([
  "zoom-motion-blur",
  "whip-pan-blur",
  "light-leak-flash",
  "micro-camera-shake",
  "clean-editorial-wipe",
]);

const state = {
  apiUrl: localStorage.getItem(STORAGE_KEYS.apiUrl) || DEFAULT_API_URL,
  pin: localStorage.getItem(STORAGE_KEYS.pin) || "",
  theme: localStorage.getItem(STORAGE_KEYS.theme) || "dark",
  currentView: "studio",
  currentScene: "hook",
  activeLookIndex: 0,
  activePreset: "dynamic_mix",
  safeZoneVisible: false,
  currentProjectId: null,
  currentProjectStatus: "draft",
  currentProjectMp4Url: "",
  activeCalendarDay: null,
  projectTitle: "Style Pant 3 Clean Looks",
  props: window.STYLECRAFT_DEFAULTS.createDefaultProps(),
  projects: [],
  calendar: [],
  calendarFilter: "all",
  renderJobs: [],
  trackedJobId: null,
  pollTimer: null,
  modalMp4Url: "",
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHex(val, fallback = "#111111") {
  const s = String(val || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function clamp(n, min, max, fallback) {
  const num = Number(n);
  if (Number.isNaN(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function toast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  $("toastContainer").appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function copyText(text, successMsg) {
  if (!text) return;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast(successMsg, "success");
  } catch {
    toast("Copy မရပါ — စာသားကို ဖိပြီး ကိုယ်တိုင်ကူးပေးပါ။", "error");
  }
}

function formatTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function normalizeProps(raw) {
  const def = window.STYLECRAFT_DEFAULTS.createDefaultProps();
  if (!raw || typeof raw !== "object") return def;

  const blocks = [0, 1, 2].map((i) => {
    const base = def.blocks[i];
    const b = Array.isArray(raw.blocks) && raw.blocks[i] ? raw.blocks[i] : {};
    const sp = b.spotlight || {};
    const dots =
      Array.isArray(b.colorDots) && b.colorDots.length >= 3
        ? b.colorDots.slice(0, 3).map((c, idx) => safeHex(c, base.colorDots[idx]))
        : [...base.colorDots];

    return {
      ...base,
      ...b,
      id: b.id || `look-${i + 1}`,
      cropY: clamp(b.cropY, 0, 100, base.cropY),
      colorDots: dots,
      entryLayout: VALID_LAYOUTS.has(b.entryLayout) ? b.entryLayout : base.entryLayout,
      midLayout: VALID_LAYOUTS.has(b.midLayout) ? b.midLayout : base.midLayout,
      detailLayout: VALID_LAYOUTS.has(b.detailLayout) ? b.detailLayout : base.detailLayout,
      textMotion: VALID_TEXT_MOTIONS.has(b.textMotion) ? b.textMotion : base.textMotion,
      transitionIn: VALID_TRANSITIONS.has(b.transitionIn) ? b.transitionIn : base.transitionIn,
      spotlight: {
        x: clamp(sp.x, 0.1, 0.9, base.spotlight.x),
        y: clamp(sp.y, 0.1, 0.9, base.spotlight.y),
        zoom: clamp(sp.zoom, 1.2, 2.6, base.spotlight.zoom),
        calloutLabel: sp.calloutLabel || base.spotlight.calloutLabel,
      },
    };
  });

  return {
    ...def,
    ...raw,
    fps: Number(raw.fps) === 60 ? 60 : 30,
    mode: VALID_MODES.has(raw.mode) ? raw.mode : def.mode,
    theme: VALID_THEMES.has(raw.theme) ? raw.theme : def.theme,
    blocks,
    brand: {
      ...def.brand,
      ...(raw.brand || {}),
      fontFamily: raw.brand?.fontFamily === "Padauk" ? "Padauk" : "NotoSansMyanmar",
      watermarkOpacity: clamp(raw.brand?.watermarkOpacity, 0, 1, def.brand.watermarkOpacity),
      showSafeZoneGuides: false,
    },
    audio: {
      ...def.audio,
      ...(raw.audio || {}),
      bgmVolume: clamp(raw.audio?.bgmVolume, 0, 1, def.audio.bgmVolume),
      sfxVolume: clamp(raw.audio?.sfxVolume, 0, 1, def.audio.sfxVolume),
      sfxEnabled: raw.audio?.sfxEnabled !== false,
    },
  };
}

function sanitizePropsForExport(props) {
  const clean = normalizeProps(props);
  clean.brand.showSafeZoneGuides = false;

  if (!clean.audio.bgmUrl || !clean.audio.bgmUrl.trim()) {
    delete clean.audio.bgmUrl;
  } else {
    clean.audio.bgmUrl = clean.audio.bgmUrl.trim();
  }

  clean.blocks = clean.blocks.map((b) => {
    const out = { ...b, imageUrl: String(b.imageUrl || "").trim() };
    if (!out.compareBadImageUrl || !out.compareBadImageUrl.trim()) {
      delete out.compareBadImageUrl;
    } else {
      out.compareBadImageUrl = out.compareBadImageUrl.trim();
    }
    if (!out.highlightWord || !out.highlightWord.trim()) {
      delete out.highlightWord;
    }
    return out;
  });

  return clean;
}

function detectActivePreset(props) {
  const presets = window.STYLECRAFT_DEFAULTS.MOTION_PRESETS || {};
  const blocks = props?.blocks || [];
  if (blocks.length !== 3) return "";

  const matchesList = (list) =>
    Array.isArray(list) &&
    list.length === 3 &&
    list.every(
      (cfg, i) =>
        blocks[i].entryLayout === cfg.entryLayout &&
        blocks[i].midLayout === cfg.midLayout &&
        blocks[i].detailLayout === cfg.detailLayout
    );

  for (const [key, preset] of Object.entries(presets)) {
    if (matchesList(preset.blocks) || matchesList(preset.doDontBlocks)) {
      return key;
    }
  }
  return "";
}

function syncMotionPresetUI() {
  const bar = $("motionPresetBar");
  if (!bar) return;
  bar.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.preset === state.activePreset);
  });
  const presets = window.STYLECRAFT_DEFAULTS.MOTION_PRESETS || {};
  const descEl = $("motionPresetDesc");
  if (descEl) {
    descEl.textContent =
      state.activePreset && presets[state.activePreset]
        ? presets[state.activePreset].desc
        : "Custom per-look Motion Graphics overrides active";
  }
}

function applyMotionPreset(presetKey, silent = false) {
  const presets = window.STYLECRAFT_DEFAULTS.MOTION_PRESETS || {};
  const preset = presets[presetKey];
  if (!preset) return;

  const isDoDont = state.props.mode === "do_dont";
  const blockConfigs = isDoDont && preset.doDontBlocks ? preset.doDontBlocks : preset.blocks;

  state.props.blocks.forEach((blk, idx) => {
    const cfg = blockConfigs[idx] || blockConfigs[0];
    if (!cfg) return;
    blk.entryLayout = cfg.entryLayout;
    blk.midLayout = cfg.midLayout;
    blk.detailLayout = cfg.detailLayout;
    blk.textMotion = cfg.textMotion;
    blk.transitionIn = cfg.transitionIn;
  });

  state.activePreset = presetKey;
  syncMotionPresetUI();
  syncLookForm();
  renderPreview();

  if (!silent) {
    const usesCompare = blockConfigs.some((c) => COMPARE_LAYOUTS.has(c.entryLayout));
    if (isDoDont && !usesCompare) {
      toast(
        `${preset.label} ပြောင်းပြီးပါပြီ (မှတ်ချက်: ဒီစတိုင်က DO ပုံကိုပဲ အဓိကပြပါမယ်)`,
        "info"
      );
    } else {
      toast(`Motion Style → ${preset.label} ပြောင်းပြီးပါပြီ ✨`, "success");
    }
  }
}

function syncLayoutsForMode(mode) {
  if (state.activePreset === "dynamic_mix") {
    applyMotionPreset("dynamic_mix", true);
    return;
  }

  if (mode === "do_dont") {
    const hasAllCompare = state.props.blocks.every((b) => COMPARE_LAYOUTS.has(b.entryLayout));
    if (!hasAllCompare) {
      applyMotionPreset("dynamic_mix", true);
    }
  }
}

async function apiFetch(path, options = {}) {
  const base = state.apiUrl.replace(/\/+$/, "");
  const headers = {
    "X-Studio-Pin": state.pin,
    ...(options.headers || {}),
  };
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${base}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    lockStudio("Session expired or invalid PIN.");
    throw new Error("Unauthorized: Invalid Studio PIN");
  }
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function apiUpload(file, folder) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder", folder);
  return apiFetch("/api/upload", { method: "POST", body: fd });
}

function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  $("themeToggleBtn").textContent = state.theme === "dark" ? "☀️" : "🌙";
}

function showPinError(msg) {
  const box = $("pinError");
  if (!msg) {
    box.classList.add("hidden");
    box.textContent = "";
    return;
  }
  box.textContent = msg;
  box.classList.remove("hidden");
}

function lockStudio(reason = "") {
  stopPolling();
  state.pin = "";
  localStorage.removeItem(STORAGE_KEYS.pin);
  $("appShell").classList.add("hidden");
  $("pinOverlay").classList.remove("hidden");
  $("pinInput").value = "";
  showPinError(reason);
}

async function unlockStudio(apiUrl, pin, silent = false) {
  const cleanUrl = (apiUrl || "").trim().replace(/\/+$/, "");
  const cleanPin = (pin || "").trim();
  if (!cleanUrl || !cleanPin) {
    if (!silent) showPinError("Worker URL နဲ့ PIN နှစ်ခုလုံး ထည့်ပေးပါ။");
    return false;
  }

  state.apiUrl = cleanUrl;
  state.pin = cleanPin;
  const btn = $("pinSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Verifying...";

  try {
    await apiFetch("/api/auth/verify", { method: "POST" });
    localStorage.setItem(STORAGE_KEYS.apiUrl, cleanUrl);
    localStorage.setItem(STORAGE_KEYS.pin, cleanPin);
    showPinError("");
    $("pinOverlay").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    syncAllForms();
    renderPreview();
    await Promise.allSettled([loadProjects(), loadCalendar(), loadRenderJobs()]);
    return true;
  } catch (err) {
    state.pin = "";
    localStorage.removeItem(STORAGE_KEYS.pin);
    if (!silent) showPinError(err.message || "PIN မမှန်ပါ (သို့) API ချိတ်မရပါ။");
    return false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Unlock Studio";
  }
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewName);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === `view-${viewName}`);
  });
  if (viewName === "projects") loadProjects();
  if (viewName === "calendar") loadCalendar();
  if (viewName === "renders") loadRenderJobs();
}

function setStatusPill(status) {
  state.currentProjectStatus = status || "draft";
  const pill = $("projectStatusPill");
  pill.textContent = state.currentProjectStatus.toUpperCase();
  pill.className = `status-pill status-${state.currentProjectStatus}`;
}

function selectScene(scene, syncInspector = true) {
  state.currentScene = String(scene);
  document.querySelectorAll(".scene-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.scene === state.currentScene);
  });

  if (["0", "1", "2"].includes(state.currentScene)) {
    state.activeLookIndex = Number(state.currentScene);
    if (syncInspector) {
      document.querySelectorAll(".subtab-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.tab === `look-${state.currentScene}`);
      });
      $("tab-ai").classList.remove("active");
      $("tab-brand").classList.remove("active");
      $("tab-look").classList.add("active");
      syncLookForm();
    }
  }
  renderPreview();
}

function selectSubTab(tab) {
  document.querySelectorAll(".subtab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  $("tab-ai").classList.toggle("active", tab === "ai");
  $("tab-brand").classList.toggle("active", tab === "brand");

  const isLook = tab.startsWith("look-");
  $("tab-look").classList.toggle("active", isLook);
  if (isLook) {
    state.activeLookIndex = Number(tab.split("-")[1]) || 0;
    syncLookForm();
    selectScene(String(state.activeLookIndex), false);
  } else if (tab === "ai") {
    selectScene("hook", false);
  }
}

function syncAllForms() {
  const p = state.props;
  $("projectTitleInput").value = state.projectTitle;
  setStatusPill(state.currentProjectStatus);

  $("propModeSelect").value = p.mode;
  $("aiModeSelect").value = p.mode;
  $("propThemeSelect").value = p.theme;
  $("propFpsSelect").value = String(p.fps);
  $("hookTitleInput").value = p.hookTitle || "";
  $("hookHighlightInput").value = p.hookHighlight || "";
  $("hookSubtitleInput").value = p.hookSubtitle || "";
  $("outroQuestionInput").value = p.outroQuestion || "";
  $("outroSubtextInput").value = p.outroSubtext || "";

  $("brandHandle").value = p.brand.channelHandle || "";
  $("brandWatermark").value = p.brand.watermarkText || "";
  $("brandFontFamily").value = p.brand.fontFamily || "NotoSansMyanmar";
  $("brandWatermarkOpacity").value = p.brand.watermarkOpacity;
  $("brandOpacityVal").textContent = `${Math.round(p.brand.watermarkOpacity * 100)}%`;

  $("audioBgmUrl").value = p.audio.bgmUrl || "";
  $("audioBgmVolume").value = p.audio.bgmVolume;
  $("bgmVolVal").textContent = `${Math.round(p.audio.bgmVolume * 100)}%`;
  $("audioSfxVolume").value = p.audio.sfxVolume;
  $("sfxVolVal").textContent = `${Math.round(p.audio.sfxVolume * 100)}%`;
  $("audioSfxEnabled").checked = p.audio.sfxEnabled !== false;

  syncMotionPresetUI();
  syncLookForm();
}

function syncLookForm() {
  const idx = state.activeLookIndex;
  const b = state.props.blocks[idx];
  if (!b) return;

  $("activeLookHeading").textContent = `Look 0${idx + 1} Photo & Framing`;
  $("lookPhotoThumb").src = b.imageUrl || "";
  $("lookImageUrl").value = b.imageUrl || "";
  $("lookCropY").value = b.cropY;
  $("lookCropYVal").textContent = `${b.cropY}%`;

  const needsCompareBox =
    state.props.mode === "do_dont" ||
    b.entryLayout === "split-scanner" ||
    b.midLayout === "split-scanner" ||
    b.detailLayout === "split-scanner";
  $("doDontCompareBox").classList.toggle("hidden", !needsCompareBox);
  $("lookBadImageUrl").value = b.compareBadImageUrl || "";
  $("lookBadLabel").value = b.compareBadLabel || "";
  $("lookGoodLabel").value = b.compareGoodLabel || "";

  $("lookBadge").value = b.badge || "";
  $("lookVibeTag").value = b.vibeTag || "";
  $("lookTitle").value = b.title || "";
  $("lookHighlightWord").value = b.highlightWord || "";
  $("lookTip").value = b.tip || "";
  $("lookColor0").value = safeHex(b.colorDots?.[0], "#111111");
  $("lookColor1").value = safeHex(b.colorDots?.[1], "#F5F5F4");
  $("lookColor2").value = safeHex(b.colorDots?.[2], "#FF6B1A");

  $("spotCalloutLabel").value = b.spotlight.calloutLabel || "";
  $("spotX").value = b.spotlight.x;
  $("spotXVal").textContent = Number(b.spotlight.x).toFixed(2);
  $("spotY").value = b.spotlight.y;
  $("spotYVal").textContent = Number(b.spotlight.y).toFixed(2);
  $("spotZoom").value = b.spotlight.zoom;
  $("spotZoomVal").textContent = `${Number(b.spotlight.zoom).toFixed(2)}x`;

  $("fxEntryLayout").value = b.entryLayout;
  $("fxMidLayout").value = b.midLayout;
  $("fxDetailLayout").value = b.detailLayout;
  $("fxTextMotion").value = b.textMotion;
  $("fxTransitionIn").value = b.transitionIn;
}

function renderPreview() {
  const p = state.props;
  const frame = $("previewFrame");
  frame.className = `preview-frame theme-${p.theme}`;
  frame.style.fontFamily =
    p.brand.fontFamily === "Padauk"
      ? "'Padauk', sans-serif"
      : "'Noto Sans Myanmar', 'Outfit', sans-serif";

  const wmHtml = `
    <div class="pv-watermark" style="opacity:${p.brand.watermarkOpacity}">
      ${escapeHtml(p.brand.watermarkText)}
    </div>
    <div class="pv-handle">${escapeHtml(p.brand.channelHandle)}</div>
  `;

  let inner = "";
  let hintText = "Tap photo in Look 1–3 to set Spotlight";

  if (state.currentScene === "hook") {
    inner = `
      <div class="pv-screen">
        ${wmHtml}
        <div class="pv-hook-center">
          <div class="pv-hook-title">${escapeHtml(p.hookTitle)}</div>
          <div class="pv-hook-highlight">${escapeHtml(p.hookHighlight)}</div>
          <div class="pv-hook-sub">${escapeHtml(p.hookSubtitle)}</div>
        </div>
      </div>`;
  } else if (state.currentScene === "outro") {
    inner = `
      <div class="pv-screen">
        ${wmHtml}
        <div class="pv-hook-center">
          <div class="pv-badge" style="margin-bottom:10px">VOTE NOW</div>
          <div class="pv-hook-title">${escapeHtml(p.outroQuestion)}</div>
          <div class="pv-hook-highlight" style="font-size:16px">${escapeHtml(p.outroSubtext)}</div>
        </div>
      </div>`;
  } else {
    const idx = Number(state.currentScene) || 0;
    const b = p.blocks[idx] || p.blocks[0];
    const sp = b.spotlight;
    const showSplit =
      Boolean(b.compareBadImageUrl) &&
      (p.mode === "do_dont" || COMPARE_LAYOUTS.has(b.entryLayout));
    hintText = `FX: ${b.entryLayout} → ${b.midLayout}`;

    const photoHtml = showSplit
      ? `
        <div class="pv-compare-split">
          <div class="pv-compare-side">
            <img src="${escapeHtml(b.compareBadImageUrl)}" style="object-position:50% ${b.cropY}%" alt="" />
            <div class="pv-compare-tag bad">${escapeHtml(b.compareBadLabel || "DON'T")}</div>
          </div>
          <div class="pv-compare-side">
            <img src="${escapeHtml(b.imageUrl)}" style="object-position:50% ${b.cropY}%" alt="" />
            <div class="pv-compare-tag good">${escapeHtml(b.compareGoodLabel || "DO")}</div>
          </div>
        </div>`
      : `
        <img class="pv-look-photo" src="${escapeHtml(b.imageUrl)}" style="object-position:50% ${b.cropY}%" alt="" />
        <div class="pv-spotlight-ring" style="left:${sp.x * 100}%;top:${sp.y * 100}%"></div>
        <div class="pv-spotlight-label" style="left:${sp.x * 100}%;top:${sp.y * 100}%">${escapeHtml(sp.calloutLabel)}</div>`;

    const dotsHtml = (b.colorDots || [])
      .map((c) => `<span class="pv-dot" style="background:${escapeHtml(c)}"></span>`)
      .join("");

    inner = `
      <div class="pv-screen">
        ${wmHtml}
        <div class="pv-look-photo-wrap" id="pvPhotoTapArea">${photoHtml}</div>
        <div class="pv-look-card">
          <div class="pv-look-meta">
            <span class="pv-badge">${escapeHtml(b.badge)}</span>
            <span class="pv-vibe">${escapeHtml(b.vibeTag)}</span>
          </div>
          <div class="pv-look-title">${escapeHtml(b.title)}</div>
          <div class="pv-look-tip">${escapeHtml(b.tip)}</div>
          <div class="pv-dots">${dotsHtml}</div>
        </div>
      </div>`;
  }

  $("previewContent").innerHTML = inner;
  const hintEl = $("spotlightHint");
  if (hintEl) hintEl.textContent = hintText;

  const tapArea = $("pvPhotoTapArea");
  if (tapArea && ["0", "1", "2"].includes(state.currentScene)) {
    const idx = Number(state.currentScene);
    const b = state.props.blocks[idx];
    const isSplit =
      Boolean(b?.compareBadImageUrl) &&
      (state.props.mode === "do_dont" || COMPARE_LAYOUTS.has(b?.entryLayout));
    if (!isSplit) {
      tapArea.addEventListener("click", (e) => {
        const rect = tapArea.getBoundingClientRect();
        const x = Number(clamp((e.clientX - rect.left) / rect.width, 0.1, 0.9, 0.5).toFixed(2));
        const y = Number(clamp((e.clientY - rect.top) / rect.height, 0.1, 0.9, 0.48).toFixed(2));
        state.props.blocks[idx].spotlight.x = x;
        state.props.blocks[idx].spotlight.y = y;
        if (state.activeLookIndex === idx) syncLookForm();
        renderPreview();
        toast(`Spotlight set (${x}, ${y})`);
      });
    }
  }
}

async function handleFileUpload(file, folder, onSuccess) {
  if (!file) return;
  toast(`Uploading ${file.name}...`);
  try {
    const res = await apiUpload(file, folder);
    onSuccess(res.url);
    toast("Upload အောင်မြင်ပါပြီ ✅", "success");
  } catch (err) {
    toast(`Upload failed: ${err.message}`, "error");
  }
}

async function handleGenerateAI() {
  const topic = $("aiTopicInput").value.trim();
  const mode = $("aiModeSelect").value;
  const notes = $("aiNotesInput").value.trim();
  if (!topic) {
    toast("Video Topic အရင်ရိုက်ထည့်ပေးပါ။", "error");
    return;
  }

  const btn = $("btnGenerateAI");
  btn.disabled = true;
  btn.textContent = "⏳ Generating with Gemini...";

  try {
    const res = await apiFetch("/api/ai/generate-script", {
      method: "POST",
      body: JSON.stringify({ topic, mode, notes }),
    });
    const sc = res.script;

    state.projectTitle = sc.title || topic;
    state.props.mode = mode;
    state.props.hookTitle = sc.hookTitle || state.props.hookTitle;
    state.props.hookHighlight = sc.hookHighlight || state.props.hookHighlight;
    state.props.hookSubtitle = sc.hookSubtitle || state.props.hookSubtitle;
    state.props.outroQuestion = sc.outroQuestion || state.props.outroQuestion;
    state.props.outroSubtext = sc.outroSubtext || state.props.outroSubtext;

    sc.blocks.forEach((aiBlk, i) => {
      const target = state.props.blocks[i];
      if (!target) return;
      target.badge = aiBlk.badge || target.badge;
      target.title = aiBlk.title || target.title;
      target.highlightWord = aiBlk.highlightWord || "";
      target.tip = aiBlk.tip || target.tip;
      target.vibeTag = aiBlk.vibeTag || target.vibeTag;
      target.colorDots = aiBlk.colorDots || target.colorDots;
      target.compareBadLabel = aiBlk.compareBadLabel || target.compareBadLabel;
      target.compareGoodLabel = aiBlk.compareGoodLabel || target.compareGoodLabel;
      target.spotlight = { ...target.spotlight, ...(aiBlk.spotlight || {}) };
    });

    state.props = normalizeProps(state.props);
    syncLayoutsForMode(mode);

    if (sc.tiktokCaption) {
      $("tiktokCaptionBox").value = sc.tiktokCaption;
      $("tiktokCaptionWrap").classList.remove("hidden");
    }

    syncAllForms();
    renderPreview();
    toast("AI Script ထုတ်ပြီးပါပြီ ✨", "success");
  } catch (err) {
    toast(`AI Error: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ Generate Script with Gemini";
  }
}

async function saveProject(silent = false) {
  const cleanProps = sanitizePropsForExport(state.props);
  const payload = {
    title: ($("projectTitleInput").value || "Untitled Outfit Video").trim(),
    mode: cleanProps.mode,
    theme: cleanProps.theme,
    props_json: cleanProps,
  };

  const btn = $("btnSaveProject");
  btn.disabled = true;

  try {
    let saved;
    if (state.currentProjectId) {
      const res = await apiFetch(`/api/projects/${state.currentProjectId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      saved = res.project;
    } else {
      const res = await apiFetch("/api/projects", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      saved = res.project;
      state.currentProjectId = saved.id;
    }

    state.projectTitle = saved.title;
    setStatusPill(saved.status);

    if (state.activeCalendarDay) {
      await apiFetch(`/api/calendar/${state.activeCalendarDay}`, {
        method: "PATCH",
        body: JSON.stringify({
          project_id: saved.id,
          status: saved.status === "rendered" ? "rendered" : "draft",
        }),
      }).catch(() => {});
    }

    if (!silent) toast("Supabase ထဲ သိမ်းပြီးပါပြီ 💾", "success");
    return saved;
  } catch (err) {
    toast(`Save failed: ${err.message}`, "error");
    return null;
  } finally {
    btn.disabled = false;
  }
}

async function triggerRender() {
  const missingIdx = state.props.blocks.findIndex(
    (b) => !b.imageUrl || !/^https?:\/\//i.test(b.imageUrl.trim())
  );
  if (missingIdx !== -1) {
    toast(`Look 0${missingIdx + 1} မှာ ပုံ (Image URL) မရှိသေးပါ — အရင် Upload တင်ပေးပါ။`, "error");
    selectSubTab(`look-${missingIdx}`);
    return;
  }

  const btn = $("btnRenderVideo");
  btn.disabled = true;
  btn.textContent = "⏳ Starting...";

  try {
    const saved = await saveProject(true);
    if (!saved) return;

    const cleanProps = sanitizePropsForExport(state.props);
    const res = await apiFetch("/api/render", {
      method: "POST",
      body: JSON.stringify({ project_id: saved.id, props: cleanProps }),
    });

    state.trackedJobId = res.job.id;
    setStatusPill("rendering");
    updateRenderBanner(res.job);
    toast("GitHub Cloud Render စတင်ပါပြီ 🎬", "success");
    loadRenderJobs();
    startPolling();
  } catch (err) {
    toast(`Render failed: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "🎬 Render MP4";
  }
}

function updateRenderBanner(job) {
  const banner = $("activeRenderBanner");
  if (!job) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  const dot = banner.querySelector(".pulse-dot");
  const watchBtn = $("btnBannerWatch");
  const dlBtn = $("btnBannerDownload");
  watchBtn.classList.add("hidden");
  dlBtn.classList.add("hidden");

  if (job.status === "queued") {
    if (dot) dot.classList.remove("hidden");
    $("activeRenderText").textContent = "Queued — Waiting for GitHub Actions runner...";
  } else if (job.status === "rendering") {
    if (dot) dot.classList.remove("hidden");
    $("activeRenderText").textContent = "Rendering 1080×1920 35s MP4 on GitHub Cloud...";
  } else if (job.status === "done" && job.mp4_url) {
    if (dot) dot.classList.add("hidden");
    $("activeRenderText").textContent = "✅ MP4 Render ပြီးပါပြီ — ကြည့်ရန်/Download ဆွဲရန် အသင့်!";
    watchBtn.classList.remove("hidden");
    dlBtn.classList.remove("hidden");
    dlBtn.href = job.mp4_url;
    watchBtn.onclick = () => openVideoModal(job.mp4_url, state.projectTitle);
  } else if (job.status === "failed") {
    if (dot) dot.classList.add("hidden");
    $("activeRenderText").textContent = `❌ Render Failed: ${job.error_message || "Check GitHub Actions log"}`;
  }
}

function resetEditorToNew(opts = {}) {
  state.currentProjectId = null;
  state.currentProjectMp4Url = "";
  state.activeCalendarDay = opts.calendarDay || null;
  state.projectTitle = opts.title || "New Fashion Commercial";
  state.props = window.STYLECRAFT_DEFAULTS.createDefaultProps();
  state.activePreset = "dynamic_mix";
  if (opts.mode && VALID_MODES.has(opts.mode)) {
    state.props.mode = opts.mode;
    syncLayoutsForMode(opts.mode);
  }
  setStatusPill("draft");
  state.trackedJobId = null;
  updateRenderBanner(null);
  $("aiTopicInput").value = opts.topic || "";
  $("tiktokCaptionWrap").classList.add("hidden");
  syncAllForms();
  selectSubTab("ai");
  renderPreview();
  switchView("studio");
}

function loadProjectIntoEditor(proj, calendarDay = null) {
  state.currentProjectId = proj.id;
  state.currentProjectMp4Url = proj.latest_mp4_url || "";
  state.activeCalendarDay = calendarDay;
  state.projectTitle = proj.title || "Untitled Project";
  state.props = normalizeProps(proj.props_json);
  state.activePreset = detectActivePreset(state.props);
  setStatusPill(proj.status || "draft");
  state.trackedJobId = null;

  if (proj.latest_mp4_url) {
    updateRenderBanner({ status: "done", mp4_url: proj.latest_mp4_url });
  } else {
    updateRenderBanner(null);
  }

  syncAllForms();
  selectSubTab("ai");
  renderPreview();
  switchView("studio");
}
// ---------------- PROJECTS VIEW ----------------
async function loadProjects() {
  try {
    const res = await apiFetch("/api/projects");
    state.projects = res.projects || [];
    renderProjectsGrid();
  } catch (err) {
    toast(`Projects load error: ${err.message}`, "error");
  }
}

function renderProjectsGrid() {
  const grid = $("projectsGrid");
  if (!state.projects.length) {
    grid.innerHTML = `<div class="card muted">သိမ်းထားတဲ့ Project မရှိသေးပါ — Studio မှာ အသစ်တစ်ခု ဖန်တီးပြီး Save နှိပ်ပါ။</div>`;
    return;
  }

  grid.innerHTML = state.projects
    .map((p) => {
      const thumb = p.props_json?.blocks?.[0]?.imageUrl || "";
      const watchHtml = p.latest_mp4_url
        ? `<button type="button" class="btn btn-sm btn-primary" data-act="watch" data-id="${p.id}">▶ Watch</button>`
        : "";
      return `
        <div class="project-card">
          <div class="project-card-top">
            <img class="project-card-thumb" src="${escapeHtml(thumb)}" alt="" />
            <div class="project-card-meta">
              <h4>${escapeHtml(p.title)}</h4>
              <span class="status-pill status-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span>
              <p class="muted small" style="margin:6px 0 0">${escapeHtml(p.mode)} • ${formatTime(p.updated_at)}</p>
            </div>
          </div>
          <div class="project-card-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-act="edit" data-id="${p.id}">✏ Edit</button>
            ${watchHtml}
            <button type="button" class="btn btn-sm btn-danger" data-act="delete" data-id="${p.id}" style="margin-left:auto">🗑</button>
          </div>
        </div>`;
    })
    .join("");
}

// ---------------- 60-DAY CALENDAR VIEW ----------------
async function loadCalendar() {
  try {
    const res = await apiFetch("/api/calendar");
    state.calendar = res.items || [];
    renderCalendarGrid();
  } catch (err) {
    toast(`Calendar load error: ${err.message}`, "error");
  }
}

async function seedStarterCalendar() {
  const btn = $("btnSeedCalendar");
  btn.disabled = true;
  btn.textContent = "⏳ Loading 60 Days...";
  try {
    const res = await apiFetch("/api/calendar", {
      method: "POST",
      body: JSON.stringify({ items: window.STYLECRAFT_DEFAULTS.STARTER_60_DAY_PLAN }),
    });
    state.calendar = res.items || [];
    renderCalendarGrid();
    toast("60-Day Content Plan ထည့်ပြီးပါပြီ 📅", "success");
  } catch (err) {
    toast(`Calendar seed failed: ${err.message}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ Load 60-Day Starter Plan";
  }
}

function renderCalendarGrid() {
  const total = state.calendar.length;
  const doneCount = state.calendar.filter((c) => ["rendered", "posted"].includes(c.status)).length;
  $("calendarStats").textContent = `${total} / 60 days planned • ${doneCount} rendered/posted`;
  $("btnSeedCalendar").classList.toggle("hidden", total >= 60);

  const filtered =
    state.calendarFilter === "all"
      ? state.calendar
      : state.calendar.filter((c) => c.status === state.calendarFilter);

  const grid = $("calendarGrid");
  if (!filtered.length) {
    grid.innerHTML = `<div class="card muted">ပြသရန် Calendar ရက်မရှိသေးပါ — အပေါ်က "Load 60-Day Starter Plan" ကို နှိပ်ထည့်ပါ။</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const nextStatus = item.status === "posted" ? "rendered" : "posted";
      const nextLabel = item.status === "posted" ? "Undo Posted" : "✓ Mark Posted";
      return `
        <div class="cal-card">
          <div class="cal-card-head">
            <span class="cal-day">DAY ${String(item.day_number).padStart(2, "0")}</span>
            <span class="status-pill status-${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
          </div>
          <div class="cal-pillar">${escapeHtml(item.pillar)} • ${escapeHtml(item.mode)}</div>
          <p class="cal-topic">${escapeHtml(item.topic)}</p>
          <div class="cal-actions">
            <button type="button" class="btn btn-sm btn-primary" data-cal-open="${item.day_number}">🎬 Open Studio</button>
            <button type="button" class="btn btn-sm btn-ghost" data-cal-status="${item.day_number}" data-next="${nextStatus}">${nextLabel}</button>
          </div>
        </div>`;
    })
    .join("");
}

// ---------------- RENDER QUEUE & POLLING ----------------
async function loadRenderJobs() {
  try {
    const res = await apiFetch("/api/render-jobs");
    state.renderJobs = res.jobs || [];

    const activeCount = state.renderJobs.filter((j) =>
      ["queued", "rendering"].includes(j.status)
    ).length;
    const badge = $("renderQueueBadge");
    badge.textContent = String(activeCount);
    badge.classList.toggle("hidden", activeCount === 0);

    if (state.trackedJobId) {
      const tracked = state.renderJobs.find((j) => j.id === state.trackedJobId);
      if (tracked) {
        updateRenderBanner(tracked);
        if (tracked.status === "done") {
          setStatusPill("rendered");
          state.currentProjectMp4Url = tracked.mp4_url || "";
          state.trackedJobId = null;
          toast("🎉 MP4 Render ပြီးသွားပါပြီ!", "success");
          loadProjects();
          loadCalendar();
        } else if (tracked.status === "failed") {
          setStatusPill(state.currentProjectMp4Url ? "rendered" : "draft");
          state.trackedJobId = null;
          toast("Render မအောင်မြင်ပါ — Renders Tab မှာ Error စစ်ပါ။", "error");
        }
      }
    }

    renderJobsList();
    if (activeCount > 0 || state.trackedJobId) {
      startPolling();
    } else {
      stopPolling();
    }
  } catch {
    // Silent during background poll
  }
}

function renderJobsList() {
  const list = $("rendersList");
  if (!state.renderJobs.length) {
    list.innerHTML = `<div class="card muted">Render Job မရှိသေးပါ — Studio ကနေ "Render MP4" နှိပ်ပြီး စမ်းကြည့်ပါ။</div>`;
    return;
  }

  list.innerHTML = state.renderJobs
    .map((j) => {
      const proj = state.projects.find((p) => p.id === j.project_id);
      const title = proj ? proj.title : `Job ${j.id.slice(0, 8)}`;
      const actions =
        j.status === "done" && j.mp4_url
          ? `<button type="button" class="btn btn-sm btn-primary" data-watch-url="${escapeHtml(j.mp4_url)}" data-watch-title="${escapeHtml(title)}">▶ Watch</button>
             <a class="btn btn-sm btn-secondary" href="${escapeHtml(j.mp4_url)}" target="_blank" rel="noopener" download>⬇ MP4</a>`
          : "";
      const errHtml = j.error_message
        ? `<div class="small" style="color:var(--danger);margin-top:4px">${escapeHtml(j.error_message)}</div>`
        : "";
      return `
        <div class="render-item">
          <div>
            <strong>${escapeHtml(title)}</strong>
            <span class="status-pill status-${escapeHtml(j.status)}" style="margin-left:8px">${escapeHtml(j.status)}</span>
            <div class="muted small" style="margin-top:4px">Created: ${formatTime(j.created_at)}</div>
            ${errHtml}
          </div>
          <div class="toolbar-actions">${actions}</div>
        </div>`;
    })
    .join("");
}

function startPolling() {
  if (state.pollTimer) return;
  state.pollTimer = setInterval(loadRenderJobs, 8000);
}

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

// ---------------- VIDEO MODAL ----------------
function openVideoModal(url, title = "Rendered MP4 Preview") {
  state.modalMp4Url = url;
  $("videoModalTitle").textContent = title;
  $("modalDownloadLink").href = url;
  const player = $("modalVideoPlayer");
  player.src = url;
  $("videoModal").classList.remove("hidden");
  player.play().catch(() => {});
}

function closeVideoModal() {
  const player = $("modalVideoPlayer");
  player.pause();
  player.removeAttribute("src");
  player.load();
  $("videoModal").classList.add("hidden");
}

// ---------------- WIRE EVENTS & BOOTSTRAP ----------------
function bindEvents() {
  $("pinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    unlockStudio($("apiUrlInput").value, $("pinInput").value, false);
  });

  $("themeToggleBtn").addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });
  $("logoutBtn").addEventListener("click", () => lockStudio());

  $("mainNav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-btn");
    if (btn) switchView(btn.dataset.view);
  });

  $("sceneBar").addEventListener("click", (e) => {
    const btn = e.target.closest(".scene-btn");
    if (btn) selectScene(btn.dataset.scene);
  });

  $("editorSubTabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".subtab-btn");
    if (btn) selectSubTab(btn.dataset.tab);
  });

  $("toggleSafeZoneBtn").addEventListener("click", () => {
    state.safeZoneVisible = !state.safeZoneVisible;
    $("safeZoneOverlay").classList.toggle("hidden", !state.safeZoneVisible);
    $("toggleSafeZoneBtn").textContent = `📐 Safe Zone: ${state.safeZoneVisible ? "ON" : "OFF"}`;
  });

  $("btnNewProject").addEventListener("click", () => resetEditorToNew());
  $("btnNewProjectFromList").addEventListener("click", () => resetEditorToNew());
  $("btnSaveProject").addEventListener("click", () => saveProject(false));
  $("btnRenderVideo").addEventListener("click", triggerRender);
  $("btnGenerateAI").addEventListener("click", handleGenerateAI);

  $("btnCopyCaption").addEventListener("click", () => {
    copyText($("tiktokCaptionBox").value, "TikTok Caption Copy ကူးပြီးပါပြီ 📋");
  });

  $("motionPresetBar")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset]");
    if (btn) applyMotionPreset(btn.dataset.preset, false);
  });

  $("projectTitleInput").addEventListener("input", (e) => (state.projectTitle = e.target.value));
  $("propModeSelect").addEventListener("change", (e) => {
    state.props.mode = e.target.value;
    $("aiModeSelect").value = e.target.value;
    syncLayoutsForMode(e.target.value);
    syncLookForm();
    renderPreview();
  });
  $("propThemeSelect").addEventListener("change", (e) => {
    state.props.theme = e.target.value;
    renderPreview();
  });
  $("propFpsSelect").addEventListener("change", (e) => {
    state.props.fps = Number(e.target.value) === 60 ? 60 : 30;
  });

  const bindPropInput = (id, key) => {
    $(id).addEventListener("input", (e) => {
      state.props[key] = e.target.value;
      renderPreview();
    });
  };
  bindPropInput("hookTitleInput", "hookTitle");
  bindPropInput("hookHighlightInput", "hookHighlight");
  bindPropInput("hookSubtitleInput", "hookSubtitle");
  bindPropInput("outroQuestionInput", "outroQuestion");
  bindPropInput("outroSubtextInput", "outroSubtext");

  const curBlock = () => state.props.blocks[state.activeLookIndex];
  const bindLook = (id, fn, updatesPreset = false) => {
    const ev = $(id).tagName === "SELECT" ? "change" : "input";
    $(id).addEventListener(ev, (e) => {
      fn(curBlock(), e.target.value);
      if (updatesPreset) {
        state.activePreset = detectActivePreset(state.props);
        syncMotionPresetUI();
        syncLookForm();
      }
      renderPreview();
    });
  };

  bindLook("lookImageUrl", (b, v) => {
    b.imageUrl = v;
    $("lookPhotoThumb").src = v;
  });
  bindLook("lookCropY", (b, v) => {
    b.cropY = Number(v);
    $("lookCropYVal").textContent = `${v}%`;
  });
  bindLook("lookBadImageUrl", (b, v) => (b.compareBadImageUrl = v));
  bindLook("lookBadLabel", (b, v) => (b.compareBadLabel = v));
  bindLook("lookGoodLabel", (b, v) => (b.compareGoodLabel = v));
  bindLook("lookBadge", (b, v) => (b.badge = v));
  bindLook("lookVibeTag", (b, v) => (b.vibeTag = v));
  bindLook("lookTitle", (b, v) => (b.title = v));
  bindLook("lookHighlightWord", (b, v) => (b.highlightWord = v));
  bindLook("lookTip", (b, v) => (b.tip = v));
  [0, 1, 2].forEach((i) => bindLook(`lookColor${i}`, (b, v) => (b.colorDots[i] = v)));
  bindLook("spotCalloutLabel", (b, v) => (b.spotlight.calloutLabel = v));
  bindLook("spotX", (b, v) => {
    b.spotlight.x = Number(v);
    $("spotXVal").textContent = Number(v).toFixed(2);
  });
  bindLook("spotY", (b, v) => {
    b.spotlight.y = Number(v);
    $("spotYVal").textContent = Number(v).toFixed(2);
  });
  bindLook("spotZoom", (b, v) => {
    b.spotlight.zoom = Number(v);
    $("spotZoomVal").textContent = `${Number(v).toFixed(2)}x`;
  });
  bindLook("fxEntryLayout", (b, v) => (b.entryLayout = v), true);
  bindLook("fxMidLayout", (b, v) => (b.midLayout = v), true);
  bindLook("fxDetailLayout", (b, v) => (b.detailLayout = v), true);
  bindLook("fxTextMotion", (b, v) => (b.textMotion = v), true);
  bindLook("fxTransitionIn", (b, v) => (b.transitionIn = v), true);

  $("lookPhotoFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    handleFileUpload(file, "photos", (url) => {
      curBlock().imageUrl = url;
      syncLookForm();
      renderPreview();
    });
  });

  $("lookBadPhotoFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    handleFileUpload(file, "photos", (url) => {
      curBlock().compareBadImageUrl = url;
      syncLookForm();
      renderPreview();
    });
  });

  $("bgmFileInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    handleFileUpload(file, "bgm", (url) => {
      state.props.audio.bgmUrl = url;
      $("audioBgmUrl").value = url;
    });
  });

  $("brandHandle").addEventListener("input", (e) => {
    state.props.brand.channelHandle = e.target.value;
    renderPreview();
  });
  $("brandWatermark").addEventListener("input", (e) => {
    state.props.brand.watermarkText = e.target.value;
    renderPreview();
  });
  $("brandFontFamily").addEventListener("change", (e) => {
    state.props.brand.fontFamily = e.target.value;
    renderPreview();
  });
  $("brandWatermarkOpacity").addEventListener("input", (e) => {
    state.props.brand.watermarkOpacity = Number(e.target.value);
    $("brandOpacityVal").textContent = `${Math.round(e.target.value * 100)}%`;
    renderPreview();
  });
  $("audioBgmUrl").addEventListener("input", (e) => (state.props.audio.bgmUrl = e.target.value));
  $("btnClearBgm").addEventListener("click", () => {
    state.props.audio.bgmUrl = "";
    $("audioBgmUrl").value = "";
  });
  $("audioBgmVolume").addEventListener("input", (e) => {
    state.props.audio.bgmVolume = Number(e.target.value);
    $("bgmVolVal").textContent = `${Math.round(e.target.value * 100)}%`;
  });
  $("audioSfxVolume").addEventListener("input", (e) => {
    state.props.audio.sfxVolume = Number(e.target.value);
    $("sfxVolVal").textContent = `${Math.round(e.target.value * 100)}%`;
  });
  $("audioSfxEnabled").addEventListener("change", (e) => {
    state.props.audio.sfxEnabled = e.target.checked;
  });

  $("btnRefreshProjects").addEventListener("click", loadProjects);
  $("projectsGrid").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const proj = state.projects.find((p) => p.id === btn.dataset.id);
    if (!proj) return;
    if (btn.dataset.act === "edit") loadProjectIntoEditor(proj);
    if (btn.dataset.act === "watch" && proj.latest_mp4_url) {
      openVideoModal(proj.latest_mp4_url, proj.title);
    }
    if (btn.dataset.act === "delete") {
      if (!confirm(`"${proj.title}" ကို ဖျက်မှာ သေချာလား?`)) return;
      btn.disabled = true;
      try {
        await apiFetch(`/api/projects/${proj.id}`, { method: "DELETE" });
        if (state.currentProjectId === proj.id) state.currentProjectId = null;
        toast("Project ဖျက်ပြီးပါပြီ", "success");
        loadProjects();
      } catch (err) {
        toast(`Delete failed: ${err.message}`, "error");
        btn.disabled = false;
      }
    }
  });

  $("btnSeedCalendar").addEventListener("click", seedStarterCalendar);
  $("btnRefreshCalendar").addEventListener("click", loadCalendar);
  $("calendarFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".filter-btn");
    if (!btn) return;
    state.calendarFilter = btn.dataset.filter;
    document.querySelectorAll(".filter-btn").forEach((b) =>
      b.classList.toggle("active", b === btn)
    );
    renderCalendarGrid();
  });

  $("calendarGrid").addEventListener("click", async (e) => {
    const openBtn = e.target.closest("[data-cal-open]");
    if (openBtn) {
      const day = Number(openBtn.dataset.calOpen);
      const item = state.calendar.find((c) => c.day_number === day);
      if (!item) return;
      if (item.project_id) {
        let existing = state.projects.find((p) => p.id === item.project_id);
        if (!existing) {
          openBtn.disabled = true;
          try {
            const res = await apiFetch(`/api/projects/${item.project_id}`);
            existing = res.project;
          } catch {
            existing = null;
          } finally {
            openBtn.disabled = false;
          }
        }
        if (existing) {
          loadProjectIntoEditor(existing, day);
          return;
        }
      }
      resetEditorToNew({
        calendarDay: day,
        title: `Day ${String(day).padStart(2, "0")}: ${item.topic}`,
        topic: item.topic,
        mode: item.mode,
      });
      return;
    }
const stBtn = e.target.closest("[data-cal-status]");
    if (stBtn) {
      const day = Number(stBtn.dataset.calStatus);
      const next = stBtn.dataset.next;
      stBtn.disabled = true;
      try {
        await apiFetch(`/api/calendar/${day}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: next,
            posted_at: next === "posted" ? new Date().toISOString() : null,
          }),
        });
        toast(`Day ${day} → ${next}`, "success");
        loadCalendar();
      } catch (err) {
        toast(`Update failed: ${err.message}`, "error");
        stBtn.disabled = false;
      }
    }
  });

  $("btnRefreshRenders").addEventListener("click", loadRenderJobs);
  $("rendersList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-watch-url]");
    if (btn) openVideoModal(btn.dataset.watchUrl, btn.dataset.watchTitle);
  });

  $("btnCloseVideoModal").addEventListener("click", closeVideoModal);
  $("videoModal").addEventListener("click", (e) => {
    if (e.target === $("videoModal")) closeVideoModal();
  });
  $("btnCopyMp4Url").addEventListener("click", () => {
    copyText(state.modalMp4Url, "MP4 Link Copy ကူးပြီးပါပြီ 🔗");
  });
}

function init() {
  applyTheme(state.theme);
  $("apiUrlInput").value = state.apiUrl;
  bindEvents();
  if (state.pin) unlockStudio(state.apiUrl, state.pin, true);
}

document.addEventListener("DOMContentLoaded", init);
