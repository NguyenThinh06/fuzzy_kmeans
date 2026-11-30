from __future__ import annotations

import numpy as np

from .base import (
    IterationSnapshot,
    SimulationResult,
    SnapshotEvaluator,
    compute_constraint_stats,
    pairwise_sq_distances,
    update_V_weighted,
)


def _hard_membership(sq_dists: np.ndarray) -> np.ndarray:
    """Gán nhãn cứng (Hard C-Means) với U_{ki} thuộc {0, 1}."""
    n, c = sq_dists.shape
    U = np.zeros((n, c), dtype=float)
    best = np.argmin(sq_dists, axis=1)
    U[np.arange(n), best] = 1.0
    return U


def run_kmeans(
    X: np.ndarray,
    V0: np.ndarray,
    max_iter: int = 100,
    epsilon: float = 1e-5,
    evaluator: SnapshotEvaluator = None,
) -> SimulationResult:
    """Thuật toán Hard C-Means (K-Means chuẩn)."""
    V = V0.astype(float).copy()
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        U = _hard_membership(sq_dists)
        V_new = update_V_weighted(X, U, V)
        objective = float(np.sum(U * pairwise_sq_distances(X, V_new)))
        delta_v = float(np.max(np.linalg.norm(V_new - V, axis=1)))
        hard = np.argmax(U, axis=1)

        internal, external = evaluator(X, V_new, hard) if evaluator else ({}, {})
        c_stats = compute_constraint_stats(U, hard, None)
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
        algorithm="KMeans",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )
