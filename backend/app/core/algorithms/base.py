from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Optional

import numpy as np
from scipy.spatial.distance import cdist
from sklearn.cluster import kmeans_plusplus


@dataclass
class ConstraintSpec:
    """Sàn độ thuộc giám sát, kích thước (n, c)."""
    u_bar: Optional[np.ndarray] = None


@dataclass
class IterationSnapshot:
    iteration: int
    centers: np.ndarray
    membership: np.ndarray
    objective: float
    delta_v: float
    hard_labels: np.ndarray
    internal_metrics: dict[str, float] = field(default_factory=dict)
    external_metrics: dict[str, float] = field(default_factory=dict)
    constraint_stats: dict[str, float] = field(default_factory=dict)


@dataclass
class SimulationResult:
    algorithm: str
    converged: bool
    iterations_run: int
    snapshots: list[IterationSnapshot]
    warnings: list[str] = field(default_factory=list)


def pairwise_sq_distances(X: np.ndarray, V: np.ndarray) -> np.ndarray:
    """Tính ma trận bình phương khoảng cách Euclidean kích thước (n, c)."""
    return cdist(X, V, metric="sqeuclidean")

def update_V_weighted(
    X: np.ndarray, weights: np.ndarray, prev_V: np.ndarray
) -> np.ndarray:
    """Cập nhật tâm cụm theo trọng số, giữ nguyên tâm cũ nếu cụm có tổng trọng số bằng 0."""
    denom = np.sum(weights, axis=0)  # (c,)
    numer = weights.T @ X  # (c, d)
    V_new = prev_V.copy()
    non_empty = denom > 1e-15
    V_new[non_empty] = numer[non_empty] / denom[non_empty, None]
    return V_new


def initialize_centers(
    X: np.ndarray,
    n_clusters: int,
    method: str = "kmeans++",
    seed: int = 42,
    custom_centers: Optional[np.ndarray] = None,
) -> np.ndarray:
    if n_clusters < 2 or n_clusters > len(X):
        raise ValueError(f"Số cụm phải nằm trong đoạn [2, {len(X)}].")
    if method == "custom":
        if custom_centers is None:
            raise ValueError("Hãy đặt đủ tâm khởi tạo trên đồ thị.")
        centers = np.asarray(custom_centers, dtype=float)
        if centers.shape != (n_clusters, X.shape[1]) or not np.isfinite(centers).all() or np.any(np.abs(centers) > 1e100):
            raise ValueError("Tâm khởi tạo không hợp lệ hoặc không đủ số cụm.")
        return centers.copy()
    if method == "random":
        indices = np.random.default_rng(seed).choice(len(X), size=n_clusters, replace=False)
        return X[indices].astype(float).copy()
    if method != "kmeans++":
        raise ValueError("Cách khởi tạo tâm không được hỗ trợ.")
    centers, _ = kmeans_plusplus(X, n_clusters=n_clusters, random_state=seed)
    return centers.astype(float).copy()


def standard_fcm_membership(sq_dists: np.ndarray, m: float) -> np.ndarray:
    """Cập nhật độ thuộc FCM chuẩn cho công thức lũy thừa 1/(m-1) trên bình phương khoảng cách."""
    n, c = sq_dists.shape
    U = np.zeros((n, c), dtype=float)
    zero_mask = sq_dists <= 1e-18
    has_zero = np.any(zero_mask, axis=1)

    if np.any(has_zero):
        counts = np.sum(zero_mask[has_zero], axis=1, keepdims=True)
        U[has_zero] = zero_mask[has_zero].astype(float) / counts

    if np.any(~has_zero):
        d = sq_dists[~has_zero]
        log_weights = -np.log(d) / (m - 1.0)
        inv = np.exp(log_weights - np.max(log_weights, axis=1, keepdims=True))
        U[~has_zero] = inv / np.sum(inv, axis=1, keepdims=True)
    return U


def compute_constraint_stats(U, hard_labels, constraints):
    total = satisfied = 0
    if constraints is not None and constraints.u_bar is not None:
        mask = np.sum(constraints.u_bar, axis=1) > 1e-12
        if np.any(mask):
            total = int(np.count_nonzero(mask))
            satisfied = int(np.count_nonzero(np.all(U[mask] >= constraints.u_bar[mask] - 1e-6, axis=1)))
    return {
        "total": total,
        "satisfied": satisfied,
        "satisfaction_rate": satisfied / total if total else 1.0,
        "u_bar_total": total,
        "u_bar_satisfied": satisfied,
    }


SnapshotEvaluator = Optional[
    Callable[[np.ndarray, np.ndarray, np.ndarray], tuple[dict[str, float], dict[str, float]]]
]
