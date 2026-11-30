import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CanvasToolMode,
  ConstraintState,
  getClusterColor,
  IterationSnapshot,
  SimulationResponse,
} from "../types";

interface ScatterCanvasProps {
  points2d: number[][];
  trueLabels?: string[] | null;
  trueLabelIndices: number[] | null;
  simulation?: SimulationResponse | null;
  currentStep?: number;
  snapshot?: IterationSnapshot | null;
  allSnapshots?: IterationSnapshot[];
  currentStepIndex?: number;
  initialCenters2d?: number[][] | null;
  customCenters2d: number[][] | null;
  constraints: ConstraintState;
  toolMode: CanvasToolMode;
  selectedPoint: number | null;
  pendingPairStart: number | null;
  showTrajectories: boolean;
  showContour: boolean;
  showLinks?: boolean;
  showPairwise?: boolean;
  showIndices?: boolean;
  showPointIds?: boolean;
  compact?: boolean;
  height?: number;
  fuzzificationWeights?: number[] | null;
  onPointClick?: (index: number) => void;
  onCanvasBlankClick?: (worldX: number, worldY: number) => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export const ScatterCanvas: React.FC<ScatterCanvasProps> = ({
  points2d,
  trueLabels: trueLabelsProp,
  trueLabelIndices,
  simulation = null,
  currentStep = 0,
  snapshot: snapshotProp,
  allSnapshots: allSnapshotsProp,
  currentStepIndex: currentStepIndexProp,
  initialCenters2d: initialCenters2dProp,
  customCenters2d,
  constraints,
  toolMode,
  selectedPoint,
  pendingPairStart,
  showTrajectories,
  showContour,
  showLinks: showLinksProp,
  showPairwise,
  showIndices: showIndicesProp,
  showPointIds,
  compact = false,
  height,
  fuzzificationWeights: fuzzWeightsProp,
  onPointClick,
  onCanvasBlankClick,
}) => {
  const allSnapshots = allSnapshotsProp ?? simulation?.snapshots ?? [];
  const currentStepIndex = currentStepIndexProp ?? currentStep;
  const snapshot =
    snapshotProp !== undefined
      ? snapshotProp
      : allSnapshots.length > 0
      ? allSnapshots[Math.max(0, Math.min(currentStepIndex, allSnapshots.length - 1))]
      : null;
  const initialCenters2d = initialCenters2dProp ?? simulation?.initial_centers_2d ?? null;
  const trueLabels = trueLabelsProp ?? simulation?.true_labels ?? null;
  const showLinks = showLinksProp ?? showPairwise ?? true;
  const showIndices = showIndicesProp ?? showPointIds ?? true;
  const fuzzificationWeights = fuzzWeightsProp ?? simulation?.fuzzification_weights ?? null;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({
    width: compact ? 340 : 680,
    height: height ?? (compact ? 250 : 480),
  });
  const [hoverInfo, setHoverInfo] = useState<{
    index: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(220, Math.floor(entry.contentRect.width));
        const h =
          height ??
          (compact
            ? Math.max(210, Math.floor(w * 0.68))
            : Math.max(380, Math.floor(entry.contentRect.height)));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact, height]);

