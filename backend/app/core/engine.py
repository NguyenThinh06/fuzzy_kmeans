from __future__ import annotations

from typing import Any, Optional

import numpy as np
from sklearn.decomposition import PCA

from .algorithms import (
    ConstraintSpec,
    SimulationResult,
    initialize_centers,
    run_esfcm,
    run_fcm,
    run_hcm,
    run_mc_fcm,
    run_pc_fcm,
    run_ssfcm,
    run_ssmc_fcm,
)
from .datasets import DatasetBundle, scale_features
from .evaluation import evaluate_external, evaluate_internal

ALGORITHM_META = [
    {
        "id": "FCM",
        "name": "FCM (Fuzzy C-Means chuẩn)",
        "group": "Không ràng buộc",
        "uses_u_bar": False,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "Thuật toán phân cụm mờ chuẩn của Bezdek với một hệ số mờ hóa m cố định.",
    },
    {
        "id": "HCM",
        "name": "HCM (K-Means cứng)",
        "group": "Không ràng buộc",
        "uses_u_bar": False,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "Phân cụm cứng cổ điển (tương ứng trường hợp m = 1, không giám sát).",
    },
    {
        "id": "MC-FCM",
        "name": "MC-FCM (Đa hệ số mờ hóa)",
        "group": "Không ràng buộc",
        "uses_u_bar": False,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "Mỗi điểm có hệ số mờ m_i riêng trong [mL, mU] theo mật độ láng giềng (Khang et al., 2020).",
    },
    {
        "id": "sSFCM",
        "name": "sSFCM (m > 1 — Yasunori 2009)",
        "group": "Ràng buộc độ thuộc ū",
        "uses_u_bar": True,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "FCM bán giám sát giữ sàn độ thuộc u_ki >= ū_ki qua hàm mục tiêu |u_ki - ū_ki|^m.",
    },
    {
        "id": "sSFCM_m1",
        "name": "sSFCM (m = 1 — HCM bán giám sát)",
        "group": "Ràng buộc độ thuộc ū",
        "uses_u_bar": True,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "Biến thể bán giám sát cứng m=1: cộng phần dư (1 - sum ū) cho cụm gần nhất.",
    },
    {
        "id": "eSFCM",
        "name": "eSFCM (Entropy — Yasunori 2009)",
        "group": "Ràng buộc độ thuộc ū",
        "uses_u_bar": True,
        "uses_monitored": False,
        "uses_pairwise": False,
        "description": "FCM bán giám sát điều chuẩn entropy với tham số λ; tâm cụm cập nhật trực tiếp từ u_ki.",
    },
    {
        "id": "sSMC-FCM",
        "name": "sSMC-FCM (Đa hệ số mờ bán giám sát)",
        "group": "Ràng buộc phần tử giám sát",
        "uses_u_bar": False,
        "uses_monitored": True,
        "uses_pairwise": False,
        "description": "Dùng hệ số mờ cao M' > M cho các phần tử giám sát để kéo độ thuộc về cụm đúng (Khang et al., 2021).",
    },
    {
        "id": "PC-FCM",
        "name": "PC-FCM (Ràng buộc cặp điểm ML/CL)",
        "group": "Ràng buộc cặp điểm",
        "uses_u_bar": True,
        "uses_monitored": False,
        "uses_pairwise": True,
        "description": "Tối ưu lồi với ràng buộc Must-Link (cùng cụm) và Cannot-Link (khác cụm); hỗ trợ kết hợp ū.",
    },
]


