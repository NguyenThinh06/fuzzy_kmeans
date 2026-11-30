from __future__ import annotations

from typing import Any, Optional

import numpy as np
from sklearn.decomposition import PCA

from .algorithms import ConstraintSpec, SimulationResult, initialize_centers, run_kmeans, run_ssfcm
from .algorithms.ss_fcm import _validate_u_bar
from .datasets import DatasetBundle, scale_features
from .evaluation import evaluate_external, evaluate_internal

ALGORITHM_META = [
    {
        "id": "sSFCM",
        "name": "sSFCM",
        "uses_u_bar": True,
        "description": "Phân cụm mờ với sàn độ thuộc ū. Khi không có ràng buộc, thuật toán trở thành FCM chuẩn.",
    },
    {
        "id": "KMeans",
        "name": "K-Means thường",
        "uses_u_bar": False,
        "description": "Gán mỗi điểm vào tâm gần nhất và cập nhật tâm bằng trung bình các điểm trong cụm.",
    },
]


def build_constraint_spec(n_samples, n_clusters, u_bar_entries=None):
    u_bar = np.zeros((n_samples, n_clusters), dtype=float)
    seen = set()
    for entry in u_bar_entries or []:
        point, cluster, value = int(entry["point_index"]), int(entry["cluster_index"]), float(entry["value"])
        if not (0 <= point < n_samples and 0 <= cluster < n_clusters):
            raise ValueError("Chỉ số điểm hoặc cụm trong ràng buộc không hợp lệ.")
        if (point, cluster) in seen:
            raise ValueError(f"Ràng buộc trùng tại điểm #{point + 1}, cụm {cluster + 1}.")
        seen.add((point, cluster))
        u_bar[point, cluster] = value
    return ConstraintSpec(u_bar=_validate_u_bar(u_bar, n_samples, n_clusters))


def prepare_projection(
    bundle: DatasetBundle, scale_mode: str = "minmax"
) -> tuple[np.ndarray, np.ndarray, Optional[object], Optional[PCA]]:
    """
    Chuẩn hóa dữ liệu tính toán X_work và tạo bộ chiếu 2D đồng bộ cho cả điểm lẫn tâm cụm V^{(t)}.
    - Với dữ liệu 2D gốc: hiển thị trực tiếp trong hệ tọa độ gốc (dùng inverse_transform cho tâm nếu scaled).
    - Với dữ liệu >2D: chiếu PCA 2D trên X_work để điểm và tâm cụm khớp không gian.
    """
    X_work, scaler = scale_features(bundle.X_raw, scale_mode)
    if bundle.is_2d_native and bundle.X_raw.shape[1] == 2:
        return X_work, bundle.X_raw.copy(), scaler, None
    if bundle.X_raw.shape[1] == 1:
        disp = np.hstack([bundle.X_raw, np.zeros_like(bundle.X_raw)])
        return X_work, disp, scaler, None

    pca = PCA(n_components=2, random_state=42)
    X_disp = pca.fit_transform(X_work)
    return X_work, X_disp, scaler, pca

def project_centers_2d(
    V_work: np.ndarray,
    bundle: DatasetBundle,
    scaler: Optional[object],
    pca: Optional[PCA],
) -> np.ndarray:
    if pca is not None:
        return pca.transform(V_work)
    if bundle.is_2d_native and scaler is not None:
        return scaler.inverse_transform(V_work)
    if V_work.shape[1] == 1:
        return np.hstack([V_work, np.zeros_like(V_work)])
    return V_work.copy()


def execute_algorithm(
    algorithm: str,
    X_work: np.ndarray,
    V0: np.ndarray,
    constraints: ConstraintSpec,
    params: dict[str, Any],
    true_labels_idx: Optional[np.ndarray] = None,
    record_metrics_each_step: bool = True,
) -> SimulationResult:
    n_clusters = len(V0)

    def step_eval(X, _V, hard):
        if not record_metrics_each_step:
            return {}, {}
        internal = evaluate_internal(X, hard, n_clusters, include_exact_silhouette=False)
        external, _ = evaluate_external(true_labels_idx, hard)
        return internal, external

    options = dict(max_iter=int(params.get("max_iter", 100)), epsilon=float(params.get("epsilon", 1e-5)), evaluator=step_eval)
    if algorithm == "sSFCM":
        result = run_ssfcm(X_work, V0, constraints, m=float(params.get("m", 2.0)), **options)
    elif algorithm == "KMeans":
        result = run_kmeans(X_work, V0, **options)
        if constraints.u_bar is not None and np.any(constraints.u_bar > 0):
            result.warnings.append("K-Means thường không sử dụng sàn độ thuộc ū.")
    else:
        raise ValueError(f"Thuật toán không được hỗ trợ: {algorithm}")
    if result.snapshots:
        if len(X_work) > 800:
            result.warnings.append("SWC/ASWC đầy đủ chỉ tính với tối đa 800 điểm. Dữ liệu này hiển thị SSWC/ASSWC giản lược, không thay tên chỉ số.")
        last = result.snapshots[-1]
        last.internal_metrics = evaluate_internal(X_work, last.hard_labels, n_clusters, include_exact_silhouette=True)
        last.external_metrics, _ = evaluate_external(true_labels_idx, last.hard_labels)
    return result


