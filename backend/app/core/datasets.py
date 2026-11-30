from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd
from sklearn.datasets import make_blobs, make_moons
from sklearn.decomposition import PCA
from sklearn.preprocessing import LabelEncoder, MinMaxScaler, StandardScaler

DATASETS_DIR = Path(__file__).resolve().parents[2] / "datasets"


@dataclass
class DatasetBundle:
    """Gói dữ liệu đã xử lý dùng cho mô phỏng."""

    dataset_id: str
    name: str
    description: str
    X_raw: np.ndarray
    X_display_2d: np.ndarray
    feature_names: list[str]
    true_labels: Optional[list[str]]
    true_label_indices: Optional[np.ndarray]
    suggested_k: int
    is_2d_native: bool
    preset_constraints: Optional[dict[str, object]] = None


# Dữ liệu 20 điểm chuẩn từ Bảng I, Yasunori et al. (FUZZ-IEEE 2009)
YASUNORI_20_POINTS = np.array(
    [
        [0.00, 4.50],
        [0.00, 5.50],
        [1.75, 4.50],
        [1.75, 5.50],
        [3.50, 4.50],
        [3.50, 5.50],
        [5.25, 4.50],
        [5.25, 5.50],
        [7.00, 4.50],
        [7.00, 5.50],
        [9.00, 0.00],
        [9.00, 2.50],
        [9.00, 5.00],
        [9.00, 7.50],
        [9.00, 10.00],
        [10.00, 0.00],
        [10.00, 2.50],
        [10.00, 5.00],
        [10.00, 7.50],
        [10.00, 10.00],
    ],
    dtype=float,
)
YASUNORI_20_LABELS = ["Cụm 1"] * 10 + ["Cụm 2"] * 10


BUILTIN_CATALOG = [
    {
        "id": "yasunori_2009",
        "name": "Yasunori 2009 (20 điểm chuẩn)",
        "description": "Bộ dữ liệu 2D kinh điển trong bài báo Yasunori (2009), gồm 2 điểm biên (k=9, 10) dễ bị phân nhầm nếu không có ràng buộc.",
        "n_samples": 20,
        "n_features": 2,
        "suggested_k": 2,
        "category": "Kinh điển 2D",
    },
    {
        "id": "overlapping_2d",
        "name": "3 cụm Gauss chồng lấn + nhiễu (2D)",
        "description": "Dữ liệu tổng hợp 2D gồm 3 cụm phân bố chuẩn có vùng giao thoa và vài điểm ngoại lai để thử nghiệm MC-FCM, PC-FCM và sSFCM.",
        "n_samples": 180,
        "n_features": 2,
        "suggested_k": 3,
        "category": "Tổng hợp 2D",
    },
    {
        "id": "two_moons_2d",
        "name": "Hai trăng khuyết (Two Moons 2D)",
        "description": "Hai cụm phi tuyến hình trăng khuyết — bài kiểm tra mạnh mẽ cho ràng buộc cặp điểm Must-Link / Cannot-Link.",
        "n_samples": 160,
        "n_features": 2,
        "suggested_k": 2,
        "category": "Tổng hợp 2D",
    },
    {
        "id": "imbalanced_2d",
        "name": "4 cụm mất cân bằng mật độ (2D)",
        "description": "4 cụm với kích thước và độ tản khác nhau, minh họa sức mạnh của hệ số mờ hóa đa mức và chỉ số silhouette.",
        "n_samples": 200,
        "n_features": 2,
        "suggested_k": 4,
        "category": "Tổng hợp 2D",
    },
    {
        "id": "iris",
        "name": "Iris (Hoa diên vĩ — 4 chiều)",
        "description": "Bộ dữ liệu UCI kinh điển của khóa trước: 150 mẫu, 4 đặc trưng, 3 loài hoa (chiếu PCA 2D để hiển thị).",
        "n_samples": 150,
        "n_features": 4,
        "suggested_k": 3,
        "category": "UCI (Khóa trước)",
    },
    {
        "id": "wine",
        "name": "Wine (Rượu vang — 13 chiều)",
        "description": "Bộ dữ liệu UCI của khóa trước: 178 mẫu, 13 thành phần hóa học, 3 giống nho.",
        "n_samples": 178,
        "n_features": 13,
        "suggested_k": 3,
        "category": "UCI (Khóa trước)",
    },
    {
        "id": "ecoli",
        "name": "Ecoli (Vi khuẩn — 7 chiều)",
        "description": "Bộ dữ liệu UCI của khóa trước: 336 mẫu protein, 7 đặc trưng (bỏ cột mã định danh), 8 lớp.",
        "n_samples": 336,
        "n_features": 7,
        "suggested_k": 8,
        "category": "UCI (Khóa trước)",
    },
    {
        "id": "glass",
        "name": "Glass (Thủy tinh — 9 chiều)",
        "description": "Bộ dữ liệu UCI của khóa trước: 214 mẫu thành phần oxit thủy tinh, 6 nhóm.",
        "n_samples": 214,
        "n_features": 9,
        "suggested_k": 6,
        "category": "UCI (Khóa trước)",
    },
    {
        "id": "wdbc",
        "name": "WDBC (Ung thư vú — 30 chiều)",
        "description": "Bộ dữ liệu UCI của khóa trước: 569 mẫu, 30 đặc trưng tế bào, 2 lớp (Ác tính M / Lành tính B).",
        "n_samples": 569,
        "n_features": 30,
        "suggested_k": 2,
        "category": "UCI (Khóa trước)",
    },
    {
        "id": "vertebral",
        "name": "Vertebral Column (Cột sống — 6 chiều)",
        "description": "Bộ dữ liệu cột sống từ khóa trước: 310 bệnh nhân, 6 chỉ số cơ sinh học, 3 lớp (DH, SL, NO).",
        "n_samples": 310,
        "n_features": 6,
        "suggested_k": 3,
        "category": "UCI (Khóa trước)",
    },
]


