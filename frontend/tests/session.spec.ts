import { test, expect } from "@playwright/test";
import { activeDataColumns, dataToDraft, parseSession, validateDataDraft, type WorkspaceSession } from "../src/workspace";

function sample(): WorkspaceSession {
  return {
    format: "fuzzy-kmeans-session", version: 1,
    dataset: { dataset_id: "custom", name: "Dữ liệu có dấu", description: "", n_samples: 2, n_features: 2, suggested_k: 2, is_2d_native: true, feature_names: ["x", "y"], points_raw: [[1, 2], [3, 4]], points_2d: [[1, 2], [3, 4]], true_labels: ["A", "B"], true_label_indices: [0, 1] },
    algorithm: "sSFCM", nClusters: 2, scaleMode: "none", initMethod: "kmeans++", seed: 42, params: { m: 2, max_iter: 100, epsilon: 1e-5 }, customCenters2d: [],
    constraints: { u_bar_entries: [{ point_index: 0, cluster_index: 0, value: 0.6 }] }, matrixDraft: [["bad", "0"], ["0", "0"]], dataDraft: null,
  };
}

test("session round trip preserves applied floors, invalid matrix and data drafts", () => {
  const session = sample();
  session.dataDraft = dataToDraft(session.dataset);
  session.dataDraft.points[0][0] = "unfinished";
  const restored = parseSession(JSON.stringify(session));
  expect(restored).toEqual(session);
  expect(validateDataDraft(restored.dataDraft!)).toContain("cột 1");
});

for (const [name, change] of [
  ["version", (s: any) => { s.version = 2; }],
  ["unknown algorithm", (s: any) => { s.algorithm = "bad"; }],
  ["bad feature type", (s: any) => { s.dataset.feature_names = [1, 2]; }],
  ["ragged data", (s: any) => { s.dataset.points_raw[0] = [1]; }],
  ["non-numeric data", (s: any) => { s.dataset.points_raw[0][0] = "NaN"; }],
  ["mismatched labels", (s: any) => { s.dataset.true_labels = ["A"]; }],
  ["too many clusters", (s: any) => { s.nClusters = 20; }],
  ["bad seed", (s: any) => { s.seed = -1; }],
  ["bad fuzzifier", (s: any) => { s.params.m = 1; }],
  ["missing configuration", (s: any) => { s.params = null; }],
  ["bad centers", (s: any) => { s.customCenters2d = [[1]]; }],
  ["duplicate constraints", (s: any) => { s.constraints.u_bar_entries.push(s.constraints.u_bar_entries[0]); }],
  ["row sum above one", (s: any) => { s.constraints.u_bar_entries.push({ point_index: 0, cluster_index: 1, value: 0.8 }); }],
  ["unknown point", (s: any) => { s.constraints.u_bar_entries[0].point_index = 3; }],
  ["wrong draft dimensions", (s: any) => { s.matrixDraft = [["0"]]; }],
] as const) {
  test(`session rejects ${name} before replacing workspace`, () => {
    const session = sample(); change(session);
    expect(() => parseSession(JSON.stringify(session))).toThrow();
  });
}

test("ignored columns survive session files and can retain non-numeric source values", () => {
  const session = sample();
  session.dataset.source_table = {
    feature_names: ["x", "unused", "y"],
    points: [["1", "keep this", "2"], ["3", "", "4"]], ignored_columns: [1],
  };
  const draft = dataToDraft(session.dataset);
  expect(activeDataColumns(draft)).toEqual([0, 2]);
  expect(validateDataDraft(draft)).toBe("");
  expect(parseSession(JSON.stringify(session)).dataset.source_table).toEqual(session.dataset.source_table);
  draft.ignoredColumns = [];
  expect(validateDataDraft(draft)).toContain("cột 2");
});

test("session permits a draft with deleted columns while keeping applied data unchanged", () => {
  const session = sample();
  session.dataDraft = { ...dataToDraft(session.dataset), featureNames: ["x"], points: [["1"], ["3"]] };
  expect(parseSession(JSON.stringify(session)).dataDraft?.featureNames).toEqual(["x"]);
  expect(session.dataset.feature_names).toEqual(["x", "y"]);
});

test("session rejects inconsistent source columns instead of changing simulation inputs", () => {
  const session = sample();
  session.dataset.source_table = { feature_names: ["x", "unused", "y"], points: [["999", "z", "2"], ["3", "z", "4"]], ignored_columns: [1] };
  expect(() => parseSession(JSON.stringify(session))).toThrow("không hợp lệ");
  session.dataset.source_table.points[0][0] = "1";
  session.dataset.source_table.ignored_columns = [1, 1];
  expect(() => parseSession(JSON.stringify(session))).toThrow("không hợp lệ");
});

test("draft validation blocks dropping every feature", () => {
  const draft = dataToDraft(sample().dataset);
  draft.ignoredColumns = [0, 1];
  expect(validateDataDraft(draft)).toContain("ít nhất 1 thuộc tính");
});
