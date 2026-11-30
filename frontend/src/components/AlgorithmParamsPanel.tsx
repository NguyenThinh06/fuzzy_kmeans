import React from "react";
import type { AlgorithmParams } from "../types";

interface AlgorithmParamsPanelProps {
  algorithm: string;
  params: AlgorithmParams;
  scaleMode: string;
  onChange: (next: AlgorithmParams) => void;
}

export const AlgorithmParamsPanel: React.FC<AlgorithmParamsPanelProps> = ({
  algorithm,
  params,
  scaleMode,
  onChange,
}) => {
  const update = <K extends keyof AlgorithmParams>(k: K, v: AlgorithmParams[K]) => {
    onChange({ ...params, [k]: v });
  };

  if (algorithm === "HCM" || algorithm === "sSFCM_m1") {
    return (
      <div className="rounded-md bg-slate-50 px-3 py-2 text-[13px] text-slate-600 border border-slate-200">
        Thuật toán này chạy với bậc mờ hóa cứng <span className="font-mono-num font-semibold">m = 1</span>.
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-md bg-slate-50 p-3 border border-slate-200 text-[13px]">
      {(algorithm === "FCM" || algorithm === "sSFCM" || algorithm === "PC-FCM") && (
        <div>
          <div className="flex justify-between mb-1">
            <label className="font-medium text-slate-700">Hệ số mờ hóa (m)</label>
            <span className="font-mono-num font-semibold text-blue-700">{params.m.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={1.1}
            max={5.0}
            step={0.1}
            value={params.m}
            onChange={(e) => update("m", Number(e.target.value))}
            className="w-full"
          />
        </div>
      )}

      {algorithm === "MC-FCM" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">mL (dày đặc)</label>
              <input
                type="number"
                step={0.1}
                min={1.05}
                max={9}
                value={params.mL}
                onChange={(e) => update("mL", Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">mU (biên/nhiễu)</label>
              <input
                type="number"
                step={0.1}
                min={1.2}
                max={12}
                value={params.mU}
                onChange={(e) => update("mU", Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-num"
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <label className="font-medium text-slate-700">Tham số định hình α</label>
              <span className="font-mono-num font-semibold text-blue-700">
                {params.alpha.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={2.0}
              step={0.05}
              value={params.alpha}
              onChange={(e) => update("alpha", Number(e.target.value))}
              className="w-full"
            />
          </div>
        </>
      )}

      {algorithm === "eSFCM" && (
        <div>
          <div className="flex justify-between mb-1">
            <label className="font-medium text-slate-700">Tham số Entropy λ</label>
            <input
              type="number"
              step={0.05}
              min={0.01}
              max={50}
              value={params.lam}
              onChange={(e) => update("lam", Math.max(0.01, Number(e.target.value)))}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-0.5 text-right font-mono-num"
            />
          </div>
          <p className="text-xs text-slate-500">
            {scaleMode === "minmax"
              ? "Đang chuẩn hóa [0,1]: gợi ý λ từ 5 đến 15."
              : "Dữ liệu không chuẩn hóa: gợi ý λ từ 0.05 đến 1.0."}
          </p>
        </div>
      )}

      {algorithm === "sSMC-FCM" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">M (nền)</label>
              <input
                type="number"
                step={0.1}
                min={1.1}
                max={8}
                value={params.M}
                onChange={(e) => update("M", Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">M&#39; (giám sát)</label>
              <input
                type="number"
                step={0.5}
                min={1.5}
                max={20}
                disabled={params.auto_M1}
                value={params.M1}
                onChange={(e) => update("M1", Number(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-num disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              checked={params.auto_M1}
              onChange={(e) => update("auto_M1", e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Tự tính M&#39; từ ngưỡng tin cậy α</span>
          </label>
          {params.auto_M1 && (
            <div>
              <div className="flex justify-between mb-1">
                <label className="font-medium text-slate-700">Ngưỡng α</label>
                <span className="font-mono-num font-semibold text-blue-700">
                  {params.alpha.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={params.alpha}
                onChange={(e) => update("alpha", Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}
        </>
      )}

      {algorithm === "PC-FCM" && (
        <>
          <div>
            <div className="flex justify-between mb-1">
              <label className="font-medium text-emerald-800">Trọng số Must-Link (ML)</label>
              <span className="font-mono-num font-semibold text-emerald-700">
                {params.ml_weight.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={params.ml_weight}
              onChange={(e) => update("ml_weight", Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <label className="font-medium text-red-800">Trọng số Cannot-Link (CL)</label>
              <span className="font-mono-num font-semibold text-red-700">
                {params.cl_weight.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={params.cl_weight}
              onChange={(e) => update("cl_weight", Number(e.target.value))}
              className="w-full"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer text-slate-700 pt-0.5">
            <input
              type="checkbox"
              checked={params.include_u_bar_in_pc}
              onChange={(e) => update("include_u_bar_in_pc", e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Kết hợp thêm sàn độ thuộc ū (nếu có)</span>
          </label>
        </>
      )}
    </div>
  );
};
