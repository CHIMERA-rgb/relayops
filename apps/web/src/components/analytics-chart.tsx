interface TrendPoint {
  timestamp: string;
  count: number;
}

interface AnalyticsChartProps {
  title: string;
  points: TrendPoint[];
  locale: string;
  tone: "events" | "succeeded" | "failed" | "retries";
}

export function AnalyticsChart({
  title,
  points,
  locale,
  tone,
}: AnalyticsChartProps) {
  const width = 640;
  const height = 190;
  const padding = { top: 14, right: 12, bottom: 30, left: 12 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maximum = Math.max(1, ...points.map((point) => point.count));
  const coordinates = points.map((point, index) => ({
    ...point,
    x:
      padding.left +
      (points.length <= 1
        ? plotWidth / 2
        : (index / (points.length - 1)) * plotWidth),
    y: padding.top + plotHeight - (point.count / maximum) * plotHeight,
  }));
  const formatter = new Intl.DateTimeFormat(
    locale === "tr" ? "tr-TR" : "en-US",
    {
      month: "short",
      day: "numeric",
      ...(points.length <= 24 ? { hour: "2-digit" as const } : {}),
    },
  );
  const first = points[0];
  const last = points[points.length - 1];
  const baseline = padding.top + plotHeight;
  const isColumn = tone === "failed" || tone === "retries";
  const barWidth = Math.min(
    18,
    (plotWidth / Math.max(points.length, 1)) * 0.62,
  );
  const animationKey = points
    .map((point) => `${point.timestamp}:${point.count}`)
    .join("|");

  return (
    <article className={`analytics-chart analytics-chart--${tone}`}>
      <h4>{title}</h4>
      <svg
        className="analytics-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
      >
        {[0, 1, 2, 3].map((line) => {
          const y = padding.top + (plotHeight / 3) * line;
          return (
            <line
              key={line}
              x1={padding.left}
              x2={width - padding.right}
              y1={y}
              y2={y}
              className="analytics-chart-gridline"
            />
          );
        })}
        <g key={animationKey}>
          {isColumn ? (
            coordinates.map((point) => (
              <rect
                key={point.timestamp}
                x={point.x - barWidth / 2}
                y={point.y}
                width={barWidth}
                height={Math.max(0, baseline - point.y)}
                rx={Math.min(3, barWidth / 4)}
                className="analytics-chart-bar"
              >
                <title>{`${formatter.format(new Date(point.timestamp))}: ${point.count}`}</title>
              </rect>
            ))
          ) : (
            <>
              {coordinates.length > 1 && (
                <>
                  <polygon
                    points={`${coordinates[0].x},${baseline} ${coordinates.map((point) => `${point.x},${point.y}`).join(" ")} ${coordinates[coordinates.length - 1].x},${baseline}`}
                    className="analytics-chart-area"
                  />
                  <polyline
                    points={coordinates
                      .map((point) => `${point.x},${point.y}`)
                      .join(" ")}
                    className="analytics-chart-line"
                  />
                </>
              )}
              {coordinates.map((point) => (
                <circle
                  key={point.timestamp}
                  cx={point.x}
                  cy={point.y}
                  r={3}
                  className="analytics-chart-point"
                >
                  <title>{`${formatter.format(new Date(point.timestamp))}: ${point.count}`}</title>
                </circle>
              ))}
            </>
          )}
        </g>
      </svg>
      <div className="analytics-chart-axis">
        <span>{first ? formatter.format(new Date(first.timestamp)) : "—"}</span>
        <strong>
          {new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US").format(
            maximum,
          )}
        </strong>
        <span>{last ? formatter.format(new Date(last.timestamp)) : "—"}</span>
      </div>
    </article>
  );
}
