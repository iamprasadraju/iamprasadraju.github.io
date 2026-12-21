import {
  computeTimeline,
  createPlugin,
  taperPlugin,
  TegakiEngine,
} from "./tegaki/core/index.js";
import caveat from "./tegaki/fonts/caveat/bundle.js";

const root = document.querySelector(".actively-building");

if (root) {
  const segments = Array.from(root.querySelectorAll("[data-tegaki-segment]"));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const smoothstep = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const pencilEase = (t) => {
    const x = clamp(t, 0, 1);
    return clamp(smoothstep(x) + Math.sin(x * Math.PI) * 0.022 * (1 - x), 0, 1);
  };
  const strokeMetrics = (stroke) => {
    const points = stroke.path?.points ?? [];

    if (points.length < 2) {
      return { factor: 1.04, lift: 0.018 };
    }

    let turn = 0;
    let maxTurn = 0;
    let previousAngle = null;

    for (let i = 1; i < points.length; i += 1) {
      const dx = points[i].x - points[i - 1].x;
      const dy = points[i].y - points[i - 1].y;

      if (Math.hypot(dx, dy) < 0.01) {
        continue;
      }

      const angle = Math.atan2(dy, dx);

      if (previousAngle !== null) {
        let delta = Math.abs(angle - previousAngle);
        if (delta > Math.PI) delta = Math.PI * 2 - delta;
        turn += delta;
        maxTurn = Math.max(maxTurn, delta);
      }

      previousAngle = angle;
    }

    const averageTurn = turn / Math.max(1, points.length - 2);

    return {
      factor: clamp(0.92 + maxTurn * 0.26 + averageTurn * 0.9, 0.88, 1.38),
      lift: clamp(0.01 + maxTurn * 0.02, 0.01, 0.045),
    };
  };
  const pencilPlugin = createPlugin({
    name: "apple-pencil",
    setup: () => ({
      timing({ strokes }) {
        if (!strokes?.length) return;

        const times = new Array(strokes.length);
        let offset = 0;
        let previousEntryIndex = null;
        let previousLift = 0;
        let index = 0;

        while (index < strokes.length) {
          const entryIndex = strokes[index].entryIndex;
          const group = [];

          while (index < strokes.length && strokes[index].entryIndex === entryIndex) {
            group.push(index);
            index += 1;
          }

          if (previousEntryIndex !== null) {
            offset +=
              (entryIndex - previousEntryIndex > 1 ? 0.085 : 0.02) +
              previousLift * 0.55;
          }

          for (const strokeIndex of group) {
            const stroke = strokes[strokeIndex];
            const metrics = strokeMetrics(stroke);

            times[strokeIndex] = {
              start: Math.max(0, (stroke.start || 0) + offset),
              duration: Math.max(0.03, (stroke.duration || 0.12) * metrics.factor),
            };
            previousLift = metrics.lift;
          }

          previousEntryIndex = entryIndex;
        }

        return { strokes: times };
      },
      geometry(path) {
        const points = path.points ?? [];

        if (points.length < 2) {
          return path.map((point) => ({
            ...point,
            width: Math.max(point.width * 0.98, 0.5),
          }));
        }

        const downAt = (t) => {
          let lo = 0;
          let hi = points.length - 1;

          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (points[mid].t <= t) lo = mid;
            else hi = mid - 1;
          }

          const previous = points[Math.max(0, lo - 1)];
          const next = points[Math.min(points.length - 1, lo + 1)];
          const dx = next.x - previous.x;
          const dy = next.y - previous.y;
          const length = Math.hypot(dx, dy) || 1;

          return clamp(dy / length, -1, 1);
        };

        return path.map((point) => {
          const down = downAt(point.t ?? 0);
          const side = 1 - Math.abs(down);
          const factor =
            1 +
            0.15 * Math.max(0, down) -
            0.07 * Math.max(0, -down) +
            0.025 * side;

          return {
            ...point,
            width: Math.max(point.width * factor, 0.5),
          };
        });
      },
    }),
  });
  const timing = {
    glyphGap: 0.055,
    wordGap: 0.16,
    stagger: { advance: "88%" },
    strokeEasing: pencilEase,
    glyphEasing: smoothstep,
  };
  const speed = 3.15;
  const startDelay = 0.4;
  const segmentPause = 0.18;
  const total = segments.length;
  let delay = startDelay;
  let completed = 0;

  root.classList.add("tegaki-ready");

  for (const segment of segments) {
    const text = segment.dataset.tegakiText ?? segment.textContent.trim();

    if (!text) {
      continue;
    }

    const duration = computeTimeline(text, caveat, timing).totalDuration / speed;
    const isLink = segment.classList.contains("actively-building-link");

    segment.textContent = "";
    segment.setAttribute("aria-label", text);

    const engine = new TegakiEngine(segment, {
      font: caveat,
      text,
      timing,
      pressure: 0.86,
      quality: { pixelRatio: 2 },
      time: { mode: "uncontrolled", delay, speed },
      reducedMotion: "user",
      plugins: [
        pencilPlugin(),
        taperPlugin({ startLength: 0.07, endLength: 0.24 }),
      ],
      onComplete: () => {
        segment.classList.add("is-written");

        if (isLink) {
          segment.classList.add("is-underlined");
        }

        const dot = segment.nextElementSibling;

        if (dot?.classList.contains("actively-building-dot")) {
          dot.classList.add("is-visible");
        }

        completed += 1;

        if (completed === total) {
          root.classList.add("is-complete");
        }
      },
    });

    const playedDuration = Math.max(duration * 1.12, (engine.duration || 0) / speed);
    delay += playedDuration + segmentPause;
  }
}
