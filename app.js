(function () {
  "use strict";

  const PALETTE_DARK = [
    "#d1ff57", // Neon Lime (Flare)
    "#b083ff", // Electric Violet (Orbit)
    "#62d4f5", // Orbital Cyan
    "#ff6b9d", // Nova Pink
    "#ffb347", // Solar Amber
    "#4ade80", // Aurora Mint
    "#f87171", // Crimson Star
    "#38bdf8", // Pulsar Sky
    "#f472b6", // Magenta
    "#facc15", // Gold
    "#2dd4bf", // Teal
    "#a78bfa", // Soft Violet
  ];

  const PALETTE_LIGHT = [
    "#7a3cf0", // Deep Violet
    "#0b7fa3", // Deep Cyan
    "#5c8200", // Deep Olive Lime
    "#d6336c", // Rose
    "#c26400", // Deep Amber
    "#047857", // Emerald
    "#c2263a", // Danger Red
    "#2563eb", // Cobalt
    "#9333ea", // Purple
    "#0284c7", // Sky
    "#65a30d", // Olive
    "#b45309", // Bronze
  ];

  const state = {
    theme: "dark",
    serverAvailable: false,
    discovered: { normal: [], unlimited: [] },
    loadedFiles: { normal: null, unlimited: null },
    localCatalog: { normal: [], unlimited: [] },

    categories: [],
    tasks: [],
    models: [],       // Grouped model catalog for per-model dual selection
    modelMap: new Map(),
    entries: [],      // Independent split entries: each is (model, 'normal' | 'unlimited')
    entryMap: new Map(),

    // Entry-level custom leaderboard selection
    selectedEntryIds: new Set(),
    activePreset: "all",
    pickerOpen: false,
    pickerSearch: "",
    pickerGroupBy: "vendor", // 'vendor' | 'best' | 'paired'

    // Leaderboard view & sort
    viewMode: "split", // 'split' | 'heatmap'
    tableSearch: "",
    sortKey: "total", // 'total' | 'standard' | 'design' | 'delta' | 'time_ratio' | 'cost' | 'cat:<key>'
    sortDir: "desc",
    expandedEntryIds: new Set(),

    // StarDial Radar state (entry-level!)
    pinnedEntryIds: [],
    radarAxisMode: "categories", // 'categories' | 'tasks'
    radarDashNormal: true,
    radarAutoScale: false,
    radarFill: true,
  };

  let radarChart = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  const els = {
    dropOverlay: $("drop-overlay"),
    fileInputJson: $("file-input-json"),
    fileInputDir: $("file-input-dir"),
    btnRescan: $("btn-rescan"),
    btnImportFiles: $("btn-import-files"),
    btnImportDir: $("btn-import-dir"),
    btnExportCsv: $("btn-export-csv"),
    btnThemeToggle: $("btn-theme-toggle"),
    emptyBtnFiles: $("empty-btn-files"),
    emptyBtnDir: $("empty-btn-dir"),

    selectNormalFile: $("select-normal-file"),
    selectUnlimitedFile: $("select-unlimited-file"),
    normalFileInfo: $("normal-file-info"),
    unlimitedFileInfo: $("unlimited-file-info"),
    statusToast: $("status-toast"),

    emptyState: $("empty-state"),
    dashboard: $("dashboard"),

    kpiCount: $("kpi-count"),
    kpiCountTotal: $("kpi-count-total"),
    kpiCountDetail: $("kpi-count-detail"),
    kpiTopScore: $("kpi-top-score"),
    kpiTopVariant: $("kpi-top-variant"),
    kpiTopModel: $("kpi-top-model"),
    kpiNormScore: $("kpi-norm-score"),
    kpiNormVendor: $("kpi-norm-vendor"),
    kpiNormModel: $("kpi-norm-model"),
    kpiUnlimScore: $("kpi-unlim-score"),
    kpiUnlimDelta: $("kpi-unlim-delta"),
    kpiUnlimModel: $("kpi-unlim-model"),

    btnTogglePicker: $("btn-toggle-picker"),
    pickerCountBadge: $("picker-count-badge"),
    pickerSummaryText: $("picker-summary-text"),
    modelPickerBody: $("model-picker-body"),
    pickerSearch: $("picker-search"),
    vendorChips: $("vendor-chips"),
    pickerGrid: $("picker-grid"),
    pickerAllNormal: $("picker-all-normal"),
    pickerAllUnlimited: $("picker-all-unlimited"),
    pickerSelectAll: $("picker-select-all"),
    pickerInvert: $("picker-invert"),
    pickerClear: $("picker-clear"),
    pickerDone: $("picker-done"),

    workbench: $("workbench"),
    tableSearch: $("table-search"),
    sortSelect: $("sort-select"),
    btnSortDir: $("btn-sort-dir"),
    sortDirLabel: $("sort-dir-label"),
    leaderboardSubtitle: $("leaderboard-subtitle"),
    leaderboardThead: $("leaderboard-thead"),
    leaderboardTbody: $("leaderboard-tbody"),
    tableFooterNote: $("table-footer-note"),

    radarSubtitle: $("radar-subtitle"),
    radarChips: $("radar-chips"),
    radarAddSelect: $("radar-add-select"),
    radarCanvas: $("radar-canvas"),
    radarTooltip: $("radar-tooltip"),
    radarDashLegend: $("radar-dash-legend"),
    legendStandardText: $("legend-standard-text"),
    legendDesignText: $("legend-design-text"),
    radarMatrix: $("radar-matrix"),
    radarDashNormal: $("radar-dash-normal"),
    radarAutoScale: $("radar-autoscale"),
    radarFill: $("radar-fill"),
    btnRadarTop3: $("btn-radar-top3"),
    btnRadarTop5: $("btn-radar-top5"),
    btnRadarTwins: $("btn-radar-twins"),
    btnRadarClear: $("btn-radar-clear"),
    btnRadarExport: $("btn-radar-export"),
  };

  // ==================== Helpers ====================
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function fmt(v, digits = 1) {
    return isNum(v) ? v.toFixed(digits) : "—";
  }

  function fmtRank(r) {
    if (!isNum(r)) return "—";
    return String(r).padStart(2, "0");
  }

  function fmtDelta(v) {
    if (!isNum(v)) return "—";
    if (Math.abs(v) < 0.05) return "0.0";
    return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function variantText(v) {
    return v === "unlimited" ? "不限时" : "标准";
  }

  function activePalette() {
    return state.theme === "light" ? PALETTE_LIGHT : PALETTE_DARK;
  }

  function getPinnedColor(entryId) {
    const idx = state.pinnedEntryIds.indexOf(entryId);
    if (idx === -1) return null;
    const pal = activePalette();
    return pal[idx % pal.length];
  }

  function showToast(msg, type = "info") {
    if (!els.statusToast) return;
    els.statusToast.textContent = msg;
    els.statusToast.classList.remove("is-error");
    if (type === "error") els.statusToast.classList.add("is-error");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.statusToast.classList.remove("is-error");
    }, 5500);
  }

  function heatCellStyle(score, kind) {
    if (!isNum(score) || score <= 0.05) {
      return { cls: "is-zero", style: "" };
    }
    const isDark = state.theme === "dark";
    const isStd = kind === "standard";
    const s = Math.max(0, Math.min(100, score));

    if (isDark) {
      if (isStd) {
        if (s >= 85) return { cls: "", style: "background:#c4f14a;color:#121019;" };
        if (s >= 65) return { cls: "", style: "background:#7fa318;color:#f6ffdb;" };
        if (s >= 45) return { cls: "", style: "background:#536b1a;color:#eceaf3;" };
        if (s >= 25) return { cls: "", style: "background:#38461c;color:#eceaf3;" };
        return { cls: "", style: "background:#252c1b;color:#d0ccdc;" };
      } else {
        if (s >= 85) return { cls: "", style: "background:#c9aeff;color:#121019;" };
        if (s >= 65) return { cls: "", style: "background:#7a4de0;color:#ffffff;" };
        if (s >= 45) return { cls: "", style: "background:#53359b;color:#eceaf3;" };
        if (s >= 25) return { cls: "", style: "background:#372566;color:#eceaf3;" };
        return { cls: "", style: "background:#261d40;color:#d0ccdc;" };
      }
    } else {
      if (isStd) {
        if (s >= 85) return { cls: "", style: "background:#c9f74a;color:#1a1726;" };
        if (s >= 65) return { cls: "", style: "background:#ddf98e;color:#1a1726;" };
        if (s >= 45) return { cls: "", style: "background:#eafbb8;color:#1a1726;" };
        if (s >= 25) return { cls: "", style: "background:#f3fdd8;color:#3f4b1a;" };
        return { cls: "", style: "background:#f9feea;color:#5d5970;" };
      } else {
        if (s >= 85) return { cls: "", style: "background:#9859ff;color:#ffffff;" };
        if (s >= 65) return { cls: "", style: "background:#be9bff;color:#1a1726;" };
        if (s >= 45) return { cls: "", style: "background:#d9c4ff;color:#1a1726;" };
        if (s >= 25) return { cls: "", style: "background:#ece1ff;color:#3d296b;" };
        return { cls: "", style: "background:#f6f0ff;color:#5d5970;" };
      }
    }
  }

  function applyTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.dataset.theme = state.theme;
    void root.offsetHeight;
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
    try {
      localStorage.setItem("ai-decathlon-theme", state.theme);
    } catch {}
    if (state.entries.length) renderAll();
  }

  // ==================== JSON Schema Classification & Split-Entry Builder ====================
  function classifyJsonPayload(obj) {
    if (!obj || typeof obj !== "object") return null;
    if (!Array.isArray(obj.models) || !Array.isArray(obj.tasks)) return null;
    if (obj.unlimited && typeof obj.unlimited === "object" && obj.unlimited.scores && typeof obj.unlimited.scores === "object") {
      return "unlimited";
    }
    if (obj.scores && typeof obj.scores === "object") {
      return "normal";
    }
    return null;
  }

  function buildSplitDataset(normalRaw, unlimitedRaw) {
    const taskSource = (normalRaw && Array.isArray(normalRaw.tasks) && normalRaw.tasks.length)
      ? normalRaw.tasks
      : (unlimitedRaw && Array.isArray(unlimitedRaw.tasks) ? unlimitedRaw.tasks : []);

    const categories = [];
    const tasks = [];

    for (const cat of taskSource) {
      const catEntry = {
        key: cat.key,
        name: cat.name || cat.en || cat.key,
        short: cat.short || cat.name || cat.key,
        en: cat.en || cat.key,
        kind: cat.kind || "standard",
        weight: cat.weight ?? 10,
        brief: cat.brief || "",
        tasks: [],
      };
      if (Array.isArray(cat.tasks)) {
        for (const t of cat.tasks) {
          const taskEntry = {
            key: t.key,
            no: t.no,
            categoryKey: cat.key,
            categoryName: catEntry.name,
            kind: t.kind || catEntry.kind,
            name: t.name || t.name_en || t.key,
            short: t.short || t.name || t.key,
            weight: t.weight ?? 5,
            minutes: t.minutes ?? null,
            brief: t.brief || "",
          };
          catEntry.tasks.push(taskEntry);
          tasks.push(taskEntry);
        }
      }
      categories.push(catEntry);
    }

    const normalModelsById = new Map();
    const unlimitedModelsById = new Map();
    if (normalRaw && Array.isArray(normalRaw.models)) {
      for (const m of normalRaw.models) normalModelsById.set(m.id, m);
    }
    if (unlimitedRaw && Array.isArray(unlimitedRaw.models)) {
      for (const m of unlimitedRaw.models) unlimitedModelsById.set(m.id, m);
    }

    const normalScores = (normalRaw && normalRaw.scores) || {};
    const unlimitedScores = (unlimitedRaw && unlimitedRaw.unlimited && unlimitedRaw.unlimited.scores) || {};

    const orderedModelIds = [];
    const seen = new Set();
    const pushId = (id) => {
      if (id && !seen.has(id)) {
        seen.add(id);
        orderedModelIds.push(id);
      }
    };

    if (normalRaw && Array.isArray(normalRaw.order)) normalRaw.order.forEach(pushId);
    if (normalRaw && Array.isArray(normalRaw.models)) normalRaw.models.forEach((m) => pushId(m.id));
    if (unlimitedRaw && unlimitedRaw.unlimited && Array.isArray(unlimitedRaw.unlimited.order)) {
      unlimitedRaw.unlimited.order.forEach(pushId);
    }
    if (unlimitedRaw && Array.isArray(unlimitedRaw.models)) unlimitedRaw.models.forEach((m) => pushId(m.id));
    Object.keys(normalScores).forEach(pushId);
    Object.keys(unlimitedScores).forEach(pushId);

    const models = [];
    const modelMap = new Map();
    const entries = [];
    const entryMap = new Map();

    for (const modelId of orderedModelIds) {
      const nm = normalModelsById.get(modelId);
      const um = unlimitedModelsById.get(modelId);
      const baseMeta = nm || um || { id: modelId, name: modelId, short: modelId, vendor: "Unknown", region: "us" };

      const ns = normalScores[modelId] || null;
      const us = unlimitedScores[modelId] || null;
      if (!ns && !us) continue;

      const aliases = Array.from(new Set([...(nm?.aliases || []), ...(um?.aliases || [])]));
      const baseSearch = [
        modelId, baseMeta.name, baseMeta.short, baseMeta.key,
        baseMeta.vendor, baseMeta.region, baseMeta.agent, ...aliases,
      ].filter(Boolean).join(" ").toLowerCase();

      const normalEntryId = ns ? `${modelId}::normal` : null;
      const unlimitedEntryId = us ? `${modelId}::unlimited` : null;

      const normalTotal = ns && isNum(ns.total) ? ns.total : null;
      const unlimitedTotal = us && isNum(us.total) ? us.total : null;
      const bestTotal = (isNum(normalTotal) && isNum(unlimitedTotal))
        ? Math.max(normalTotal, unlimitedTotal)
        : (isNum(normalTotal) ? normalTotal : unlimitedTotal);

      const modelRecord = {
        id: modelId,
        name: baseMeta.name || modelId,
        short: baseMeta.short || baseMeta.name || modelId,
        vendor: baseMeta.vendor || "Unknown",
        region: (baseMeta.region || "us").toLowerCase(),
        agent: baseMeta.agent || "",
        normalEffort: (nm && nm.effort) || "",
        unlimitedEffort: (us && us.effort) || (um && um.effort) || (nm && nm.effort) || "",
        searchBlob: baseSearch,
        normalEntryId,
        unlimitedEntryId,
        normalTotal,
        unlimitedTotal,
        bestTotal,
      };
      models.push(modelRecord);
      modelMap.set(modelId, modelRecord);

      if (ns) {
        const effort = (nm && nm.effort) || baseMeta.effort || "";
        const entry = {
          entryId: normalEntryId,
          siblingEntryId: unlimitedEntryId,
          modelId,
          variant: "normal",
          name: baseMeta.name || modelId,
          short: baseMeta.short || baseMeta.name || modelId,
          vendor: baseMeta.vendor || "Unknown",
          region: (baseMeta.region || "us").toLowerCase(),
          agent: (nm && nm.agent) || baseMeta.agent || "",
          effort,
          tested: (nm && nm.tested) || baseMeta.tested || "",
          searchBlob: `${baseSearch} ${effort} 标准 限时 normal timed`.toLowerCase(),

          total: normalTotal,
          standardScore: ns.kinds && isNum(ns.kinds.standard) ? ns.kinds.standard : null,
          designScore: ns.kinds && isNum(ns.kinds.design) ? ns.kinds.design : null,
          categories: ns.categories || {},
          tasks: ns.tasks || {},
          sourceRank: ns.rank ?? null,
          categoryRanks: ns.category_ranks || {},
          taskRanks: ns.task_ranks || {},

          // Normal-specific details
          cost: ns.cost || null,
          costCny: ns.cost && isNum(ns.cost.cny) ? ns.cost.cny : null,
          apiCny: ns.cost && isNum(ns.cost.api_cny) ? ns.cost.api_cny : null,
          taskInfo: ns.task_info || {},

          // Unlimited-specific (null for normal)
          baselineTotal: null,
          deltaVsNormal: null,
          officialGain: null,
          effortMismatch: false,
          normalEffortRef: effort,
          time: null,
          timeRatio: null,
          taskTime: null,
          baselineCategories: null,
          baselineTasks: null,
        };
        entries.push(entry);
        entryMap.set(entry.entryId, entry);
      }

      if (us) {
        const effort = (us && us.effort) || (um && um.effort) || (nm && nm.effort) || "";
        const normalEffortRef = (nm && nm.effort) || "";
        const unlimitedBaseline = us.main && isNum(us.main.total) ? us.main.total : null;
        const baselineTotal = isNum(normalTotal) ? normalTotal : unlimitedBaseline;
        const deltaVsNormal = (isNum(unlimitedTotal) && isNum(baselineTotal))
          ? round1(unlimitedTotal - baselineTotal)
          : (us.gain && isNum(us.gain.total) ? us.gain.total : null);
        const officialGain = us.gain && isNum(us.gain.total) ? us.gain.total : null;
        const effortMismatch = Boolean(
          (normalEffortRef && effort && effort !== normalEffortRef) ||
          (isNum(unlimitedBaseline) && isNum(normalTotal) && Math.abs(unlimitedBaseline - normalTotal) > 0.15)
        );

        const entry = {
          entryId: unlimitedEntryId,
          siblingEntryId: normalEntryId,
          modelId,
          variant: "unlimited",
          name: baseMeta.name || modelId,
          short: baseMeta.short || baseMeta.name || modelId,
          vendor: baseMeta.vendor || "Unknown",
          region: (baseMeta.region || "us").toLowerCase(),
          agent: (um && um.agent) || baseMeta.agent || "",
          effort,
          tested: (um && um.tested) || baseMeta.tested || "",
          searchBlob: `${baseSearch} ${effort} 不限时 加时 unlimited`.toLowerCase(),

          total: unlimitedTotal,
          standardScore: us.kinds && isNum(us.kinds.standard) ? us.kinds.standard : null,
          designScore: us.kinds && isNum(us.kinds.design) ? us.kinds.design : null,
          categories: us.categories || {},
          tasks: us.tasks || {},
          sourceRank: us.rank ?? null,
          categoryRanks: us.category_ranks || {},
          taskRanks: us.task_ranks || {},

          cost: null,
          costCny: null,
          apiCny: null,
          taskInfo: {},

          baselineTotal,
          unlimitedBaseline,
          deltaVsNormal,
          officialGain,
          effortMismatch,
          normalEffortRef,
          time: us.time || null,
          timeRatio: us.time && isNum(us.time.ratio) ? us.time.ratio : null,
          taskTime: us.task_time || null,
          baselineCategories: (ns && ns.categories) || (us.main && us.main.categories) || null,
          baselineTasks: (ns && ns.tasks) || (us.main && us.main.tasks) || null,
        };
        entries.push(entry);
        entryMap.set(entry.entryId, entry);
      }
    }

    return { categories, tasks, models, modelMap, entries, entryMap };
  }

  function applyMergedData(preserveSelection = false) {
    const normalRaw = state.loadedFiles.normal ? state.loadedFiles.normal.raw : null;
    const unlimitedRaw = state.loadedFiles.unlimited ? state.loadedFiles.unlimited.raw : null;

    if (!normalRaw && !unlimitedRaw) {
      els.emptyState.hidden = false;
      els.dashboard.hidden = true;
      updateDataSourceBar();
      return;
    }

    const built = buildSplitDataset(normalRaw, unlimitedRaw);
    state.categories = built.categories;
    state.tasks = built.tasks;
    state.models = built.models;
    state.modelMap = built.modelMap;
    state.entries = built.entries;
    state.entryMap = built.entryMap;

    if (preserveSelection && state.selectedEntryIds.size > 0) {
      const nextSel = new Set();
      for (const eid of state.selectedEntryIds) {
        if (state.entryMap.has(eid)) nextSel.add(eid);
      }
      if (nextSel.size === 0) {
        state.entries.forEach((e) => nextSel.add(e.entryId));
        state.activePreset = "all";
      }
      state.selectedEntryIds = nextSel;
    } else {
      state.selectedEntryIds = new Set(state.entries.map((e) => e.entryId));
      state.activePreset = "all";
    }

    const validPinned = state.pinnedEntryIds.filter((eid) => state.entryMap.has(eid));
    if (validPinned.length > 0) {
      state.pinnedEntryIds = validPinned;
    } else {
      // Pin top 3 entries of the mixed leaderboard (immediately showcases standard + unlimited together!)
      const topMixed = [...state.entries]
        .filter((e) => isNum(e.total))
        .sort((a, b) => b.total - a.total)
        .slice(0, 3);
      state.pinnedEntryIds = topMixed.map((e) => e.entryId);
    }

    els.emptyState.hidden = true;
    els.dashboard.hidden = false;
    updateDataSourceBar();
    renderAll();
  }

  // ==================== Auto-Load & File Import ====================
  async function tryAutoDiscoverFromServer() {
    if (window.location.protocol === "file:") return false;
    try {
      const resp = await fetch("/api/discover", { cache: "no-store" });
      if (!resp.ok) return false;
      const info = await resp.json();
      state.serverAvailable = true;
      els.btnRescan.hidden = false;
      state.discovered.normal = Array.isArray(info.normal) ? info.normal : [];
      state.discovered.unlimited = Array.isArray(info.unlimited) ? info.unlimited : [];

      const promises = [];
      if (info.defaultNormalId) promises.push(loadServerFile("normal", info.defaultNormalId));
      else state.loadedFiles.normal = null;
      if (info.defaultUnlimitedId) promises.push(loadServerFile("unlimited", info.defaultUnlimitedId));
      else state.loadedFiles.unlimited = null;

      await Promise.all(promises);
      applyMergedData(false);

      if (state.loadedFiles.normal || state.loadedFiles.unlimited) {
        const nCnt = state.loadedFiles.normal?.count || 0;
        const uCnt = state.loadedFiles.unlimited?.count || 0;
        showToast(`自动扫描完成 · 标准 ${nCnt} 条 + 不限时 ${uCnt} 条 = 共 ${state.entries.length} 条目`);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function loadServerFile(kind, fileId) {
    const resp = await fetch(`/api/file?id=${encodeURIComponent(fileId)}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const raw = await resp.json();
    if (classifyJsonPayload(raw) !== kind) {
      throw new Error(`文件结构与预期 (${kind}) 不匹配`);
    }
    const meta = (state.discovered[kind] || []).find((f) => f.id === fileId);
    state.loadedFiles[kind] = buildLoadedEntry(kind, raw, meta ? meta.name : fileId, fileId);
  }

  function buildLoadedEntry(kind, raw, name, id) {
    const count = kind === "normal"
      ? Object.keys(raw.scores || {}).length
      : Object.keys((raw.unlimited && raw.unlimited.scores) || {}).length;
    const updated = raw.updated || (raw.unlimited && raw.unlimited.updated) || "";
    const capMinutes = kind === "unlimited"
      ? (raw.unlimited?.cap_minutes ?? raw.condition?.cap_minutes ?? null)
      : null;
    return { id: id || name, name, updated, count, capMinutes, raw };
  }

  async function tryStaticFallbackFetch() {
    if (window.location.protocol === "file:") return false;
    const candidatesNormal = [
      "../AI Decathlon/ai-decathlon-scores-2026-12-15.json",
      "./ai-decathlon-scores-2026-12-15.json",
    ];
    const candidatesUnlimited = [
      "../AI Decathlon/ai-decathlon-unlimited-scores-2026-12-15.json",
      "./ai-decathlon-unlimited-scores-2026-12-15.json",
    ];

    async function fetchFirst(urls, expectedKind) {
      for (const u of urls) {
        try {
          const r = await fetch(u, { cache: "no-store" });
          if (!r.ok) continue;
          const raw = await r.json();
          if (classifyJsonPayload(raw) === expectedKind) {
            return buildLoadedEntry(expectedKind, raw, u.split("/").pop(), u);
          }
        } catch {}
      }
      return null;
    }

    const [norm, unlim] = await Promise.all([
      fetchFirst(candidatesNormal, "normal"),
      fetchFirst(candidatesUnlimited, "unlimited"),
    ]);
    if (norm || unlim) {
      state.loadedFiles.normal = norm;
      state.loadedFiles.unlimited = unlim;
      applyMergedData(false);
      showToast("已通过静态路径自动加载数据");
      return true;
    }
    return false;
  }

  async function handleFileList(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.name.toLowerCase().endsWith(".json"));
    if (!files.length) {
      showToast("未找到 .json 文件，请选择 AI 十项全能原始评分 JSON", "error");
      return;
    }

    const foundNormal = [];
    const foundUnlimited = [];
    let skipped = 0;

    for (const file of files) {
      try {
        const raw = JSON.parse(await file.text());
        const kind = classifyJsonPayload(raw);
        if (kind === "normal") {
          foundNormal.push(buildLoadedEntry("normal", raw, file.name, `local:${file.name}:${file.lastModified}`));
        } else if (kind === "unlimited") {
          foundUnlimited.push(buildLoadedEntry("unlimited", raw, file.name, `local:${file.name}:${file.lastModified}`));
        } else {
          skipped++;
        }
      } catch {
        skipped++;
      }
    }

    if (!foundNormal.length && !foundUnlimited.length) {
      showToast(`未能识别 AI 十项全能 JSON 格式（已跳过 ${skipped} 个文件）`, "error");
      return;
    }

    const sortByDateDesc = (a, b) => (b.updated || "").localeCompare(a.updated || "") || b.name.localeCompare(a.name);
    foundNormal.sort(sortByDateDesc);
    foundUnlimited.sort(sortByDateDesc);

    if (foundNormal.length) {
      state.localCatalog.normal = foundNormal;
      state.discovered.normal = [];
      state.loadedFiles.normal = foundNormal[0];
    }
    if (foundUnlimited.length) {
      state.localCatalog.unlimited = foundUnlimited;
      state.discovered.unlimited = [];
      const normDate = state.loadedFiles.normal?.updated;
      const match = normDate ? foundUnlimited.find((x) => x.updated === normDate) : null;
      state.loadedFiles.unlimited = match || foundUnlimited[0];
    }

    applyMergedData(false);
    const msgs = [];
    if (foundNormal.length) msgs.push(`标准榜 ${state.loadedFiles.normal.name}`);
    if (foundUnlimited.length) msgs.push(`不限时榜 ${state.loadedFiles.unlimited.name}`);
    showToast(`自动识别成功 · ${msgs.join(" + ")}`);
  }

  function updateDataSourceBar() {
    const syncSource = (kind, selectEl, infoEl) => {
      const loaded = state.loadedFiles[kind];
      const serverItems = state.discovered[kind] || [];
      const localItems = state.localCatalog[kind] || [];
      const catalog = serverItems.length ? serverItems : localItems;

      if (catalog.length > 1) {
        selectEl.hidden = false;
        selectEl.innerHTML = catalog.map((item) => {
          const sel = loaded && loaded.id === item.id ? "selected" : "";
          const label = `${item.name}${item.updated ? ` (${item.updated})` : ""}`;
          return `<option value="${escapeHtml(item.id)}" ${sel}>${escapeHtml(label)}</option>`;
        }).join("");
        if (loaded) {
          const extra = kind === "unlimited" && loaded.capMinutes ? ` · 上限${loaded.capMinutes}m` : "";
          infoEl.textContent = `${loaded.count} 条${extra}`;
        } else {
          infoEl.textContent = "未加载";
        }
      } else {
        selectEl.hidden = true;
        if (loaded) {
          const extra = kind === "unlimited" && loaded.capMinutes ? ` · 上限${loaded.capMinutes}m` : "";
          const dateStr = loaded.updated ? ` (${loaded.updated})` : "";
          infoEl.textContent = `${loaded.name}${dateStr} · ${loaded.count}条${extra}`;
        } else {
          infoEl.textContent = "未加载（可拖入 JSON）";
        }
      }
    };

    syncSource("normal", els.selectNormalFile, els.normalFileInfo);
    syncSource("unlimited", els.selectUnlimitedFile, els.unlimitedFileInfo);
  }

  // ==================== Filtering & Sorting ====================
  function getMetricValue(entry, sortKey) {
    if (sortKey === "total") return entry.total;
    if (sortKey === "standard") return entry.standardScore;
    if (sortKey === "design") return entry.designScore;
    if (sortKey === "delta") return entry.deltaVsNormal;
    if (sortKey === "time_ratio") return entry.timeRatio;
    if (sortKey === "cost") return entry.costCny;

    if (sortKey.startsWith("cat:")) {
      const catKey = sortKey.slice(4);
      const val = entry.categories?.[catKey];
      return isNum(val) ? val : null;
    }
    return entry.total;
  }

  function getVisibleEntries() {
    const q = state.tableSearch.trim().toLowerCase();
    const list = state.entries.filter((e) => {
      if (!state.selectedEntryIds.has(e.entryId)) return false;
      if (q && !e.searchBlob.includes(q)) return false;
      return true;
    });

    const dir = state.sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const va = getMetricValue(a, state.sortKey);
      const vb = getMetricValue(b, state.sortKey);
      const aOk = isNum(va);
      const bOk = isNum(vb);
      if (aOk && !bOk) return -1;
      if (!aOk && bOk) return 1;
      if (!aOk && !bOk) {
        return (b.total ?? -1) - (a.total ?? -1) || a.name.localeCompare(b.name);
      }
      if (va !== vb) return (va - vb) * dir;
      // Tie-breaker: total desc, unlimited before normal if tied, then name
      return (b.total ?? -1) - (a.total ?? -1)
        || (a.variant === b.variant ? 0 : a.variant === "unlimited" ? -1 : 1)
        || a.name.localeCompare(b.name);
    });
    return list;
  }

  function computeCompetitionRanks(sortedEntries) {
    const ranks = [];
    let prevVal = null;
    let prevRank = 1;
    sortedEntries.forEach((e, idx) => {
      const val = getMetricValue(e, state.sortKey);
      if (!isNum(val)) {
        ranks.push(null);
        return;
      }
      if (prevVal !== null && Math.abs(val - prevVal) < 1e-9) {
        ranks.push(prevRank);
      } else {
        const r = idx + 1;
        ranks.push(r);
        prevRank = r;
        prevVal = val;
      }
    });
    return ranks;
  }

  // ==================== Rendering: KPIs ====================
  function renderKpis(visibleEntries) {
    const totalAll = state.entries.length;
    const scope = state.entries.filter((e) => state.selectedEntryIds.has(e.entryId));
    const normEntries = scope.filter((e) => e.variant === "normal");
    const unlimEntries = scope.filter((e) => e.variant === "unlimited");

    els.kpiCount.textContent = String(scope.length);
    els.kpiCountTotal.textContent = `/${totalAll}`;
    els.kpiCountDetail.textContent = `标准 ${normEntries.length} · 不限时 ${unlimEntries.length}` +
      (visibleEntries.length !== scope.length ? `（筛选后 ${visibleEntries.length}）` : "");

    // Overall Top Entry in current selection
    const topAll = [...scope].filter((e) => isNum(e.total)).sort((a, b) => b.total - a.total)[0];
    if (topAll) {
      els.kpiTopScore.textContent = fmt(topAll.total);
      els.kpiTopVariant.textContent = variantText(topAll.variant);
      els.kpiTopVariant.className = `variant-badge ${topAll.variant === "unlimited" ? "v-unlimited" : "v-normal"}`;
      els.kpiTopModel.textContent = `${topAll.name} · ${topAll.vendor}`;
    } else {
      els.kpiTopScore.textContent = "—";
      els.kpiTopVariant.textContent = "—";
      els.kpiTopVariant.className = "metric-chip";
      els.kpiTopModel.textContent = "暂无已选条目";
    }

    // Top Standard Entry
    const topNorm = [...normEntries].filter((e) => isNum(e.total)).sort((a, b) => b.total - a.total)[0];
    if (topNorm) {
      els.kpiNormScore.textContent = fmt(topNorm.total);
      els.kpiNormVendor.textContent = topNorm.vendor;
      els.kpiNormModel.textContent = topNorm.name;
    } else {
      els.kpiNormScore.textContent = "—";
      els.kpiNormVendor.textContent = "—";
      els.kpiNormModel.textContent = "榜内未选标准条目";
    }

    // Top Unlimited Entry
    const topUnlim = [...unlimEntries].filter((e) => isNum(e.total)).sort((a, b) => b.total - a.total)[0];
    if (topUnlim) {
      els.kpiUnlimScore.textContent = fmt(topUnlim.total);
      if (isNum(topUnlim.deltaVsNormal)) {
        els.kpiUnlimDelta.hidden = false;
        els.kpiUnlimDelta.textContent = fmtDelta(topUnlim.deltaVsNormal);
        els.kpiUnlimDelta.className = `st-delta ${topUnlim.deltaVsNormal >= 0 ? "pos" : "neg"}`;
      } else {
        els.kpiUnlimDelta.hidden = true;
      }
      els.kpiUnlimModel.textContent = `${topUnlim.name} · ${topUnlim.vendor}`;
    } else {
      els.kpiUnlimScore.textContent = "—";
      els.kpiUnlimDelta.hidden = true;
      els.kpiUnlimModel.textContent = "榜内未选不限时条目";
    }
  }

  // ==================== Rendering: Per-Model Dual Entry Picker ====================
  function renderModelPicker() {
    els.pickerCountBadge.textContent = `${state.selectedEntryIds.size}/${state.entries.length}`;
    if (els.pickerSummaryText) {
      const selN = state.entries.filter((e) => e.variant === "normal" && state.selectedEntryIds.has(e.entryId)).length;
      const selU = state.entries.filter((e) => e.variant === "unlimited" && state.selectedEntryIds.has(e.entryId)).length;
      els.pickerSummaryText.textContent = `已选 ${state.selectedEntryIds.size}/${state.entries.length} 条目（标准 ${selN} · 不限时 ${selU}）`;
    }

    document.querySelectorAll(".preset-group [data-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.preset === state.activePreset);
    });

    if (!state.pickerOpen) return;

    // Vendor quick chips (count entries per vendor)
    const vendorEntries = new Map();
    for (const e of state.entries) {
      if (!vendorEntries.has(e.vendor)) vendorEntries.set(e.vendor, []);
      vendorEntries.get(e.vendor).push(e);
    }
    const sortedVendors = Array.from(vendorEntries.entries())
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

    els.vendorChips.innerHTML = sortedVendors.map(([vendor, list]) => {
      const selCount = list.filter((e) => state.selectedEntryIds.has(e.entryId)).length;
      const cls = selCount === list.length ? "state-all" : selCount > 0 ? "state-partial" : "";
      return `
        <button class="vendor-chip ${cls}" data-vendor="${escapeHtml(vendor)}" title="一键切换 ${escapeHtml(vendor)} 全部标准与不限时条目">
          <span>${escapeHtml(vendor)}</span>
          <span class="vc-cnt">${selCount}/${list.length}</span>
        </button>
      `;
    }).join("");

    const q = state.pickerSearch.trim().toLowerCase();
    const filteredModels = state.models.filter((m) => !q || m.searchBlob.includes(q));

    if (!filteredModels.length) {
      els.pickerGrid.innerHTML = `<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--st-ink-2);">没有匹配的模型</div>`;
      return;
    }

    let groups = [];
    if (state.pickerGroupBy === "vendor") {
      const byVendor = new Map();
      for (const m of filteredModels) {
        if (!byVendor.has(m.vendor)) byVendor.set(m.vendor, []);
        byVendor.get(m.vendor).push(m);
      }
      groups = Array.from(byVendor.entries())
        .sort((a, b) => {
          const maxA = Math.max(...a[1].map((x) => x.bestTotal ?? -1));
          const maxB = Math.max(...b[1].map((x) => x.bestTotal ?? -1));
          return maxB - maxA;
        })
        .map(([vendor, items]) => ({
          title: vendor,
          count: `${items.length} 模型`,
          items: items.sort((a, b) => (b.bestTotal ?? -1) - (a.bestTotal ?? -1)),
        }));
    } else if (state.pickerGroupBy === "best") {
      groups = [{
        title: "按最高得分排序",
        count: `${filteredModels.length} 模型`,
        items: [...filteredModels].sort((a, b) => (b.bestTotal ?? -1) - (a.bestTotal ?? -1)),
      }];
    } else {
      const paired = filteredModels.filter((m) => m.normalEntryId && m.unlimitedEntryId)
        .sort((a, b) => (b.unlimitedTotal ?? -1) - (a.unlimitedTotal ?? -1));
      const single = filteredModels.filter((m) => !(m.normalEntryId && m.unlimitedEntryId))
        .sort((a, b) => (b.bestTotal ?? -1) - (a.bestTotal ?? -1));
      if (paired.length) groups.push({ title: "同时含标准与不限时", count: `${paired.length} 模型`, items: paired });
      if (single.length) groups.push({ title: "仅单赛道成绩", count: `${single.length} 模型`, items: single });
    }

    const prevScroll = els.pickerGrid.scrollTop;
    els.pickerGrid.innerHTML = groups.map((g) => `
      <div class="picker-group">
        <div class="picker-group-title">
          <span>${escapeHtml(g.title)}</span>
          <span class="pg-count">${escapeHtml(g.count)}</span>
        </div>
        <div class="picker-group-items">
          ${g.items.map((m) => {
            const nSel = m.normalEntryId && state.selectedEntryIds.has(m.normalEntryId);
            const uSel = m.unlimitedEntryId && state.selectedEntryIds.has(m.unlimitedEntryId);
            const hasAny = Boolean(nSel || uSel);
            const regionCls = m.region === "cn" ? "region-cn" : "region-us";

            const nBtn = m.normalEntryId
              ? `<button type="button" class="entry-toggle is-normal ${nSel ? "active" : ""}" data-toggle-entry="${escapeHtml(m.normalEntryId)}" title="切换「${escapeHtml(m.name)} · 标准」是否入榜">
                   <span>${nSel ? "✓" : "+"} 标准</span>
                   <span class="et-score">${fmt(m.normalTotal)}</span>
                 </button>`
              : `<button type="button" class="entry-toggle" disabled>无标准</button>`;

            const uBtn = m.unlimitedEntryId
              ? `<button type="button" class="entry-toggle is-unlimited ${uSel ? "active" : ""}" data-toggle-entry="${escapeHtml(m.unlimitedEntryId)}" title="切换「${escapeHtml(m.name)} · 不限时」是否入榜">
                   <span>${uSel ? "✓" : "+"} 不限时</span>
                   <span class="et-score">${fmt(m.unlimitedTotal)}</span>
                 </button>`
              : `<button type="button" class="entry-toggle" disabled>无不限时</button>`;

            return `
              <div class="picker-model-card ${hasAny ? "has-any" : ""}">
                <div class="picker-model-head" data-toggle-model="${escapeHtml(m.id)}" title="点击快速全选/取消此模型的全部条目">
                  <div class="picker-model-name">
                    <span class="truncate">${escapeHtml(m.name)}</span>
                  </div>
                  <span class="region-tag ${regionCls}">${escapeHtml(m.region)}</span>
                </div>
                <div class="picker-entry-btns">
                  ${nBtn}
                  ${uBtn}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `).join("");
    els.pickerGrid.scrollTop = prevScroll;
  }

  // ==================== Rendering: Split-Entry Leaderboard Table ====================
  function sortIndicator(key) {
    if (state.sortKey !== key) return "";
    return `<span class="th-sort-arrow">${state.sortDir === "desc" ? "▼" : "▲"}</span>`;
  }

  function renderLeaderboard(visibleEntries) {
    const isHeatmap = state.viewMode === "heatmap";
    els.workbench.classList.toggle("mode-split", !isHeatmap);
    els.workbench.classList.toggle("mode-heatmap", isHeatmap);

    if (!state.sortKey.startsWith("cat:")) {
      els.sortSelect.value = state.sortKey;
    }
    els.sortDirLabel.textContent = state.sortDir === "desc" ? "▼ 降序" : "▲ 升序";

    const sortLabels = {
      total: "综合总分",
      standard: "标准评判均分",
      design: "主动设计均分",
      delta: "不限时增益 Δ",
      time_ratio: "不限时耗时倍率",
      cost: "订阅折算开销",
    };
    let activeSortText = sortLabels[state.sortKey];
    if (!activeSortText && state.sortKey.startsWith("cat:")) {
      const cat = state.categories.find((c) => c.key === state.sortKey.slice(4));
      activeSortText = cat ? `类别·${cat.name}` : state.sortKey;
    }
    const visN = visibleEntries.filter((e) => e.variant === "normal").length;
    const visU = visibleEntries.filter((e) => e.variant === "unlimited").length;
    els.leaderboardSubtitle.textContent =
      `展示 ${visibleEntries.length} 条目（标准 ${visN} · 不限时 ${visU}）· 按「${activeSortText}」${state.sortDir === "desc" ? "降序" : "升序"}`;

    let theadHtml = `
      <tr>
        <th class="center" style="width:42px" title="点击 ✦ 将此条目叠加或移出星盘雷达">星盘</th>
        <th class="center" style="width:46px">名次</th>
        <th class="col-sticky">模型 &amp; 赛道</th>
    `;

    if (!isHeatmap) {
      theadHtml += `
        <th class="dual-bar-cell">
          <div class="bar-scale-head">
            <span>0</span><span>20</span><span>40</span><span class="bar-scale-60">60</span><span>80</span><span>100</span>
          </div>
        </th>
      `;
    }

    theadHtml += `
        <th class="sortable num ${state.sortKey === "total" ? "is-sorted" : ""}" data-sort="total">总分${sortIndicator("total")}</th>
    `;

    if (!isHeatmap) {
      theadHtml += `
        <th class="sortable ${state.sortKey === "standard" ? "is-sorted" : ""}" data-sort="standard" title="点击按标准评判均分排序">客观 / 设计${sortIndicator("standard")}</th>
        <th class="sortable num ${state.sortKey === "delta" ? "is-sorted" : ""}" data-sort="delta" title="不限时条目显示相对正常增益与倍率；标准条目显示参考开销与 Token">增益 / 开销${sortIndicator("delta")}</th>
      `;
    } else {
      for (const cat of state.categories) {
        const sKey = `cat:${cat.key}`;
        theadHtml += `
          <th class="sortable cat-th ${state.sortKey === sKey ? "is-sorted" : ""}" data-sort="${escapeHtml(sKey)}" title="${escapeHtml(cat.name)} (${escapeHtml(cat.en)}) · ${cat.kind === "standard" ? "标准评判" : "主动设计"}">
            <span class="cat-th-bar ${cat.kind === "standard" ? "standard" : "design"}"></span>
            ${escapeHtml(cat.short)}${sortIndicator(sKey)}
          </th>
        `;
      }
    }
    theadHtml += `</tr>`;
    els.leaderboardThead.innerHTML = theadHtml;

    const totalCols = isHeatmap ? 4 + state.categories.length : 7;
    if (!visibleEntries.length) {
      els.leaderboardTbody.innerHTML = `
        <tr>
          <td colspan="${totalCols}" style="text-align:center;padding:44px 16px;color:var(--st-ink-2);">
            当前没有符合条件的展示条目。请点击上方「自选榜内条目」勾选标准或不限时条目，或切换预设。
          </td>
        </tr>
      `;
      els.tableFooterNote.textContent = `0 / ${state.entries.length}`;
      return;
    }

    let maxTotalVisible = -Infinity;
    visibleEntries.forEach((e) => {
      if (isNum(e.total) && e.total > maxTotalVisible) maxTotalVisible = e.total;
    });

    const ranks = computeCompetitionRanks(visibleEntries);
    const rowsHtml = [];

    visibleEntries.forEach((e, idx) => {
      const rank = ranks[idx];
      const rankCls = rank === 1 ? "top1" : rank <= 3 ? "top3" : "";
      const pinnedColor = getPinnedColor(e.entryId);
      const isPinned = Boolean(pinnedColor);
      const isExpanded = state.expandedEntryIds.has(e.entryId);
      const regionCls = e.region === "cn" ? "region-cn" : "region-us";
      const isUnlim = e.variant === "unlimited";
      const isTopScore = isNum(e.total) && Math.abs(e.total - maxTotalVisible) < 1e-6;

      // Horizontal Score Bar
      let barCellHtml = "";
      if (!isHeatmap) {
        const scoreVal = isNum(e.total) ? Math.max(0, Math.min(100, e.total)) : 0;
        let innerBars = "";
        let tipPos = scoreVal;

        if (isUnlim && isNum(e.baselineTotal)) {
          const base = Math.max(0, Math.min(100, e.baselineTotal));
          if (scoreVal >= base) {
            innerBars = `
              <div class="dual-bar-base" style="width:${base}%"></div>
              <div class="dual-bar-gain" style="left:${base}%;width:${Math.max(0, scoreVal - base)}%"></div>
            `;
            tipPos = scoreVal;
          } else {
            innerBars = `
              <div class="dual-bar-base" style="width:${scoreVal}%"></div>
              <div class="dual-bar-drop" style="left:${scoreVal}%;width:${Math.max(0, base - scoreVal)}%"></div>
            `;
            tipPos = base;
          }
        } else {
          innerBars = `<div class="dual-bar-base" style="width:${scoreVal}%"></div>`;
        }

        const starTip = rank === 1 && tipPos < 95
          ? `<span class="bar-star-tip" style="left:${tipPos}%">✦</span>`
          : "";

        const barTitle = isUnlim && isNum(e.baselineTotal)
          ? `不限时 ${fmt(e.total)}（标准基线 ${fmt(e.baselineTotal)}，${fmtDelta(e.deltaVsNormal)}）`
          : `标准得分 ${fmt(e.total)}`;

        barCellHtml = `
          <td class="dual-bar-cell">
            <div class="dual-bar-wrap" title="${escapeHtml(barTitle)}">
              <div class="dual-bar-ref60"></div>
              ${innerBars}
              ${starTip}
            </div>
          </td>
        `;
      }

      const sourceRankLabel = e.sourceRank
        ? `<span class="score-sub-rank">${isUnlim ? "不限时" : "标准"} #${e.sourceRank}</span>`
        : "";

      const scoreHtml = `
        <span class="score-val ${isTopScore ? "st-hi" : ""}">${fmt(e.total)}</span>
        ${sourceRankLabel}
      `;

      let tailCols = "";
      if (!isHeatmap) {
        let extraHtml = `<span class="score-val na">—</span>`;
        if (isUnlim) {
          const dCls = isNum(e.deltaVsNormal)
            ? (e.deltaVsNormal > 0.05 ? "pos" : e.deltaVsNormal < -0.05 ? "neg" : "zero")
            : "zero";
          let tip = `相对标准得分 ${fmtDelta(e.deltaVsNormal)}`;
          if (e.time) {
            tip += `\n总用时：${(e.time.original / 60).toFixed(1)}h → ${(e.time.total / 60).toFixed(1)}h (${e.time.ratio}×)`;
          }
          if (e.effortMismatch) {
            tip += `\n注：不限时配置为 ${e.effort}（同配置限时基线 ${fmt(e.unlimitedBaseline)}，原榜增量 ${fmtDelta(e.officialGain)}）`;
          }
          extraHtml = `
            <span class="st-delta ${dCls}" title="${escapeHtml(tip)}">${fmtDelta(e.deltaVsNormal)}</span>
            ${isNum(e.timeRatio) ? `<span class="time-ratio-sub">${e.timeRatio.toFixed(2)}× · ${(e.time.total / 60).toFixed(1)}h</span>` : ""}
          `;
        } else if (e.cost) {
          const costDisplay = isNum(e.costCny)
            ? `¥${e.costCny.toFixed(1)}`
            : isNum(e.apiCny)
              ? `API ¥${e.apiCny.toFixed(0)}`
              : "—";
          const tokStr = isNum(e.cost.tokens) ? `${(e.cost.tokens / 1e8).toFixed(1)}亿 tok` : "";
          extraHtml = `
            <span class="extra-main" title="标准测试订阅折算 / API 参考开销">${costDisplay}</span>
            ${tokStr ? `<span class="time-ratio-sub">${tokStr}</span>` : ""}
          `;
        }

        tailCols = `
          <td class="kinds-cell">
            <div class="kinds-line"><span class="k-lbl">标准</span><span>${fmt(e.standardScore)}</span></div>
            <div class="kinds-line"><span class="k-lbl">设计</span><span>${fmt(e.designScore)}</span></div>
          </td>
          <td class="num extra-cell">${extraHtml}</td>
        `;
      } else {
        tailCols = state.categories.map((cat) => {
          const val = e.categories?.[cat.key];
          const h = heatCellStyle(val, cat.kind);
          return `<td class="hm-cell ${h.cls}" style="${h.style}">${fmt(val)}</td>`;
        }).join("");
      }

      const starBtnStyle = isPinned
        ? `background:${pinnedColor};color:${state.theme === "dark" ? "#121019" : "#ffffff"};`
        : "";

      const variantBadge = isUnlim
        ? `<span class="variant-badge v-unlimited">不限时</span>`
        : `<span class="variant-badge v-normal">标准</span>`;

      rowsHtml.push(`
        <tr class="model-row ${isPinned ? "is-pinned" : ""} ${isExpanded ? "is-expanded" : ""}" data-row-id="${escapeHtml(e.entryId)}">
          <td class="center">
            <button
              class="radar-pin-btn ${isPinned ? "active" : ""}"
              data-pin-id="${escapeHtml(e.entryId)}"
              style="${starBtnStyle}"
              title="${isPinned ? "从星盘雷达移除" : "添加到星盘雷达叠加对比"}"
              aria-label="${isPinned ? "从星盘雷达移除" : "添加到星盘雷达"} ${escapeHtml(e.name)} ${variantText(e.variant)}"
            >✦</button>
          </td>
          <td class="center">
            <span class="rank-num ${rankCls}">${fmtRank(rank)}</span>
          </td>
          <td class="model-cell col-sticky">
            <div class="model-name-row">
              <span class="model-name">${escapeHtml(e.name)}</span>
              ${variantBadge}
              ${e.effort ? `<span class="effort-paren">(${escapeHtml(e.effort)})</span>` : ""}
              <span class="region-tag ${regionCls}">${escapeHtml(e.region)}</span>
            </div>
            <div class="model-meta">${escapeHtml(e.vendor)}${e.agent ? ` · ${escapeHtml(e.agent)}` : ""}</div>
          </td>
          ${barCellHtml}
          <td class="num">${scoreHtml}</td>
          ${tailCols}
        </tr>
      `);

      if (isExpanded) {
        rowsHtml.push(renderDetailDrawerRow(e, totalCols));
      }
    });

    els.leaderboardTbody.innerHTML = rowsHtml.join("");
    els.tableFooterNote.textContent =
      `展示 ${visibleEntries.length} / ${state.entries.length} 条目 · 星盘已叠加 ${state.pinnedEntryIds.length}`;
  }

  function renderDetailDrawerRow(e, colSpan) {
    const isUnlim = e.variant === "unlimited";
    const pills = [
      `<span class="detail-pill">赛道 <strong>${variantText(e.variant)}</strong></span>`,
    ];
    if (e.effort) pills.push(`<span class="detail-pill">思考配置 <strong>${escapeHtml(e.effort)}</strong></span>`);
    if (e.cost) {
      if (isNum(e.cost.cny)) pills.push(`<span class="detail-pill">订阅折算 <strong>¥${e.cost.cny.toFixed(1)}</strong></span>`);
      if (isNum(e.cost.api_cny)) pills.push(`<span class="detail-pill">API 标价 <strong>¥${e.cost.api_cny.toFixed(1)}</strong></span>`);
      if (isNum(e.cost.tokens)) pills.push(`<span class="detail-pill">TOKEN <strong>${(e.cost.tokens / 1e8).toFixed(2)} 亿</strong></span>`);
      if (isNum(e.cost.tps)) pills.push(`<span class="detail-pill">TPS <strong>${Math.round(e.cost.tps)}</strong></span>`);
    }
    if (e.time) {
      pills.push(`<span class="detail-pill">总用时 <strong>${(e.time.original / 60).toFixed(1)}h → ${(e.time.total / 60).toFixed(1)}h (${e.time.ratio}×)</strong></span>`);
    }
    if (e.tested) pills.push(`<span class="detail-pill">测试日期 <strong>${escapeHtml(e.tested)}</strong></span>`);

    const effortWarnHtml = isUnlim && e.effortMismatch
      ? `<div class="detail-note-warn">注：本条目为不限时测试（配置 <strong>${escapeHtml(e.effort)}</strong>，得分 ${fmt(e.total)}），其同配置限时基线为 ${fmt(e.unlimitedBaseline)}（同配置增量 ${fmtDelta(e.officialGain)}）；标准榜该模型测试配置为 <strong>${escapeHtml(e.normalEffortRef)}</strong>（得分 ${fmt(e.baselineTotal)}，差值 ${fmtDelta(e.deltaVsNormal)}）。</div>`
      : "";

    const catCardsHtml = state.categories.map((cat) => {
      const val = e.categories?.[cat.key];
      const baseVal = isUnlim ? e.baselineCategories?.[cat.key] : null;
      const diff = (isUnlim && isNum(val) && isNum(baseVal)) ? round1(val - baseVal) : null;
      const diffHtml = isNum(diff)
        ? ` <span style="color:${diff > 0 ? "var(--delta-pos)" : diff < 0 ? "var(--st-danger)" : "var(--st-ink-2)"}">(${fmtDelta(diff)})</span>`
        : "";

      const subRows = cat.tasks.map((t) => {
        const tv = e.tasks?.[t.key];
        const tb = isUnlim ? e.baselineTasks?.[t.key] : null;
        const tt = isUnlim ? e.taskTime?.[t.key] : null;
        const timeStr = tt ? ` · ${Math.round(tt.total)}m` : "";
        const valStr = isUnlim && isNum(tb)
          ? `<span style="color:var(--bar-base)">${fmt(tb)}</span> → <span style="color:var(--delta-pos);font-weight:700">${fmt(tv)}</span>`
          : `<span style="color:var(--bar-base);font-weight:700">${fmt(tv)}</span>`;
        return `
          <div class="detail-subtask-row">
            <span class="truncate" title="${escapeHtml(t.name)}">${escapeHtml(t.short)}</span>
            <span class="detail-subtask-val">${valStr}<span style="opacity:0.65">${timeStr}</span></span>
          </div>
        `;
      }).join("");

      return `
        <div class="detail-cat-card kind-${cat.kind === "standard" ? "standard" : "design"}">
          <div class="detail-cat-head">
            <span class="detail-cat-name">${escapeHtml(cat.name)}</span>
            <span class="detail-cat-scores">
              ${isUnlim && isNum(baseVal) ? `<span style="color:var(--bar-base)">${fmt(baseVal)}</span> → <span style="color:var(--delta-pos)">${fmt(val)}</span>${diffHtml}` : `<span style="color:var(--bar-base)">${fmt(val)}</span>`}
            </span>
          </div>
          <div class="detail-subtasks">${subRows}</div>
        </div>
      `;
    }).join("");

    const anomalies = [];
    if (e.taskInfo && typeof e.taskInfo === "object") {
      for (const [taskKey, info] of Object.entries(e.taskInfo)) {
        if (info && Array.isArray(info.anomaly)) {
          const taskObj = state.tasks.find((t) => t.key === taskKey);
          const taskLabel = taskObj ? taskObj.name : taskKey;
          for (const item of info.anomaly) {
            if (item && item.text) anomalies.push(`<strong>${escapeHtml(taskLabel)}</strong>：${escapeHtml(item.text)}`);
          }
        }
      }
    }
    const anomalyHtml = anomalies.length
      ? `<details class="detail-anomaly-list"><summary>异常记录（${anomalies.length} 条）</summary><ul>${anomalies.map((a) => `<li>${a}</li>`).join("")}</ul></details>`
      : "";

    const pairBtnHtml = e.siblingEntryId
      ? `<button class="st-btn go sm" data-compare-pair="${escapeHtml(e.modelId)}">星盘对比此模型：标准 + 不限时</button>`
      : "";

    return `
      <tr class="detail-row">
        <td colspan="${colSpan}">
          <div class="detail-drawer">
            <div class="detail-top">
              <div class="detail-meta-pills">${pills.join("")}</div>
              <div>${pairBtnHtml}</div>
            </div>
            ${effortWarnHtml}
            <div class="detail-grid">${catCardsHtml}</div>
            ${anomalyHtml}
          </div>
        </td>
      </tr>
    `;
  }

  // ==================== Rendering: Cross-Mode StarDial Radar Studio ====================
  function getActiveRadarAxes() {
    if (state.radarAxisMode === "tasks") {
      return state.tasks.map((t) => ({
        key: t.key,
        label: t.name,
        shortLabel: t.short,
        kind: t.kind,
        weight: t.weight,
        brief: t.brief,
      }));
    }
    return state.categories.map((c) => ({
      key: c.key,
      label: c.name,
      shortLabel: c.short,
      kind: c.kind,
      weight: c.weight,
      brief: c.brief,
    }));
  }

  function buildRadarSeries(axes) {
    const isTaskMode = state.radarAxisMode === "tasks";
    const pal = activePalette();
    return state.pinnedEntryIds
      .map((entryId, idx) => {
        const e = state.entryMap.get(entryId);
        if (!e) return null;
        const color = pal[idx % pal.length];
        const source = isTaskMode ? e.tasks : e.categories;
        return {
          id: e.entryId,
          entry: e,
          name: e.name,
          short: e.short,
          variant: e.variant,
          color,
          dashed: state.radarDashNormal && e.variant === "normal",
          values: axes.map((a) => (isNum(source?.[a.key]) ? source[a.key] : null)),
        };
      })
      .filter(Boolean);
  }

  function renderRadarStudio(visibleEntries) {
    const axes = getActiveRadarAxes();
    const series = buildRadarSeries(axes);

    document.querySelectorAll("[data-raxis]").forEach((b) => {
      b.classList.toggle("active", b.dataset.raxis === state.radarAxisMode);
    });
    els.radarDashNormal.checked = state.radarDashNormal;
    els.radarAutoScale.checked = state.radarAutoScale;
    els.radarFill.checked = state.radarFill;
    els.radarDashLegend.hidden = !state.radarDashNormal;

    const stdCount = axes.filter((a) => a.kind === "standard").length;
    const desCount = axes.filter((a) => a.kind !== "standard").length;
    const unit = state.radarAxisMode === "tasks" ? "题" : "项";
    els.legendStandardText.textContent = `标准评判 50% (${stdCount} ${unit})`;
    els.legendDesignText.textContent = `主动设计 50% (${desCount} ${unit})`;

    const nPin = series.filter((s) => s.variant === "normal").length;
    const uPin = series.filter((s) => s.variant === "unlimited").length;
    els.radarSubtitle.textContent = `已叠加 ${series.length} 条目（标准 ${nPin} · 不限时 ${uPin}）· ${axes.length} ${unit}`;

    if (!series.length) {
      els.radarChips.innerHTML = `<span style="font-size:12px;color:var(--st-ink-2);">暂未叠加条目，点击左侧 ✦ 或下方下拉框自由混叠标准与不限时条目</span>`;
    } else {
      els.radarChips.innerHTML = series.map((s) => {
        const e = s.entry;
        const vCls = e.variant === "unlimited" ? "v-unlimited" : "v-normal";
        return `
          <span class="radar-chip" data-chip-id="${escapeHtml(e.entryId)}">
            <span class="radar-chip-star" style="color:${s.color}">${s.dashed ? "◇" : "✦"}</span>
            <span>${escapeHtml(e.name)}</span>
            <span class="radar-chip-variant ${vCls}">${variantText(e.variant)}</span>
            <span class="radar-chip-score">${fmt(e.total)}</span>
            <button class="radar-chip-remove" data-unpin-id="${escapeHtml(e.entryId)}" title="移除" aria-label="移除 ${escapeHtml(e.name)}">×</button>
          </span>
        `;
      }).join("");
    }

    // Populate "+ Add Entry" select
    const pinnedSet = new Set(state.pinnedEntryIds);
    const visUnpinned = visibleEntries.filter((e) => !pinnedSet.has(e.entryId));
    const otherUnpinned = state.entries
      .filter((e) => !pinnedSet.has(e.entryId) && !state.selectedEntryIds.has(e.entryId))
      .sort((a, b) => (b.total ?? -1) - (a.total ?? -1));

    let optsHtml = `<option value="">+ 添加标准或不限时条目叠加到星盘（已叠加 ${series.length}）...</option>`;
    if (visUnpinned.length) {
      optsHtml += `<optgroup label="当前榜内条目">`;
      optsHtml += visUnpinned.map((e) =>
        `<option value="${escapeHtml(e.entryId)}">${escapeHtml(e.name)} [${variantText(e.variant)}] · ${fmt(e.total)}</option>`
      ).join("");
      optsHtml += `</optgroup>`;
    }
    if (otherUnpinned.length) {
      optsHtml += `<optgroup label="其他未入榜条目">`;
      optsHtml += otherUnpinned.map((e) =>
        `<option value="${escapeHtml(e.entryId)}">${escapeHtml(e.name)} [${variantText(e.variant)}] · ${fmt(e.total)}</option>`
      ).join("");
      optsHtml += `</optgroup>`;
    }
    els.radarAddSelect.innerHTML = optsHtml;

    radarChart.render({
      axes,
      series,
      autoScale: state.radarAutoScale,
      showFill: state.radarFill,
    });

    renderRadarMatrix(axes, series);
  }

  function renderRadarMatrix(axes, series) {
    if (!series.length) {
      els.radarMatrix.innerHTML = `<tbody><tr><td style="text-align:center;padding:16px;color:var(--st-ink-2);">添加条目后将在此展示各维度精确得分对比</td></tr></tbody>`;
      return;
    }

    const headCols = series.map((s) => {
      const tag = s.variant === "unlimited" ? "不限" : "标准";
      return `
        <th title="${escapeHtml(s.name)} (${variantText(s.variant)})">
          <span class="matrix-head-star" style="color:${s.color}">${s.dashed ? "◇" : "✦"}</span>${escapeHtml(s.short)}<span style="opacity:0.7;font-size:10px;margin-left:2px;">[${tag}]</span>
        </th>
      `;
    }).join("");

    const makeRow = (label, nums, isSummary = false) => {
      let maxVal = -Infinity;
      nums.forEach((v) => {
        if (isNum(v) && v > maxVal) maxVal = v;
      });
      const tds = nums.map((v) => {
        const isBest = isNum(v) && maxVal > -Infinity && Math.abs(v - maxVal) < 1e-6 && nums.length > 1;
        return `<td class="${isBest ? "is-best" : ""}">${fmt(v)}</td>`;
      }).join("");
      return `<tr class="${isSummary ? "summary-row" : ""}"><td>${escapeHtml(label)}</td>${tds}</tr>`;
    };

    const bodyRows = [
      makeRow("总分", series.map((s) => s.entry.total), true),
      makeRow("标准评判均分", series.map((s) => s.entry.standardScore), true),
      makeRow("主动设计均分", series.map((s) => s.entry.designScore), true),
      ...axes.map((axis, idx) =>
        makeRow(axis.shortLabel || axis.label, series.map((s) => s.values[idx]), false)
      ),
    ];

    els.radarMatrix.innerHTML = `
      <thead><tr><th>维度</th>${headCols}</tr></thead>
      <tbody>${bodyRows.join("")}</tbody>
    `;
  }

  function renderAll() {
    const visibleEntries = getVisibleEntries();
    renderKpis(visibleEntries);
    renderModelPicker();
    renderLeaderboard(visibleEntries);
    renderRadarStudio(visibleEntries);
  }

  // ==================== Actions ====================
  function togglePinEntry(entryId) {
    const idx = state.pinnedEntryIds.indexOf(entryId);
    if (idx >= 0) state.pinnedEntryIds.splice(idx, 1);
    else state.pinnedEntryIds.push(entryId);
    renderAll();
  }

  function applyPreset(preset) {
    state.activePreset = preset;
    const next = new Set();

    if (preset === "all") {
      state.entries.forEach((e) => next.add(e.entryId));
    } else if (preset === "normal_only") {
      state.entries.filter((e) => e.variant === "normal").forEach((e) => next.add(e.entryId));
    } else if (preset === "unlimited_only") {
      state.entries.filter((e) => e.variant === "unlimited").forEach((e) => next.add(e.entryId));
    } else if (preset === "best_per_model") {
      for (const m of state.models) {
        if (m.unlimitedEntryId && (!m.normalEntryId || (m.unlimitedTotal ?? -1) >= (m.normalTotal ?? -1))) {
          next.add(m.unlimitedEntryId);
        } else if (m.normalEntryId) {
          next.add(m.normalEntryId);
        }
      }
    } else if (preset === "paired_both") {
      for (const m of state.models) {
        if (m.normalEntryId && m.unlimitedEntryId) {
          next.add(m.normalEntryId);
          next.add(m.unlimitedEntryId);
        }
      }
    } else if (preset === "cn") {
      state.entries.filter((e) => e.region === "cn").forEach((e) => next.add(e.entryId));
    } else if (preset === "overseas") {
      state.entries.filter((e) => e.region !== "cn").forEach((e) => next.add(e.entryId));
    }

    state.selectedEntryIds = next;
    renderAll();
  }

  function exportCsv() {
    const visible = getVisibleEntries();
    if (!visible.length) {
      showToast("当前榜内无条目可导出", "error");
      return;
    }
    const ranks = computeCompetitionRanks(visible);
    const headers = [
      "榜内名次", "模型名称", "赛道", "厂商", "地区", "Agent", "思考配置",
      "总分", "标准评判均分", "主动设计均分", "原榜名次",
      "不限时增益(相对标准)", "不限时耗时倍率", "订阅折算开销(CNY)",
      ...state.categories.map((c) => c.name),
    ];

    const csvEsc = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lines = [headers.map(csvEsc).join(",")];
    visible.forEach((e, idx) => {
      lines.push([
        ranks[idx] ?? "",
        e.name, variantText(e.variant), e.vendor, e.region.toUpperCase(), e.agent, e.effort,
        isNum(e.total) ? e.total : "",
        isNum(e.standardScore) ? e.standardScore : "",
        isNum(e.designScore) ? e.designScore : "",
        e.sourceRank ?? "",
        isNum(e.deltaVsNormal) ? e.deltaVsNormal : "",
        isNum(e.timeRatio) ? e.timeRatio : "",
        isNum(e.costCny) ? e.costCny : "",
        ...state.categories.map((c) => (isNum(e.categories?.[c.key]) ? e.categories[c.key] : "")),
      ].map(csvEsc).join(","));
    });

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateTag = state.loadedFiles.normal?.updated || state.loadedFiles.unlimited?.updated || "export";
    a.href = url;
    a.download = `ai-decathlon-split-leaderboard-${dateTag}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出 ${visible.length} 条目的 CSV 排行榜`);
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    els.btnThemeToggle.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    const openFileDialog = () => {
      els.fileInputJson.value = "";
      els.fileInputJson.click();
    };
    const openDirDialog = async () => {
      if (typeof window.showDirectoryPicker === "function") {
        try {
          const dirHandle = await window.showDirectoryPicker({ mode: "read" });
          const files = [];
          for await (const entry of dirHandle.values()) {
            if (entry.kind === "file" && entry.name.toLowerCase().endsWith(".json")) {
              files.push(await entry.getFile());
            }
          }
          await handleFileList(files);
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      els.fileInputDir.value = "";
      els.fileInputDir.click();
    };

    els.btnImportFiles.addEventListener("click", openFileDialog);
    els.emptyBtnFiles.addEventListener("click", openFileDialog);
    els.btnImportDir.addEventListener("click", openDirDialog);
    els.emptyBtnDir.addEventListener("click", openDirDialog);

    els.fileInputJson.addEventListener("change", (e) => handleFileList(e.target.files));
    els.fileInputDir.addEventListener("change", (e) => handleFileList(e.target.files));

    els.btnRescan.addEventListener("click", async () => {
      showToast("正在重新扫描目录...");
      const ok = await tryAutoDiscoverFromServer();
      if (!ok) showToast("重新扫描失败，请确认本地服务正在运行", "error");
    });

    els.selectNormalFile.addEventListener("change", async (e) => {
      const id = e.target.value;
      if (state.discovered.normal.length) {
        try {
          await loadServerFile("normal", id);
          applyMergedData(true);
          showToast(`已切换标准得分源 · ${state.loadedFiles.normal.name}`);
        } catch (err) {
          showToast(`加载失败：${err.message}`, "error");
        }
      } else {
        const hit = state.localCatalog.normal.find((x) => x.id === id);
        if (hit) {
          state.loadedFiles.normal = hit;
          applyMergedData(true);
        }
      }
    });

    els.selectUnlimitedFile.addEventListener("change", async (e) => {
      const id = e.target.value;
      if (state.discovered.unlimited.length) {
        try {
          await loadServerFile("unlimited", id);
          applyMergedData(true);
          showToast(`已切换不限时得分源 · ${state.loadedFiles.unlimited.name}`);
        } catch (err) {
          showToast(`加载失败：${err.message}`, "error");
        }
      } else {
        const hit = state.localCatalog.unlimited.find((x) => x.id === id);
        if (hit) {
          state.loadedFiles.unlimited = hit;
          applyMergedData(true);
        }
      }
    });

    els.btnExportCsv.addEventListener("click", exportCsv);

    // Drag & Drop
    let dragCounter = 0;
    window.addEventListener("dragenter", (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) {
        dragCounter++;
        els.dropOverlay.hidden = false;
      }
    });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("dragleave", () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) els.dropOverlay.hidden = true;
    });
    window.addEventListener("drop", async (e) => {
      e.preventDefault();
      dragCounter = 0;
      els.dropOverlay.hidden = true;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await handleFileList(e.dataTransfer.files);
      }
    });

    // Picker open/close
    const setPickerOpen = (open) => {
      state.pickerOpen = open;
      els.btnTogglePicker.setAttribute("aria-expanded", String(open));
      els.modelPickerBody.hidden = !open;
      if (open) renderModelPicker();
    };
    els.btnTogglePicker.addEventListener("click", () => setPickerOpen(!state.pickerOpen));
    els.pickerDone.addEventListener("click", () => setPickerOpen(false));

    // Presets
    document.querySelectorAll(".preset-group [data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });

    // View tabs
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        document.querySelectorAll("[data-view]").forEach((b) => {
          const active = b.dataset.view === state.viewMode;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        renderAll();
      });
    });

    // Picker search & group
    els.pickerSearch.addEventListener("input", (e) => {
      state.pickerSearch = e.target.value;
      renderModelPicker();
    });

    document.querySelectorAll("[data-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pickerGroupBy = btn.dataset.group;
        document.querySelectorAll("[data-group]").forEach((b) => {
          b.classList.toggle("active", b.dataset.group === state.pickerGroupBy);
        });
        renderModelPicker();
      });
    });

    // Picker bulk actions (scoped to currently searched models)
    const getPickerScopeModels = () => {
      const q = state.pickerSearch.trim().toLowerCase();
      return q ? state.models.filter((m) => m.searchBlob.includes(q)) : state.models;
    };

    els.pickerAllNormal.addEventListener("click", () => {
      getPickerScopeModels().forEach((m) => {
        if (m.normalEntryId) state.selectedEntryIds.add(m.normalEntryId);
      });
      state.activePreset = "custom";
      renderAll();
    });

    els.pickerAllUnlimited.addEventListener("click", () => {
      getPickerScopeModels().forEach((m) => {
        if (m.unlimitedEntryId) state.selectedEntryIds.add(m.unlimitedEntryId);
      });
      state.activePreset = "custom";
      renderAll();
    });

    els.pickerSelectAll.addEventListener("click", () => {
      getPickerScopeModels().forEach((m) => {
        if (m.normalEntryId) state.selectedEntryIds.add(m.normalEntryId);
        if (m.unlimitedEntryId) state.selectedEntryIds.add(m.unlimitedEntryId);
      });
      state.activePreset = state.selectedEntryIds.size === state.entries.length ? "all" : "custom";
      renderAll();
    });

    els.pickerInvert.addEventListener("click", () => {
      getPickerScopeModels().forEach((m) => {
        [m.normalEntryId, m.unlimitedEntryId].filter(Boolean).forEach((eid) => {
          if (state.selectedEntryIds.has(eid)) state.selectedEntryIds.delete(eid);
          else state.selectedEntryIds.add(eid);
        });
      });
      state.activePreset = "custom";
      renderAll();
    });

    els.pickerClear.addEventListener("click", () => {
      getPickerScopeModels().forEach((m) => {
        if (m.normalEntryId) state.selectedEntryIds.delete(m.normalEntryId);
        if (m.unlimitedEntryId) state.selectedEntryIds.delete(m.unlimitedEntryId);
      });
      state.activePreset = "custom";
      renderAll();
    });

    // Vendor chips toggle all entries for that vendor
    els.vendorChips.addEventListener("click", (e) => {
      const btn = e.target.closest(".vendor-chip");
      if (!btn) return;
      const vendor = btn.dataset.vendor;
      const list = state.entries.filter((en) => en.vendor === vendor);
      const allSelected = list.every((en) => state.selectedEntryIds.has(en.entryId));
      list.forEach((en) => {
        if (allSelected) state.selectedEntryIds.delete(en.entryId);
        else state.selectedEntryIds.add(en.entryId);
      });
      state.activePreset = "custom";
      renderAll();
    });

    // Picker individual Standard / Unlimited entry toggles & model-head toggle
    els.pickerGrid.addEventListener("click", (e) => {
      const entryBtn = e.target.closest("[data-toggle-entry]");
      if (entryBtn) {
        const eid = entryBtn.dataset.toggleEntry;
        if (state.selectedEntryIds.has(eid)) state.selectedEntryIds.delete(eid);
        else state.selectedEntryIds.add(eid);
        state.activePreset = "custom";
        renderAll();
        return;
      }
      const modelHead = e.target.closest("[data-toggle-model]");
      if (modelHead) {
        const m = state.modelMap.get(modelHead.dataset.toggleModel);
        if (!m) return;
        const ids = [m.normalEntryId, m.unlimitedEntryId].filter(Boolean);
        const anyOn = ids.some((id) => state.selectedEntryIds.has(id));
        ids.forEach((id) => {
          if (anyOn) state.selectedEntryIds.delete(id);
          else state.selectedEntryIds.add(id);
        });
        state.activePreset = "custom";
        renderAll();
      }
    });

    // Table search & sort
    els.tableSearch.addEventListener("input", (e) => {
      state.tableSearch = e.target.value;
      renderAll();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sortKey = e.target.value;
      state.sortDir = state.sortKey === "cost" ? "asc" : "desc";
      renderAll();
    });

    els.btnSortDir.addEventListener("click", () => {
      state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      renderAll();
    });

    els.leaderboardThead.addEventListener("click", (e) => {
      const th = e.target.closest("th[data-sort]");
      if (!th) return;
      const key = th.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      else {
        state.sortKey = key;
        state.sortDir = "desc";
      }
      renderAll();
    });

    els.leaderboardTbody.addEventListener("click", (e) => {
      const pinBtn = e.target.closest("[data-pin-id]");
      if (pinBtn) {
        e.stopPropagation();
        togglePinEntry(pinBtn.dataset.pinId);
        return;
      }
      const pairBtn = e.target.closest("[data-compare-pair]");
      if (pairBtn) {
        e.stopPropagation();
        const m = state.modelMap.get(pairBtn.dataset.comparePair);
        if (m) {
          state.pinnedEntryIds = [m.normalEntryId, m.unlimitedEntryId].filter(Boolean);
          state.radarDashNormal = true;
          renderAll();
          showToast(`已在星盘对比 ${m.name} 的「标准(虚线) + 不限时(实线)」`);
        }
        return;
      }
      const row = e.target.closest("tr[data-row-id]");
      if (row) {
        const id = row.dataset.rowId;
        if (state.expandedEntryIds.has(id)) state.expandedEntryIds.delete(id);
        else state.expandedEntryIds.add(id);
        renderLeaderboard(getVisibleEntries());
      }
    });

    // Radar controls
    document.querySelectorAll("[data-raxis]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.radarAxisMode = btn.dataset.raxis;
        renderRadarStudio(getVisibleEntries());
      });
    });

    els.radarDashNormal.addEventListener("change", (e) => {
      state.radarDashNormal = e.target.checked;
      renderRadarStudio(getVisibleEntries());
    });

    els.radarAutoScale.addEventListener("change", (e) => {
      state.radarAutoScale = e.target.checked;
      renderRadarStudio(getVisibleEntries());
    });

    els.radarFill.addEventListener("change", (e) => {
      state.radarFill = e.target.checked;
      renderRadarStudio(getVisibleEntries());
    });

    els.radarChips.addEventListener("click", (e) => {
      const rm = e.target.closest("[data-unpin-id]");
      if (!rm) return;
      togglePinEntry(rm.dataset.unpinId);
    });

    els.radarChips.addEventListener("mouseover", (e) => {
      const chip = e.target.closest("[data-chip-id]");
      radarChart.setHighlightedEntry(chip ? chip.dataset.chipId : null);
    });

    els.radarChips.addEventListener("mouseout", (e) => {
      if (!els.radarChips.contains(e.relatedTarget)) {
        radarChart.setHighlightedEntry(null);
      }
    });

    els.radarAddSelect.addEventListener("change", (e) => {
      const eid = e.target.value;
      if (eid && !state.pinnedEntryIds.includes(eid)) {
        state.pinnedEntryIds.push(eid);
        renderAll();
      }
      e.target.value = "";
    });

    els.btnRadarTop3.addEventListener("click", () => {
      state.pinnedEntryIds = getVisibleEntries().slice(0, 3).map((e) => e.entryId);
      renderAll();
    });

    els.btnRadarTop5.addEventListener("click", () => {
      state.pinnedEntryIds = getVisibleEntries().slice(0, 5).map((e) => e.entryId);
      renderAll();
    });

    els.btnRadarTwins.addEventListener("click", () => {
      if (!state.pinnedEntryIds.length) {
        showToast("请先至少叠加 1 个条目", "error");
        return;
      }
      const next = [];
      const seen = new Set();
      let added = 0;
      for (const eid of state.pinnedEntryIds) {
        if (!seen.has(eid)) {
          seen.add(eid);
          next.push(eid);
        }
        const entry = state.entryMap.get(eid);
        if (entry && entry.siblingEntryId && !seen.has(entry.siblingEntryId)) {
          seen.add(entry.siblingEntryId);
          next.push(entry.siblingEntryId);
          added++;
        }
      }
      state.pinnedEntryIds = next;
      renderAll();
      showToast(added > 0 ? `已自动补齐 ${added} 条对应的标准/不限时对照条目` : "当前已叠加的模型均已成对或暂无另一赛道成绩");
    });

    els.btnRadarClear.addEventListener("click", () => {
      state.pinnedEntryIds = [];
      renderAll();
    });

    els.btnRadarExport.addEventListener("click", () => {
      const axes = getActiveRadarAxes();
      const series = buildRadarSeries(axes).map((s) => ({
        ...s,
        legendLabel: `${s.name} [${variantText(s.variant)}] (${fmt(s.entry.total)})`,
      }));
      if (!series.length) {
        showToast("请先至少叠加 1 个条目后再导出星盘图", "error");
        return;
      }
      const axisLabel = state.radarAxisMode === "tasks" ? "13 道细分子题" : "10 大核心类别";
      const dateTag = state.loadedFiles.normal?.updated || state.loadedFiles.unlimited?.updated || "radar";
      radarChart.exportPng({
        filename: `ai-decathlon-stardial-${dateTag}.png`,
        title: "AI十项全能 · 星盘雷达叠加对比",
        subtitle: `跨赛道混叠对比 · 维度：${axisLabel} · 数据日期：${dateTag}`,
        series,
      });
      showToast("正在生成高清星盘 PNG...");
    });
  }

  // ==================== Initialization ====================
  async function init() {
    let savedTheme = "dark";
    try {
      const stored = localStorage.getItem("ai-decathlon-theme");
      if (stored === "light" || stored === "dark") savedTheme = stored;
    } catch {}
    state.theme = savedTheme;
    document.documentElement.dataset.theme = savedTheme;

    radarChart = new window.DecathlonRadar(els.radarCanvas, els.radarTooltip);
    bindEvents();

    const loadedFromServer = await tryAutoDiscoverFromServer();
    if (!loadedFromServer) {
      const loadedFromStatic = await tryStaticFallbackFetch();
      if (!loadedFromStatic) {
        els.emptyState.hidden = false;
        els.dashboard.hidden = true;
        updateDataSourceBar();
      }
    }
  }

  init();
})();