def _encode_labels(labels: list[str]) -> np.ndarray:
    le = LabelEncoder()
    return le.fit_transform(labels)


def _compute_display_2d(X: np.ndarray) -> tuple[np.ndarray, bool]:
    if X.shape[1] == 2:
        return X.copy(), True
    if X.shape[1] == 1:
        return np.hstack([X, np.zeros_like(X)]), True
    # Chiếu PCA 2D trên bản chuẩn hóa z-score để tránh một chiều biên độ lớn chi phối hình ảnh
    scaled = StandardScaler().fit_transform(X)
    pts_2d = PCA(n_components=2, random_state=42).fit_transform(scaled)
    return pts_2d, False


def _load_uci_table(
    filename: str, label_col: int, redundant_cols: list[int]
) -> tuple[np.ndarray, list[str], list[str]]:
    path = DATASETS_DIR / filename
    df = pd.read_csv(path, header=None, sep=r"\s+|,", engine="python")
    labels = [str(v) for v in df.iloc[:, label_col].tolist()]
    drop_cols = set([label_col] + redundant_cols)
    feat_cols = [c for c in range(df.shape[1]) if c not in drop_cols]
    X = df.iloc[:, feat_cols].astype(float).to_numpy()
    feature_names = [f"Thuộc tính {i + 1}" for i in range(X.shape[1])]
    return X, labels, feature_names