def build_constraint_spec(
    n_samples: int,
    n_clusters: int,
    u_bar_entries: Optional[list[dict[str, Any]]] = None,
    monitored_entries: Optional[list[dict[str, Any]]] = None,
    must_link: Optional[list[list[int] | tuple[int, int]]] = None,
    cannot_link: Optional[list[list[int] | tuple[int, int]]] = None,
) -> ConstraintSpec:
    u_bar = np.zeros((n_samples, n_clusters), dtype=float)
    if u_bar_entries:
        for entry in u_bar_entries:
            p_idx = int(entry["point_index"])
            c_idx = int(entry["cluster_index"])
            val = float(entry["value"])
            if 0 <= p_idx < n_samples and 0 <= c_idx < n_clusters:
                u_bar[p_idx, c_idx] = max(0.0, min(1.0, val))

    # Nếu tổng hàng vượt 1 do người dùng gán nhiều ràng buộc trên 1 điểm, chuẩn hóa lại
    row_sums = np.sum(u_bar, axis=1)
    over = row_sums > 1.0
    if np.any(over):
        u_bar[over] /= row_sums[over, None]

    monitored: dict[int, int] = {}
    if monitored_entries:
        for entry in monitored_entries:
            p_idx = int(entry["point_index"])
            c_idx = int(entry["cluster_index"])
            if 0 <= p_idx < n_samples and 0 <= c_idx < n_clusters:
                monitored[p_idx] = c_idx

    ml_pairs = [(int(p[0]), int(p[1])) for p in (must_link or []) if len(p) >= 2]
    cl_pairs = [(int(p[0]), int(p[1])) for p in (cannot_link or []) if len(p) >= 2]

    return ConstraintSpec(
        u_bar=u_bar,
        monitored_elements=monitored,
        must_link=ml_pairs,
        cannot_link=cl_pairs,
    )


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


def _check_constraint_warnings(
    algorithm: str, constraints: ConstraintSpec, include_u_bar_in_pc: bool
) -> list[str]:
    warnings: list[str] = []
    has_u_bar = constraints.u_bar is not None and bool(np.any(constraints.u_bar > 1e-12))
    has_mon = len(constraints.monitored_elements) > 0
    has_pair = len(constraints.must_link) > 0 or len(constraints.cannot_link) > 0

    if algorithm in ("HCM", "FCM", "MC-FCM") and (has_u_bar or has_mon or has_pair):
        warnings.append(
            f"Thuật toán {algorithm} không sử dụng ràng buộc (chạy ở chế độ không giám sát để làm đường cơ sở đối chiếu)."
        )
    elif algorithm in ("sSFCM", "sSFCM_m1", "eSFCM"):
        if not has_u_bar:
            warnings.append(
                f"{algorithm} sử dụng ma trận độ thuộc giám sát ū, nhưng hiện chưa có điểm nào được gán ū > 0."
            )
        if has_pair:
            warnings.append(
                f"{algorithm} không sử dụng ràng buộc cặp điểm ML/CL; hãy chọn PC-FCM nếu muốn áp dụng ML/CL."
            )
    elif algorithm == "sSMC-FCM":
        if not has_mon:
            warnings.append(
                "sSMC-FCM chưa có phần tử giám sát nào; thuật toán sẽ hành xử như FCM chuẩn."
            )
        if has_pair:
            warnings.append(
                "sSMC-FCM không dùng ràng buộc cặp điểm ML/CL; hãy chọn PC-FCM để áp dụng ML/CL."
            )
    elif algorithm == "PC-FCM":
        if not has_pair and not (include_u_bar_in_pc and has_u_bar):
            warnings.append(
                "PC-FCM chưa có cặp Must-Link hoặc Cannot-Link nào; thuật toán chạy tương đương FCM chuẩn."
            )
        if has_u_bar and not include_u_bar_in_pc:
            warnings.append(
                "Đang có ràng buộc ū trên đồ thị nhưng chưa bật tùy chọn kết hợp ū trong PC-FCM."
            )
    return warnings


