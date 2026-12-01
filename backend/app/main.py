from __future__ import annotations

from typing import Any, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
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
    prepare_projection,
    serialize_simulation_result,
)
from .core.imports import inspect_table, validate_points
from .core.paths import get_frontend_dist_dir
from .schemas import (
    CsvParseRequest,
    CsvPreviewRequest,
    CustomDatasetPayload,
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
        try:
            X = validate_points(custom_dataset.points, custom_dataset.true_labels, custom_dataset.feature_names)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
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

    return serialize_dataset(bundle)


def serialize_dataset(bundle: DatasetBundle) -> dict[str, Any]:
    return {
        "dataset_id": bundle.dataset_id,
        "name": bundle.name,
        "description": bundle.description,
        "n_samples": int(bundle.X_raw.shape[0]),
        "n_features": int(bundle.X_raw.shape[1]),
        "suggested_k": bundle.suggested_k,
        "is_2d_native": bundle.is_2d_native,
        "feature_names": bundle.feature_names,
        "points_raw": bundle.X_raw.tolist(),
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
            delimiter=req.delimiter,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Không thể đọc CSV: {exc}") from exc

    return serialize_dataset(bundle)


@app.post("/api/datasets/preview-csv")
def preview_csv_endpoint(req: CsvPreviewRequest) -> dict[str, Any]:
    try:
        headers, rows, delimiter, features, issues = inspect_table(req.csv_text, req.label_column, req.redundant_columns, req.has_header, req.delimiter)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    start = req.page * req.page_size
    return {"headers": headers, "rows": rows[start:start + req.page_size], "n_rows": len(rows), "n_features": len(features), "delimiter": delimiter, "issues": issues, "valid": not issues}


@app.post("/api/datasets/validate")
def validate_dataset_endpoint(req: CustomDatasetPayload) -> dict[str, Any]:
    return serialize_dataset(_resolve_dataset("custom", req))


@app.post("/api/simulate")
def simulate_endpoint(req: SimulateRequest) -> dict[str, Any]:
    bundle = _resolve_dataset(req.dataset_id, req.custom_dataset, seed=req.seed)
    if req.n_clusters > len(bundle.X_raw):
        raise HTTPException(status_code=400, detail="Số cụm không được lớn hơn số điểm dữ liệu.")
    if len(bundle.X_raw) * req.n_clusters * req.params.max_iter > 2_000_000:
        raise HTTPException(status_code=400, detail="Lịch sử mô phỏng vượt giới hạn 2 triệu ô độ thuộc. Giảm số điểm, số cụm hoặc số vòng lặp tối đa.")
    X_work, X_disp, scaler, pca = prepare_projection(bundle, req.scale_mode)

    try:
        constraints = build_constraint_spec(
            len(X_work),
            req.n_clusters,
            u_bar_entries=[e.model_dump() for e in req.constraints.u_bar_entries],
        )
        V0 = _resolve_initial_centers(
            X_work,
            bundle,
            req.n_clusters,
            req.init_method,
            req.seed,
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
    except (FloatingPointError, OverflowError) as exc:
        raise HTTPException(status_code=400, detail="Giá trị quá lớn để tính toán. Hãy dùng chuẩn hóa Min-Max/Z-Score hoặc giảm biên độ dữ liệu.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return serialize_simulation_result(res, bundle, X_disp, scaler, pca, V0)


_FRONTEND_DIST = get_frontend_dist_dir()
if (_FRONTEND_DIST / "index.html").is_file():
    _FRONTEND_ROOT = _FRONTEND_DIST.resolve()
    _ASSETS_DIR = _FRONTEND_ROOT / "assets"
    if _ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=_ASSETS_DIR), name="frontend-assets")

    @app.api_route(
        "/api/{rest:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    def api_not_found(rest: str) -> None:
        raise HTTPException(status_code=404, detail="Not Found")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        if full_path:
            candidate = (_FRONTEND_ROOT / full_path).resolve()
            if candidate.is_relative_to(_FRONTEND_ROOT) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_FRONTEND_ROOT / "index.html")
