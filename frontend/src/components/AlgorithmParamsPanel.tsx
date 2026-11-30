import { useId } from "react";
import type { AlgorithmId, AlgorithmParams } from "../types";

interface AlgorithmParamsPanelProps {
  algorithm: AlgorithmId;
  params: AlgorithmParams;
  onChange: (next: AlgorithmParams) => void;
}

export function AlgorithmParamsPanel({ algorithm, params, onChange }: AlgorithmParamsPanelProps) {
  const id = useId();
  if (algorithm === "KMeans") {
    return <p className="text-xs leading-relaxed text-slate-600">K-Means gán cứng mỗi điểm vào một cụm, không dùng hệ số mờ hay ràng buộc.</p>;
  }
  return (
    <div className="space-y-2 border-t border-slate-100 pt-2.5 text-[13px]">
      <div className="flex justify-between gap-2">
        <label htmlFor={id} className="font-medium text-slate-700">Hệ số mờ hóa (m)</label>
        <span className="font-mono-num font-semibold text-blue-700">{params.m.toFixed(2)}</span>
      </div>
      <input id={id} type="range" min={1.1} max={5} step={0.1} value={params.m}
        onChange={(event) => onChange({ ...params, m: Number(event.target.value) })} className="w-full" />
    </div>
  );
}