def execute_algorithm(
    algorithm: str,
    X_work: np.ndarray,
    V0: np.ndarray,
    constraints: ConstraintSpec,
    params: dict[str, Any],
    true_labels_idx: Optional[np.ndarray] = None,
    record_metrics_each_step: bool = True,
) -> SimulationResult:
    n_clusters = V0.shape[0]
    m = float(params.get("m", 2.0))
    mL = float(params.get("mL", 1.5))
    mU = float(params.get("mU", 4.0))
    alpha = float(params.get("alpha", 0.7))
    lam = float(params.get("lam", 1.0))
    M = float(params.get("M", 2.0))
    M1 = float(params.get("M1", 4.0))
    auto_M1 = bool(params.get("auto_M1", False))
    ml_weight = float(params.get("ml_weight", 2.0))
    cl_weight = float(params.get("cl_weight", 2.0))
    include_u_bar_in_pc = bool(params.get("include_u_bar_in_pc", False))
    max_iter = int(params.get("max_iter", 100))
    epsilon = float(params.get("epsilon", 1e-5))

    def step_eval(
        X_arr: np.ndarray, _V: np.ndarray, hard: np.ndarray
    ) -> tuple[dict[str, float], dict[str, float]]:
        if not record_metrics_each_step:
            return {}, {}
        internal = evaluate_internal(
            X_arr, hard, n_clusters, include_exact_silhouette=False
        )
        external, _ = evaluate_external(true_labels_idx, hard)
        return internal, external

    if algorithm == "HCM":
        res = run_hcm(
            X_work, V0, max_iter=max_iter, epsilon=epsilon, constraints=constraints, evaluator=step_eval
        )
    elif algorithm == "FCM":
        res = run_fcm(
            X_work, V0, m=m, max_iter=max_iter, epsilon=epsilon, constraints=constraints, evaluator=step_eval
        )
    elif algorithm == "MC-FCM":
        res = run_mc_fcm(
            X_work,
            V0,
            mL=mL,
            mU=mU,
            alpha=alpha,
            max_iter=max_iter,
            epsilon=epsilon,
            constraints=constraints,
            evaluator=step_eval,
        )
    elif algorithm == "sSFCM":
        res = run_ssfcm(
            X_work,
            V0,
            constraints=constraints,
            m=max(1.05, m),
            max_iter=max_iter,
            epsilon=epsilon,
            evaluator=step_eval,
        )
    elif algorithm == "sSFCM_m1":
        res = run_ssfcm(
            X_work,
            V0,
            constraints=constraints,
            m=1.0,
            max_iter=max_iter,
            epsilon=epsilon,
            evaluator=step_eval,
        )
    elif algorithm == "eSFCM":
        res = run_esfcm(
            X_work,
            V0,
            constraints=constraints,
            lam=lam,
            max_iter=max_iter,
            epsilon=epsilon,
            evaluator=step_eval,
        )
    elif algorithm == "sSMC-FCM":
        res = run_ssmc_fcm(
            X_work,
            V0,
            constraints=constraints,
            M=M,
            M1=M1,
            alpha=alpha,
            auto_M1=auto_M1,
            max_iter=max_iter,
            epsilon=epsilon,
            evaluator=step_eval,
        )
    elif algorithm == "PC-FCM":
        # Nếu bật kết hợp cả u_bar trong PC-FCM, áp đặt sàn u_bar trên những điểm có u_bar
        if include_u_bar_in_pc and constraints.u_bar is not None and np.any(constraints.u_bar > 0):
            res = _run_hybrid_pc_ssfcm(
                X_work, V0, constraints, m, ml_weight, cl_weight, max_iter, epsilon, step_eval
            )
        else:
            res = run_pc_fcm(
                X_work,
                V0,
                constraints=constraints,
                m=m,
                ml_weight=ml_weight,
                cl_weight=cl_weight,
                max_iter=max_iter,
                epsilon=epsilon,
                evaluator=step_eval,
            )
    else:
        raise ValueError(f"Thuật toán không hợp lệ: '{algorithm}'.")

    # Tính đầy đủ mọi chỉ số (kể cả SWC/ASWC chính xác) tại ảnh chụp cuối cùng
    if res.snapshots:
        last = res.snapshots[-1]
        last.internal_metrics = evaluate_internal(
            X_work, last.hard_labels, n_clusters, include_exact_silhouette=True
        )
        ext, _ = evaluate_external(true_labels_idx, last.hard_labels)
        last.external_metrics = ext

    res.warnings.extend(_check_constraint_warnings(algorithm, constraints, include_u_bar_in_pc))
    return res


