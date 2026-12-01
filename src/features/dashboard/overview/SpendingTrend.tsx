/**
 * Monthly spending trend rendered as plain SVG.
 *
 * Server-rendered on purpose: no chart library, no client bundle, no hydration
 * cost. Hover detail uses native `<title>` tooltips.
 */
export const SpendingTrend = (props: {
  labels: string[];
  values: number[];
  /** Currency-formatted strings, one per point, for the tooltips. */
  formatted: string[];
  /** Short currency formatter output for the axis, e.g. "1.2k". */
  formatAxis: (value: number) => string;
}) => {
  const width = 720;
  const height = 260;
  const padX = 8;
  const padTop = 18;
  const padBottom = 34;

  const max = Math.max(...props.values, 1);
  // Round the ceiling so the gridlines land on readable numbers.
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const ceiling = Math.ceil(max / magnitude) * magnitude || 1;

  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const stepX = props.values.length > 1 ? plotW / (props.values.length - 1) : 0;

  const points = props.values.map((value, index) => ({
    x: padX + index * stepX,
    y: padTop + plotH - (value / ceiling) * plotH,
  }));

  // Catmull-Rom style smoothing: control points sit at the horizontal midpoint,
  // which keeps the curve monotonic between samples (no overshoot below zero).
  const line = points.reduce((path, point, index) => {
    if (index === 0) {
      return `M ${point.x} ${point.y}`;
    }

    const previous = points[index - 1]!;
    const midX = (previous.x + point.x) / 2;

    return `${path} C ${midX} ${previous.y}, ${midX} ${point.y}, ${point.x} ${point.y}`;
  }, '');

  const area = `${line} L ${points.at(-1)?.x ?? 0} ${padTop + plotH} L ${points[0]?.x ?? 0} ${padTop + plotH} Z`;
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[260px] w-full overflow-visible"
        role="img"
        aria-label="Monthly spending trend"
      >
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {gridLines.map((ratio) => {
          const y = padTop + plotH * ratio;

          return (
            <g key={ratio}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#eef2f7"
                strokeWidth="1"
                strokeDasharray={ratio === 1 ? undefined : '3 4'}
              />
              <text
                x={padX}
                y={y - 6}
                className="fill-[#98a2b3]"
                fontSize="10"
                fontWeight="500"
              >
                {props.formatAxis(ceiling * (1 - ratio))}
              </text>
            </g>
          );
        })}

        <path d={area} fill="url(#trendFill)" />
        <path
          d={line}
          fill="none"
          stroke="#3b82f6"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((point, index) => (
          <g key={props.labels[index] ?? index}>
            <circle
              cx={point.x}
              cy={point.y}
              r="9"
              fill="transparent"
            >
              <title>{`${props.labels[index]}: ${props.formatted[index]}`}</title>
            </circle>
            <circle
              cx={point.x}
              cy={point.y}
              r="3.25"
              fill="#ffffff"
              stroke="#3b82f6"
              strokeWidth="2"
            />
            <text
              x={point.x}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="fill-[#98a2b3]"
              fontSize="11"
              fontWeight="500"
            >
              {props.labels[index]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