def serialize_simulation_result(
    res: SimulationResult,
    bundle: DatasetBundle,
    X_disp: np.ndarray,
    scaler: Optional[object],
    pca: Optional[PCA],
    V0: np.ndarray,
) -> dict[str, Any]:
    """Đóng gói toàn bộ kết quả mô phỏng sang JSON cho frontend."""
    V0_2d = project_centers_2d(V0, bundle, scaler, pca)
    last_snap = res.snapshots[-1] if res.snapshots else None
    cm_payload = None
    if bundle.true_label_indices is not None and last_snap is not None:
        _, cm_payload = evaluate_external(
            np.asarray(bundle.true_labels) if bundle.true_labels else bundle.true_label_indices,
            last_snap.hard_labels,
        )

    serialized_snaps = []
    for snap in res.snapshots:
        c2d = project_centers_2d(snap.centers, bundle, scaler, pca)
        serialized_snaps.append(
            {
                "iteration": snap.iteration,
                "centers_2d": np.round(c2d, 6).tolist(),
                "centers_raw": np.round(
                    scaler.inverse_transform(snap.centers)
                    if scaler is not None
                    else snap.centers,
                    6,
                ).tolist(),
                "membership": np.round(snap.membership, 5).tolist(),
                "objective": round(snap.objective, 6),
                "delta_v": round(snap.delta_v, 7),
                "hard_labels": snap.hard_labels.tolist(),
                "internal_metrics": {
                    k: round(v, 5) for k, v in snap.internal_metrics.items()
                },
                "external_metrics": {
                    k: round(v, 5) for k, v in snap.external_metrics.items()
                },
                "constraint_stats": snap.constraint_stats,
            }
        )

    return {
        "algorithm": res.algorithm,
        "converged": res.converged,
        "iterations_run": res.iterations_run,
        "initial_centers_2d": np.round(V0_2d, 6).tolist(),
        "points_2d": np.round(X_disp, 6).tolist(),
        "true_labels": bundle.true_labels,
        "true_label_indices": (
            bundle.true_label_indices.tolist()
            if bundle.true_label_indices is not None
            else None
        ),
        "feature_names": bundle.feature_names,
        "is_2d_native": bundle.is_2d_native,
        "warnings": res.warnings,
        "snapshots": serialized_snaps,
        "confusion_matrix": cm_payload,
    }


def generate_auto_constraints(
    bundle: DatasetBundle,
    X_work: np.ndarray,
    mode: str = "stratified",
    supervised_rate: float = 20.0,
    u_bar_confidence: float = 0.7,
    mislabel_rate: float = 0.0,
    seed: int = 42,
    n_clusters: int = 2,
) -> dict[str, Any]:
    if bundle.true_label_indices is None:
        raise ValueError("Bộ dữ liệu không có nhãn thật để tự động sinh ràng buộc.")
    y = bundle.true_label_indices
    classes = np.unique(y)
    if len(classes) > n_clusters:
        raise ValueError(f"Cần ít nhất {len(classes)} cụm để tạo ràng buộc từ các lớp thật.")
    n_pick = min(len(y), int(np.floor(len(y) * supervised_rate / 100)))
    if n_pick == 0:
        return {"u_bar_entries": [], "mislabelled_indices": []}
    rng = np.random.default_rng(seed)
    if mode == "borderline":
        initial = initialize_centers(X_work, n_clusters, seed=seed)
        result = run_ssfcm(X_work, initial, m=2.0, max_iter=25, epsilon=1e-4)
        picked = np.argsort(np.max(result.snapshots[-1].membership, axis=1), kind="stable")[:n_pick].tolist()
    elif mode == "stratified":
        # Round-robin sampling preserves small classes and returns exactly n_pick points.
        pools = [rng.permutation(np.flatnonzero(y == cls)).tolist() for cls in classes]
        picked = []
        while len(picked) < n_pick:
            for pool in pools:
                if pool and len(picked) < n_pick:
                    picked.append(int(pool.pop()))
    else:
        raise ValueError("Chiến lược chọn điểm không hợp lệ.")
    n_wrong = int(round(len(picked) * mislabel_rate / 100))
    wrong = set(rng.choice(picked, size=n_wrong, replace=False).tolist()) if n_wrong else set()
    entries = []
    for idx in sorted(picked):
        target = int(y[idx])
        if idx in wrong:
            target = int(rng.choice([c for c in range(n_clusters) if c != target]))
        entries.append({"point_index": int(idx), "cluster_index": target, "value": u_bar_confidence})
    return {"u_bar_entries": entries, "mislabelled_indices": sorted(wrong)}