def load_builtin_dataset(dataset_id: str, seed: int = 42) -> DatasetBundle:
    if dataset_id == "yasunori_2009":
        X = YASUNORI_20_POINTS.copy()
        labels = list(YASUNORI_20_LABELS)
        return DatasetBundle(
            dataset_id=dataset_id,
            name="Yasunori 2009 (20 điểm chuẩn)",
            description="Bộ dữ liệu 2D kinh điển (Bảng I, FUZZ-IEEE 2009). Hai điểm k=9 (chỉ số 8) và k=10 (chỉ số 9) nằm ở vùng ranh giới.",
            X_raw=X,
            X_display_2d=X.copy(),
            feature_names=["x₁", "x₂"],
            true_labels=labels,
            true_label_indices=_encode_labels(labels),
            suggested_k=2,
            is_2d_native=True,
            preset_constraints={
                "yasunori_case2": [
                    {"point_index": 8, "cluster_index": 0, "value": 0.3},
                    {"point_index": 9, "cluster_index": 0, "value": 0.3},
                ],
                "yasunori_case3": [
                    {"point_index": 8, "cluster_index": 0, "value": 0.6},
                    {"point_index": 9, "cluster_index": 0, "value": 0.6},
                ],
            },
        )

    if dataset_id == "overlapping_2d":
        X, y = make_blobs(
            n_samples=174,
            centers=[[-2.0, -1.2], [1.2, 1.5], [2.4, -1.6]],
            cluster_std=[1.15, 1.25, 1.05],
            random_state=seed,
        )
        rng = np.random.default_rng(seed)
        outliers = rng.uniform(low=[-5.5, -5.0], high=[6.0, 5.5], size=(6, 2))
        X = np.vstack([X, outliers])
        y_full = np.concatenate([y, np.array([0, 0, 1, 1, 2, 2])])
        labels = [f"Cụm {i + 1}" for i in y_full]
        return DatasetBundle(
            dataset_id=dataset_id,
            name="3 cụm Gauss chồng lấn + nhiễu (2D)",
            description="180 điểm với 3 cụm giao thoa và 6 điểm ngoại lai.",
            X_raw=X,
            X_display_2d=X.copy(),
            feature_names=["Trục X₁", "Trục X₂"],
            true_labels=labels,
            true_label_indices=y_full,
            suggested_k=3,
            is_2d_native=True,
        )

    if dataset_id == "two_moons_2d":
        X, y = make_moons(n_samples=160, noise=0.09, random_state=seed)
        labels = [f"Trăng {i + 1}" for i in y]
        return DatasetBundle(
            dataset_id=dataset_id,
            name="Hai trăng khuyết (Two Moons 2D)",
            description="Hai cụm phi tuyến — lý tưởng để thấy tác dụng của Must-Link và Cannot-Link.",
            X_raw=X,
            X_display_2d=X.copy(),
            feature_names=["Trục X₁", "Trục X₂"],
            true_labels=labels,
            true_label_indices=y,
            suggested_k=2,
            is_2d_native=True,
        )

    if dataset_id == "imbalanced_2d":
        rng = np.random.default_rng(seed)
        c1 = rng.normal([0.0, 0.0], 0.45, size=(90, 2))
        c2 = rng.normal([3.2, 0.4], 0.85, size=(55, 2))
        c3 = rng.normal([1.8, 3.3], 0.55, size=(35, 2))
        c4 = rng.normal([-2.2, 2.7], 0.50, size=(20, 2))
        X = np.vstack([c1, c2, c3, c4])
        y = np.array([0] * 90 + [1] * 55 + [2] * 35 + [3] * 20)
        labels = [f"Cụm {i + 1}" for i in y]
        return DatasetBundle(
            dataset_id=dataset_id,
            name="4 cụm mất cân bằng mật độ (2D)",
            description="200 điểm chia thành 4 cụm có số lượng và độ phân tán khác nhau.",
            X_raw=X,
            X_display_2d=X.copy(),
            feature_names=["Trục X₁", "Trục X₂"],
            true_labels=labels,
            true_label_indices=y,
            suggested_k=4,
            is_2d_native=True,
        )

    uci_specs = {
        "iris": ("iris.data", 4, [], "Iris (Hoa diên vĩ)", 3),
        "wine": ("wine.data", 0, [], "Wine (Rượu vang)", 3),
        "ecoli": ("ecoli.data", 8, [0], "Ecoli (Vi khuẩn)", 8),
        "glass": ("glass.data", 10, [0], "Glass (Thủy tinh)", 6),
        "wdbc": ("wdbc.data", 1, [0], "WDBC (Ung thư vú)", 2),
        "vertebral": ("Vertebral_Column.dat", 6, [], "Vertebral Column (Cột sống)", 3),
    }

    if dataset_id not in uci_specs:
        raise ValueError(f"Không tìm thấy bộ dữ liệu '{dataset_id}'.")

    fname, lcol, rcols, title, sug_k = uci_specs[dataset_id]
    X, labels, feat_names = _load_uci_table(fname, lcol, rcols)
    pts_2d, is_native = _compute_display_2d(X)
    return DatasetBundle(
        dataset_id=dataset_id,
        name=title,
        description=f"{X.shape[0]} mẫu, {X.shape[1]} thuộc tính (hiển thị 2D bằng PCA).",
        X_raw=X,
        X_display_2d=pts_2d,
        feature_names=feat_names,
        true_labels=labels,
        true_label_indices=_encode_labels(labels),
        suggested_k=sug_k,
        is_2d_native=is_native,
    )


