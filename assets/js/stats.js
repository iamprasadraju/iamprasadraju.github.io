(() => {
  "use strict";

  const root = document.querySelector(".stats-page");
  if (!root) return;

  const FONT = 'Menlo, Inconsolata, Consolas, "Roboto Mono", "Liberation Mono", "Courier New", monospace';
  const COLORS = {
    ink: "#24292f",
    muted: "#57606a",
    faint: "#8b949e",
    axis: "#d0d7de",
    grid: "#e6ebf1",
    added: "#0072b2",
    deleted: "#d55e00",
    net: "#009e73",
    purple: "#cc79a7",
    yellow: "#e69f00",
    sky: "#56b4e9",
    private: "#6e7781",
    other: "#a6adb4",
    boxFill: "#d9ebf6",
    total: "#e6ebf1",
    white: "#ffffff"
  };
  const PROJECT_PALETTE = [
    COLORS.added,
    COLORS.deleted,
    COLORS.net,
    COLORS.purple,
    COLORS.yellow,
    COLORS.sky,
    "#117733",
    "#882255",
    "#44aa99",
    "#ddcc77",
    "#332288",
    "#aa4499"
  ];
  const HEAT_COLORS = ["#f2f5f7", "#d9ebf6", "#a8d3ec", "#69b3da", "#2a8bc2", "#0072b2", "#004f7a"];
  const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const RANGE_KEYS = ["7d", "30d", "12m"];
  const RANGE_META = {
    "7d": { label: "7d", name: "last 7 days", xFormat: "%b %-d", tickCount: 7 },
    "30d": { label: "30d", name: "last 30 days", xFormat: "%b %-d", tickCount: 5 },
    "12m": { label: "12m", name: "last 12 months", xFormat: "%b %Y", tickCount: 5 }
  };
  const EMBED_OPTIONS = { actions: false, renderer: "svg", tooltip: true };

  const integerFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const decimalFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const ratioFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const percentFormatter = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const monthDayFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const monthDayYearFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
  const weekdayMonthDayFormatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
  const longMonthYearFormatter = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

  let stats = null;
  let activeRange = "12m";
  let renderGeneration = 0;
  const activeViews = [];
  const tabElements = Array.from(root.querySelectorAll(".stats-range-tab"));

  const toNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };

  const formatInteger = (value) => integerFormatter.format(toNumber(value));
  const formatDecimal = (value) => decimalFormatter.format(toNumber(value));
  const formatRatio = (value) => ratioFormatter.format(toNumber(value));
  const formatPercent = (fraction) => percentFormatter.format(toNumber(fraction));

  const formatSigned = (value, formatter = integerFormatter) => {
    const number = toNumber(value);
    if (number > 0) return `+${formatter.format(number)}`;
    if (number < 0) return `-${formatter.format(Math.abs(number))}`;
    return formatter.format(0);
  };

  const isHttpUrl = (value) => typeof value === "string" && /^https?:\/\//i.test(value);

  const pluralize = (count, singular, plural = `${singular}s`) => {
    const number = toNumber(count);
    return `${formatInteger(number)} ${Math.abs(number) === 1 ? singular : plural}`;
  };

  const parseIsoDate = (iso) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!match) return new Date(NaN);
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };

  const shiftIsoDate = (iso, days) => {
    const date = parseIsoDate(iso);
    if (Number.isNaN(date.getTime())) return iso;
    date.setDate(date.getDate() + days);
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  const localDateTime = (iso) => `${iso}T00:00:00`;

  const safeFormat = (formatter, iso, fallback = "") => {
    const date = parseIsoDate(iso);
    return Number.isNaN(date.getTime()) ? fallback : formatter.format(date);
  };

  const formatDay = (iso, rangeKey) => {
    if (rangeKey === "12m") return safeFormat(monthDayYearFormatter, iso, String(iso || ""));
    return safeFormat(weekdayMonthDayFormatter, iso, String(iso || ""));
  };

  const formatBucketPeriod = (bucket, rangeKey) => {
    if (!bucket) return "";
    if (rangeKey === "30d") {
      return `Week of ${safeFormat(monthDayFormatter, bucket.start, String(bucket.start || ""))}`;
    }
    if (rangeKey === "12m") {
      return safeFormat(longMonthYearFormatter, bucket.start, String(bucket.start || ""));
    }
    return safeFormat(weekdayMonthDayFormatter, bucket.start, String(bucket.start || ""));
  };

  const formatDateRange = (startIso, endIso) => {
    const start = parseIsoDate(startIso);
    const end = parseIsoDate(endIso);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return `${startIso || ""} – ${endIso || ""}`;
    }
    if (start.getFullYear() === end.getFullYear()) {
      return `${monthDayFormatter.format(start)} – ${monthDayYearFormatter.format(end)}`;
    }
    return `${monthDayYearFormatter.format(start)} – ${monthDayYearFormatter.format(end)}`;
  };

  const formatGenerated = (iso, timezone) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso || "");
    const options = {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short"
    };
    try {
      return new Intl.DateTimeFormat("en-US", { ...options, timeZone: timezone || "UTC" }).format(date);
    } catch {
      return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(date);
    }
  };

  const formatHourRange = (hour) => {
    const value = Math.max(0, Math.min(23, Math.round(toNumber(hour))));
    const label = String(value).padStart(2, "0");
    return `${label}:00–${label}:59`;
  };

  const buildBuckets = (sourceStats, win) => {
    const activeBuckets = Array.isArray(win.activeBuckets) ? win.activeBuckets : [];
    const daily = Array.isArray(sourceStats.daily) ? sourceStats.daily : [];
    const byDate = new Map(daily.map((day) => [day.date, day]));
    return activeBuckets.map((bucket) => {
      let additions = 0;
      let deletions = 0;
      let commits = 0;
      let rollingNet = 0;
      let rollingDays = 0;
      const dayCount = Math.max(0, Math.round(toNumber(bucket.days)));
      for (let offset = 0; offset < dayCount; offset += 1) {
        const day = byDate.get(shiftIsoDate(bucket.start, offset));
        if (!day) continue;
        additions += toNumber(day.additions);
        deletions += toNumber(day.deletions);
        commits += toNumber(day.commits);
        rollingNet += toNumber(day.rolling7Net);
        rollingDays += 1;
      }
      return {
        ...bucket,
        days: dayCount,
        activeDays: toNumber(bucket.active_days),
        commits: rollingDays ? commits : toNumber(bucket.commits),
        additions,
        deletions,
        net: additions - deletions,
        rollingNet: rollingDays ? rollingNet / rollingDays : 0
      };
    });
  };

  const chartConfig = () => ({
    font: FONT,
    view: { stroke: null },
    axis: {
      domainColor: COLORS.axis,
      domainWidth: 1,
      gridColor: COLORS.grid,
      gridWidth: 1,
      labelColor: COLORS.muted,
      labelFont: FONT,
      labelFontSize: 9,
      labelLimit: 160,
      labelPadding: 4,
      tickColor: COLORS.axis,
      tickSize: 3,
      titleColor: COLORS.muted,
      titleFont: FONT,
      titleFontSize: 9,
      titleFontWeight: 600,
      titlePadding: 8
    },
    axisX: { grid: false },
    axisY: { grid: true },
    legend: {
      labelColor: COLORS.muted,
      labelFont: FONT,
      labelFontSize: 8.5,
      labelLimit: 135,
      labelPadding: 2,
      titleColor: COLORS.muted,
      titleFont: FONT,
      titleFontSize: 9,
      titleFontWeight: 600,
      titlePadding: 6,
      symbolSize: 70,
      symbolStrokeWidth: 0,
      orient: "bottom",
      direction: "horizontal",
      columnPadding: 10,
      rowPadding: 3
    },
    range: { category: PROJECT_PALETTE }
  });

  const chartSpec = (height, layers, encoding) => ({
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width: "container",
    height,
    autosize: { type: "fit-x", contains: "padding" },
    background: "transparent",
    config: chartConfig(),
    resolve: { scale: { x: "shared", y: "shared" } },
    ...(encoding ? { encoding } : {}),
    layer: layers
  });

  const emptyChart = (message) => ({ empty: true, message });
  const tip = (field, title) => ({ field, type: "nominal", title });

  const projectColorMap = (series) => {
    const colors = new Map();
    let paletteIndex = 0;
    for (const entry of series) {
      const label = entry.label || entry.key;
      if (entry.private || entry.key === "__private__") {
        colors.set(label, COLORS.private);
      } else if (entry.key === "__other__") {
        colors.set(label, COLORS.other);
      } else {
        colors.set(label, PROJECT_PALETTE[paletteIndex % PROJECT_PALETTE.length]);
        paletteIndex += 1;
      }
    }
    return colors;
  };

  const buildVelocity = ({ win, rangeKey, buckets }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0) {
      return emptyChart("No matching handwritten-code commits in this window.");
    }
    const labels = buckets.map((bucket) => bucket.label);
    const barRows = [];
    const lineRows = buckets.map((bucket) => {
      const period = formatBucketPeriod(bucket, rangeKey);
      const additions = toNumber(bucket.additions);
      const deletions = toNumber(bucket.deletions);
      const commits = toNumber(bucket.commits);
      const net = additions - deletions;
      const common = {
        bucket: bucket.label,
        period,
        additionsText: formatInteger(additions),
        deletionsText: formatInteger(deletions),
        commitsText: formatInteger(commits),
        netText: formatSigned(net),
        rollingText: formatSigned(toNumber(bucket.rollingNet), ratioFormatter)
      };
      if (additions > 0) {
        barRows.push({ ...common, value: additions, kind: "Added" });
      }
      if (deletions > 0) {
        barRows.push({ ...common, value: -deletions, kind: "Deleted" });
      }
      return { ...common, value: toNumber(bucket.rollingNet) };
    });
    if (!barRows.length && !lineRows.some((row) => row.value !== 0)) {
      return emptyChart("No handwritten lines changed in this window.");
    }

    const xAxis = {
      title: null,
      labelAngle: rangeKey === "12m" ? -35 : 0,
      labelLimit: 72,
      labelFontSize: 8.5,
      labelPadding: 4,
      ticks: false
    };
    const yAxis = {
      title: "handwritten lines / bucket",
      format: "~s",
      tickCount: 4,
      grid: true
    };
    const encoding = {
      x: {
        field: "bucket",
        type: "ordinal",
        scale: { domain: labels, paddingInner: 0.22, paddingOuter: 0.12 },
        axis: xAxis
      },
      y: {
        field: "value",
        type: "quantitative",
        scale: { zero: true, nice: true },
        axis: yAxis
      }
    };
    const layers = [];

    if (barRows.length) {
      layers.push({
        data: { values: barRows },
        mark: {
          type: "bar",
          opacity: 0.9,
          cornerRadius: 2,
          size: { expr: "min(36, bandwidth('x') * 0.55)" }
        },
        encoding: {
          color: {
            field: "kind",
            type: "nominal",
            scale: { domain: ["Added", "Deleted"], range: [COLORS.added, COLORS.deleted] },
            legend: null
          },
          tooltip: [
            tip("period", "Period"),
            tip("commitsText", "Commits"),
            tip("additionsText", "Lines added"),
            tip("deletionsText", "Lines deleted"),
            tip("netText", "Net")
          ]
        }
      });
    }

    layers.push({
      data: { values: lineRows },
      mark: {
        type: "line",
        color: COLORS.net,
        strokeWidth: 2,
        strokeCap: "round",
        strokeJoin: "round",
        interpolate: "monotone"
      }
    });

    layers.push({
      data: { values: lineRows },
      mark: { type: "point", filled: true, color: COLORS.net, size: 44, opacity: 0.95 },
      encoding: {
        tooltip: [
          tip("period", "Period"),
          tip("rollingText", "7-day net avg"),
          tip("commitsText", "Commits"),
          tip("additionsText", "Lines added"),
          tip("deletionsText", "Lines deleted")
        ]
      }
    });

    return chartSpec(226, layers, encoding);
  };

  const buildCumulative = ({ stats: sourceStats, win, rangeKey }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0) {
      return emptyChart("No cumulative handwritten-line activity in this window.");
    }
    const daily = Array.isArray(sourceStats.daily) ? sourceStats.daily : [];
    const days = daily.filter((day) => day.date >= win.start && day.date <= win.end);
    if (!days.length) return emptyChart("No cumulative handwritten-line activity in this window.");

    let totalAdditions = 0;
    let totalDeletions = 0;
    const rows = days.map((day) => {
      totalAdditions += toNumber(day.additions);
      totalDeletions += toNumber(day.deletions);
      const net = totalAdditions - totalDeletions;
      return {
        date: localDateTime(day.date),
        value: net,
        period: formatDay(day.date, rangeKey),
        netText: formatSigned(net),
        totalAddedText: formatInteger(totalAdditions),
        totalDeletedText: formatInteger(totalDeletions),
        commitsText: formatInteger(day.commits)
      };
    });
    if (totalAdditions === 0 && totalDeletions === 0) {
      return emptyChart("No cumulative handwritten-line activity in this window.");
    }

    const showPoints = rows.length <= 45;
    const xAxis = {
      title: null,
      format: RANGE_META[rangeKey].xFormat,
      tickCount: RANGE_META[rangeKey].tickCount,
      labelAngle: 0,
      labelOverlap: true,
      labelLimit: 64,
      labelFontSize: 8.5
    };
    const yAxis = {
      title: "cumulative net lines",
      format: "~s",
      tickCount: 4,
      grid: true
    };
    const encoding = {
      x: {
        field: "date",
        type: "temporal",
        scale: { nice: false },
        axis: xAxis
      },
      y: {
        field: "value",
        type: "quantitative",
        scale: { zero: true, nice: true },
        axis: yAxis
      }
    };
    const tooltip = [
      tip("period", "Date"),
      tip("netText", "Cumulative net"),
      tip("totalAddedText", "Total added"),
      tip("totalDeletedText", "Total deleted"),
      tip("commitsText", "Commits that day")
    ];
    const layers = [
      {
        data: { values: rows },
        mark: { type: "area", color: COLORS.net, opacity: 0.13, line: false, interpolate: "monotone" }
      },
      {
        data: { values: rows },
        mark: {
          type: "line",
          color: COLORS.net,
          strokeWidth: 2,
          strokeCap: "round",
          strokeJoin: "round",
          interpolate: "monotone"
        }
      },
      {
        data: { values: rows },
        mark: {
          type: "point",
          filled: true,
          color: COLORS.net,
          size: showPoints ? 46 : 64,
          opacity: showPoints ? 0.95 : 0.001
        },
        encoding: { tooltip }
      }
    ];

    return chartSpec(226, layers, encoding);
  };

  const buildCommitSize = ({ win, rangeKey }) => {
    const boxes = Array.isArray(win.commitBoxes) ? win.commitBoxes : [];
    if (!win.summary || toNumber(win.summary.commits) <= 0 || !boxes.length) {
      return emptyChart("No commit-size data in this window.");
    }
    const labels = (Array.isArray(win.activeBuckets) && win.activeBuckets.length ? win.activeBuckets : boxes).map(
      (bucket) => bucket.label
    );
    const positiveValues = [];
    for (const box of boxes) {
      const values = [
        box.q1,
        box.q3,
        box.median,
        box.whiskerLow,
        box.whiskerHigh,
        ...(Array.isArray(box.outliers) ? box.outliers : [])
      ];
      for (const value of values) {
        const number = toNumber(value);
        if (number > 0) positiveValues.push(number);
      }
    }
    if (!positiveValues.length) return emptyChart("No commit-size data in this window.");

    const minValue = Math.min(...positiveValues);
    const maxValue = Math.max(...positiveValues);
    let lowExp = Math.floor(Math.log10(minValue));
    let highExp = Math.ceil(Math.log10(maxValue));
    if (Math.pow(10, highExp) <= maxValue) highExp += 1;
    const domainLow = Math.pow(10, lowExp);
    const domainHigh = Math.pow(10, highExp);
    const multipliers = highExp - lowExp <= 2 ? [1, 2, 5] : [1];
    const ticks = [];
    for (let exp = lowExp; exp <= highExp; exp += 1) {
      for (const multiplier of multipliers) {
        const value = multiplier * Math.pow(10, exp);
        if (value >= domainLow - 1e-9 && value <= domainHigh + 1e-9) {
          ticks.push(Number(value.toPrecision(6)));
        }
      }
    }

    const whiskerRows = [];
    const boxRows = [];
    const medianRows = [];
    const outlierRows = [];
    for (const box of boxes) {
      const q1 = toNumber(box.q1);
      const q3 = toNumber(box.q3);
      const median = toNumber(box.median);
      const low = toNumber(box.whiskerLow);
      const high = toNumber(box.whiskerHigh);
      const outliers = Array.isArray(box.outliers) ? box.outliers.map(toNumber) : [];
      const common = {
        label: box.label,
        period: formatBucketPeriod(box, rangeKey),
        commitsText: formatInteger(box.count),
        q1Text: formatDecimal(q1),
        medianText: formatDecimal(median),
        q3Text: formatDecimal(q3),
        whiskersText: `${formatDecimal(low)} – ${formatDecimal(high)}`,
        outliersText: outliers.length ? outliers.map(formatInteger).join(", ") : "None"
      };
      whiskerRows.push({ ...common, low, high });
      boxRows.push({ ...common, low: q1, high: q3 });
      medianRows.push({ ...common, low: median, high: median });
      for (const outlier of outliers) {
        outlierRows.push({
          label: box.label,
          low: outlier,
          period: common.period,
          valueText: formatInteger(outlier)
        });
      }
    }

    const xAxis = {
      title: null,
      labelAngle: rangeKey === "12m" ? -35 : 0,
      labelLimit: 72,
      labelFontSize: 8.5,
      labelPadding: 4,
      ticks: false
    };
    const yAxis = {
      title: "lines changed / commit (log)",
      values: ticks,
      format: "~s",
      grid: true
    };
    const encoding = {
      x: {
        field: "label",
        type: "ordinal",
        scale: { domain: labels, paddingInner: 0.24, paddingOuter: 0.12 },
        axis: xAxis
      },
      y: {
        field: "low",
        type: "quantitative",
        scale: { type: "log", domain: [domainLow, domainHigh], base: 10, nice: false },
        axis: yAxis
      }
    };
    const boxTooltip = [
      tip("period", "Period"),
      tip("commitsText", "Commits"),
      tip("q1Text", "Q1"),
      tip("medianText", "Median"),
      tip("q3Text", "Q3"),
      tip("whiskersText", "Whiskers"),
      tip("outliersText", "Outliers")
    ];
    const barSize = { expr: "min(30, bandwidth('x') * 0.42)" };
    const medianSize = { expr: "min(30, bandwidth('x') * 0.48)" };

    const layers = [
      {
        data: { values: whiskerRows },
        mark: { type: "rule", color: COLORS.faint, strokeWidth: 1.1, opacity: 0.8 },
        encoding: {
          y2: { field: "high" },
          tooltip: boxTooltip
        }
      },
      {
        data: { values: boxRows },
        mark: {
          type: "bar",
          fill: COLORS.boxFill,
          stroke: COLORS.added,
          strokeWidth: 1.1,
          cornerRadius: 1,
          size: barSize
        },
        encoding: {
          y2: { field: "high" },
          tooltip: boxTooltip
        }
      },
      {
        data: { values: medianRows },
        mark: {
          type: "tick",
          orient: "horizontal",
          color: COLORS.ink,
          thickness: 2,
          size: medianSize,
          opacity: 0.95
        },
        encoding: {
          tooltip: boxTooltip
        }
      }
    ];

    if (outlierRows.length) {
      layers.push({
        data: { values: outlierRows },
        mark: {
          type: "point",
          filled: true,
          fill: COLORS.white,
          stroke: COLORS.ink,
          strokeWidth: 1.1,
          size: 30,
          opacity: 0.85
        },
        encoding: {
          tooltip: [tip("period", "Period"), tip("valueText", "Lines changed")]
        }
      });
    }

    return chartSpec(214, layers, encoding);
  };

  const buildHeatmap = ({ stats: sourceStats, win }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0) {
      return emptyChart("No commits in this window to plot by hour.");
    }
    const raw = Array.isArray(win.heatmap) ? win.heatmap : [];
    const rows = [];
    let maxCount = 0;
    for (let day = 0; day < 7; day += 1) {
      const hours = Array.isArray(raw[day]) ? raw[day] : [];
      for (let hour = 0; hour < 24; hour += 1) {
        const count = toNumber(hours[hour]);
        if (count > maxCount) maxCount = count;
        rows.push({
          day: DAY_SHORT[day],
          hour: String(hour).padStart(2, "0"),
          count,
          period: `${DAY_LONG[day]} · ${formatHourRange(hour)}`,
          countText: formatInteger(count)
        });
      }
    }
    if (maxCount <= 0) return emptyChart("No commits in this window to plot by hour.");

    const hourDomain = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
    const timezone = (sourceStats.meta && sourceStats.meta.timezone) || "UTC";
    const layer = {
      data: { values: rows },
      mark: { type: "rect", cornerRadius: 2 },
      encoding: {
        x: {
          field: "hour",
          type: "ordinal",
          scale: { domain: hourDomain, paddingInner: 0.08, paddingOuter: 0.03 },
          axis: {
            title: `hour of day (${timezone})`,
            labelAngle: 0,
            labelFontSize: 8.5,
            labelPadding: 4,
            ticks: false,
            labelExpr: "datum.value % 3 === 0 ? datum.label : ''"
          }
        },
        y: {
          field: "day",
          type: "ordinal",
          scale: { domain: DAY_SHORT, paddingInner: 0.1, paddingOuter: 0.04 },
          axis: {
            title: null,
            labelAngle: 0,
            labelFontSize: 8.5,
            labelPadding: 4,
            ticks: false,
            domain: false,
            grid: false
          }
        },
        color: {
          field: "count",
          type: "quantitative",
          scale: { domain: [0, maxCount], range: HEAT_COLORS, clamp: true },
          legend: {
            title: "commits",
            orient: "bottom",
            direction: "horizontal",
            gradientLength: 140,
            gradientThickness: 8,
            values: [0, maxCount],
            format: "d"
          }
        },
        tooltip: [tip("period", "Local time"), tip("countText", "Commits")]
      }
    };

    return chartSpec(190, [layer]);
  };

  const buildLanguages = ({ win }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0) {
      return emptyChart("No language activity in this window.");
    }
    const languages = Array.isArray(win.languages) ? win.languages : [];
    const labels = languages.map((entry) => entry.language);
    const rows = [];
    for (const language of languages) {
      const additions = toNumber(language.additions);
      const deletions = toNumber(language.deletions);
      const commits = toNumber(language.commits);
      const common = {
        language: language.language,
        additionsText: formatInteger(additions),
        deletionsText: formatInteger(deletions),
        netText: formatSigned(additions - deletions),
        commitsText: formatInteger(commits)
      };
      if (additions > 0) rows.push({ ...common, value: additions, kind: "Added" });
      if (deletions > 0) rows.push({ ...common, value: -deletions, kind: "Deleted" });
    }
    if (!rows.length) return emptyChart("No language changes in this window.");

    const height = Math.min(430, Math.max(190, labels.length * 32 + 50));
    const barLayer = {
      data: { values: rows },
      mark: {
        type: "bar",
        cornerRadius: 2,
        size: { expr: "min(24, bandwidth('y') * 0.55)" }
      },
      encoding: {
        x: {
          field: "value",
          type: "quantitative",
          stack: null,
          scale: { zero: true, nice: true },
          axis: {
            title: "lines changed",
            grid: true,
            tickCount: 5,
            format: "~s",
            labelExpr: "format(abs(datum.value), '~s')"
          }
        },
        y: {
          field: "language",
          type: "ordinal",
          scale: { domain: labels, paddingInner: 0.26, paddingOuter: 0.08 },
          axis: {
            title: null,
            labelAngle: 0,
            labelLimit: 150,
            labelFontSize: 9,
            labelPadding: 6,
            ticks: false,
            domain: false,
            grid: false
          }
        },
        color: {
          field: "kind",
          type: "nominal",
          scale: { domain: ["Added", "Deleted"], range: [COLORS.added, COLORS.deleted] },
          legend: null
        },
        tooltip: [
          tip("language", "Language"),
          tip("additionsText", "Lines added"),
          tip("deletionsText", "Lines deleted"),
          tip("netText", "Net"),
          tip("commitsText", "Commits")
        ]
      }
    };
    const zeroLayer = {
      data: { values: labels.map((language) => ({ language })) },
      mark: { type: "rule", color: COLORS.faint, strokeWidth: 1, opacity: 0.65 },
      encoding: { x: { datum: 0 } }
    };

    return chartSpec(height, [barLayer, zeroLayer]);
  };

  const buildFocusTimeline = ({ win, rangeKey, buckets }) => {
    const focus = win.focus || {};
    const series = Array.isArray(focus.series) ? focus.series : [];
    const points = Array.isArray(focus.points) ? focus.points : [];
    if (!series.length || !points.length || !win.summary || toNumber(win.summary.additions) <= 0) {
      return emptyChart("No repository focus data in this window.");
    }
    const labels = buckets.map((bucket) => bucket.label);
    const bucketByLabel = new Map(buckets.map((bucket) => [bucket.label, bucket]));
    const seriesLabels = series.map((entry) => entry.label || entry.key);
    const seriesIndexByKey = new Map(series.map((entry, index) => [entry.key, index]));
    const totals = new Map(labels.map((label) => [label, new Array(series.length).fill(0)]));
    for (const point of points) {
      const bucketTotals = totals.get(point.bucket);
      if (!bucketTotals) continue;
      let index = seriesIndexByKey.get(point.key);
      if (index === undefined) index = seriesLabels.indexOf(point.series);
      if (index === undefined || index < 0) continue;
      bucketTotals[index] += toNumber(point.additions);
    }

    const colorByLabel = projectColorMap(series);
    const domainColors = seriesLabels.map((label) => colorByLabel.get(label) || COLORS.other);
    const rows = [];
    let totalAdditions = 0;
    for (const label of labels) {
      const bucket = bucketByLabel.get(label);
      const period = formatBucketPeriod(bucket, rangeKey);
      const values = totals.get(label);
      let running = 0;
      for (let index = 0; index < values.length; index += 1) {
        const additions = values[index];
        const startValue = running;
        const endValue = running + additions;
        running = endValue;
        totalAdditions += additions;
        rows.push({
          bucket: label,
          series: seriesLabels[index],
          seriesLabel: seriesLabels[index],
          value: endValue,
          startValue,
          endValue,
          additions,
          period,
          additionsText: formatInteger(additions)
        });
      }
    }
    if (totalAdditions <= 0) return emptyChart("No added handwritten lines by repository in this window.");

    const xAxis = {
      title: null,
      labelAngle: rangeKey === "12m" ? -35 : 0,
      labelLimit: 72,
      labelFontSize: 8.5,
      labelPadding: 4,
      ticks: false
    };
    const yAxis = {
      title: "lines added / bucket",
      format: "~s",
      tickCount: 4,
      grid: true
    };
    const encoding = {
      x: {
        field: "bucket",
        type: "ordinal",
        scale: { domain: labels, paddingInner: 0, paddingOuter: 0.02 },
        axis: xAxis
      },
      y: {
        field: "value",
        type: "quantitative",
        stack: null,
        scale: { zero: true, nice: true },
        axis: yAxis
      },
      y2: { field: "startValue" }
    };
    const overlayRows = rows.filter((row) => row.additions > 0);
    const layers = [
      {
        data: { values: rows },
        mark: { type: "area", opacity: 0.88, line: false, interpolate: "monotone" },
        encoding: {
          color: {
            field: "series",
            type: "nominal",
            scale: { domain: seriesLabels, range: domainColors },
            legend: {
              title: null,
              orient: "bottom",
              direction: "horizontal",
              columns: 2,
              labelLimit: 135,
              symbolType: "square",
              symbolSize: 84,
              columnPadding: 12,
              rowPadding: 2
            }
          }
        }
      },
      {
        data: { values: overlayRows },
        mark: {
          type: "bar",
          fill: COLORS.ink,
          opacity: 0.001,
          size: { expr: "bandwidth('x')" }
        },
        encoding: {
          tooltip: [tip("period", "Period"), tip("seriesLabel", "Repository"), tip("additionsText", "Lines added")]
        }
      }
    ];

    return chartSpec(260, layers, encoding);
  };

  const buildRepos = ({ win }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0) {
      return emptyChart("No repository activity in this window.");
    }
    const repos = Array.isArray(win.repos) ? win.repos : [];
    if (!repos.length) return emptyChart("No repository activity in this window.");

    const makeRow = ({ name, href, additions, deletions, commits, lastCommit, group, scope }) => ({
      name,
      additions,
      group,
      href: isHttpUrl(href) ? href : null,
      additionsText: formatInteger(additions),
      deletedText: formatInteger(deletions),
      commitsText: formatInteger(commits),
      lastCommitText: lastCommit ? safeFormat(monthDayYearFormatter, lastCommit, "—") : "—",
      scope
    });

    const top = repos.slice(0, 10);
    const rest = repos.slice(10);
    const rows = top.map((repo) => {
      const isPrivate = repo.private === true || repo.key === "__private__";
      const isOther = repo.key === "__other__";
      const name = isPrivate ? "Private repositories" : isOther ? "Other repositories" : repo.name || repo.key || "Unnamed repository";
      const group = isPrivate ? "Private" : isOther ? "Other" : "Public";
      return makeRow({
        name,
        href: isPrivate || isOther ? null : repo.url,
        additions: toNumber(repo.additions),
        deletions: toNumber(repo.deletions),
        commits: toNumber(repo.commits),
        lastCommit: repo.last_commit,
        group,
        scope: isPrivate ? "Private aggregate" : isOther ? "Grouped repositories" : "Public repository"
      });
    });

    if (rest.length) {
      const additions = rest.reduce((sum, repo) => sum + toNumber(repo.additions), 0);
      const deletions = rest.reduce((sum, repo) => sum + toNumber(repo.deletions), 0);
      const commits = rest.reduce((sum, repo) => sum + toNumber(repo.commits), 0);
      const lastCommit = rest.reduce((latest, repo) => {
        if (!repo.last_commit) return latest;
        if (!latest || repo.last_commit > latest) return repo.last_commit;
        return latest;
      }, null);
      rows.push(
        makeRow({
          name: "Other repositories",
          href: null,
          additions,
          deletions,
          commits,
          lastCommit,
          group: "Other",
          scope: `${pluralize(rest.length, "repository", "repositories")} grouped`
        })
      );
    }
    if (!rows.length || rows.every((row) => row.additions <= 0)) {
      return emptyChart("No repository activity in this window.");
    }

    const seenNames = new Set();
    for (const row of rows) {
      let uniqueName = row.name;
      let suffix = 2;
      while (seenNames.has(uniqueName)) {
        uniqueName = `${row.name} (${suffix})`;
        suffix += 1;
      }
      row.name = uniqueName;
      seenNames.add(uniqueName);
    }
    const names = rows.map((row) => row.name);
    const height = Math.max(140, Math.min(420, rows.length * 28 + 40));

    const layer = {
      data: { values: rows },
      mark: {
        type: "bar",
        cornerRadius: 2,
        opacity: 0.92,
        size: { expr: "min(20, bandwidth('y') * 0.62)" }
      },
      encoding: {
        x: {
          field: "additions",
          type: "quantitative",
          stack: null,
          scale: { zero: true, nice: true },
          axis: { title: "lines added", format: "~s", tickCount: 4, grid: true }
        },
        y: {
          field: "name",
          type: "ordinal",
          scale: { domain: names, paddingInner: 0.28, paddingOuter: 0.08 },
          axis: {
            title: null,
            labelAngle: 0,
            labelLimit: 170,
            labelFontSize: 9,
            labelPadding: 6,
            ticks: false,
            domain: false,
            grid: false
          }
        },
        color: {
          field: "group",
          type: "nominal",
          scale: {
            domain: ["Public", "Private", "Other"],
            range: [COLORS.added, COLORS.private, COLORS.other]
          },
          legend: null
        },
        tooltip: [
          tip("name", "Repository"),
          tip("additionsText", "Lines added"),
          tip("deletedText", "Lines deleted"),
          tip("commitsText", "Commits"),
          tip("lastCommitText", "Last commit"),
          tip("scope", "Scope")
        ]
      }
    };

    return chartSpec(height, [layer]);
  };

  const buildConsistency = ({ win, rangeKey, buckets }) => {
    if (!win.summary || toNumber(win.summary.commits) <= 0 || !buckets.length) {
      return emptyChart("No active days to show in this window.");
    }
    const labels = buckets.map((bucket) => bucket.label);
    const rows = buckets.map((bucket) => {
      const total = toNumber(bucket.days);
      const active = Math.min(total, Math.max(0, toNumber(bucket.activeDays)));
      return {
        bucket: bucket.label,
        total,
        active,
        period: formatBucketPeriod(bucket, rangeKey),
        activeText: formatInteger(active),
        totalText: formatInteger(total),
        commitsText: formatInteger(bucket.commits),
        rateText: formatPercent(total > 0 ? active / total : 0)
      };
    });
    const tooltip = () => [
      tip("period", "Period"),
      tip("activeText", "Active days"),
      tip("totalText", "Days tracked"),
      tip("commitsText", "Commits"),
      tip("rateText", "Active rate")
    ];
    const xAxis = {
      title: null,
      labelAngle: rangeKey === "12m" ? -35 : 0,
      labelLimit: 72,
      labelFontSize: 8.5,
      labelPadding: 4,
      ticks: false
    };
    const yAxis = {
      title: "days",
      format: ".0f",
      tickMinStep: 1,
      tickCount: 4,
      grid: true
    };
    const encoding = {
      x: {
        field: "bucket",
        type: "ordinal",
        scale: { domain: labels, paddingInner: 0.22, paddingOuter: 0.12 },
        axis: xAxis
      },
      y: {
        field: "value",
        type: "quantitative",
        scale: { zero: true, nice: true },
        axis: yAxis
      }
    };
    const barSize = { expr: "min(36, bandwidth('x') * 0.58)" };
    const layers = [
      {
        data: { values: rows.map((row) => ({ ...row, value: row.total })) },
        mark: { type: "bar", color: COLORS.total, cornerRadius: 2, size: barSize },
        encoding: {
          tooltip: tooltip()
        }
      },
      {
        data: { values: rows.map((row) => ({ ...row, value: row.active })) },
        mark: { type: "bar", color: COLORS.added, opacity: 0.92, cornerRadius: 2, size: barSize },
        encoding: {
          tooltip: tooltip()
        }
      }
    ];

    return chartSpec(216, layers, encoding);
  };

  const CHART_REGISTRY = [
    { id: "chart-velocity", build: buildVelocity },
    { id: "chart-cumulative", build: buildCumulative },
    { id: "chart-commit-size", build: buildCommitSize },
    { id: "chart-coding-hours", build: buildHeatmap },
    { id: "chart-languages", build: buildLanguages },
    { id: "chart-focus-timeline", build: buildFocusTimeline },
    { id: "chart-repos", build: buildRepos },
    { id: "chart-consistency", build: buildConsistency }
  ];

  const setText = (selector, value) => {
    const element = root.querySelector(selector);
    if (element) element.textContent = value;
  };

  const updateKpis = (win) => {
    const summary = win.summary || {};
    const additions = toNumber(summary.additions);
    const deletions = toNumber(summary.deletions);
    const net = additions - deletions;
    const totalChanged = additions + deletions;
    const deletedFraction = totalChanged > 0 ? deletions / totalChanged : 0;
    const activeDays = toNumber(summary.active_days);
    const totalDays = toNumber(summary.total_days);
    const activeFraction = totalDays > 0 ? activeDays / totalDays : 0;
    const commits = toNumber(summary.commits);
    const medianCommit = toNumber(summary.median_commit_size);
    const commitsPerWeek = toNumber(summary.avg_commits_per_week);
    const currentStreak = toNumber(summary.current_streak);
    const longestStreak = toNumber(summary.longest_streak);

    setText('[data-kpi="added"]', formatInteger(additions));
    setText('[data-kpi-detail="added"]', pluralize(commits, "commit"));
    setText('[data-kpi="deleted"]', formatInteger(deletions));
    setText('[data-kpi-detail="deleted"]', `${formatPercent(deletedFraction)} of changed lines`);
    setText('[data-kpi="net"]', formatSigned(net));
    setText('[data-kpi-detail="net"]', `median commit ${formatDecimal(medianCommit)} lines`);
    setText('[data-kpi="commits"]', formatInteger(commits));
    setText('[data-kpi-detail="commits"]', `${formatRatio(commitsPerWeek)} / week`);
    setText('[data-kpi="active-days"]', formatInteger(activeDays));
    setText('[data-kpi-detail="active-days"]', `${formatPercent(activeFraction)} of ${pluralize(totalDays, "day")}`);
    setText('[data-kpi="streak"]', formatInteger(longestStreak));
    setText('[data-kpi-detail="streak"]', `current streak ${pluralize(currentStreak, "day")}`);

    const netCard = root.querySelector(".stats-kpi--net");
    if (netCard) netCard.classList.toggle("is-negative", net < 0);

    setText('[data-stat="active-rate"]', formatPercent(activeFraction));
    setText('[data-stat="current-streak"]', pluralize(currentStreak, "day"));
    setText('[data-stat="longest-streak"]', pluralize(longestStreak, "day"));
    setText('[data-stat="commits-week"]', formatRatio(commitsPerWeek));
  };

  const updateRangeMeta = (win, rangeKey) => {
    const meta = stats.meta || {};
    const info = RANGE_META[rangeKey];
    setText('[data-stat="window-dates"]', formatDateRange(win.start, win.end));
    setText(
      '[data-stat="window-note"]',
      `${info.name} · ${pluralize(meta.repositories_analyzed, "repo")}`
    );
    for (const element of root.querySelectorAll('[data-stat="section-range"]')) {
      element.textContent = info.label;
    }
    const panel = document.getElementById("stats-panels");
    if (panel) panel.setAttribute("aria-labelledby", `range-tab-${rangeKey}`);
  };

  const updateGenerated = () => {
    const time = root.querySelector('[data-stat="generated"]');
    if (!time) return;
    const iso = time.getAttribute("datetime") || (stats.meta && stats.meta.generated_at) || "";
    time.textContent = formatGenerated(iso, stats.meta && stats.meta.timezone);
  };

  const announceRange = (win, rangeKey) => {
    const status = root.querySelector('[data-stat="range-status"]');
    if (!status) return;
    const summary = win.summary || {};
    const info = RANGE_META[rangeKey];
    status.textContent = `${info.name}: ${pluralize(summary.commits, "commit")}, ${formatInteger(
      summary.additions
    )} lines added, ${pluralize(summary.active_days, "active day")}.`;
  };

  const showChartMessage = (container, message, state = "empty") => {
    container.replaceChildren();
    const note = document.createElement("p");
    note.className = "stats-chart-message";
    note.textContent = message;
    container.append(note);
    container.dataset.chartState = state;
    container.removeAttribute("aria-busy");
  };

  const showFatal = (message) => {
    disposeViews();
    root.dataset.statsState = "error";
    for (const container of root.querySelectorAll(".stats-chart")) {
      showChartMessage(container, message, "error");
    }
    for (const tab of tabElements) {
      tab.disabled = true;
    }
    const status = root.querySelector('[data-stat="range-status"]');
    if (status) status.textContent = message;
  };

  const bindChartLinks = (view, container) => {
    view.addEventListener("pointerover", (event, item) => {
      container.style.cursor = item && item.datum && isHttpUrl(item.datum.href) ? "pointer" : "";
    });
    view.addEventListener("pointerout", () => {
      container.style.cursor = "";
    });
    view.addEventListener("click", (event, item) => {
      const href = item && item.datum && item.datum.href;
      if (isHttpUrl(href)) window.open(href, "_blank", "noopener,noreferrer");
    });
  };

  const makeExternalLinksSafe = (scope) => {
    for (const link of scope.querySelectorAll("a")) {
      const href =
        link.getAttribute("href") ||
        link.getAttributeNS("http://www.w3.org/1999/xlink", "href") ||
        "";
      if (isHttpUrl(href)) {
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
        link.style.cursor = "pointer";
      } else {
        link.removeAttribute("href");
        link.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
        link.removeAttribute("target");
        link.removeAttribute("rel");
        link.style.cursor = "default";
      }
    }
  };

  const disposeViews = () => {
    for (const entry of activeViews.splice(0)) {
      try {
        entry.view.finalize();
      } catch {
        void 0;
      }
    }
  };

  const renderCharts = (win, rangeKey) => {
    const generation = ++renderGeneration;
    disposeViews();
    const containers = CHART_REGISTRY.map((entry) => ({
      entry,
      container: document.getElementById(entry.id)
    })).filter((item) => item.container);
    for (const { container } of containers) {
      container.replaceChildren();
      container.dataset.chartState = "loading";
      container.setAttribute("aria-busy", "true");
    }
    root.dataset.statsState = "loading";

    const context = {
      stats,
      win,
      rangeKey,
      rangeInfo: RANGE_META[rangeKey],
      buckets: buildBuckets(stats, win)
    };
    const jobs = containers.map(async ({ entry, container }) => {
      let spec;
      try {
        spec = entry.build(context);
      } catch (error) {
        if (generation !== renderGeneration) return;
        console.error(`Stats chart "${entry.id}" could not be prepared.`, error);
        showChartMessage(container, "This chart could not be prepared. Try reloading the page.", "error");
        return;
      }
      if (generation !== renderGeneration) return;
      if (!spec || spec.empty) {
        showChartMessage(container, (spec && spec.message) || "No data for this window.");
        return;
      }

      const mount = document.createElement("div");
      mount.className = "stats-chart-mount";
      container.replaceChildren(mount);
      container.dataset.chartState = "rendering";
      try {
        const result = await window.vegaEmbed(mount, spec, EMBED_OPTIONS);
        if (generation !== renderGeneration) {
          try {
            result.view.finalize();
          } catch {
            void 0;
          }
          mount.remove();
          return;
        }
        container.dataset.chartState = "ready";
        container.removeAttribute("aria-busy");
        activeViews.push({ view: result.view, mount, container });
        bindChartLinks(result.view, container);
        makeExternalLinksSafe(container);
      } catch (error) {
        if (generation !== renderGeneration) return;
        console.error(`Stats chart "${entry.id}" could not be rendered.`, error);
        showChartMessage(container, "This chart could not be rendered. Try reloading the page.", "error");
      }
    });

    Promise.allSettled(jobs).then(() => {
      if (generation !== renderGeneration) return;
      root.dataset.statsState = "ready";
    });
  };

  const setActiveTab = (rangeKey, focusTab) => {
    for (const tab of tabElements) {
      const selected = tab.dataset.range === rangeKey;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focusTab) tab.focus();
    }
  };

  const applyRange = (rangeKey, options = {}) => {
    const { focusTab = false, announce = false, force = false } = options;
    if (!Object.prototype.hasOwnProperty.call(RANGE_META, rangeKey)) return;
    const win = stats.windows[rangeKey];
    if (!win) return;
    if (!force && rangeKey === activeRange) {
      setActiveTab(rangeKey, focusTab);
      return;
    }
    activeRange = rangeKey;
    setActiveTab(rangeKey, focusTab);
    updateKpis(win);
    updateRangeMeta(win, rangeKey);
    renderCharts(win, rangeKey);
    if (announce) announceRange(win, rangeKey);
  };

  const bindTabs = () => {
    for (const tab of tabElements) {
      tab.disabled = false;
      tab.addEventListener("click", () => {
        applyRange(tab.dataset.range, { announce: true });
      });
      tab.addEventListener("keydown", (event) => {
        const currentIndex = tabElements.indexOf(tab);
        let nextIndex = null;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          nextIndex = (currentIndex + 1) % tabElements.length;
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          nextIndex = (currentIndex - 1 + tabElements.length) % tabElements.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = tabElements.length - 1;
        } else {
          return;
        }
        event.preventDefault();
        const nextTab = tabElements[nextIndex];
        if (nextTab) applyRange(nextTab.dataset.range, { focusTab: true, announce: true });
      });
    }
  };

  const isValidStats = (value) => {
    if (!value || typeof value !== "object" || !value.meta || !value.windows) return false;
    return RANGE_KEYS.every((key) => value.windows[key] && value.windows[key].summary);
  };

  const initialize = () => {
    const dataElement = document.getElementById("stats-data");
    let data = null;
    try {
      data = dataElement ? JSON.parse(dataElement.textContent || "") : null;
    } catch (error) {
      console.error("Stats data could not be parsed.", error);
    }
    if (!isValidStats(data)) {
      showFatal("Stats data could not be loaded. Please refresh the page.");
      return;
    }
    if (typeof window.vegaEmbed !== "function") {
      showFatal("Chart libraries could not be loaded. Check your connection and refresh the page.");
      return;
    }
    stats = data;
    bindTabs();
    updateGenerated();
    applyRange(activeRange, { force: true });
  };

  initialize();
})();
