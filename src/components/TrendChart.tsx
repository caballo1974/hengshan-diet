import type { IndicatorTrend } from '@/types/health';

interface TrendChartProps {
  trend: IndicatorTrend;
}

export function TrendChart({ trend }: TrendChartProps) {
  const { points, latest } = trend;
  if (points.length === 0) return null;

  const refMin = latest.refMin;
  const refMax = latest.refMax;
  const values = points.map((p) => p.value);
  if (refMin !== undefined) values.push(refMin);
  if (refMax !== undefined) values.push(refMax);

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const pad = Math.max((rawMax - rawMin) * 0.18, 0.5);
  const minVal = rawMin - pad;
  const maxVal = rawMax + pad;
  const range = maxVal - minVal || 1;

  const width = 320;
  const height = 108;
  const leftPad = 14;
  const rightPad = 14;
  const topPad = 14;
  const bottomPad = 24;
  const plotW = width - leftPad - rightPad;
  const plotH = height - topPad - bottomPad;

  const yFor = (val: number) => topPad + ((maxVal - val) / range) * plotH;
  const xFor = (idx: number) =>
    points.length === 1 ? leftPad + plotW / 2 : leftPad + (idx / (points.length - 1)) * plotW;

  const polylinePoints = points.map((p, idx) => `${xFor(idx).toFixed(1)},${yFor(p.value).toFixed(1)}`).join(' ');

  const bandTop = refMax !== undefined ? Math.max(topPad, yFor(refMax)) : null;
  const bandBottom = refMin !== undefined ? Math.min(topPad + plotH, yFor(refMin)) : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      role="img"
      aria-label={`${trend.displayName} 历年变化趋势图`}
    >
      {/* Reference normal range band */}
      {bandTop !== null && bandBottom !== null && bandBottom > bandTop && (
        <rect
          x={leftPad}
          y={bandTop}
          width={plotW}
          height={bandBottom - bandTop}
          rx={3}
          fill="var(--cd-success)"
          opacity={0.1}
        />
      )}

      {/* Baseline axis */}
      <line
        x1={leftPad}
        y1={topPad + plotH}
        x2={leftPad + plotW}
        y2={topPad + plotH}
        stroke="var(--cd-border)"
        strokeWidth="1"
      />

      {points.length > 1 && (
        <polyline
          fill="none"
          stroke="var(--cd-domain)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
      )}

      {points.map((pt, idx) => {
        const cx = xFor(idx);
        const cy = yFor(pt.value);
        const isAbnormal = pt.flag === 'high' || pt.flag === 'low';
        const isBorderline = pt.flag === 'borderline_high' || pt.flag === 'borderline_low';
        const dotColor = isAbnormal
          ? 'var(--cd-danger)'
          : isBorderline
            ? 'var(--cd-warning)'
            : 'var(--cd-success)';

        return (
          <g key={pt.reportId + pt.examDate}>
            <circle cx={cx} cy={cy} r={4.2} fill="var(--cd-surface)" stroke={dotColor} strokeWidth="2.2" />
            <text
              x={cx}
              y={Math.max(10, cy - 8)}
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fill="var(--cd-text)"
            >
              {pt.value}
            </text>
            <text
              x={cx}
              y={height - 5}
              textAnchor="middle"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--cd-text-muted)"
            >
              {pt.examYear}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
