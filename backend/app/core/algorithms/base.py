from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Optional

import numpy as np
from sklearn.cluster import kmeans_plusplus


@dataclass
class ConstraintSpec:
    """Ràng buộc đầu vào cho các thuật toán phân cụm mờ bán giám sát / có ràng buộc."""

    # Ma trận độ thuộc giám sát U_bar kích thước (n, c), tổng mỗi hàng <= 1
    u_bar: Optional[np.ndarray] = None
    # Các phần tử giám sát dạng {chỉ_số_điểm: chỉ_số_cụm} (dùng cho sSMC-FCM)
    monitored_elements: dict[int, int] = field(default_factory=dict)
    # Ràng buộc cặp điểm Must-Link: danh sách cặp (i, j) phải cùng cụm
    must_link: list[tuple[int, int]] = field(default_factory=list)
    # Ràng buộc cặp điểm Cannot-Link: danh sách cặp (i, j) phải khác cụm
    cannot_link: list[tuple[int, int]] = field(default_factory=list)


@dataclass
class IterationSnapshot:
    """Ảnh chụp trạng thái thuật toán tại một vòng lặp."""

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
    """Kết quả đầy đủ của một phiên chạy mô phỏng."""

    algorithm: str
    converged: bool
    iterations_run: int
    snapshots: list[IterationSnapshot]
    fuzzification_weights: Optional[np.ndarray] = None
    effective_M1: Optional[float] = None
    warnings: list[str] = field(default_factory=list)


def pairwise_sq_distances(X: np.ndarray, V: np.ndarray) -> np.ndarray:
    """Tính ma trận bình phương khoảng cách Euclidean kích thước (n, c)."""
    diff = X[:, None, :] - V[None, :, :]
    return np.sum(diff * diff, axis=2)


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
    monitored_elements: Optional[dict[int, int]] = None,
    custom_centers: Optional[np.ndarray] = None,
) -> np.ndarray:
    """Khởi tạo ma trận tâm cụm ban đầu V0 theo phương pháp được chọn."""
    n_samples = X.shape[0]
    if n_clusters < 2 or n_clusters > n_samples:
        raise ValueError(
            f"Số cụm c={n_clusters} phải nằm trong đoạn [2, {n_samples}]."
        )

    if custom_centers is not None:
        V0 = np.asarray(custom_centers, dtype=float)
        if V0.shape != (n_clusters, X.shape[1]):
            raise ValueError(
                f"Kích thước tâm khởi tạo tùy chỉnh {V0.shape} không khớp ({n_clusters}, {X.shape[1]})."
            )
        return V0.copy()

    rng = np.random.default_rng(seed)

    if method == "random":
        idx = rng.choice(n_samples, size=n_clusters, replace=False)
        return X[idx].astype(float).copy()

    if method == "monitored_mean" and monitored_elements:
        # Chỉ tính trung bình từ các phần tử ĐƯỢC GIÁM SÁT (tránh rò rỉ toàn bộ nhãn thật)
        V0 = np.zeros((n_clusters, X.shape[1]), dtype=float)
        filled = np.zeros(n_clusters, dtype=bool)
        for c_idx in range(n_clusters):
            pts = [idx for idx, lbl in monitored_elements.items() if lbl == c_idx]
            if pts:
                V0[c_idx] = np.mean(X[pts], axis=0)
                filled[c_idx] = True

        if not np.all(filled):
            # Cụm nào chưa có điểm giám sát thì chọn điểm xa nhất với các tâm đã có
            fallback, _ = kmeans_plusplus(X, n_clusters=n_clusters, random_state=seed)
            for c_idx in range(n_clusters):
                if not filled[c_idx]:
                    V0[c_idx] = fallback[c_idx]
        return V0

    # Mặc định: K-Means++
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
        inv = d ** (-1.0 / (m - 1.0))
        U[~has_zero] = inv / np.sum(inv, axis=1, keepdims=True)
    return U


def compute_constraint_stats(
    U: np.ndarray,
    hard_labels: np.ndarray,
    constraints: Optional[ConstraintSpec],
) -> dict[str, float]:
    """Đo tỷ lệ thỏa mãn các loại ràng buộc tại vòng lặp hiện tại."""
    if constraints is None:
        return {
            "total": 0,
            "satisfied": 0,
            "satisfaction_rate": 1.0,
            "ml_total": 0,
            "ml_satisfied": 0,
            "cl_total": 0,
            "cl_satisfied": 0,
            "u_bar_total": 0,
            "u_bar_satisfied": 0,
            "monitored_total": 0,
            "monitored_satisfied": 0,
        }

    ml_total = len(constraints.must_link)
    ml_sat = sum(
        1 for a, b in constraints.must_link if hard_labels[a] == hard_labels[b]
    )

    cl_total = len(constraints.cannot_link)
    cl_sat = sum(
        1 for a, b in constraints.cannot_link if hard_labels[a] != hard_labels[b]
    )

    u_bar_total = 0
    u_bar_sat = 0
    if constraints.u_bar is not None:
        constrained_rows = np.where(np.sum(constraints.u_bar, axis=1) > 1e-12)[0]
        u_bar_total = int(len(constrained_rows))
        for k in constrained_rows:
            target_c = int(np.argmax(constraints.u_bar[k]))
            floor_ok = bool(np.all(U[k] >= constraints.u_bar[k] - 1e-6))
            if floor_ok and hard_labels[k] == target_c:
                u_bar_sat += 1

    mon_total = len(constraints.monitored_elements)
    mon_sat = sum(
        1
        for idx, lbl in constraints.monitored_elements.items()
        if hard_labels[idx] == lbl
    )

    total = ml_total + cl_total + u_bar_total + mon_total
    satisfied = ml_sat + cl_sat + u_bar_sat + mon_sat
    rate = float(satisfied / total) if total > 0 else 1.0

    return {
        "total": total,
        "satisfied": satisfied,
        "satisfaction_rate": rate,
        "ml_total": ml_total,
        "ml_satisfied": ml_sat,
        "cl_total": cl_total,
        "cl_satisfied": cl_sat,
        "u_bar_total": u_bar_total,
        "u_bar_satisfied": u_bar_sat,
        "monitored_total": mon_total,
        "monitored_satisfied": mon_sat,
    }


SnapshotEvaluator = Optional[
    Callable[[np.ndarray, np.ndarray, np.ndarray], tuple[dict[str, float], dict[str, float]]]
]
