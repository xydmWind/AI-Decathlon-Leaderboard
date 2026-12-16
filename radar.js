(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    const num = parseInt(
      clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean,
      16
    );
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function formatNum(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return "—";
    return Number(v).toFixed(1);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function star4Path(cx, cy, outerR, innerR) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      const r = i % 2 === 0 ? outerR : innerR;
      pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
    }
    return `M ${pts[0]} L ${pts.slice(1).join(" L ")} Z`;
  }

  function sectorArcPath(cx, cy, rInner, rOuter, aStart, aEnd) {
    const x1o = cx + Math.cos(aStart) * rOuter;
    const y1o = cy + Math.sin(aStart) * rOuter;
    const x2o = cx + Math.cos(aEnd) * rOuter;
    const y2o = cy + Math.sin(aEnd) * rOuter;
    const x2i = cx + Math.cos(aEnd) * rInner;
    const y2i = cy + Math.sin(aEnd) * rInner;
    const x1i = cx + Math.cos(aStart) * rInner;
    const y1i = cy + Math.sin(aStart) * rInner;
    const largeArc = aEnd - aStart > Math.PI ? 1 : 0;
    return [
      `M ${x1o.toFixed(2)} ${y1o.toFixed(2)}`,
      `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2o.toFixed(2)} ${y2o.toFixed(2)}`,
      `L ${x2i.toFixed(2)} ${y2i.toFixed(2)}`,
      `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x1i.toFixed(2)} ${y1i.toFixed(2)}`,
      "Z",
    ].join(" ");
  }

  function getThemeTokens() {
    const isDark = document.documentElement.dataset.theme !== "light";
    if (isDark) {
      return {
        isDark: true,
        bg: "#121019",
        panel: "#1b1824",
        ink: "#eceaf3",
        ink2: "#a39fb4",
        rule: "#2f2b3c",
        ringDash: "#3c3650",
        ringOuter: "#4a4361",
        orbit: "#9859ff",
        flare: "#d1ff57",
        cyan: "#62d4f5",
        stdFill: "rgba(209, 255, 87, 0.14)",
        stdFillHover: "rgba(209, 255, 87, 0.28)",
        stdStroke: "rgba(209, 255, 87, 0.32)",
        desFill: "rgba(152, 89, 255, 0.22)",
        desFillHover: "rgba(152, 89, 255, 0.38)",
        desStroke: "rgba(201, 174, 255, 0.34)",
        tickStroke: "rgba(163, 159, 180, 0.32)",
        labelFill: "#eceaf3",
        subLabelFill: "#a39fb4",
        starEdge: "#121019",
      };
    }
    return {
      isDark: false,
      bg: "#f2f1f6",
      panel: "#ffffff",
      ink: "#1a1726",
      ink2: "#5d5970",
      rule: "#dcdae4",
      ringDash: "#cbc7d8",
      ringOuter: "#9e99b0",
      orbit: "#9859ff",
      flare: "#d1ff57",
      cyan: "#0b7fa3",
      stdFill: "#f1f9d6",
      stdFillHover: "#e2f7a0",
      stdStroke: "#b5cc6a",
      desFill: "#efe7ff",
      desFillHover: "#dfceff",
      desStroke: "#bca1f5",
      tickStroke: "rgba(93, 89, 112, 0.32)",
      labelFill: "#1a1726",
      subLabelFill: "#5d5970",
      starEdge: "#ffffff",
    };
  }

  /**
   * DecathlonRadar: Celestial StarDial-styled multi-entry overlaid SVG radar chart.
   * Each series item represents an independent (model, variant) entry with its own `values` array.
   */
  class RadarChart {
    constructor(containerEl, tooltipEl) {
      this.container = containerEl;
      this.tooltip = tooltipEl;
      this.svg = null;
      this.lastConfig = null;
      this.highlightedEntryId = null;
    }

    render(config) {
      this.lastConfig = config;
      this.hideTooltip();
      this.container.innerHTML = "";

      const {
        axes = [],
        series = [],
        autoScale = false,
        showFill = true,
      } = config;

      if (!axes.length) {
        this.container.innerHTML = `<div style="padding:60px 20px;color:var(--st-ink-2);text-align:center;">暂无维度数据</div>`;
        return;
      }

      const t = getThemeTokens();
      const { minVal, maxVal, ticks } = this._computeScale(series, autoScale);

      const width = 540;
      const height = 452;
      const cx = width / 2;
      const cy = height / 2;
      const plotR = 140;
      const ringInner = 148;
      const ringOuter = 190;
      const n = axes.length;

      const startAngle = -Math.PI / 2 + Math.PI / n;
      const angleFor = (i) => startAngle + (2 * Math.PI * i) / n;

      const radiusFor = (val) => {
        if (val === null || val === undefined || !Number.isFinite(val)) return 0;
        const clamped = Math.max(minVal, Math.min(maxVal, val));
        return ((clamped - minVal) / (maxVal - minVal)) * plotR;
      };
      const pointFor = (i, r) => {
        const a = angleFor(i);
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      };

      const svg = el("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": "AI十项全能星盘雷达对比图",
        xmlns: SVG_NS,
      });

      // 1. Astrolabe outer precision dial tick marks
      const dialTicks = el("g", { class: "sd-dial-ticks" });
      const totalTicks = 72;
      for (let k = 0; k < totalTicks; k++) {
        const a = -Math.PI / 2 + (2 * Math.PI * k) / totalTicks;
        const isMajor = k % 6 === 0;
        const r1 = ringOuter + 2;
        const r2 = ringOuter + (isMajor ? 9 : 5);
        dialTicks.appendChild(el("line", {
          x1: (cx + Math.cos(a) * r1).toFixed(2),
          y1: (cy + Math.sin(a) * r1).toFixed(2),
          x2: (cx + Math.cos(a) * r2).toFixed(2),
          y2: (cy + Math.sin(a) * r2).toFixed(2),
          stroke: isMajor ? t.ringOuter : t.tickStroke,
          "stroke-width": isMajor ? "1.2" : "0.8",
        }));
      }
      dialTicks.appendChild(el("circle", {
        cx,
        cy,
        r: ringOuter + 11,
        fill: "none",
        stroke: t.tickStroke,
        "stroke-width": "0.8",
      }));
      svg.appendChild(dialTicks);

      // 2. Outer Segmented Category Ring (50% Standard Lime / 50% Design Violet)
      const ringGroup = el("g", { class: "sd-ring" });
      const sectorPaths = [];
      const halfStep = Math.PI / n;
      const gapAngle = 0.012;

      for (let i = 0; i < n; i++) {
        const axis = axes[i];
        const aMid = angleFor(i);
        const aStart = aMid - halfStep + gapAngle;
        const aEnd = aMid + halfStep - gapAngle;
        const isStd = axis.kind === "standard";

        const path = el("path", {
          d: sectorArcPath(cx, cy, ringInner, ringOuter, aStart, aEnd),
          fill: isStd ? t.stdFill : t.desFill,
          stroke: isStd ? t.stdStroke : t.desStroke,
          "stroke-width": "1",
          style: "transition: fill 0.14s ease;",
        });
        ringGroup.appendChild(path);
        sectorPaths.push({ path, isStd });

        const rLabel = (ringInner + ringOuter) / 2;
        const lx = cx + Math.cos(aMid) * rLabel;
        const ly = cy + Math.sin(aMid) * rLabel;
        let deg = (aMid * 180) / Math.PI + 90;
        const normDeg = ((deg % 360) + 360) % 360;
        if (normDeg > 90 && normDeg < 270) deg -= 180;

        const labelStr = axis.shortLabel || axis.label;
        const weightStr = axis.weight ? `${axis.weight}%` : "";
        const gText = el("g", {
          transform: `translate(${lx.toFixed(2)}, ${ly.toFixed(2)}) rotate(${deg.toFixed(2)})`,
        });

        gText.appendChild(el("text", {
          x: "0",
          y: weightStr ? "-2" : "3.5",
          "text-anchor": "middle",
          fill: t.labelFill,
          "font-size": n > 10 ? "9.4" : "11",
          "font-weight": "700",
          "font-family": "Bahnschrift, Noto Sans SC, Microsoft YaHei UI, sans-serif",
        }, labelStr));

        if (weightStr) {
          gText.appendChild(el("text", {
            x: "0",
            y: "11",
            "text-anchor": "middle",
            fill: t.subLabelFill,
            "font-size": "8.8",
            "font-weight": "600",
            "font-family": "Bahnschrift, Consolas, monospace",
          }, weightStr));
        }

        ringGroup.appendChild(gText);
      }
      svg.appendChild(ringGroup);

      // 3. Concentric Dashed Circular Orbital Rings
      const gridGroup = el("g", { class: "sd-grid" });
      ticks.forEach((tickVal, idx) => {
        const r = radiusFor(tickVal);
        if (r <= 1) return;
        const isOuter = idx === ticks.length - 1;
        gridGroup.appendChild(el("circle", {
          cx,
          cy,
          r: r.toFixed(2),
          fill: "none",
          stroke: isOuter ? t.ringOuter : t.ringDash,
          "stroke-width": isOuter ? "1.2" : "1",
          "stroke-dasharray": isOuter ? "" : "3 4",
        }));

        gridGroup.appendChild(el("text", {
          x: cx.toFixed(1),
          y: (cy - r + 11).toFixed(1),
          "text-anchor": "middle",
          fill: t.subLabelFill,
          "font-size": "9.5",
          "font-weight": "700",
          "font-family": "Bahnschrift, Consolas, monospace",
        }, String(tickVal)));
      });

      if (minVal < 60 && maxVal > 60) {
        const r60 = radiusFor(60);
        gridGroup.appendChild(el("circle", {
          cx,
          cy,
          r: r60.toFixed(2),
          fill: "none",
          stroke: t.cyan,
          "stroke-width": "0.9",
          "stroke-dasharray": "2 4",
          opacity: "0.45",
        }));
      }

      // 4. Radial Spokes
      const spokeLines = [];
      for (let i = 0; i < n; i++) {
        const [x, y] = pointFor(i, plotR);
        const line = el("line", {
          x1: cx,
          y1: cy,
          x2: x.toFixed(2),
          y2: y.toFixed(2),
          stroke: t.rule,
          "stroke-width": "1",
        });
        gridGroup.appendChild(line);
        spokeLines.push(line);
      }
      svg.appendChild(gridGroup);

      // 5. Center Orbital Crosshair Core
      const coreGroup = el("g", { class: "sd-core" });
      coreGroup.appendChild(el("circle", {
        cx,
        cy,
        r: "8",
        fill: t.panel,
        stroke: t.orbit,
        "stroke-width": "1.2",
        opacity: "0.75",
      }));
      coreGroup.appendChild(el("path", {
        d: star4Path(cx, cy, 4.2, 1.5),
        fill: t.orbit,
        opacity: "0.85",
      }));
      svg.appendChild(coreGroup);

      // 6. Data Polygons + Vertices
      const polyGroup = el("g", { class: "sd-polygons" });
      const seriesGroups = new Map();
      const hasDrawable = series.some((s) => s.values && s.values.some(Number.isFinite));

      if (!series.length || !hasDrawable) {
        svg.appendChild(el("text", {
          x: cx,
          y: cy + 28,
          "text-anchor": "middle",
          fill: t.subLabelFill,
          "font-size": "12.5",
          "font-weight": "600",
          "font-family": "Noto Sans SC, Microsoft YaHei UI, sans-serif",
        }, "点击左侧排行榜 ✦ 叠加标准或不限时条目进行对比"));
      } else {
        const fillOpacityBase = series.length <= 2 ? 0.2 : series.length <= 4 ? 0.14 : 0.085;

        for (let sIdx = series.length - 1; sIdx >= 0; sIdx--) {
          const s = series[sIdx];
          if (!s.values || !s.values.some(Number.isFinite)) continue;

          const g = el("g", {
            class: "radar-series",
            "data-entry-id": s.id,
            style: "transition: opacity 0.16s ease;",
          });

          const isDashed = Boolean(s.dashed);
          const pts = [];
          const coords = [];
          for (let i = 0; i < n; i++) {
            const v = s.values[i];
            const r = Number.isFinite(v) ? radiusFor(v) : 0;
            const [x, y] = pointFor(i, r);
            pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
            coords.push({ x, y, v, i });
          }

          g.appendChild(el("polygon", {
            points: pts.join(" "),
            fill: showFill ? hexToRgba(s.color, isDashed ? fillOpacityBase * 0.55 : fillOpacityBase) : "none",
            stroke: s.color,
            "stroke-width": isDashed ? "2.0" : "2.3",
            "stroke-linejoin": "miter",
            "stroke-dasharray": isDashed ? "5 3.5" : "",
            "stroke-opacity": isDashed ? "0.9" : "0.98",
          }));

          coords.forEach(({ x, y, v }) => {
            if (!Number.isFinite(v)) return;
            if (isDashed) {
              g.appendChild(el("rect", {
                x: (x - 2.7).toFixed(2),
                y: (y - 2.7).toFixed(2),
                width: "5.4",
                height: "5.4",
                transform: `rotate(45 ${x.toFixed(2)} ${y.toFixed(2)})`,
                fill: t.panel,
                stroke: s.color,
                "stroke-width": "1.6",
              }));
            } else {
              g.appendChild(el("path", {
                d: star4Path(x, y, 6.2, 2.2),
                fill: s.color,
                stroke: t.starEdge,
                "stroke-width": "0.9",
              }));
            }
          });

          polyGroup.appendChild(g);
          seriesGroups.set(s.id, g);
        }
      }
      svg.appendChild(polyGroup);

      // 7. Interactive Wedge Hit-Zones
      const hitGroup = el("g", { class: "radar-hits" });
      for (let i = 0; i < n; i++) {
        const aStart = angleFor(i) - halfStep;
        const aEnd = angleFor(i) + halfStep;
        const hitR = ringOuter + 6;
        const x1 = cx + Math.cos(aStart) * hitR;
        const y1 = cy + Math.sin(aStart) * hitR;
        const x2 = cx + Math.cos(aEnd) * hitR;
        const y2 = cy + Math.sin(aEnd) * hitR;
        const hitPath = el("path", {
          d: `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${hitR} ${hitR} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
          fill: "transparent",
          style: "cursor: crosshair;",
        });

        hitPath.addEventListener("mouseenter", (evt) => {
          this._highlightAxis(i, spokeLines, sectorPaths, t);
          this._showAxisTooltip(i, evt, config);
        });
        hitPath.addEventListener("mousemove", (evt) => this._positionTooltip(evt));
        hitPath.addEventListener("mouseleave", () => {
          this._clearAxisHighlight(spokeLines, sectorPaths, t);
          this.hideTooltip();
        });
        hitGroup.appendChild(hitPath);
      }
      svg.appendChild(hitGroup);

      this.svg = svg;
      this._seriesGroups = seriesGroups;
      this.container.appendChild(svg);

      if (this.highlightedEntryId) {
        this.setHighlightedEntry(this.highlightedEntryId);
      }
    }

    _computeScale(series, autoScale) {
      if (!autoScale || !series.length) {
        return { minVal: 0, maxVal: 100, ticks: [25, 50, 75, 100] };
      }
      let min = Infinity;
      let max = -Infinity;
      for (const s of series) {
        if (!s.values) continue;
        for (const v of s.values) {
          if (Number.isFinite(v)) {
            if (v < min) min = v;
            if (v > max) max = v;
          }
        }
      }
      if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 5) {
        return { minVal: 0, maxVal: 100, ticks: [25, 50, 75, 100] };
      }
      let minVal = Math.max(0, Math.floor((min - 8) / 10) * 10);
      let maxVal = Math.min(100, Math.ceil((max + 4) / 10) * 10);
      if (maxVal - minVal < 20) minVal = Math.max(0, maxVal - 20);
      const step = (maxVal - minVal) / 4;
      return { minVal, maxVal, ticks: [1, 2, 3, 4].map((k) => Math.round(minVal + step * k)) };
    }

    _highlightAxis(idx, spokeLines, sectorPaths, t) {
      spokeLines.forEach((line, i) => {
        line.setAttribute("stroke", i === idx ? t.orbit : t.rule);
        line.setAttribute("stroke-width", i === idx ? "2" : "1");
      });
      sectorPaths.forEach(({ path, isStd }, i) => {
        path.setAttribute("fill", i === idx ? (isStd ? t.stdFillHover : t.desFillHover) : (isStd ? t.stdFill : t.desFill));
      });
    }

    _clearAxisHighlight(spokeLines, sectorPaths, t) {
      spokeLines.forEach((line) => {
        line.setAttribute("stroke", t.rule);
        line.setAttribute("stroke-width", "1");
      });
      sectorPaths.forEach(({ path, isStd }) => {
        path.setAttribute("fill", isStd ? t.stdFill : t.desFill);
      });
    }

    setHighlightedEntry(entryId) {
      this.highlightedEntryId = entryId || null;
      if (!this._seriesGroups) return;
      for (const [id, group] of this._seriesGroups.entries()) {
        if (!this.highlightedEntryId) group.style.opacity = "1";
        else group.style.opacity = id === this.highlightedEntryId ? "1" : "0.18";
      }
    }

    _showAxisTooltip(idx, evt, config) {
      const { axes, series } = config;
      const axis = axes[idx];
      if (!axis || !this.tooltip) return;

      const rows = series
        .map((s) => {
          const val = s.values ? s.values[idx] : null;
          return { s, val, sortVal: Number.isFinite(val) ? val : -1 };
        })
        .sort((a, b) => b.sortVal - a.sortVal);

      const isStd = axis.kind === "standard";
      const kindLabel = isStd ? "标准评判" : "主动设计";

      const rowsHtml = !rows.length
        ? `<div class="rt-row" style="color:#a39fb4">暂未叠加任何条目</div>`
        : rows.map(({ s, val }) => {
          const vBadge = s.variant === "unlimited"
            ? `<span style="background:#d1ff57;color:#121019;padding:0 4px;font-size:10px;font-weight:800;margin-left:3px;">不限时</span>`
            : `<span style="background:rgba(152,89,255,0.28);color:#c9aeff;padding:0 4px;font-size:10px;font-weight:800;margin-left:3px;">标准</span>`;
          return `
            <div class="rt-row">
              <span class="rt-model">
                <span class="rt-star" style="color:${s.color}">${s.dashed ? "◇" : "✦"}</span>
                <span class="rt-name">${escapeHtml(s.name)}</span>
                ${vBadge}
              </span>
              <span class="rt-val">${formatNum(val)}</span>
            </div>
          `;
        }).join("");

      const briefHtml = axis.brief
        ? `<div class="rt-brief">${escapeHtml(axis.brief.length > 68 ? axis.brief.slice(0, 68) + "…" : axis.brief)}</div>`
        : "";

      this.tooltip.innerHTML = `
        <div class="rt-head">
          <span class="rt-title">${escapeHtml(axis.label)}</span>
          <span class="rt-kind ${isStd ? "standard" : ""}">${kindLabel}</span>
        </div>
        ${briefHtml}
        <div class="rt-rows">${rowsHtml}</div>
      `;
      this.tooltip.hidden = false;
      this._positionTooltip(evt);
    }

    _positionTooltip(evt) {
      if (!this.tooltip || this.tooltip.hidden) return;
      const stageRect = this.container.parentElement.getBoundingClientRect();
      const tipRect = this.tooltip.getBoundingClientRect();
      let left = evt.clientX - stageRect.left + 14;
      let top = evt.clientY - stageRect.top + 14;
      if (left + tipRect.width > stageRect.width - 8) {
        left = Math.max(8, evt.clientX - stageRect.left - tipRect.width - 14);
      }
      if (top + tipRect.height > stageRect.height - 8) {
        top = Math.max(8, evt.clientY - stageRect.top - tipRect.height - 14);
      }
      this.tooltip.style.left = `${left}px`;
      this.tooltip.style.top = `${top}px`;
    }

    hideTooltip() {
      if (this.tooltip) this.tooltip.hidden = true;
    }

    exportPng({ filename = "ai-decathlon-stardial.png", title = "AI十项全能 · 星盘雷达对比", subtitle = "", series = [] }) {
      if (!this.svg) return;
      const t = getThemeTokens();
      const svgClone = this.svg.cloneNode(true);
      const hits = svgClone.querySelector(".radar-hits");
      if (hits) hits.remove();

      const serializer = new XMLSerializer();
      const svgStr = serializer.serializeToString(svgClone);
      const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);

      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const padX = 44;
        const headerH = 82;
        const svgW = 540;
        const svgH = 452;
        const legendRows = Math.max(1, Math.ceil(series.length / 2));
        const footerH = 38 + legendRows * 28;
        const totalW = svgW + padX * 2;
        const totalH = headerH + svgH + footerH;

        const canvas = document.createElement("canvas");
        canvas.width = totalW * scale;
        canvas.height = totalH * scale;
        const ctx = canvas.getContext("2d");
        ctx.scale(scale, scale);

        ctx.fillStyle = t.bg;
        ctx.fillRect(0, 0, totalW, totalH);

        ctx.fillStyle = t.orbit;
        ctx.fillRect(0, 0, 120, 5);

        ctx.fillStyle = t.ink;
        ctx.font = "800 22px 'Bahnschrift', 'Microsoft YaHei UI', sans-serif";
        ctx.fillText(title, padX, 40);

        ctx.fillStyle = t.ink2;
        ctx.font = "600 12.5px 'Bahnschrift', 'Microsoft YaHei UI', sans-serif";
        ctx.fillText(subtitle, padX, 62);

        ctx.strokeStyle = t.rule;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, 74);
        ctx.lineTo(totalW - padX, 74);
        ctx.stroke();

        ctx.drawImage(img, padX, headerH, svgW, svgH);

        const colW = svgW / Math.min(2, Math.max(1, series.length));
        series.forEach((s, idx) => {
          const row = Math.floor(idx / 2);
          const col = idx % 2;
          const x = padX + col * colW;
          const y = headerH + svgH + 26 + row * 26;

          ctx.fillStyle = s.color;
          ctx.fillRect(x, y - 9, 10, 10);

          ctx.fillStyle = t.ink;
          ctx.font = "700 13px 'Bahnschrift', 'Microsoft YaHei UI', sans-serif";
          ctx.fillText(s.legendLabel || s.name, x + 16, y);
        });

        URL.revokeObjectURL(url);
        const link = document.createElement("a");
        link.download = filename;
        link.href = canvas.toDataURL("image/png");
        link.click();
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    }
  }

  global.DecathlonRadar = RadarChart;
})(window);
