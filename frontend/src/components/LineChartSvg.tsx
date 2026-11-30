import React from "react";

export interface ChartSeries {
  id?: string;
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

interface LineChartSvgProps {
  xLabels?: (string | number)[];
  xValues?: (string | number)[];
  series: ChartSeries[];
  height?: number;
  activeIndex?: number | null;
  normalizeSeries?: boolean;
  normalizeToUnit?: boolean;
  xAxisTitle?: string;
  xLabel?: string;
  yAxisTitle?: string;
}

export const LineChartSvg: React.FC<LineChartSvgProps> = ({
  xLabels: xLabelsProp,
  xValues,
  series,
  height = 190,
  activeIndex = null,
  normalizeSeries: normalizeSeriesProp,
  normalizeToUnit,
  xAxisTitle: xAxisTitleProp,
  xLabel,
  yAxisTitle,
}) => {
  const xLabels = xLabelsProp ?? xValues ?? [];
  const normalizeSeries = normalizeSeriesProp ?? normalizeToUnit ?? false;
  const xAxisTitle = xAxisTitleProp ?? xLabel;
  const width = 520;
  const padL = 48;
  const padR = 16;
  const padT = 14;
  const padB = xAxisTitle ? 36 : 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const processed = series.map((s) => {
    if (!normalizeSeries || s.values.length === 0) return s.values;
    const minV = Math.min(...s.values);
    const maxV = Math.max(...s.values);
    const span = maxV - minV;
    if (span <= 1e-12) return s.values.map(() => 0.5);
    return s.values.map((v) => (v - minV) / span);
  });

  const allVals = processed.flat();
  const minVal = normalizeSeries ? 0 : allVals.length ? Math.min(...allVals) : 0;
  const maxVal = normalizeSeries ? 1 : allVals.length ? Math.max(...allVals) : 1;
  const spanY = Math.max(1e-9, maxVal - minVal);
  const nPts = Math.max(1, xLabels.length);

  const getX = (i: number) =>
    nPts === 1 ? padL + plotW / 2 : padL + (i / (nPts - 1)) * plotW;
  const getY = (v: number) =>
    padT + plotH - ((v - minVal) / spanY) * plotH;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ height }}
        className="w-full overflow-visible"
        role="img"
        aria-label={yAxisTitle || "Biểu đồ đường"}
      >
        {/* Đường kẻ ngang */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = padT + f * plotH;
          const val = maxVal - f * spanY;
          return (
            <g key={f}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-600 text-[11.5px] font-mono-num"
              >
                {Math.abs(val) >= 1000 ? val.toExponential(1) : val.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Vạch đánh dấu bước hiện tại */}
        {activeIndex !== null && activeIndex >= 0 && activeIndex < nPts && (
          <line
            x1={getX(activeIndex)}
            y1={padT}
            x2={getX(activeIndex)}
            y2={padT + plotH}
            stroke="#1d4ed8"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        )}

        {/* Các đường dữ liệu */}
        {series.map((s, sIdx) => {
          const vals = processed[sIdx];
          if (!vals || vals.length === 0) return null;
          const d = vals
            .map((v, i) => `${i === 0 ? "M" : "L"} ${getX(i).toFixed(1)} ${getY(v).toFixed(1)}`)
            .join(" ");
          return (
            <g key={s.label}>
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 3" : undefined}
              />
              {vals.length <= 35 &&
                vals.map((v, i) => (
                  <circle
                    key={i}
                    cx={getX(i)}
                    cy={getY(v)}
                    r={activeIndex === i ? 4 : 2.6}
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth={1}
                  />
                ))}
            </g>
          );
        })}

        {/* Nhãn trục X */}
        {xLabels.map((lbl, i) => {
          const step = Math.max(1, Math.ceil(nPts / 8));
          if (i !== 0 && i !== nPts - 1 && i % step !== 0) return null;
          return (
            <text
              key={i}
              x={getX(i)}
              y={padT + plotH + 15}
              textAnchor="middle"
              className="fill-slate-600 text-[11.5px] font-mono-num"
            >
              {lbl}
            </text>
          );
        })}

        {xAxisTitle && (
          <text
            x={padL + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            className="fill-slate-700 text-[11.5px] font-medium"
          >
            {xAxisTitle}
          </text>
        )}
      </svg>

      {/* Chú giải */}
      {series.length > 1 && (
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {series.map((s) => (
            <div key={s.label} className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4"
                style={{
                  backgroundColor: s.color,
                  borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                }}
              />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
