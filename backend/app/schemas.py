from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class StrictPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class UBarEntry(StrictPayload):
    point_index: int = Field(ge=0)
    cluster_index: int = Field(ge=0)
    value: float = Field(ge=0.0, le=1.0)


class CustomDatasetPayload(StrictPayload):
    points: list[list[float]]
    true_labels: Optional[list[str]] = None
    feature_names: Optional[list[str]] = None
    name: str = "Dữ liệu tùy chỉnh"


class ConstraintPayload(StrictPayload):
    u_bar_entries: list[UBarEntry] = Field(default_factory=list)


class AlgorithmParams(StrictPayload):
    m: float = Field(default=2.0, gt=1.0, le=10.0)
    max_iter: int = Field(default=100, ge=1, le=500)
    epsilon: float = Field(default=1e-5, gt=0.0, le=1.0)


class SimulateRequest(StrictPayload):
    dataset_id: str = "iris"
    custom_dataset: Optional[CustomDatasetPayload] = None
    algorithm: Literal["sSFCM", "KMeans"] = "sSFCM"
    n_clusters: int = Field(default=3, ge=2, le=15)
    scale_mode: Literal["none", "minmax", "standard"] = "minmax"
    init_method: Literal["kmeans++", "random", "custom"] = "kmeans++"
    custom_centers_2d: Optional[list[list[float]]] = None
    seed: int = Field(default=42, ge=0, le=4294967295)
    params: AlgorithmParams = Field(default_factory=AlgorithmParams)
    constraints: ConstraintPayload = Field(default_factory=ConstraintPayload)


class AutoConstraintsRequest(StrictPayload):
    dataset_id: str = "iris"
    custom_dataset: Optional[CustomDatasetPayload] = None
    n_clusters: int = Field(default=3, ge=2, le=15)
    scale_mode: Literal["none", "minmax", "standard"] = "minmax"
    mode: Literal["stratified", "borderline"] = "stratified"
    supervised_rate: float = Field(default=20.0, ge=0.0, le=100.0)
    u_bar_confidence: float = Field(default=0.7, ge=0.0, le=1.0)
    mislabel_rate: float = Field(default=0.0, ge=0.0, le=100.0)
    seed: int = Field(default=42, ge=0, le=4294967295)


class CsvParseRequest(StrictPayload):
    csv_text: str
    label_column: Optional[int] = None
    redundant_columns: list[int] = Field(default_factory=list)
    has_header: bool = False
    name: str = "Dữ liệu CSV"
    delimiter: Literal["auto", "comma", "semicolon", "tab", "space"] = "auto"


class CsvPreviewRequest(CsvParseRequest):
    page: int = Field(default=0, ge=0)
    page_size: int = Field(default=25, ge=1, le=100)
