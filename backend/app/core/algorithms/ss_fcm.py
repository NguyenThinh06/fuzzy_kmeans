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
    Hỗ trợ cả hai trường hợp m > 1 (Công thức 4, 6) và m = 1 (Công thức 4, 8).
    """
    if m < 1.0:
        raise ValueError("Tham số mờ hóa m của sSFCM phải >= 1.")

    n, c = X.shape[0], V0.shape[0]
    u_bar = _validate_u_bar(constraints.u_bar if constraints else None, n, c)
    rem = np.maximum(0.0, 1.0 - np.sum(u_bar, axis=1))

    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False
    is_hard = abs(m - 1.0) <= 1e-9

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        if is_hard:
            best = np.argmin(sq_dists, axis=1)
            U = u_bar.copy()
            U[np.arange(n), best] += rem
            diff = np.abs(U - u_bar)
            objective = float(np.sum(diff * sq_dists))
            V_new = update_V_weighted(X, diff, V)
        else:
            fcm_weights = standard_fcm_membership(sq_dists, m)
            U = u_bar + rem[:, None] * fcm_weights
            diff_pow = np.abs(U - u_bar) ** m
            objective = float(np.sum(diff_pow * sq_dists))
            V_new = update_V_weighted(X, diff_pow, V)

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

    alg_name = "sSFCM (m=1)" if is_hard else "sSFCM"
    return SimulationResult(
        algorithm=alg_name,
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )


def run_esfcm(
    X: np.ndarray,
    V0: np.ndarray,
    constraints: Optional[ConstraintSpec] = None,
    lam: float = 1.0,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """
    Thuật toán eSFCM (Semi-Supervised Entropy Regularized FCM - Yasunori et al., 2009).
    Cập nhật U theo Công thức (14) và V theo Công thức (10) (trọng số là u_{ki}).
    """
    if lam <= 0.0:
        raise ValueError("Tham số điều chuẩn entropy lambda phải > 0.")

    n, c = X.shape[0], V0.shape[0]
    u_bar = _validate_u_bar(constraints.u_bar if constraints else None, n, c)
    rem = np.maximum(0.0, 1.0 - np.sum(u_bar, axis=1))

    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        # Softmax ổn định số bằng cách trừ giá trị lớn nhất theo từng hàng
        logits = -lam * sq_dists
        logits -= np.max(logits, axis=1, keepdims=True)
        exp_logits = np.exp(logits)
        softmax_probs = exp_logits / np.sum(exp_logits, axis=1, keepdims=True)

        U = u_bar + rem[:, None] * softmax_probs

        diff = np.abs(U - u_bar)
        entropy = np.where(diff > 1e-15, diff * np.log(np.maximum(diff, 1e-15)), 0.0)
        objective = float(np.sum(U * sq_dists) + (1.0 / lam) * np.sum(entropy))

        # Công thức (10): tâm cụm dùng trực tiếp U (không trừ u_bar)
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
        algorithm="eSFCM",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )
