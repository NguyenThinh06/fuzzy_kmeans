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


def _hcm_membership(sq_dists: np.ndarray) -> np.ndarray:
    """Gán nhãn cứng (Hard C-Means) với U_{ki} thuộc {0, 1}."""
    n, c = sq_dists.shape
    U = np.zeros((n, c), dtype=float)
    best = np.argmin(sq_dists, axis=1)
    U[np.arange(n), best] = 1.0
    return U


def _mc_fcm_fuzzifiers(
    X: np.ndarray, n_clusters: int, mL: float, mU: float, alpha: float
) -> np.ndarray:
    """Tính vector hệ số mờ hóa m_i in [mL, mU] cho từng điểm dữ liệu (Khang et al., 2020)."""
    diff = X[:, None, :] - X[None, :, :]
    dist_mat = np.sqrt(np.sum(diff * diff, axis=2))
    sorted_dist = np.sort(dist_mat, axis=1)
    k_nn = max(1, int(len(X) / n_clusters))
    # Bỏ khoảng cách tới chính nó (cột 0 = 0), lấy k_nn láng giềng gần nhất
    end_col = min(sorted_dist.shape[1], k_nn + 1)
    delta_star = np.sum(sorted_dist[:, 1:end_col], axis=1)

    d_min = float(np.min(delta_star))
    d_max = float(np.max(delta_star))
    if d_max - d_min <= 1e-12:
        return np.full(len(X), mL, dtype=float)

    ratio = (delta_star - d_min) / (d_max - d_min)
    return mL + (mU - mL) * (ratio ** alpha)


def _mc_fcm_membership(sq_dists: np.ndarray, m_vec: np.ndarray) -> np.ndarray:
    """Cập nhật độ thuộc cho MC-FCM với m_i riêng cho từng điểm."""
    n, c = sq_dists.shape
    U = np.zeros((n, c), dtype=float)
    zero_mask = sq_dists <= 1e-18
    has_zero = np.any(zero_mask, axis=1)

    if np.any(has_zero):
        counts = np.sum(zero_mask[has_zero], axis=1, keepdims=True)
        U[has_zero] = zero_mask[has_zero].astype(float) / counts

    if np.any(~has_zero):
        d = sq_dists[~has_zero]
        exponents = (-1.0 / (m_vec[~has_zero] - 1.0))[:, None]
        inv = d ** exponents
        U[~has_zero] = inv / np.sum(inv, axis=1, keepdims=True)
    return U


def run_hcm(
    X: np.ndarray,
    V0: np.ndarray,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    constraints: Optional[ConstraintSpec] = None,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """Thuật toán Hard C-Means (K-Means chuẩn)."""
    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        U = _hcm_membership(sq_dists)
        objective = float(np.sum(U * sq_dists))
        V_new = update_V_weighted(X, U, V)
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
        algorithm="HCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )


def run_fcm(
    X: np.ndarray,
    V0: np.ndarray,
    m: float = 2.0,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    constraints: Optional[ConstraintSpec] = None,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """Thuật toán Fuzzy C-Means (FCM chuẩn của Bezdek)."""
    if m <= 1.0:
        raise ValueError("Tham số mờ hóa m của FCM chuẩn phải lớn hơn 1.")

    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        U = standard_fcm_membership(sq_dists, m)
        weights = U ** m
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
        algorithm="FCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )


def run_mc_fcm(
    X: np.ndarray,
    V0: np.ndarray,
    mL: float = 1.5,
    mU: float = 4.0,
    alpha: float = 0.7,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    constraints: Optional[ConstraintSpec] = None,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """Thuật toán MC-FCM với hệ số mờ hóa đa mức m_i theo mật độ cục bộ."""
    if mL <= 1.0 or mU < mL:
        raise ValueError("Cần thỏa mãn 1 < mL <= mU cho MC-FCM.")

    n_clusters = V0.shape[0]
    m_vec = _mc_fcm_fuzzifiers(X, n_clusters, mL, mU, alpha)
    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        U = _mc_fcm_membership(sq_dists, m_vec)
        weights = U ** m_vec[:, None]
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
        algorithm="MC-FCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
        fuzzification_weights=m_vec,
    )