  const bounds = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const p of points2d) {
      xs.push(p[0]);
      ys.push(p[1]);
    }
    if (initialCenters2d) {
      for (const c of initialCenters2d) {
        xs.push(c[0]);
        ys.push(c[1]);
      }
    }
    if (snapshot) {
      for (const c of snapshot.centers_2d) {
        xs.push(c[0]);
        ys.push(c[1]);
      }
    }
    if (customCenters2d) {
      for (const c of customCenters2d) {
        xs.push(c[0]);
        ys.push(c[1]);
      }
    }
    if (xs.length === 0) {
      return { minX: -1, maxX: 11, minY: -1, maxY: 11 };
    }
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1e-3, maxX - minX);
    const spanY = Math.max(1e-3, maxY - minY);
    const padX = spanX * 0.12;
    const padY = spanY * 0.12;
    return {
      minX: minX - padX,
      maxX: maxX + padX,
      minY: minY - padY,
      maxY: maxY + padY,
    };
  }, [points2d, initialCenters2d, snapshot, customCenters2d]);

  const pad = compact ? 24 : 42;
  const plotW = Math.max(60, size.width - pad * 2);
  const plotH = Math.max(60, size.height - pad * 2);

  const worldToScreen = (wx: number, wy: number): [number, number] => {
    const sx = pad + ((wx - bounds.minX) / (bounds.maxX - bounds.minX)) * plotW;
    const sy = pad + plotH - ((wy - bounds.minY) / (bounds.maxY - bounds.minY)) * plotH;
    return [sx, sy];
  };

  const screenToWorld = (sx: number, sy: number): [number, number] => {
    const wx = bounds.minX + ((sx - pad) / plotW) * (bounds.maxX - bounds.minX);
    const wy = bounds.minY + ((pad + plotH - sy) / plotH) * (bounds.maxY - bounds.minY);
    return [wx, wy];
  };

  // Bản đồ tra nhanh điểm bị ràng buộc
  const uBarMap = useMemo(() => {
    const m = new Map<number, { cluster: number; value: number }>();
    for (const e of constraints.u_bar_entries) {
      if (e.value > 0) m.set(e.point_index, { cluster: e.cluster_index, value: e.value });
    }
    return m;
  }, [constraints.u_bar_entries]);

  const monitoredMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of constraints.monitored_entries) {
      m.set(e.point_index, e.cluster_index);
    }
    return m;
  }, [constraints.monitored_entries]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Nền biểu đồ sạch
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);

    // Lớp contour vùng phân chia mờ (chỉ vẽ khi có snapshot)
    if (showContour && snapshot && snapshot.centers_2d.length >= 2) {
      const centers = snapshot.centers_2d;
      const gx = compact ? 28 : 42;
      const gy = compact ? 22 : 34;
      const cellW = plotW / gx;
      const cellH = plotH / gy;

      for (let ix = 0; ix < gx; ix++) {
        for (let iy = 0; iy < gy; iy++) {
          const sx = pad + (ix + 0.5) * cellW;
          const sy = pad + (iy + 0.5) * cellH;
          const [wx, wy] = screenToWorld(sx, sy);

          const dists = centers.map((c) => {
            const dx = wx - c[0];
            const dy = wy - c[1];
            return Math.max(1e-9, dx * dx + dy * dy);
          });
          const inv = dists.map((d) => 1.0 / d);
          const sumInv = inv.reduce((a, b) => a + b, 0);
          let bestC = 0;
          let bestU = 0;
          for (let ci = 0; ci < inv.length; ci++) {
            const u = inv[ci] / sumInv;
            if (u > bestU) {
              bestU = u;
              bestC = ci;
            }
          }
          const [r, g, b] = hexToRgb(getClusterColor(bestC));
          const alpha = Math.max(0.03, Math.min(0.18, (bestU - 1 / centers.length) * 0.36));
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
          ctx.fillRect(pad + ix * cellW, pad + iy * cellH, cellW + 0.6, cellH + 0.6);
        }
      }
    }

    // Lưới tọa độ nhẹ
    ctx.strokeStyle = "#eef2f7";
    ctx.lineWidth = 1;
    const ticks = compact ? 4 : 5;
    for (let i = 0; i <= ticks; i++) {
      const frac = i / ticks;
      const gx = pad + frac * plotW;
      const gy = pad + frac * plotH;
      ctx.beginPath();
      ctx.moveTo(gx, pad);
      ctx.lineTo(gx, pad + plotH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, gy);
      ctx.lineTo(pad + plotW, gy);
      ctx.stroke();
    }

    // Khung trục tọa độ
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.strokeRect(pad, pad, plotW, plotH);

    // Nhãn trục số
    if (!compact) {
      ctx.fillStyle = "#475569";
      ctx.font = '12.5px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      for (let i = 0; i <= ticks; i++) {
        const frac = i / ticks;
        const valX = bounds.minX + frac * (bounds.maxX - bounds.minX);
        ctx.fillText(valX.toFixed(1), pad + frac * plotW, pad + plotH + 16);
      }
      ctx.textAlign = "right";
      for (let i = 0; i <= ticks; i++) {
        const frac = i / ticks;
        const valY = bounds.minY + (1 - frac) * (bounds.maxY - bounds.minY);
        ctx.fillText(valY.toFixed(1), pad - 6, pad + frac * plotH + 4);
      }
    }

    // Liên kết cặp điểm Must-Link & Cannot-Link
    if (showLinks) {
      const labels = snapshot?.hard_labels ?? null;

      // Must-Link (xanh ngọc liền nét; cam đậm nếu đang bị vi phạm)
      for (const [a, b] of constraints.must_link) {
        if (!points2d[a] || !points2d[b]) continue;
        const [x1, y1] = worldToScreen(points2d[a][0], points2d[a][1]);
        const [x2, y2] = worldToScreen(points2d[b][0], points2d[b][1]);
        const violated = labels ? labels[a] !== labels[b] : false;
        ctx.save();
        ctx.strokeStyle = violated ? "#f59e0b" : "#059669";
        ctx.lineWidth = violated ? 2.4 : 1.7;
        ctx.setLineDash(violated ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // Cannot-Link (đỏ thẫm nét đứt; viền đậm nếu hai điểm đang chung cụm)
      for (const [a, b] of constraints.cannot_link) {
        if (!points2d[a] || !points2d[b]) continue;
        const [x1, y1] = worldToScreen(points2d[a][0], points2d[a][1]);
        const [x2, y2] = worldToScreen(points2d[b][0], points2d[b][1]);
        const violated = labels ? labels[a] === labels[b] : false;
        ctx.save();
        ctx.strokeStyle = violated ? "#b91c1c" : "#dc2626";
        ctx.lineWidth = violated ? 2.6 : 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Các điểm dữ liệu
    const baseRadius = compact ? 3.8 : points2d.length > 250 ? 3.6 : 5.2;
    for (let i = 0; i < points2d.length; i++) {
      const [sx, sy] = worldToScreen(points2d[i][0], points2d[i][1]);

      let color = "#475569";
      let alpha = 0.88;
      if (snapshot) {
        const cid = snapshot.hard_labels[i] ?? 0;
        color = getClusterColor(cid);
        const uRow = snapshot.membership[i];
        const maxU = uRow ? Math.max(...uRow) : 1;
        alpha = 0.42 + 0.56 * maxU;
      } else if (trueLabelIndices && trueLabelIndices[i] !== undefined) {
        color = getClusterColor(trueLabelIndices[i]);
      }

      const [r, g, b] = hexToRgb(color);
      const radiusBoost =
        fuzzificationWeights && fuzzificationWeights[i]
          ? Math.min(2.2, (fuzzificationWeights[i] - 1.5) * 0.35)
          : 0;
      const rad = baseRadius + Math.max(0, radiusBoost);

      // Vòng đánh dấu ràng buộc u_bar (vòng vàng hổ phách) hoặc monitored (ô vuông xanh ngọc)
      const uBar = uBarMap.get(i);
      const mon = monitoredMap.get(i);
      if (uBar) {
        ctx.save();
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(sx, sy, rad + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (mon !== undefined) {
        ctx.save();
        ctx.strokeStyle = "#0891b2";
        ctx.lineWidth = 2;
        const s = rad + 3.2;
        ctx.strokeRect(sx - s, sy - s, s * 2, s * 2);
        ctx.restore();
      }

      // Chấm điểm chính
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      // Đánh dấu điểm đang được chọn / chờ ghép cặp
      if (i === selectedPoint || i === pendingPairStart) {
        ctx.save();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, rad + 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Hiện chỉ số điểm (hữu ích cho bộ 20 điểm Yasunori!)
      if (showIndices && !compact && points2d.length <= 80) {
        ctx.fillStyle = "#1e293b";
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(String(i + 1), sx + rad + 4, sy + 4);
      }
    }

    // Quỹ đạo tâm cụm V^(0) -> V^(t)
    if (showTrajectories && snapshot && initialCenters2d) {
      const nClusters = snapshot.centers_2d.length;
      for (let c = 0; c < nClusters; c++) {
        const cColor = getClusterColor(c);
        const pathPts: [number, number][] = [];
        if (initialCenters2d[c]) {
          pathPts.push(worldToScreen(initialCenters2d[c][0], initialCenters2d[c][1]));
        }
        const limit = Math.min(currentStepIndex, allSnapshots.length - 1);
        for (let sIdx = 0; sIdx <= limit; sIdx++) {
          const ctr = allSnapshots[sIdx]?.centers_2d?.[c];
          if (ctr) pathPts.push(worldToScreen(ctr[0], ctr[1]));
        }

        if (pathPts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = cColor;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(pathPts[0][0], pathPts[0][1]);
          for (let p = 1; p < pathPts.length; p++) {
            ctx.lineTo(pathPts[p][0], pathPts[p][1]);
          }
          ctx.stroke();
          ctx.restore();

          // Điểm khởi tạo V0 nhỏ hình tròn rỗng
          ctx.save();
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = cColor;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pathPts[0][0], pathPts[0][1], 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Tâm cụm tự đặt bằng tay (khi chưa chạy)
    if (!snapshot && customCenters2d && customCenters2d.length > 0) {
      customCenters2d.forEach((c, idx) => {
        const [cx, cy] = worldToScreen(c[0], c[1]);
        drawCenterMarker(ctx, cx, cy, getClusterColor(idx), `V${idx + 1}(0)`, compact);
      });
    }

    // Tâm cụm hiện tại V^(t)
    if (snapshot) {
      snapshot.centers_2d.forEach((c, idx) => {
        const [cx, cy] = worldToScreen(c[0], c[1]);
        drawCenterMarker(ctx, cx, cy, getClusterColor(idx), `V${idx + 1}`, compact);
      });
    }

    ctx.restore();
  }, [
    size,
    bounds,
    points2d,
    trueLabelIndices,
    snapshot,
    allSnapshots,
    currentStepIndex,
    initialCenters2d,
    customCenters2d,
    constraints,
    selectedPoint,
    pendingPairStart,
    showTrajectories,
    showContour,
    showLinks,
    showIndices,
    compact,
    fuzzificationWeights,
    uBarMap,
    monitoredMap,
  ]);

  const findNearestPoint = (sx: number, sy: number): number | null => {
    let bestIdx: number | null = null;
    let bestDist = 15;
    for (let i = 0; i < points2d.length; i++) {
      const [px, py] = worldToScreen(points2d[i][0], points2d[i][1]);
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (compact) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (toolMode === "add_point" || toolMode === "custom_center") {
      if (sx >= pad && sx <= pad + plotW && sy >= pad && sy <= pad + plotH) {
        const [wx, wy] = screenToWorld(sx, sy);
        onCanvasBlankClick?.(wx, wy);
      }
      return;
    }

    const hit = findNearestPoint(sx, sy);
    if (hit !== null) {
      onPointClick?.(hit);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (compact) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const hit = findNearestPoint(sx, sy);
    if (hit !== null) {
      setHoverInfo({ index: hit, x: sx, y: sy });
    } else {
      setHoverInfo(null);
    }
  };

  const hoverPointDetails = hoverInfo !== null ? points2d[hoverInfo.index] : null;
  const cursorClass =
    compact
      ? "cursor-default"
      : toolMode === "add_point" || toolMode === "custom_center"
      ? "cursor-crosshair"
      : "cursor-pointer";

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden select-none"
      style={height ? { height } : undefined}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
        className={`block rounded-md ${height ? "" : "absolute inset-0"} ${cursorClass}`}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverInfo(null)}
      />

      {hoverInfo !== null && hoverPointDetails && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-slate-300 bg-white/95 px-3 py-2 text-[13px] shadow-md backdrop-blur-xs"
          style={{
            left: Math.min(size.width - 195, Math.max(8, hoverInfo.x + 12)),
            top: Math.max(8, hoverInfo.y - 58),
          }}
        >
          <div className="font-semibold text-slate-900">
            Điểm #{hoverInfo.index + 1}
            {trueLabels && trueLabels[hoverInfo.index]
              ? ` · Nhãn: ${trueLabels[hoverInfo.index]}`
              : ""}
          </div>
          <div className="font-mono-num text-xs text-slate-600">
            ({hoverPointDetails[0].toFixed(2)}, {hoverPointDetails[1].toFixed(2)})
          </div>
          {snapshot && snapshot.membership[hoverInfo.index] && (
            <div className="font-mono-num text-xs text-blue-700 mt-0.5">
              Cụm {snapshot.hard_labels[hoverInfo.index] + 1} (u max ={" "}
              {Math.max(...snapshot.membership[hoverInfo.index]).toFixed(3)})
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function drawCenterMarker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  label: string,
  compact: boolean
) {
  const s = compact ? 5.5 : 7.5;
  ctx.save();
  // Hình thoi viền trắng nổi bật
  ctx.beginPath();
  ctx.moveTo(cx, cy - s);
  ctx.lineTo(cx + s, cy);
  ctx.lineTo(cx, cy + s);
  ctx.lineTo(cx - s, cy);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#0f172a";
  ctx.stroke();

  if (!compact) {
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(label, cx + s + 5, cy + 5);
  }
  ctx.restore();
}
