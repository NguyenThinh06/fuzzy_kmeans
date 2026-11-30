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


def _unique_pairs(pairs: list[tuple[int, int]], n: int) -> list[tuple[int, int]]:
    seen: set[tuple[int, int]] = set()
    clean: list[tuple[int, int]] = []
    for a, b in pairs:
        if a == b or not (0 <= a < n and 0 <= b < n):
            continue
        pair = (min(a, b), max(a, b))
        if pair not in seen:
            seen.add(pair)
            clean.append(pair)
    return clean


def _solve_simplex_qp_m2(d: np.ndarray, p: np.ndarray) -> np.ndarray:
    """
    Giải chính xác bài toán:
        min_{u >= 0, sum(u) = 1} sum_i (d_i * u_i^2 + p_i * u_i)
    Nghiệm KKT: u_i(lam) = max(0, (lam - p_i) / (2 * d_i)).
    """
    c = len(d)
    d_safe = np.maximum(d, 1e-12)
    order = np.argsort(p)
    p_sorted = p[order]
    inv_2d_sorted = 1.0 / (2.0 * d_safe[order])

    cum_inv_2d = np.cumsum(inv_2d_sorted)
    cum_p_over_2d = np.cumsum(p_sorted * inv_2d_sorted)

    lam = float((1.0 + cum_p_over_2d[-1]) / cum_inv_2d[-1])
    for r in range(c):
        cand_lam = (1.0 + cum_p_over_2d[r]) / cum_inv_2d[r]
        if r == c - 1 or cand_lam <= p_sorted[r + 1] + 1e-12:
            lam = float(cand_lam)
            break

    u = np.maximum(0.0, (lam - p) / (2.0 * d_safe))
    s = float(np.sum(u))
    return u / s if s > 0 else np.full(c, 1.0 / c)


def _solve_simplex_convex_general_m(d: np.ndarray, p: np.ndarray, m: float) -> np.ndarray:
    """
    Giải chính xác bài toán lồi với m > 1 bất kỳ:
        min_{u >= 0, sum(u) = 1} sum_i (d_i * u_i^m + p_i * u_i)
    Nghiệm KKT: u_i(lam) = max(0, (lam - p_i) / (m * d_i))^(1/(m-1)).
    """
    if abs(m - 2.0) <= 1e-9:
        return _solve_simplex_qp_m2(d, p)

    d_safe = np.maximum(d, 1e-12)
    inv_m_1 = 1.0 / (m - 1.0)
    lo = float(np.min(p))
    hi = float(np.max(p + m * d_safe))

    for _ in range(70):
        mid = 0.5 * (lo + hi)
        u_mid = np.maximum(0.0, (mid - p) / (m * d_safe)) ** inv_m_1
        s = float(np.sum(u_mid))
        if abs(s - 1.0) <= 1e-10:
            return u_mid / s
        if s < 1.0:
            lo = mid
        else:
            hi = mid

    u = np.maximum(0.0, (0.5 * (lo + hi) - p) / (m * d_safe)) ** inv_m_1
    s = float(np.sum(u))
    return u / s if s > 0 else np.full(len(d), 1.0 / len(d))


def run_pc_fcm(
    X: np.ndarray,
    V0: np.ndarray,
    constraints: Optional[ConstraintSpec] = None,
    m: float = 2.0,
    ml_weight: float = 2.0,
    cl_weight: float = 2.0,
    normalize_penalty: bool = True,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """
    Thuật toán PC-FCM (Pairwise-Constrained FCM) với ràng buộc cặp điểm:
    - Must-Link (ML): phạt khi hai điểm thuộc cụm khác nhau: alpha_ML * (1 - sum_i u_ki * u_li)
    - Cannot-Link (CL): phạt khi hai điểm thuộc cùng cụm: alpha_CL * sum_i u_ki * u_li
    Cập nhật U theo tọa độ khối (Gauss-Seidel) trên đơn hình xác suất đảm bảo u_ki in [0, 1]
    và giảm đơn điệu hàm mục tiêu J qua mỗi vòng lặp.
    """
    if m <= 1.0:
        raise ValueError("Tham số mờ hóa m của PC-FCM phải > 1.")

    n, c = X.shape[0], V0.shape[0]
    ml_pairs = _unique_pairs(constraints.must_link if constraints else [], n)
    cl_pairs = _unique_pairs(constraints.cannot_link if constraints else [], n)

    ml_adj: dict[int, list[int]] = {}
    for a, b in ml_pairs:
        ml_adj.setdefault(a, []).append(b)
        ml_adj.setdefault(b, []).append(a)

    cl_adj: dict[int, list[int]] = {}
    for a, b in cl_pairs:
        cl_adj.setdefault(a, []).append(b)
        cl_adj.setdefault(b, []).append(a)

    constrained_points = sorted(set(ml_adj.keys()) | set(cl_adj.keys()))

    # Chuẩn hóa trọng số phạt theo phương sai trung bình dữ liệu để ổn định trên mọi thang đo
    data_scale = 1.0
    if normalize_penalty:
        centered = X - np.mean(X, axis=0)
        data_scale = max(1e-8, float(np.mean(np.sum(centered * centered, axis=1))))

    alpha_ml = float(ml_weight) * data_scale
    alpha_cl = float(cl_weight) * data_scale

    V = V0.astype(float).copy()
    U = standard_fcm_membership(pairwise_sq_distances(X, V), m)
    constrained_set = set(constrained_points)
    unconstrained_mask = np.array(
        [idx not in constrained_set for idx in range(n)], dtype=bool
    )
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)

        # Chỉ cập nhật công thức FCM chuẩn cho điểm không có ràng buộc cặp;
        # giữ nguyên U khởi tạo/ấm của các điểm có ràng buộc để tối ưu tọa độ khối đơn điệu
        if np.any(unconstrained_mask):
            U[unconstrained_mask] = standard_fcm_membership(
                sq_dists[unconstrained_mask], m
            )

        # Điểm có ràng buộc cặp giải tối ưu lồi chính xác trên đơn hình theo từng điểm
        for _pass in range(3 if constrained_points else 0):
            for k in constrained_points:
                p_vec = np.zeros(c, dtype=float)
                if k in ml_adj and alpha_ml > 0:
                    p_vec -= alpha_ml * np.sum(U[ml_adj[k]], axis=0)
                if k in cl_adj and alpha_cl > 0:
                    p_vec += alpha_cl * np.sum(U[cl_adj[k]], axis=0)
                U[k] = _solve_simplex_convex_general_m(sq_dists[k], p_vec, m)

        weights = U ** m
        fcm_cost = float(np.sum(weights * sq_dists))
        ml_cost = sum(1.0 - float(np.dot(U[a], U[b])) for a, b in ml_pairs)
        cl_cost = sum(float(np.dot(U[a], U[b])) for a, b in cl_pairs)
        objective = float(fcm_cost + alpha_ml * ml_cost + alpha_cl * cl_cost)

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
        algorithm="PC-FCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )
