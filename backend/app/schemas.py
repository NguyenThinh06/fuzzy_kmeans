from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class UBarEntry(BaseModel):
    point_index: int
    cluster_index: int
    value: float = Field(ge=0.0, le=1.0)


class MonitoredEntry(BaseModel):
    point_index: int
    cluster_index: int


class CustomDatasetPayload(BaseModel):
    points: list[list[float]]
    true_labels: Optional[list[str]] = None
    feature_names: Optional[list[str]] = None
    name: str = "Tập dữ liệu vẽ tay"


class ConstraintPayload(BaseModel):
    u_bar_entries: list[UBarEntry] = Field(default_factory=list)
    monitored_entries: list[MonitoredEntry] = Field(default_factory=list)
    must_link: list[list[int]] = Field(default_factory=list)
    cannot_link: list[list[int]] = Field(default_factory=list)


class AlgorithmParams(BaseModel):
    m: float = Field(default=2.0, ge=1.0, le=10.0)
    mL: float = Field(default=1.5, gt=1.0, le=10.0)
    mU: float = Field(default=4.0, gt=1.0, le=15.0)
    alpha: float = Field(default=0.7, gt=0.0, lt=1.0)
    lam: float = Field(default=1.0, gt=0.0, le=50.0)
    M: float = Field(default=2.0, gt=1.0, le=10.0)
    M1: float = Field(default=4.0, gt=1.0, le=25.0)
    auto_M1: bool = False
    ml_weight: float = Field(default=2.0, ge=0.0, le=50.0)
    cl_weight: float = Field(default=2.0, ge=0.0, le=50.0)
    include_u_bar_in_pc: bool = False
    max_iter: int = Field(default=100, ge=1, le=500)
    epsilon: float = Field(default=1e-5, gt=0.0, le=1.0)


class SimulateRequest(BaseModel):
    dataset_id: str = "yasunori_2009"
    custom_dataset: Optional[CustomDatasetPayload] = None
    algorithm: str = "sSFCM"
    n_clusters: int = Field(default=2, ge=2, le=20)
    scale_mode: str = "none"
    init_method: str = "kmeans++"
    custom_centers_2d: Optional[list[list[float]]] = None
    seed: int = 42
    params: AlgorithmParams = Field(default_factory=AlgorithmParams)
    constraints: ConstraintPayload = Field(default_factory=ConstraintPayload)


class CompareRequest(BaseModel):
    dataset_id: str = "yasunori_2009"
    custom_dataset: Optional[CustomDatasetPayload] = None
    algorithms: list[str] = Field(default_factory=lambda: ["FCM", "sSFCM", "eSFCM", "PC-FCM"])
    n_clusters: int = Field(default=2, ge=2, le=20)
    scale_mode: str = "none"
    init_method: str = "kmeans++"
    seed: int = 42
    params: AlgorithmParams = Field(default_factory=AlgorithmParams)
    constraints: ConstraintPayload = Field(default_factory=ConstraintPayload)


class AutoConstraintsRequest(BaseModel):
    dataset_id: str = "overlapping_2d"
    custom_dataset: Optional[CustomDatasetPayload] = None
    scale_mode: str = "minmax"
    mode: str = "stratified"
    supervised_rate: float = Field(default=20.0, ge=0.0, le=100.0)
    u_bar_confidence: float = Field(default=0.7, ge=0.05, le=1.0)
    n_ml_pairs: int = Field(default=8, ge=0, le=100)
    n_cl_pairs: int = Field(default=8, ge=0, le=100)
    mislabel_rate: float = Field(default=0.0, ge=0.0, le=100.0)
    seed: int = 42


class KSweepRequest(BaseModel):
    dataset_id: str = "iris"
    custom_dataset: Optional[CustomDatasetPayload] = None
    algorithm: str = "FCM"
    scale_mode: str = "minmax"
    k_min: int = Field(default=2, ge=2, le=15)
    k_max: int = Field(default=8, ge=2, le=20)
    seed: int = 42
    params: AlgorithmParams = Field(default_factory=AlgorithmParams)
    constraints: ConstraintPayload = Field(default_factory=ConstraintPayload)


class SensitivityRequest(BaseModel):
    dataset_id: str = "yasunori_2009"
    custom_dataset: Optional[CustomDatasetPayload] = None
    algorithm: str = "sSFCM"
    n_clusters: int = Field(default=2, ge=2, le=20)
    scale_mode: str = "none"
    init_method: str = "kmeans++"
    seed: int = 42
    sweep_param: str = "u_bar_scale"
    sweep_values: list[float] = Field(default_factory=lambda: [0.0, 0.2, 0.4, 0.6, 0.8, 1.0])
    params: AlgorithmParams = Field(default_factory=AlgorithmParams)
    constraints: ConstraintPayload = Field(default_factory=ConstraintPayload)


class CsvParseRequest(BaseModel):
    csv_text: str
    label_column: Optional[int] = None
    redundant_columns: list[int] = Field(default_factory=list)
    has_header: bool = False
    name: str = "Dữ liệu CSV"
