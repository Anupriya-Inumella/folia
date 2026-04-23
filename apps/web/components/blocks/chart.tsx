import type { ChartBlock, ChartSeries } from "@folia/shared";

const WIDTH = 560;
const HEIGHT = 260;
const PAD = { top: 16, right: 16, bottom: 32, left: 40 };
const COLORS = ["#0284c7", "#db2777", "#65a30d", "#7c3aed", "#ea580c"];

function extent(series: ChartSeries[]): {
  xs: string[];
  yMin: number;
  yMax: number;
} {
  const xs: string[] = [];
  const seen = new Set<string>();
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const s of series) {
    for (const p of s.data) {
      if (!seen.has(p.x)) {
        seen.add(p.x);
        xs.push(p.x);
      }
      if (p.y < yMin) yMin = p.y;
      if (p.y > yMax) yMax = p.y;
    }
  }
  if (!isFinite(yMin) || !isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  return { xs, yMin, yMax };
}

export function ChartBlockView({ block }: { block: ChartBlock }) {
  if (!block.series.length) return null;

  const { xs, yMin, yMax } = extent(block.series);
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const xFor = (label: string) => {
    const idx = xs.indexOf(label);
    if (idx < 0) return PAD.left;
    if (xs.length === 1) return PAD.left + plotW / 2;
    return PAD.left + (idx / (xs.length - 1)) * plotW;
  };
  const yFor = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  const gridY = 4;
  const gridLines = Array.from({ length: gridY + 1 }, (_, i) => {
    const v = yMin + (i / gridY) * (yMax - yMin);
    return { v, y: yFor(v) };
  });

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4">
      {block.title ? (
        <p className="mb-2 text-sm font-semibold text-zinc-900">{block.title}</p>
      ) : null}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={block.title ?? "chart"}
        className="w-full"
      >
        {gridLines.map((g, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={g.y}
              y2={g.y}
              stroke="#f1f5f9"
            />
            <text
              x={PAD.left - 6}
              y={g.y + 4}
              fontSize="10"
              textAnchor="end"
              fill="#64748b"
            >
              {Number.isInteger(g.v) ? g.v : g.v.toFixed(1)}
            </text>
          </g>
        ))}

        {xs.map((x) => (
          <text
            key={x}
            x={xFor(x)}
            y={HEIGHT - PAD.bottom + 16}
            fontSize="10"
            textAnchor="middle"
            fill="#64748b"
          >
            {x}
          </text>
        ))}

        {block.series.map((s, sIdx) => {
          const color = COLORS[sIdx % COLORS.length];
          if (block.kind === "bar") {
            const barW = Math.max(
              4,
              (plotW / Math.max(1, xs.length)) / block.series.length - 4,
            );
            return (
              <g key={s.name}>
                {s.data.map((p) => (
                  <rect
                    key={`${s.name}-${p.x}`}
                    x={xFor(p.x) - barW / 2 + (sIdx - block.series.length / 2) * barW}
                    y={yFor(p.y)}
                    width={barW}
                    height={HEIGHT - PAD.bottom - yFor(p.y)}
                    fill={color}
                  />
                ))}
              </g>
            );
          }
          if (block.kind === "scatter") {
            return (
              <g key={s.name}>
                {s.data.map((p) => (
                  <circle
                    key={`${s.name}-${p.x}`}
                    cx={xFor(p.x)}
                    cy={yFor(p.y)}
                    r={3.5}
                    fill={color}
                  />
                ))}
              </g>
            );
          }
          // line (default)
          const d = s.data
            .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(p.x)} ${yFor(p.y)}`)
            .join(" ");
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={color} strokeWidth={2} />
              {s.data.map((p) => (
                <circle
                  key={`${s.name}-${p.x}`}
                  cx={xFor(p.x)}
                  cy={yFor(p.y)}
                  r={3}
                  fill={color}
                />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
        <div className="flex flex-wrap gap-3">
          {block.series.map((s, i) => (
            <span key={s.name} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: COLORS[i % COLORS.length] }}
              />
              {s.name}
            </span>
          ))}
        </div>
        <span>
          {block.x_label ? `x: ${block.x_label}` : null}
          {block.x_label && block.y_label ? " · " : ""}
          {block.y_label ? `y: ${block.y_label}` : null}
        </span>
      </div>
    </div>
  );
}
