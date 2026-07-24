/**
 * A simple SVG line chart component for rendering time-series metrics.
 * No external dependencies — pure SVG.
 */
interface MiniChartProps {
  data: number[];
  height?: number;
  color?: string;
  label?: string;
  unit?: string;
  currentValue?: string;
}

export function MiniChart({
  data,
  height = 80,
  color = "rgb(var(--color-accent))",
  label,
  unit = "",
  currentValue,
}: MiniChartProps) {
  if (data.length < 2) {
    return (
      <div className="flex items-center justify-center" style={{ height }}>
        <span className="text-xs text-content-muted">No data yet</span>
      </div>
    );
  }

  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const width = 100;
  const padding = 2;

  const points = data.map((val, i) => {
    const x = padding + (i / (data.length - 1)) * (width - padding * 2);
    const y = height - padding - ((val - min) / range) * (height - padding * 2);
    return `${x},${y}`;
  });

  const pathD = `M ${points.join(" L ")}`;
  const areaD = `${pathD} L ${padding + ((data.length - 1) / (data.length - 1)) * (width - padding * 2)},${height - padding} L ${padding},${height - padding} Z`;

  return (
    <div>
      {(label || currentValue) && (
        <div className="flex items-baseline justify-between mb-1.5">
          {label && (
            <span className="text-xs text-content-muted font-medium">
              {label}
            </span>
          )}
          {currentValue && (
            <span className="text-sm font-semibold text-content-primary">
              {currentValue}
              {unit}
            </span>
          )}
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        style={{ height }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={`grad-${label}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.2" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#grad-${label})`} />
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
