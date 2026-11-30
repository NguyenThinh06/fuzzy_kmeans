export interface DatasetMeta {
  id: string;
  name: string;
  description: string;
  n_samples: number;
  n_features: number;
  suggested_k: number;
  category: string;
}

export interface AlgorithmMeta {
  id: string;
  name: string;
  group: string;
  uses_u_bar: boolean;
  uses_monitored: boolean;
  uses_pairwise: boolean;
  description: string;
}

export interface UBarEntry {
  point_index: number;
  cluster_index: number;
  value: number;
}

export interface MonitoredEntry {
  point_index: number;
  cluster_index: number;
}

export interface DatasetData {
  dataset_id: string;
  name: string;
  description: string;
  n_samples: number;
  n_features: number;
  suggested_k: number;
  is_2d_native: boolean;
  feature_names: string[];
  points_raw: number[][];
  points_2d: number[][];
  true_labels: string[] | null;
  true_label_indices: number[] | null;
  preset_constraints?: Record<string, UBarEntry[]> | null;
}

export interface ConstraintState {
  u_bar_entries: UBarEntry[];
  monitored_entries: MonitoredEntry[];
  must_link: [number, number][];
  cannot_link: [number, number][];
}

export interface AlgorithmParams {
  m: number;
  mL: number;
  mU: number;
  alpha: number;
  lam: number;
  M: number;
  M1: number;
  auto_M1: boolean;
  ml_weight: number;
  cl_weight: number;
  include_u_bar_in_pc: boolean;
  max_iter: number;
  epsilon: number;
}

export interface ConstraintStats {
  total: number;
  satisfied: number;
  satisfaction_rate: number;
  ml_total: number;
  ml_satisfied: number;
  cl_total: number;
  cl_satisfied: number;
  u_bar_total: number;
  u_bar_satisfied: number;
  monitored_total: number;
  monitored_satisfied: number;
}

export interface IterationSnapshot {
  iteration: number;
  centers_2d: number[][];
  centers_raw: number[][];
  membership: number[][];
  objective: number;
  delta_v: number;
  hard_labels: number[];
  internal_metrics: Record<string, number>;
  external_metrics: Record<string, number>;
  constraint_stats: ConstraintStats;
}

export interface ConfusionMatrixPayload {
  true_labels: string[];
  pred_clusters: number[];
  pred_mapped_names: string[];
  matrix: number[][];
}

export interface SimulationResponse {
  algorithm: string;
  converged: boolean;
  iterations_run: number;
  initial_centers_2d: number[][];
  points_2d: number[][];
  true_labels: string[] | null;
  true_label_indices: number[] | null;
  feature_names: string[];
  is_2d_native: boolean;
  fuzzification_weights: number[] | null;
  effective_M1: number | null;
  warnings: string[];
  snapshots: IterationSnapshot[];
  confusion_matrix: ConfusionMatrixPayload | null;
}

export interface CompareResponse {
  dataset_id: string;
  dataset_name: string;
  n_clusters: number;
  runs: SimulationResponse[];
}

export interface KSweepRecord {
  k: number;
  iterations: number;
  objective: number;
  internal: Record<string, number>;
  external: Record<string, number>;
}

export interface KSweepResponse {
  evaluated_algorithm: string;
  records: KSweepRecord[];
  correlations: Record<string, Record<string, number>>;
}

export interface SensitivityPoint {
  value: number;
  iterations: number;
  objective: number;
  satisfaction_rate: number;
  internal: Record<string, number>;
  external: Record<string, number>;
}

export interface SensitivityResponse {
  algorithm: string;
  sweep_param: string;
  points: SensitivityPoint[];
}

export type CanvasToolMode =
  | "inspect"
  | "u_bar"
  | "must_link"
  | "cannot_link"
  | "add_point"
  | "custom_center";

export const CLUSTER_PALETTE = [
  "#2563eb", // Blue
  "#dc2626", // Red
  "#059669", // Emerald
  "#d97706", // Amber
  "#7c3aed", // Violet
  "#0891b2", // Cyan
  "#db2777", // Pink
  "#4f46e5", // Indigo
  "#65a30d", // Lime
  "#ea580c", // Orange
  "#0d9488", // Teal
  "#9333ea", // Purple
];

export function getClusterColor(idx: number): string {
  return CLUSTER_PALETTE[((idx % CLUSTER_PALETTE.length) + CLUSTER_PALETTE.length) % CLUSTER_PALETTE.length];
}
