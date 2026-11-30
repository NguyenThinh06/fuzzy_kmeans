import type { AlgorithmId, AlgorithmParams, ConstraintState, DatasetData } from "./types";

export interface DataDraft {
  points: string[][];
  labels: string[] | null;
  featureNames: string[];
  name: string;
  structureChanged: boolean;
  ignoredColumns?: number[];
}

export interface WorkspaceSession {
  format: "fuzzy-kmeans-session";
  version: 1;
  dataset: DatasetData;
  algorithm: AlgorithmId;
  nClusters: number;
  scaleMode: string;
  initMethod: string;
  seed: number;
  params: AlgorithmParams;
  customCenters2d: number[][];
  constraints: ConstraintState;
  matrixDraft: string[][] | null;
  dataDraft: DataDraft | null;
  autoSettings?: { mode: "stratified" | "borderline"; rate: number; confidence: number; mislabel: number };
}

export function dataToDraft(dataset: DatasetData): DataDraft {
  const source = dataset.source_table;
  return {
    points: source ? source.points.map((row) => [...row]) : dataset.points_raw.map((row) => row.map(String)),
    labels: dataset.true_labels ? [...dataset.true_labels] : null,
    featureNames: [...(source?.feature_names ?? dataset.feature_names)],
    ignoredColumns: [...(source?.ignored_columns ?? [])], name: dataset.name, structureChanged: false,
  };
}

export function activeDataColumns(draft: DataDraft): number[] {
  return draft.featureNames.map((_, i) => i).filter((i) => !draft.ignoredColumns?.includes(i));
}

function validIgnoredColumns(columns: unknown, width: number): boolean {
  return columns === undefined || (Array.isArray(columns) && columns.every((i) => Number.isInteger(i) && i >= 0 && i < width) && new Set(columns).size === columns.length);
}

export function validateDataDraft(draft: DataDraft): string {
  if (draft.points.length < 2 || draft.points.length > 10000) return "Cần từ 2 đến 10.000 điểm dữ liệu.";
  if (draft.points.length * draft.featureNames.length > 500000) return "Dữ liệu vượt giới hạn 500.000 ô.";
  if (!draft.name.trim()) return "Tên dữ liệu không được để trống.";
  if (!draft.featureNames.length || draft.featureNames.length > 100 || draft.featureNames.some((v) => !v.trim()) || new Set(draft.featureNames).size !== draft.featureNames.length) return "Tên thuộc tính phải có nội dung, không trùng và tối đa 100 cột.";
  if (!validIgnoredColumns(draft.ignoredColumns, draft.featureNames.length)) return "Danh sách cột bỏ qua không hợp lệ.";
  const active = new Set(activeDataColumns(draft));
  if (!active.size) return "Cần giữ ít nhất 1 thuộc tính để phân cụm. Bỏ chọn Bỏ qua ở một cột.";
  for (let i = 0; i < draft.points.length; i++) {
    if (draft.points[i].length !== draft.featureNames.length) return `Điểm #${i + 1}: sai số cột.`;
    for (let c = 0; c < draft.points[i].length; c++) {
      if (!active.has(c)) continue;
      const text = draft.points[i][c].trim(), value = Number(text);
      if (!text || !Number.isFinite(value) || Math.abs(value) > 1e100) return `Điểm #${i + 1}, cột ${c + 1}: cần số hữu hạn, không trống và trị tuyệt đối ≤ 1e100.`;
    }
    if (draft.labels && !draft.labels[i]?.trim()) return `Điểm #${i + 1}: nhãn không được để trống.`;
  }
  return "";
}