def parse_custom_csv(
    csv_text: str,
    label_column: Optional[int] = None,
    redundant_columns: Optional[list[int]] = None,
    has_header: bool = False,
    name: str = "Dữ liệu tải lên",
) -> DatasetBundle:
    """Đọc dữ liệu CSV/TXT tùy chỉnh do người dùng tải lên."""
    from io import StringIO

    df = pd.read_csv(
        StringIO(csv_text.strip()),
        header=0 if has_header else None,
        sep=r"\s+|,|;",
        engine="python",
    )
    if df.empty or df.shape[1] < 2:
        raise ValueError("File dữ liệu phải có ít nhất 2 cột và 1 dòng hợp lệ.")

    n_cols = df.shape[1]
    drop_set: set[int] = set(redundant_columns or [])
    true_labels: Optional[list[str]] = None
    true_idx: Optional[np.ndarray] = None
    suggested_k = 3

    if label_column is not None:
        if not (0 <= label_column < n_cols):
            raise ValueError(f"Chỉ số cột nhãn {label_column + 1} nằm ngoài phạm vi 1..{n_cols}.")
        drop_set.add(label_column)
        true_labels = [str(v) for v in df.iloc[:, label_column].tolist()]
        true_idx = _encode_labels(true_labels)
        suggested_k = max(2, min(12, len(set(true_labels))))

    feat_cols = [i for i in range(n_cols) if i not in drop_set]
    if not feat_cols:
        raise ValueError("Không còn cột đặc trưng nào sau khi loại cột nhãn và cột dư thừa.")

    X = df.iloc[:, feat_cols].apply(pd.to_numeric, errors="raise").to_numpy(dtype=float)
    feature_names = [str(df.columns[i]) if has_header else f"Cột {i + 1}" for i in feat_cols]
    pts_2d, is_native = _compute_display_2d(X)

    return DatasetBundle(
        dataset_id="custom_upload",
        name=name,
        description=f"{X.shape[0]} mẫu, {X.shape[1]} đặc trưng.",
        X_raw=X,
        X_display_2d=pts_2d,
        feature_names=feature_names,
        true_labels=true_labels,
        true_label_indices=true_idx,
        suggested_k=suggested_k,
        is_2d_native=is_native,
    )


def scale_features(
    X: np.ndarray, mode: str = "minmax"
) -> tuple[np.ndarray, Optional[object]]:
    if mode == "none":
        return X.astype(float).copy(), None
    if mode == "standard":
        scaler = StandardScaler()
        return scaler.fit_transform(X), scaler
    scaler = MinMaxScaler()
    return scaler.fit_transform(X), scaler
