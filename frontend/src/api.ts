import type {
  AlgorithmId,
  AlgorithmMeta,
  AlgorithmParams,
  ConstraintState,
  DatasetData,
  DatasetMeta,
  SimulationResponse,
} from "./types";

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let detail = `Lỗi máy chủ (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = Array.isArray(body.detail) ? body.detail.map((issue: { msg: string }) => issue.msg).join("; ") : String(body.detail);
    } catch {
      // keep fallback detail
    }
    if (res.status === 405 && url.startsWith("/api/datasets/")) {
      detail = "Backend đang chạy phiên bản cũ hoặc sai máy chủ API. Khởi động lại backend của project rồi nhập lại file.";
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<{ status: string }> {
  return requestJson("/api/health");
}

export function fetchMeta(): Promise<{
  datasets: DatasetMeta[];
  algorithms: AlgorithmMeta[];
}> {
  return requestJson("/api/meta");
}

export function fetchDataset(datasetId: string, seed = 42): Promise<DatasetData> {
  return requestJson(`/api/datasets/${encodeURIComponent(datasetId)}?seed=${seed}`);
}

export interface CsvOptions {
  csv_text: string;
  label_column: number | null;
  redundant_columns: number[];
  has_header: boolean;
  name: string;
  delimiter?: string;
}

export interface CsvPreview {
  headers: string[];
  rows: string[][];
  n_rows: number;
  n_features: number;
  delimiter: string;
  issues: { row: number; column: number; message: string }[];
  valid: boolean;
}

export function previewCsv(payload: CsvOptions & { page: number; page_size: number }, signal?: AbortSignal): Promise<CsvPreview> {
  return requestJson("/api/datasets/preview-csv", { method: "POST", body: JSON.stringify(payload), signal });
}

export function validateDataset(payload: { points: number[][]; true_labels: string[] | null; feature_names: string[]; name: string }): Promise<DatasetData> {
  return requestJson("/api/datasets/validate", { method: "POST", body: JSON.stringify(payload) });
}

export function parseCsvDataset(payload: CsvOptions): Promise<DatasetData> {
  return requestJson("/api/datasets/parse-csv", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

function customDatasetBody(dataset: DatasetData | null) {
  if (!dataset) return undefined;
  if (dataset.dataset_id !== "custom" && dataset.dataset_id !== "custom_upload" && !dataset.dataset_id.startsWith("local:")) {
    return undefined;
  }
  return {
    points: dataset.points_raw,
    true_labels: dataset.true_labels,
    feature_names: dataset.feature_names,
    name: dataset.name,
  };
}

export function generateAutoConstraintsApi(payload: {
  dataset: DatasetData;
  scale_mode: string;
  mode: "stratified" | "borderline";
  supervised_rate: number;
  u_bar_confidence: number;
  n_clusters: number;
  mislabel_rate: number;
  seed: number;
}): Promise<ConstraintState & { mislabelled_indices: number[] }> {
  return requestJson("/api/constraints/auto", {
    method: "POST",
    body: JSON.stringify({
      dataset_id: payload.dataset.dataset_id,
      custom_dataset: customDatasetBody(payload.dataset),
      scale_mode: payload.scale_mode,
      mode: payload.mode,
      supervised_rate: payload.supervised_rate,
      u_bar_confidence: payload.u_bar_confidence,
      n_clusters: payload.n_clusters,
      mislabel_rate: payload.mislabel_rate,
      seed: payload.seed,
    }),
  });
}

export function runSimulationApi(payload: {
  dataset: DatasetData;
  algorithm: AlgorithmId;
  n_clusters: number;
  scale_mode: string;
  init_method: string;
  custom_centers_2d: number[][] | null;
  seed: number;
  params: AlgorithmParams;
  constraints: ConstraintState;
}): Promise<SimulationResponse> {
  return requestJson("/api/simulate", {
    method: "POST",
    body: JSON.stringify({
      dataset_id: payload.dataset.dataset_id,
      custom_dataset: customDatasetBody(payload.dataset),
      algorithm: payload.algorithm,
      n_clusters: payload.n_clusters,
      scale_mode: payload.scale_mode,
      init_method: payload.init_method,
      custom_centers_2d: payload.custom_centers_2d,
      seed: payload.seed,
      params: payload.params,
      constraints: payload.constraints,
    }),
  });
}
