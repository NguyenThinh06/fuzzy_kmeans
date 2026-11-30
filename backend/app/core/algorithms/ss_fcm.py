from __future__ import annotations

from typing import Optional

import numpy as np

from .base import (
    ConstraintSpec,
    IterationSnapshot,
    SimulationResult,
    SnapshotEvaluator,
    compute_constraint_stats,
    pairwise_sq_distances,
    standard_fcm_membership,
    update_V_weighted,
)


def _validate_u_bar(u_bar: Optional[np.ndarray], n: int, c: int) -> np.ndarray:
    if u_bar is None:
        return np.zeros((n, c), dtype=float)
    arr = np.asarray(u_bar, dtype=float).copy()
    if arr.shape != (n, c):
        raise ValueError(f"Ma trận U_bar phải có kích thước ({n}, {c}), nhận được {arr.shape}.")
    if not np.isfinite(arr).all() or np.any(arr > 1):
        raise ValueError("Các giá trị độ thuộc giám sát u_bar phải là số hữu hạn không vượt quá 1.")
    if np.any(arr < -1e-9):
        raise ValueError("Các giá trị độ thuộc giám sát u_bar phải >= 0.")
    arr = np.clip(arr, 0.0, 1.0)
    row_sums = np.sum(arr, axis=1)
    if np.any(row_sums > 1.0 + 1e-6):
        raise ValueError("Tổng độ thuộc giám sát trên mỗi điểm dữ liệu không được vượt quá 1.")
    # Khử sai số dấu phẩy động nếu tổng ~ 1.0
    over = row_sums > 1.0
    if np.any(over):
        arr[over] /= row_sums[over, None]
    return arr


def run_ssfcm(
    X: np.ndarray,
    V0: np.ndarray,
    constraints: Optional[ConstraintSpec] = None,
    m: float = 2.0,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """
    Thuật toán sSFCM (Semi-Supervised Standard FCM - Yasunori et al., 2009).
    Chỉ sử dụng m > 1; khi sàn độ thuộc bằng 0, công thức trở về FCM chuẩn.
    """
    if m <= 1.0:
        raise ValueError("Tham số mờ hóa m của sSFCM phải > 1.")

    n, c = X.shape[0], V0.shape[0]
    u_bar = _validate_u_bar(constraints.u_bar if constraints else None, n, c)
    rem = np.maximum(0.0, 1.0 - np.sum(u_bar, axis=1))

    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        fcm_weights = standard_fcm_membership(sq_dists, m)
        U = u_bar + rem[:, None] * fcm_weights
        diff_pow = (U - u_bar) ** m
        V_new = update_V_weighted(X, diff_pow, V)
        objective = float(np.sum(diff_pow * pairwise_sq_distances(X, V_new)))

        delta_v = float(np.max(np.linalg.norm(V_new - V, axis=1)))
        hard = np.argmax(U, axis=1)
        internal, external = evaluator(X, V_new, hard) if evaluator else ({}, {})
        c_stats = compute_constraint_stats(U, hard, constraints)
        snapshots.append(
            IterationSnapshot(
                iteration=it,
                centers=V_new.copy(),
                membership=U.copy(),
                objective=objective,
                delta_v=delta_v,
                hard_labels=hard,
                internal_metrics=internal,
                external_metrics=external,
                constraint_stats=c_stats,
            )
        )
        V = V_new
        if delta_v <= epsilon:
            converged = True
            break

    alg_name = "sSFCM" if np.any(u_bar > 0) else "FCM"
    return SimulationResult(
        algorithm=alg_name,
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )
