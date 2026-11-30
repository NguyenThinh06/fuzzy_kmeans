from __future__ import annotations

from typing import Any, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sklearn.preprocessing import LabelEncoder

from .core.algorithms import initialize_centers
from .core.datasets import (
    BUILTIN_CATALOG,
    DatasetBundle,
    _compute_display_2d,
    load_builtin_dataset,
    parse_custom_csv,
)
from .core.engine import (
    ALGORITHM_META,
    build_constraint_spec,
    execute_algorithm,
    generate_auto_constraints,
    prepare_projection,
    run_k_sweep,
    run_sensitivity_sweep,
    serialize_simulation_result,
)
from .schemas import (
    AutoConstraintsRequest,
    CompareRequest,
    CsvParseRequest,
    CustomDatasetPayload,
    KSweepRequest,
    SensitivityRequest,
    SimulateRequest,
)

app = FastAPI(
    title="Fuzzy K-Means Simulation Studio API",
    description="API mô phỏng các thuật toán phân cụm mờ bán giám sát và có ràng buộc.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _resolve_dataset(
    dataset_id: str, custom_dataset: Optional[CustomDatasetPayload], seed: int = 42
) -> DatasetBundle:
    if custom_dataset is not None:
        X = np.asarray(custom_dataset.points, dtype=float)
        if X.ndim != 2 or X.shape[0] < 2 or X.shape[1] < 1:
            raise HTTPException(
                status_code=400, detail="Dữ liệu tùy chỉnh phải có ít nhất 2 điểm."
            )
        labels = custom_dataset.true_labels
        label_idx = None
        sug_k = 2
        if labels and len(labels) == len(X):
            label_idx = LabelEncoder().fit_transform(labels)
            sug_k = max(2, min(12, len(set(labels))))
        pts_2d, is_native = _compute_display_2d(X)
        feat_names = custom_dataset.feature_names or [
            f"Trục {i + 1}" for i in range(X.shape[1])
        ]
        return DatasetBundle(
            dataset_id="custom",
            name=custom_dataset.name,
            description=f"{X.shape[0]} điểm, {X.shape[1]} chiều.",
            X_raw=X,
            X_display_2d=pts_2d,
            feature_names=feat_names,
            true_labels=labels,
            true_label_indices=label_idx,
            suggested_k=sug_k,
            is_2d_native=is_native,
        )
    try:
        return load_builtin_dataset(dataset_id, seed=seed)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _resolve_initial_centers(
    X_work: np.ndarray,
    bundle: DatasetBundle,
    n_clusters: int,
    init_method: str,
    seed: int,
    monitored_elements: dict[int, int],
    custom_centers_2d: Optional[list[list[float]]],
    scaler: Optional[object],
) -> np.ndarray:
    custom_work = None
    if init_method == "custom" and custom_centers_2d is not None:
        if not bundle.is_2d_native or X_work.shape[1] != 2:
            raise HTTPException(
                status_code=400,
                detail="Khởi tạo tâm bằng tay trên canvas chỉ hỗ trợ dữ liệu 2D gốc.",
            )
        raw_c = np.asarray(custom_centers_2d, dtype=float)
        custom_work = scaler.transform(raw_c) if scaler is not None else raw_c
    return initialize_centers(
        X_work,
        n_clusters=n_clusters,
        method=init_method,
        seed=seed,
        monitored_elements=monitored_elements,
        custom_centers=custom_work,
    )


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/meta")
def get_metadata() -> dict[str, Any]:
    return {
        "datasets": BUILTIN_CATALOG,
        "algorithms": ALGORITHM_META,
    }


@app.get("/api/datasets/{dataset_id}")
def get_dataset(dataset_id: str, seed: int = 42) -> dict[str, Any]:
    try:
        bundle = load_builtin_dataset(dataset_id, seed=seed)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return {
        "dataset_id": bundle.dataset_id,
        "name": bundle.name,
        "description": bundle.description,
        "n_samples": int(bundle.X_raw.shape[0]),
        "n_features": int(bundle.X_raw.shape[1]),
        "suggested_k": bundle.suggested_k,
        "is_2d_native": bundle.is_2d_native,
        "feature_names": bundle.feature_names,
        "points_raw": np.round(bundle.X_raw, 6).tolist(),
        "points_2d": np.round(bundle.X_display_2d, 6).tolist(),
        "true_labels": bundle.true_labels,
        "true_label_indices": (
            bundle.true_label_indices.tolist()
            if bundle.true_label_indices is not None
            else None
        ),
        "preset_constraints": bundle.preset_constraints,
    }


@app.post("/api/datasets/parse-csv")
def parse_csv_endpoint(req: CsvParseRequest) -> dict[str, Any]:
    try:
        bundle = parse_custom_csv(
            req.csv_text,
            label_column=req.label_column,
            redundant_columns=req.redundant_columns,
            has_header=req.has_header,
            name=req.name,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Không thể đọc CSV: {exc}") from exc

    return {
        "dataset_id": bundle.dataset_id,
        "name": bundle.name,
        "description": bundle.description,
        "n_samples": int(bundle.X_raw.shape[0]),
        "n_features": int(bundle.X_raw.shape[1]),
        "suggested_k": bundle.suggested_k,
        "is_2d_native": bundle.is_2d_native,
        "feature_names": bundle.feature_names,
        "points_raw": np.round(bundle.X_raw, 6).tolist(),
        "points_2d": np.round(bundle.X_display_2d, 6).tolist(),
        "true_labels": bundle.true_labels,
        "true_label_indices": (
            bundle.true_label_indices.tolist()
            if bundle.true_label_indices is not None
            else None
        ),
    }


@app.post("/api/constraints/auto")
def auto_constraints_endpoint(req: AutoConstraintsRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    X_work, _, _, _ = prepare_projection(bundle, req.scale_mode)
    try:
        return generate_auto_constraints(
            bundle,
            X_work,
            mode=req.mode,
            supervised_rate=req.supervised_rate,
            u_bar_confidence=req.u_bar_confidence,
            n_ml_pairs=req.n_ml_pairs,
            n_cl_pairs=req.n_cl_pairs,
            mislabel_rate=req.mislabel_rate,
            seed=req.seed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/simulate")
def simulate_endpoint(req: SimulateRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    X_work, X_disp, scaler, pca = prepare_projection(bundle, req.scale_mode)

    constraints = build_constraint_spec(
        len(X_work),
        req.n_clusters,
        u_bar_entries=[e.model_dump() for e in req.constraints.u_bar_entries],
        monitored_entries=[e.model_dump() for e in req.constraints.monitored_entries],
        must_link=req.constraints.must_link,
        cannot_link=req.constraints.cannot_link,
    )
    try:
        V0 = _resolve_initial_centers(
            X_work,
            bundle,
            req.n_clusters,
            req.init_method,
            req.seed,
            constraints.monitored_elements,
            req.custom_centers_2d,
            scaler,
        )
        res = execute_algorithm(
            req.algorithm,
            X_work,
            V0,
            constraints,
            req.params.model_dump(),
            true_labels_idx=bundle.true_label_indices,
            record_metrics_each_step=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return serialize_simulation_result(res, bundle, X_disp, scaler, pca, V0)


@app.post("/api/compare")
def compare_endpoint(req: CompareRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    X_work, X_disp, scaler, pca = prepare_projection(bundle, req.scale_mode)
    constraints = build_constraint_spec(
        len(X_work),
        req.n_clusters,
        u_bar_entries=[e.model_dump() for e in req.constraints.u_bar_entries],
        monitored_entries=[e.model_dump() for e in req.constraints.monitored_entries],
        must_link=req.constraints.must_link,
        cannot_link=req.constraints.cannot_link,
    )
    try:
        V0 = _resolve_initial_centers(
            X_work,
            bundle,
            req.n_clusters,
            req.init_method,
            req.seed,
            constraints.monitored_elements,
            None,
            scaler,
        )
        runs = []
        for alg in req.algorithms:
            res = execute_algorithm(
                alg,
                X_work,
                V0,
                constraints,
                req.params.model_dump(),
                true_labels_idx=bundle.true_label_indices,
                record_metrics_each_step=True,
            )
            runs.append(serialize_simulation_result(res, bundle, X_disp, scaler, pca, V0))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "dataset_id": bundle.dataset_id,
        "dataset_name": bundle.name,
        "n_clusters": req.n_clusters,
        "runs": runs,
    }


@app.post("/api/k-sweep")
def k_sweep_endpoint(req: KSweepRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    X_work, _, _, _ = prepare_projection(bundle, req.scale_mode)
    constraints = build_constraint_spec(
        len(X_work),
        req.k_min,
        must_link=req.constraints.must_link,
        cannot_link=req.constraints.cannot_link,
    )
    try:
        return run_k_sweep(
            bundle,
            X_work,
            req.algorithm,
            constraints,
            req.params.model_dump(),
            k_min=req.k_min,
            k_max=req.k_max,
            seed=req.seed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/sensitivity")
def sensitivity_endpoint(req: SensitivityRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    X_work, _, _, _ = prepare_projection(bundle, req.scale_mode)
    constraints = build_constraint_spec(
        len(X_work),
        req.n_clusters,
        u_bar_entries=[e.model_dump() for e in req.constraints.u_bar_entries],
        monitored_entries=[e.model_dump() for e in req.constraints.monitored_entries],
        must_link=req.constraints.must_link,
        cannot_link=req.constraints.cannot_link,
    )
    try:
        return run_sensitivity_sweep(
            bundle,
            X_work,
            req.algorithm,
            req.n_clusters,
            constraints,
            req.params.model_dump(),
            sweep_param=req.sweep_param,
            sweep_values=req.sweep_values,
            init_method=req.init_method,
            seed=req.seed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