def _run_hybrid_pc_ssfcm(
    X: np.ndarray,
    V0: np.ndarray,
    constraints: ConstraintSpec,
    m: float,
    ml_weight: float,
    cl_weight: float,
    max_iter: int,
    epsilon: float,
    step_eval: Any,
) -> SimulationResult:
    """Biến thể kết hợp cả sàn độ thuộc u_bar (Yasunori) và ràng buộc cặp điểm ML/CL."""
    from .algorithms.base import (
        IterationSnapshot,
        compute_constraint_stats,
        pairwise_sq_distances,
        standard_fcm_membership,
        update_V_weighted,
    )
    from .algorithms.pc_fcm import _unique_pairs
    from .algorithms.ss_fcm import _validate_u_bar

    n, c = X.shape[0], V0.shape[0]
    u_bar = _validate_u_bar(constraints.u_bar, n, c)
    rem = np.maximum(0.0, 1.0 - np.sum(u_bar, axis=1))
    ml_pairs = _unique_pairs(constraints.must_link, n)
    cl_pairs = _unique_pairs(constraints.cannot_link, n)

    ml_adj: dict[int, list[int]] = {}
    for a, b in ml_pairs:
        ml_adj.setdefault(a, []).append(b)
        ml_adj.setdefault(b, []).append(a)
    cl_adj: dict[int, list[int]] = {}
    for a, b in cl_pairs:
        cl_adj.setdefault(a, []).append(b)
        cl_adj.setdefault(b, []).append(a)
    pairwise_pts = sorted(set(ml_adj.keys()) | set(cl_adj.keys()))

    centered = X - np.mean(X, axis=0)
    data_scale = max(1e-8, float(np.mean(np.sum(centered * centered, axis=1))))
    alpha_ml = float(ml_weight) * data_scale
    alpha_cl = float(cl_weight) * data_scale

    V = V0.astype(float).copy()
    U = u_bar + rem[:, None] * standard_fcm_membership(pairwise_sq_distances(X, V), m)
    pairwise_set = set(pairwise_pts)
    unconstrained_mask = np.array([idx not in pairwise_set for idx in range(n)], dtype=bool)
    snapshots: list[IterationSnapshot] = []
    converged = False

    for it in range(1, max_iter + 1):
        sq_dists = pairwise_sq_distances(X, V)
        if np.any(unconstrained_mask):
            U[unconstrained_mask] = (
                u_bar[unconstrained_mask]
                + rem[unconstrained_mask, None]
                * standard_fcm_membership(sq_dists[unconstrained_mask], m)
            )

        # Giải QP có sàn u_bar[k] trên đơn hình cho các điểm có ràng buộc ML/CL
        for _ in range(3 if pairwise_pts else 0):
            for k in pairwise_pts:
                p_vec = np.zeros(c, dtype=float)
                if k in ml_adj and alpha_ml > 0:
                    p_vec -= alpha_ml * np.sum(U[ml_adj[k]], axis=0)
                if k in cl_adj and alpha_cl > 0:
                    p_vec += alpha_cl * np.sum(U[cl_adj[k]], axis=0)
                U[k] = _solve_simplex_with_floor(sq_dists[k], p_vec, u_bar[k], m)

        weights = np.abs(U - u_bar) ** m
        fcm_cost = float(np.sum(weights * sq_dists))
        ml_cost = sum(1.0 - float(np.dot(U[a], U[b])) for a, b in ml_pairs)
        cl_cost = sum(float(np.dot(U[a], U[b])) for a, b in cl_pairs)
        objective = float(fcm_cost + alpha_ml * ml_cost + alpha_cl * cl_cost)

        V_new = update_V_weighted(X, weights, V)
        delta_v = float(np.max(np.linalg.norm(V_new - V, axis=1)))
        hard = np.argmax(U, axis=1)

        internal, external = step_eval(X, V_new, hard)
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
        algorithm="PC-FCM (+ū)",
        converged=converged,
        iterations_run=len(snapshots),
        snapshots=snapshots,
    )


