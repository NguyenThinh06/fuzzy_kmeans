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


def _solve_ssmc_equation(a: float, b: float, c_rhs: float, tol: float = 1e-10) -> float:
    """Giải phương trình đơn điệu tăng x / (x + a)^b = c_rhs với x >= 0 bằng chia đôi."""
    if c_rhs <= 0.0:
        return 0.0
    if a <= 0.0:
        # Khi a == 0, x^{1-b} = c_rhs
        return float(c_rhs ** (1.0 / max(1e-9, 1.0 - b)))

    def f(x: float) -> float:
        return x / ((x + a) ** b)

    lo = 0.0
    hi = 1.0
    while f(hi) < c_rhs and hi < 1e12:
        hi *= 2.0

    for _ in range(80):
        mid = 0.5 * (lo + hi)
        val = f(mid)
        if abs(val - c_rhs) <= tol:
            return mid
        if val < c_rhs:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def compute_M1_from_alpha(
    X: np.ndarray,
    V0: np.ndarray,
    M: float,
    alpha: float,
    monitored_elements: dict[int, int],
) -> float:
    """
    Tính giá trị M' tối ưu từ ngưỡng tin cậy alpha (sSMC-FCM, Khang et al. 2021).
    Bảo đảm độ thuộc giám sát đạt tối thiểu alpha khi có thể.
    """
    if not monitored_elements or alpha <= 0.0 or alpha >= 1.0:
        return M + 2.0

    sq_dists = pairwise_sq_distances(X, V0)
    U_base = standard_fcm_membership(sq_dists, M)
    right_vals: list[float] = []
    for idx, k in monitored_elements.items():
        u_ik = float(U_base[idx, k])
        if 1e-9 < u_ik < 1.0 - 1e-9:
            ratio = (1.0 - alpha) / (1.0 / u_ik - 1.0)
            if ratio > 0.0:
                right_vals.append(M * (ratio ** (M - 1.0)))

    if not right_vals:
        return M + 2.0

    min_right = min(right_vals)
    # Tìm M' >= M (bắt đầu sau đỉnh của g(x) = x * alpha^{x-1} nếu cần)
    peak_x = -1.0 / np.log(alpha)
    val = max(M, peak_x)
    while val * (alpha ** (val - 1.0)) > min_right and val < 50.0:
        val += 0.5
    return float(max(M + 0.5, min(val, 50.0)))


def run_ssmc_fcm(
    X: np.ndarray,
    V0: np.ndarray,
    constraints: Optional[ConstraintSpec] = None,
    M: float = 2.0,
    M1: float = 4.0,
    alpha: float = 0.6,
    auto_M1: bool = False,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """
    Thuật toán sSMC-FCM (Semi-Supervised FCM using Multiple Fuzzification Coefficients).
    Khắc phục các lỗi của bản khóa trước: hỗ trợ calc_M1 từ alpha, bảo vệ dmin==0, không rò rỉ nhãn.
    """
    if M <= 1.0:
        raise ValueError("Tham số mờ hóa nền M phải > 1.")

    monitored = dict(constraints.monitored_elements) if constraints else {}
    effective_M1 = (
        compute_M1_from_alpha(X, V0, M, alpha, monitored) if auto_M1 else float(M1)
    )
    if effective_M1 <= M:
        effective_M1 = M + 0.5

    n, c = X.shape[0], V0.shape[0]
    m_mat = np.full((n, c), M, dtype=float)
    for idx, lbl in monitored.items():
        if 0 <= idx < n and 0 <= lbl < c:
            m_mat[idx, lbl] = effective_M1

    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False
    b_exp = (effective_M1 - M) / (effective_M1 - 1.0)

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        dists = np.sqrt(np.maximum(sq_dists, 0.0))
        U = standard_fcm_membership(sq_dists, M)

        # Cập nhật riêng cho các phần tử được giám sát
        for idx, k in monitored.items():
            if not (0 <= idx < n and 0 <= k < c):
                continue
            row_dist = dists[idx]
            if row_dist[k] <= 1e-12:
                U[idx] = 0.0
                U[idx, k] = 1.0
                continue

            d_min = max(float(np.min(row_dist)), 1e-12)
            d_rel = np.maximum(row_dist / d_min, 1e-12)

            d_tilde = np.zeros(c, dtype=float)
            mask_other = np.ones(c, dtype=bool)
            mask_other[k] = False
            d_tilde[mask_other] = (M * (d_rel[mask_other] ** 2)) ** (-1.0 / (M - 1.0))
            a_val = float(np.sum(d_tilde[mask_other]))
            c_rhs = float((effective_M1 * (d_rel[k] ** 2)) ** (-1.0 / (effective_M1 - 1.0)))
            d_tilde[k] = _solve_ssmc_equation(a_val, b_exp, c_rhs)

            total_tilde = float(np.sum(d_tilde))
            if total_tilde > 0.0:
                U[idx] = d_tilde / total_tilde

        weights = U ** m_mat
        objective = float(np.sum(weights * sq_dists))
        V_new = update_V_weighted(X, weights, V)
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

    return SimulationResult(
        algorithm="sSMC-FCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
        fuzzification_weights=np.max(m_mat, axis=1),
        effective_M1=effective_M1,
    )