export function parseSession(text: string): WorkspaceSession {
  if (new Blob([text]).size > 20 * 1024 * 1024) throw new Error("File phiên tối đa 20 MB.");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("File phiên không phải JSON hợp lệ."); }
  const fail = () => { throw new Error("File phiên không hợp lệ hoặc không tương thích phiên bản 1."); };
  if (!raw || typeof raw !== "object") return fail();
  const s = raw as WorkspaceSession;
  if (s.format !== "fuzzy-kmeans-session" || s.version !== 1 || !s.dataset || typeof s.dataset.name !== "string" || !Array.isArray(s.dataset.points_raw) || !Array.isArray(s.dataset.feature_names)) return fail();
  if (!s.dataset.feature_names.every((x) => typeof x === "string") || !s.dataset.points_raw.every((row) => Array.isArray(row) && row.every((x) => typeof x === "number" && Number.isFinite(x)))) return fail();
  if (s.dataset.true_labels !== null && (!Array.isArray(s.dataset.true_labels) || !s.dataset.true_labels.every((x) => typeof x === "string") || s.dataset.true_labels.length !== s.dataset.points_raw.length)) return fail();
  if (validateDataDraft(dataToDraft({ ...s.dataset, source_table: undefined }))) return fail();
  if (s.dataset.source_table !== undefined) {
    const source = s.dataset.source_table;
    if (!source || !Array.isArray(source.feature_names) || !source.feature_names.every((name) => typeof name === "string") || !Array.isArray(source.points) || !source.points.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === "string" && cell.length <= 200)) || source.points.length !== s.dataset.points_raw.length || !Array.isArray(source.ignored_columns) || !validIgnoredColumns(source.ignored_columns, source.feature_names.length)) return fail();
    const full = dataToDraft(s.dataset);
    if (validateDataDraft(full)) return fail();
    const active = activeDataColumns(full);
    if (active.length !== s.dataset.feature_names.length || active.some((c, j) => source.feature_names[c] !== s.dataset.feature_names[j]) || source.points.some((row, i) => row.length !== source.feature_names.length || active.some((c, j) => Number(row[c]) !== s.dataset.points_raw[i][j]))) return fail();
  }
  const integer = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
  if (!["sSFCM", "KMeans"].includes(s.algorithm) || !integer(s.nClusters, 2, 15) || !["none", "minmax", "standard"].includes(s.scaleMode) || !["random", "kmeans++", "custom"].includes(s.initMethod) || !integer(s.seed, 0, 4294967295)) return fail();
  if (!s.params || !Number.isFinite(s.params.m) || s.params.m <= 1 || s.params.m > 10 || !integer(s.params.max_iter, 1, 500) || !Number.isFinite(s.params.epsilon) || s.params.epsilon <= 0 || s.params.epsilon > 1) return fail();
  if (!Array.isArray(s.customCenters2d) || s.customCenters2d.length > s.nClusters || !s.customCenters2d.every((r) => Array.isArray(r) && r.length === 2 && r.every((x) => typeof x === "number" && Number.isFinite(x)))) return fail();
  if (!s.constraints || !Array.isArray(s.constraints.u_bar_entries)) return fail();
  const seen = new Set<string>(), sums = new Map<number, number>();
  for (const e of s.constraints.u_bar_entries) {
    if (!e || !integer(e.point_index, 0, s.dataset.points_raw.length - 1) || !integer(e.cluster_index, 0, s.nClusters - 1) || !Number.isFinite(e.value) || e.value < 0 || e.value > 1) return fail();
    const key = `${e.point_index}:${e.cluster_index}`;
    if (seen.has(key)) return fail(); seen.add(key);
    sums.set(e.point_index, (sums.get(e.point_index) ?? 0) + e.value);
  }
  if ([...sums.values()].some((v) => v > 1 + 1e-9)) return fail();
  const isStrings = (value: unknown): value is string[][] => Array.isArray(value) && value.every((r) => Array.isArray(r) && r.every((v) => typeof v === "string" && v.length <= 200));
  if (s.matrixDraft !== null && (!isStrings(s.matrixDraft) || s.matrixDraft.length !== s.dataset.points_raw.length || s.matrixDraft.some((r) => r.length !== s.nClusters))) return fail();
  const draft = s.dataDraft;
  if (draft !== null) {
    if (!draft || !isStrings(draft.points) || draft.points.length > 10000 || !Array.isArray(draft.featureNames)) return fail();
    const width = draft.featureNames.length;
    if (width < 1 || width > (s.dataset.source_table?.feature_names.length ?? s.dataset.feature_names.length)
      || !draft.featureNames.every((v) => typeof v === "string" && v.length <= 200)
      || draft.points.length * width > 500000 || draft.points.some((r) => r.length !== width)
      || !validIgnoredColumns(draft.ignoredColumns, width) || typeof draft.name !== "string"
      || (draft.labels !== null && (!Array.isArray(draft.labels) || draft.labels.length !== draft.points.length || !draft.labels.every((v) => typeof v === "string" && v.length <= 200)))) return fail();
  }
  if (s.algorithm === "KMeans" && (s.constraints.u_bar_entries.length || s.matrixDraft !== null)) return fail();
  if (s.dataDraft !== null && typeof s.dataDraft.structureChanged !== "boolean") return fail();
  if (s.autoSettings !== undefined) {
    const a = s.autoSettings;
    if (!a) return fail();
    if (!["stratified", "borderline"].includes(a.mode) || !Number.isFinite(a.rate) || a.rate < 0 || a.rate > 100 || !Number.isFinite(a.confidence) || a.confidence < 0 || a.confidence > 1 || !Number.isFinite(a.mislabel) || a.mislabel < 0 || a.mislabel > 100) return fail();
  }
  // The draft may intentionally contain invalid cells; only applied constraints must be valid.
  return s;
}

export function downloadSession(session: WorkspaceSession) {
  const content = JSON.stringify(session);
  parseSession(content); // Never export a configuration that cannot be restored.
  const blob = new Blob([content], { type: "application/json" });
  if (blob.size > 20 * 1024 * 1024) throw new Error("Phiên vượt giới hạn 20 MB. Xuất dữ liệu và ma trận riêng hoặc giảm số điểm trước khi lưu phiên.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = "fuzzy-kmeans-session.json"; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
