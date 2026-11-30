import type {
  AlgorithmMeta,
  AlgorithmParams,
  CompareResponse,
  ConstraintState,
  DatasetData,
  DatasetMeta,
  KSweepResponse,
  SensitivityResponse,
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
      if (body?.detail) detail = String(body.detail);
    } catch {
      // keep fallback detail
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

export function parseCsvDataset(payload: {
  csv_text: string;
  label_column: number | null;
  redundant_columns: number[];
  has_header: boolean;
  name: string;
}): Promise<DatasetData> {
  return requestJson("/api/datasets/parse-csv", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

function customDatasetBody(dataset: DatasetData | null) {
  if (!dataset) return undefined;
  if (dataset.dataset_id !== "custom" && dataset.dataset_id !== "custom_upload") {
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
  n_ml_pairs: number;
  n_cl_pairs: number;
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
      n_ml_pairs: payload.n_ml_pairs,
      n_cl_pairs: payload.n_cl_pairs,
      mislabel_rate: payload.mislabel_rate,
      seed: payload.seed,
    }),
  });
}

export function runSimulationApi(payload: {
  dataset: DatasetData;
  algorithm: string;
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

export function runCompareApi(payload: {
  dataset: DatasetData;
  algorithms: string[];
  n_clusters: number;
  scale_mode: string;
  init_method: string;
  seed: number;
  params: AlgorithmParams;
  constraints: ConstraintState;
}): Promise<CompareResponse> {
  return requestJson("/api/compare", {
    method: "POST",
    body: JSON.stringify({
      dataset_id: payload.dataset.dataset_id,
      custom_dataset: customDatasetBody(payload.dataset),
      algorithms: payload.algorithms,
      n_clusters: payload.n_clusters,
      scale_mode: payload.scale_mode,
      init_method: payload.init_method,
      seed: payload.seed,
      params: payload.params,
      constraints: payload.constraints,
    }),
  });
}

export function runKSweepApi(payload: {
  dataset: DatasetData;
  algorithm: string;
  scale_mode: string;
  k_min: number;
  k_max: number;
  seed: number;
  params: AlgorithmParams;
  constraints: ConstraintState;
}): Promise<KSweepResponse> {
  return requestJson("/api/k-sweep", {
    method: "POST",
    body: JSON.stringify({
      dataset_id: payload.dataset.dataset_id,
      custom_dataset: customDatasetBody(payload.dataset),
      algorithm: payload.algorithm,
      scale_mode: payload.scale_mode,
      k_min: payload.k_min,
      k_max: payload.k_max,
      seed: payload.seed,
      params: payload.params,
      constraints: payload.constraints,
    }),
  });
}

export function runSensitivityApi(payload: {
  dataset: DatasetData;
  algorithm: string;
  n_clusters: number;
  scale_mode: string;
  init_method: string;
  seed: number;
  sweep_param: string;
  sweep_values: number[];
  params: AlgorithmParams;
  constraints: ConstraintState;
}): Promise<SensitivityResponse> {
  return requestJson("/api/sensitivity", {
    method: "POST",
    body: JSON.stringify({
      dataset_id: payload.dataset.dataset_id,
      custom_dataset: customDatasetBody(payload.dataset),
      algorithm: payload.algorithm,
      n_clusters: payload.n_clusters,
      scale_mode: payload.scale_mode,
      init_method: payload.init_method,
      seed: payload.seed,
      sweep_param: payload.sweep_param,
      sweep_values: payload.sweep_values,
      params: payload.params,
      constraints: payload.constraints,
    }),
  });
}
