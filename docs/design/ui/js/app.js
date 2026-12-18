/* ==========================================================================
   辰光 Agent 控制台 — 交互脚本（原型演示）
   仅处理静态原型的交互：导航子菜单、标签页、筛选、弹层、表格选中、图表渲染。
   所有数据来自 mock-data.js，无后端调用。
   ========================================================================== */
(function () {
  "use strict";

  var $ = function (sel, root) {
    return (root || document).querySelector(sel);
  };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  /* ------------------------------------------------------------------
     1. 导航：系统管理分组展开 / 收起
     ------------------------------------------------------------------ */
  function initNavGroups() {
    $$("[data-nav-group]").forEach(function (head) {
      head.addEventListener("click", function () {
        var group = head.closest(".nav__group");
        if (!group) return;
        group.classList.toggle("nav__group--open");
        head.setAttribute("aria-expanded", group.classList.contains("nav__group--open") ? "true" : "false");
      });
    });
  }

  /* ------------------------------------------------------------------
     2. 标签页：切换 data-tabs 容器内的面板
     ------------------------------------------------------------------ */
  function initTabs() {
    $$("[data-tabs]").forEach(function (wrap) {
      var tabs = $$("[data-tab]", wrap);
      var panels = $$("[data-panel]", wrap);

      tabs.forEach(function (tab) {
        tab.addEventListener("click", function (e) {
          e.preventDefault();
          var key = tab.getAttribute("data-tab");
          tabs.forEach(function (t) {
            t.classList.toggle("tab--active", t === tab);
            t.setAttribute("aria-selected", t === tab ? "true" : "false");
          });
          panels.forEach(function (p) {
            p.classList.toggle("hidden", p.getAttribute("data-panel") !== key);
          });
          renderCharts();
        });
      });
    });
  }

  /* ------------------------------------------------------------------
     3. 分段筛选器（状态过滤）：配合 data-filter-target 的表格或列表
     ------------------------------------------------------------------ */
  function initChips() {
    $$("[data-chip-set]").forEach(function (set) {
      var chips = $$(".chip", set);
      var targetSel = set.getAttribute("data-chip-set");
      var target = document.querySelector(targetSel);
      if (!target) return;

      chips.forEach(function (chip) {
        chip.addEventListener("click", function () {
          chips.forEach(function (c) {
            c.classList.toggle("chip--active", c === chip);
            c.setAttribute("aria-pressed", c === chip ? "true" : "false");
          });
          var want = chip.getAttribute("data-value");
          var rows = $$("[data-state]", target);
          var shown = 0;
          rows.forEach(function (row) {
            var ok = want === "all" || row.getAttribute("data-state") === want;
            row.classList.toggle("hidden", !ok);
            if (ok) shown++;
          });
          var counter = document.querySelector(set.getAttribute("data-count-target") || "");
          if (counter) counter.textContent = String(shown);
        });
      });
    });
  }

  /* ------------------------------------------------------------------
     4. 搜索过滤：按行内文本匹配
     ------------------------------------------------------------------ */
  function initSearch() {
    $$("[data-search-target]").forEach(function (input) {
      var target = document.querySelector(input.getAttribute("data-search-target"));
      if (!target) return;
      input.addEventListener("input", function () {
        var q = input.value.trim().toLowerCase();
        var rows = $$("[data-search-text]", target);
        rows.forEach(function (row) {
          var text = (row.getAttribute("data-search-text") || row.textContent).toLowerCase();
          row.classList.toggle("hidden", q !== "" && text.indexOf(q) === -1);
        });
      });
    });
  }

  /* ------------------------------------------------------------------
     5. 行选择：复选框与整行点击
     ------------------------------------------------------------------ */
  function initRowSelect() {
    $$("[data-select-all]").forEach(function (master) {
      var target = document.querySelector(master.getAttribute("data-select-all"));
      if (!target) return;
      master.addEventListener("change", function () {
        $$("[data-row-check]", target).forEach(function (box) {
          box.checked = master.checked;
          var tr = box.closest("tr");
          if (tr) tr.classList.toggle("is-selected", master.checked);
        });
        updateBulkBar(target);
      });
    });

    $$("[data-row-check]").forEach(function (box) {
      box.addEventListener("change", function () {
        var tr = box.closest("tr");
        if (tr) tr.classList.toggle("is-selected", box.checked);
        updateBulkBar(box.closest("table") || document);
      });
    });
  }

  function updateBulkBar(scope) {
    var boxes = $$("[data-row-check]", scope);
    var picked = boxes.filter(function (b) { return b.checked; }).length;
    var bar = document.querySelector("[data-bulk-bar]");
    if (!bar) return;
    bar.classList.toggle("hidden", picked === 0);
    var label = $("[data-bulk-count]", bar);
    if (label) label.textContent = String(picked);
  }

  /* ------------------------------------------------------------------
     6. 开关联动：切换后即时反映文案
     ------------------------------------------------------------------ */
  function initSwitches() {
    $$(".switch input[data-switch-label]").forEach(function (input) {
      var out = document.querySelector(input.getAttribute("data-switch-label"));
      if (!out) return;
      var on = input.getAttribute("data-on") || "已启用";
      var off = input.getAttribute("data-off") || "已停用";
      var sync = function () {
        out.textContent = input.checked ? on : off;
        out.classList.toggle("badge--run", input.checked);
        out.classList.toggle("badge--draft", !input.checked);
      };
      input.addEventListener("change", sync);
      sync();
    });
  }

  /* ------------------------------------------------------------------
     7. 弹窗 / 抽屉显隐
     ------------------------------------------------------------------ */
  function initOverlays() {
    $$("[data-open]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var el = document.querySelector(btn.getAttribute("data-open"));
        if (el) el.classList.remove("hidden");
      });
    });

    $$("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var el = btn.closest("[data-dismissible]") || document.querySelector(btn.getAttribute("data-close"));
        if (el) el.classList.add("hidden");
      });
    });

    $$("[data-dismissible]").forEach(function (overlay) {
      overlay.addEventListener("mousedown", function (e) {
        if (e.target === overlay) overlay.classList.add("hidden");
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      $$("[data-dismissible]:not(.hidden)").forEach(function (o) {
        o.classList.add("hidden");
      });
    });
  }

  /* ------------------------------------------------------------------
     8. 下拉菜单
     ------------------------------------------------------------------ */
  function initDropdowns() {
    $$("[data-dropdown]").forEach(function (btn) {
      var menu = document.querySelector(btn.getAttribute("data-dropdown"));
      if (!menu) return;
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var open = !menu.classList.contains("hidden");
        $$("[data-dropdown]").forEach(function (other) {
          var m = document.querySelector(other.getAttribute("data-dropdown"));
          if (m) m.classList.add("hidden");
        });
        menu.classList.toggle("hidden", open);
        btn.setAttribute("aria-expanded", open ? "false" : "true");
      });
    });

    document.addEventListener("click", function () {
      $$("[data-dropdown]").forEach(function (btn) {
        var m = document.querySelector(btn.getAttribute("data-dropdown"));
        if (m) m.classList.add("hidden");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ------------------------------------------------------------------
     9. 权限矩阵：分组全选与统计
     ------------------------------------------------------------------ */
  function initMatrix() {
    $$("[data-matrix-group]").forEach(function (box) {
      var row = box.closest("tr");
      box.addEventListener("change", function () {
        $$(".check", row).forEach(function (c) {
          if (c !== box) c.checked = box.checked;
        });
        updateMatrixCount();
      });
    });

    $$(".matrix .check").forEach(function (box) {
      if (box.hasAttribute("data-matrix-group")) return;
      box.addEventListener("change", updateMatrixCount);
    });

    function updateMatrixCount() {
      var total = $$(".matrix .check").filter(function (c) { return !c.hasAttribute("data-matrix-group"); });
      var picked = total.filter(function (c) { return c.checked; }).length;
      var out = $("[data-matrix-count]");
      if (out) out.textContent = String(picked);
    }
    updateMatrixCount();
  }

  /* ------------------------------------------------------------------
     10. 图表渲染（依据 mock 数据生成内联 SVG，无第三方依赖）
     ------------------------------------------------------------------ */
  function areaPath(values, w, h, pad) {
    var max = Math.max.apply(null, values) * 1.12;
    var step = (w - pad * 2) / (values.length - 1);
    var pts = values.map(function (v, i) {
      var x = pad + i * step;
      var y = h - pad - (v / max) * (h - pad * 2);
      return [x, y];
    });
    var line = pts.map(function (p, i) {
      return (i === 0 ? "M" : "L") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    }).join(" ");
    var area = line + " L" + pts[pts.length - 1][0].toFixed(1) + " " + (h - pad) + " L" + pts[0][0].toFixed(1) + " " + (h - pad) + " Z";
    return { line: line, area: area, pts: pts, max: max, step: step };
  }

  function renderArea(el, values, opts) {
    opts = opts || {};
    var w = 720, h = opts.height || 200, pad = 22;
    var g = areaPath(values, w, h, pad);
    var id = "grad-" + (el.getAttribute("data-chart") || Math.random().toString(36).slice(2, 7));
    var labels = opts.labels || [];
    var svg = [
      '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="' + (opts.alt || "趋势图") + '">',
      "<defs><linearGradient id=\"" + id + "\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\">",
      '<stop offset="0%" stop-color="#1b6fd1" stop-opacity="0.22"/>',
      '<stop offset="100%" stop-color="#1b6fd1" stop-opacity="0.01"/>',
      "</linearGradient></defs>"
    ];

    [0.25, 0.5, 0.75, 1].forEach(function (r) {
      var y = h - pad - r * (h - pad * 2) + (r === 1 ? 0 : 0);
      y = pad + (1 - r) * (h - pad * 2);
      svg.push('<line class="chart__grid" x1="' + pad + '" y1="' + y.toFixed(1) + '" x2="' + (w - pad) + '" y2="' + y.toFixed(1) + '"/>');
    });

    svg.push('<path d="' + g.area + '" fill="url(#' + id + ')"/>');
    svg.push('<path class="chart__line" d="' + g.line + '"/>');

    if (opts.marks !== false) {
      svg.push('<circle class="chart__point" cx="' + g.pts[g.pts.length - 1][0].toFixed(1) + '" cy="' + g.pts[g.pts.length - 1][1].toFixed(1) + '" r="3.5"/>');
    }

    if (labels.length) {
      labels.forEach(function (t, i) {
        if (i % 2 !== 0 && labels.length > 7) return;
        var x = pad + i * g.step;
        svg.push('<text class="chart__axis" x="' + x.toFixed(1) + '" y="' + (h - 5) + '" text-anchor="middle">' + t + "</text>");
      });
    }

    svg.push("</svg>");
    el.innerHTML = svg.join("");
  }

  function renderBars(el, values, labels, opts) {
    opts = opts || {};
    var w = 720, h = opts.height || 200, pad = 22;
    var max = Math.max.apply(null, values) * 1.1;
    var slot = (w - pad * 2) / values.length;
    var bw = Math.min(26, slot * 0.52);
    var svg = ['<svg class="chart" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="' + (opts.alt || "柱状图") + '">'];

    [0.25, 0.5, 0.75, 1].forEach(function (r) {
      var y = pad + (1 - r) * (h - pad * 2);
      svg.push('<line class="chart__grid" x1="' + pad + '" y1="' + y.toFixed(1) + '" x2="' + (w - pad) + '" y2="' + y.toFixed(1) + '"/>');
    });

    values.forEach(function (v, i) {
      var bh = (v / max) * (h - pad * 2);
      var x = pad + i * slot + (slot - bw) / 2;
      var y = h - pad - bh;
      var cls = opts.highlight === i ? "chart__bar" : "chart__bar chart__bar--alt";
      svg.push('<rect class="' + cls + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2"/>');
      if (labels && labels[i]) {
        svg.push('<text class="chart__axis" x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - 5) + '" text-anchor="middle">' + labels[i] + "</text>");
      }
    });

    svg.push("</svg>");
    el.innerHTML = svg.join("");
  }

  function renderDonut(el, share, opts) {
    opts = opts || {};
    var size = 168, r = 62, cx = size / 2, cy = size / 2;
    var circ = 2 * Math.PI * r;
    var total = share.reduce(function (a, s) { return a + s.value; }, 0) || 1;
    var offset = 0;
    var svg = ['<svg class="donut" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="占比环图">'];
    svg.push('<circle class="donut__track" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke-width="14"/>');
    share.forEach(function (s) {
      var len = (s.value / total) * circ;
      svg.push(
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="14" ' +
        'stroke-dasharray="' + len.toFixed(2) + " " + (circ - len).toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + " " + cy + ')"/>'
      );
      offset += len;
    });
    var center = opts.total != null ? opts.total : total;
    var unit = opts.unit || "万次";
    svg.push('<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="24" font-weight="620" fill="#0d2135" font-family="Cascadia Mono, monospace">' + center + "</text>");
    svg.push('<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="11" fill="#6b8399">' + unit + "</text>");
    svg.push("</svg>");
    el.innerHTML = svg.join("");
  }

  function renderCharts() {
    var M = window.MOCK;
    if (!M) return;

    $$("[data-chart]").forEach(function (el) {
      var kind = el.getAttribute("data-chart");
      if (kind === "calls") renderArea(el, M.metrics.calls14, { alt: "近 14 天调用量趋势", labels: ["12-05", "", "12-07", "", "12-09", "", "12-11", "", "12-13", "", "12-15", "", "12-17", "12-18"] });
      if (kind === "latency") renderArea(el, M.metrics.latency14, { alt: "近 14 天平均延迟趋势", marks: false });
      if (kind === "tokens") renderBars(el, M.metrics.tokens14, ["12-05", "", "12-07", "", "12-09", "", "12-11", "", "12-13", "", "12-15", "", "12-17", "12-18"], { alt: "近 14 天 Token 消耗" });
      if (kind === "cost") renderBars(el, M.metrics.tokens14.slice(0, 10), ["40w", "41w", "42w", "43w", "44w", "45w", "46w", "47w", "48w", "49w"], { alt: "周成本分布", highlight: 9 });
      if (kind === "share") renderDonut(el, M.metrics.modelShare, { total: M.metrics.modelShareTotal, unit: "万次" });
      if (kind === "cost-share") renderDonut(el, M.metrics.costShare);
    });

    $$("[data-spark]").forEach(function (el) {
      var series = el.getAttribute("data-spark");
      var map = {
        calls: M.metrics.calls14.slice(8),
        latency: M.metrics.latency14.slice(8),
        tokens: M.metrics.tokens14.slice(8),
        agents: [2, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5]
      };
      var values = map[series] || map.calls;
      renderSpark(el, values, el.getAttribute("data-spark-color"));
    });
  }

  function renderSpark(el, values, color) {
    var w = 160, h = 28, pad = 2;
    var max = Math.max.apply(null, values);
    var min = Math.min.apply(null, values);
    var range = max - min || 1;
    var step = (w - pad * 2) / (values.length - 1);
    var pts = values.map(function (v, i) {
      return [pad + i * step, h - pad - ((v - min) / range) * (h - pad * 2)];
    });
    var line = pts.map(function (p, i) {
      return (i === 0 ? "M" : "L") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    }).join(" ");
    var stroke = color || "#1b6fd1";
    el.innerHTML =
      '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" style="width:100%;height:28px;display:block" aria-hidden="true">' +
      '<path d="' + line + '" fill="none" stroke="' + stroke + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</svg>";
  }

  /* ------------------------------------------------------------------
     11. 柱形排行（成本等）
     ------------------------------------------------------------------ */
  function initBarLists() {
    $$("[data-bar-list]").forEach(function (list) {
      var rows = $$(".bar-row__fill", list);
      var max = 0;
      rows.forEach(function (f) {
        max = Math.max(max, parseFloat(f.getAttribute("data-value") || "0"));
      });
      rows.forEach(function (f) {
        var v = parseFloat(f.getAttribute("data-value") || "0");
        f.style.width = (max ? (v / max) * 100 : 0).toFixed(1) + "%";
      });
    });
  }

  /* ------------------------------------------------------------------
     12. 当前时间注入
     ------------------------------------------------------------------ */
  function initClock() {
    var out = $("[data-clock]");
    if (!out) return;
    var now = new Date();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    out.textContent = now.getFullYear() + "-" + p(now.getMonth() + 1) + "-" + p(now.getDate()) + " " + p(now.getHours()) + ":" + p(now.getMinutes());
  }

  /* ------------------------------------------------------------------
     启动
     ------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", function () {
    initNavGroups();
    initTabs();
    initChips();
    initSearch();
    initRowSelect();
    initSwitches();
    initOverlays();
    initDropdowns();
    initMatrix();
    initBarLists();
    initClock();
    renderCharts();
  });
})();