def _solve_simplex_with_floor(
    d: np.ndarray, p: np.ndarray, u_floor: np.ndarray, m: float
) -> np.ndarray:
    """Giải min sum(d_i * u_i^m + p_i * u_i) với u_i >= u_floor_i và sum(u_i) = 1."""
    d_safe = np.maximum(d, 1e-12)
    inv_m_1 = 1.0 / (m - 1.0)
    lo = float(np.min(p + m * d_safe * (u_floor ** (m - 1.0))))
    hi = float(np.max(p + m * d_safe))
    if lo > hi:
        lo, hi = hi, lo

    for _ in range(70):
        mid = 0.5 * (lo + hi)
        cand = np.maximum(0.0, (mid - p) / (m * d_safe)) ** inv_m_1
        u_mid = np.maximum(u_floor, cand)
        s = float(np.sum(u_mid))
        if abs(s - 1.0) <= 1e-10:
            return u_mid / s
        if s < 1.0:
            lo = mid
        else:
            hi = mid

    cand = np.maximum(0.0, (0.5 * (lo + hi) - p) / (m * d_safe)) ** inv_m_1
    u = np.maximum(u_floor, cand)
    s = float(np.sum(u))
    return u / s if s > 0 else np.full(len(d), 1.0 / len(d))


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
        "fuzzification_weights": (
            np.round(res.fuzzification_weights, 5).tolist()
            if res.fuzzification_weights is not None
            else None
        ),
        "effective_M1": (
            round(res.effective_M1, 4) if res.effective_M1 is not None else None
        ),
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
    n_ml_pairs: int = 8,
    n_cl_pairs: int = 8,
    mislabel_rate: float = 0.0,
    seed: int = 42,
) -> dict[str, Any]:
    """
    Tự động sinh ràng buộc tham chiếu từ nhãn thật (hoặc điểm biên FCM) để người dùng thử nghiệm nhanh.
    """
    if bundle.true_label_indices is None:
        raise ValueError("Bộ dữ liệu không có nhãn thật để tự động sinh ràng buộc.")

    rng = np.random.default_rng(seed)
    y = bundle.true_label_indices
    n = len(y)
    n_clusters = int(len(set(y.tolist())))

    # Chọn chỉ số điểm giám sát
    n_pick = max(n_clusters, int(np.floor(n * supervised_rate / 100.0)))
    n_pick = min(n, n_pick)

    if mode == "borderline":
        # Chạy nhanh FCM sơ bộ và ưu tiên chọn các điểm biên có max(u) thấp nhất
        V0 = initialize_centers(X_work, n_clusters, "kmeans++", seed)
        fcm_res = run_fcm(X_work, V0, m=2.0, max_iter=25, epsilon=1e-4)
        U_last = fcm_res.snapshots[-1].membership
        confidence = np.max(U_last, axis=1)
        picked_idx = np.argsort(confidence)[:n_pick].tolist()
    else:
        # Lấy mẫu phân tầng đều theo từng lớp
        picked_idx = []
        classes = sorted(set(y.tolist()))
        per_class = max(1, n_pick // len(classes))
        for cls in classes:
            cls_indices = np.where(y == cls)[0]
            take = min(len(cls_indices), per_class)
            chosen = rng.choice(cls_indices, size=take, replace=False).tolist()
            picked_idx.extend(chosen)
        # Bổ sung cho đủ n_pick nếu còn thiếu
        remaining = [i for i in range(n) if i not in set(picked_idx)]
        need = min(len(remaining), max(0, n_pick - len(picked_idx)))
        if need > 0:
            picked_idx.extend(rng.choice(remaining, size=need, replace=False).tolist())

    # Áp dụng nhiễu nhãn (nếu mislabel_rate > 0) để thử nghiệm cảnh báo Yasunori 2009
    assigned_labels: dict[int, int] = {}
    n_mislabel = int(round(len(picked_idx) * mislabel_rate / 100.0))
    mislabel_set = set(
        rng.choice(picked_idx, size=min(len(picked_idx), n_mislabel), replace=False).tolist()
    ) if n_mislabel > 0 and n_clusters > 1 else set()

    for idx in picked_idx:
        true_c = int(y[idx])
        if idx in mislabel_set:
            other = [c for c in range(n_clusters) if c != true_c]
            assigned_labels[int(idx)] = int(rng.choice(other))
        else:
            assigned_labels[int(idx)] = true_c

    u_bar_entries = [
        {"point_index": idx, "cluster_index": c_idx, "value": round(u_bar_confidence, 3)}
        for idx, c_idx in sorted(assigned_labels.items())
    ]
    monitored_entries = [
        {"point_index": idx, "cluster_index": c_idx}
        for idx, c_idx in sorted(assigned_labels.items())
    ]

    # Sinh cặp điểm Must-Link & Cannot-Link (nếu mode=='borderline', ưu tiên nối điểm biên với lõi)
    ml_pairs: list[list[int]] = []
    cl_pairs: list[list[int]] = []
    classes = sorted(set(y.tolist()))

    # Must-Link: cùng lớp
    attempts = 0
    seen_ml: set[tuple[int, int]] = set()
    while len(ml_pairs) < n_ml_pairs and attempts < n_ml_pairs * 20:
        attempts += 1
        cls = int(rng.choice(classes))
        cls_pts = np.where(y == cls)[0]
        if len(cls_pts) < 2:
            continue
        a, b = rng.choice(cls_pts, size=2, replace=False).tolist()
        pair = (min(a, b), max(a, b))
        if pair not in seen_ml:
            seen_ml.add(pair)
            ml_pairs.append([pair[0], pair[1]])

    # Cannot-Link: khác lớp (ưu tiên cặp gần nhau để giải quyết vùng chồng lấn!)
    if len(classes) >= 2:
        diff_mat = np.linalg.norm(X_work[:, None, :] - X_work[None, :, :], axis=2)
        candidates = []
        for i in range(n):
            for j in range(i + 1, n):
                if y[i] != y[j]:
                    candidates.append((float(diff_mat[i, j]), i, j))
        if mode == "borderline":
            candidates.sort(key=lambda t: t[0])
            pool = candidates[: max(n_cl_pairs * 3, len(candidates) // 10)]
            chosen_idx = rng.choice(len(pool), size=min(n_cl_pairs, len(pool)), replace=False)
            for idx_c in chosen_idx:
                _, a, b = pool[int(idx_c)]
                cl_pairs.append([int(a), int(b)])
        else:
            rng.shuffle(candidates)
            for _, a, b in candidates[:n_cl_pairs]:
                cl_pairs.append([int(a), int(b)])

    return {
        "u_bar_entries": u_bar_entries,
        "monitored_entries": monitored_entries,
        "must_link": ml_pairs,
        "cannot_link": cl_pairs,
        "mislabelled_indices": sorted(mislabel_set),
    }


def run_k_sweep(
    bundle: DatasetBundle,
    X_work: np.ndarray,
    algorithm: str,
    constraints: ConstraintSpec,
    params: dict[str, Any],
    k_min: int = 2,
    k_max: int = 8,
    seed: int = 42,
) -> dict[str, Any]:
    """
    Quét số cụm k trong [k_min, k_max] và tính tương quan Pearson giữa chỉ số nội bộ và ngoại bộ
    theo phương pháp luận của bài báo Vendramin et al. (2010).
    """
    n = len(X_work)
    k_max = min(k_max, n - 1)
    k_min = max(2, min(k_min, k_max))

    records: list[dict[str, Any]] = []
    # Khi k thay đổi, bỏ qua u_bar/monitored gắn cứng theo chỉ số cụm cũ để tránh lệch chiều, giữ ML/CL
    sweep_constraints = ConstraintSpec(
        u_bar=None,
        monitored_elements={},
        must_link=constraints.must_link,
        cannot_link=constraints.cannot_link,
    )
    sweep_alg = algorithm
    if algorithm in ("sSFCM", "sSFCM_m1", "eSFCM", "sSMC-FCM"):
        # Nếu dùng thuật toán bán giám sát dựa trên chỉ số cụm cố định, chuyển sang FCM/PC-FCM tương ứng khi quét k
        sweep_alg = "FCM" if algorithm != "sSFCM_m1" else "HCM"

    for k in range(k_min, k_max + 1):
        V0 = initialize_centers(X_work, k, "kmeans++", seed)
        res = execute_algorithm(
            sweep_alg,
            X_work,
            V0,
            sweep_constraints,
            params,
            true_labels_idx=bundle.true_label_indices,
            record_metrics_each_step=False,
        )
        last = res.snapshots[-1]
        records.append(
            {
                "k": k,
                "iterations": res.iterations_run,
                "objective": round(last.objective, 5),
                "internal": {m_name: round(val, 5) for m_name, val in last.internal_metrics.items()},
                "external": {m_name: round(val, 5) for m_name, val in last.external_metrics.items()},
            }
        )

    # Tính tương quan Pearson giữa từng chỉ số nội bộ và ARI / Jaccard (Vendramin 2010, Section 4)
    correlations: dict[str, dict[str, float]] = {}
    if bundle.true_label_indices is not None and len(records) >= 3:
        internal_names = ["SSWC", "ASSWC", "SWC", "ASWC", "PBM", "VRC", "DBI"]
        ext_names = ["ARI", "Jaccard", "RI"]
        for ext_name in ext_names:
            ext_vec = np.array([r["external"].get(ext_name, 0.0) for r in records], dtype=float)
            correlations[ext_name] = {}
            for int_name in internal_names:
                int_vec = np.array([r["internal"].get(int_name, 0.0) for r in records], dtype=float)
                # Remark 1 (Vendramin 2010): DBI là chỉ số cực tiểu nên đảo dấu trước khi tính tương quan
                if int_name == "DBI":
                    int_vec = -int_vec
                if np.std(int_vec) < 1e-12 or np.std(ext_vec) < 1e-12:
                    corr = 0.0
                else:
                    corr = float(np.corrcoef(int_vec, ext_vec)[0, 1])
                correlations[ext_name][int_name] = round(corr, 4)

    return {
        "evaluated_algorithm": sweep_alg,
        "records": records,
        "correlations": correlations,
    }


def run_sensitivity_sweep(
    bundle: DatasetBundle,
    X_work: np.ndarray,
    algorithm: str,
    n_clusters: int,
    base_constraints: ConstraintSpec,
    base_params: dict[str, Any],
    sweep_param: str,
    sweep_values: list[float],
    init_method: str = "kmeans++",
    seed: int = 42,
) -> dict[str, Any]:
    """Quét một tham số (m, lam, M1, ml_weight, cl_weight, u_bar_scale, supervised_rate) để xem độ nhạy."""
    results: list[dict[str, Any]] = []
    V0_fixed = initialize_centers(
        X_work,
        n_clusters,
        "kmeans++" if init_method == "monitored_mean" else init_method,
        seed,
    )

    for val in sweep_values:
        params = dict(base_params)
        constraints = base_constraints
        V0 = V0_fixed.copy()

        if sweep_param == "u_bar_scale":
            # Thay đổi độ lớn ū của tất cả các điểm đang có ràng buộc thành val
            if base_constraints.u_bar is not None:
                u_new = np.zeros_like(base_constraints.u_bar)
                for r in range(u_new.shape[0]):
                    if np.sum(base_constraints.u_bar[r]) > 1e-12:
                        c_target = int(np.argmax(base_constraints.u_bar[r]))
                        u_new[r, c_target] = max(0.0, min(1.0, float(val)))
                constraints = ConstraintSpec(
                    u_bar=u_new,
                    monitored_elements=base_constraints.monitored_elements,
                    must_link=base_constraints.must_link,
                    cannot_link=base_constraints.cannot_link,
                )
        elif sweep_param == "supervised_rate":
            if bundle.true_label_indices is not None:
                gen = generate_auto_constraints(
                    bundle,
                    X_work,
                    mode="stratified",
                    supervised_rate=float(val),
                    u_bar_confidence=0.7,
                    n_ml_pairs=int(max(1, val // 2)),
                    n_cl_pairs=int(max(1, val // 2)),
                    seed=seed,
                )
                constraints = build_constraint_spec(
                    len(X_work),
                    n_clusters,
                    u_bar_entries=gen["u_bar_entries"],
                    monitored_entries=gen["monitored_entries"],
                    must_link=gen["must_link"],
                    cannot_link=gen["cannot_link"],
                )
                if init_method == "monitored_mean":
                    V0 = initialize_centers(
                        X_work,
                        n_clusters,
                        "monitored_mean",
                        seed,
                        monitored_elements=constraints.monitored_elements,
                    )
        elif sweep_param in ("m", "lam", "M", "M1", "ml_weight", "cl_weight", "alpha"):
            params[sweep_param] = float(val)
        else:
            raise ValueError(f"Tham số quét không hỗ trợ: {sweep_param}")

        res = execute_algorithm(
            algorithm,
            X_work,
            V0,
            constraints,
            params,
            true_labels_idx=bundle.true_label_indices,
            record_metrics_each_step=False,
        )
        last = res.snapshots[-1]
        results.append(
            {
                "value": float(val),
                "iterations": res.iterations_run,
                "objective": round(last.objective, 5),
                "satisfaction_rate": round(last.constraint_stats.get("satisfaction_rate", 1.0), 4),
                "internal": {k: round(v, 5) for k, v in last.internal_metrics.items()},
                "external": {k: round(v, 5) for k, v in last.external_metrics.items()},
            }
        )

    return {
        "algorithm": algorithm,
        "sweep_param": sweep_param,
        "points": results,
    }
