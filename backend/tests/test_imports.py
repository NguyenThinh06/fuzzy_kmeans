import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.evaluation import evaluate_internal

client = TestClient(app)


def test_preview_and_apply_share_quoted_csv_rules_and_do_not_project_preview(monkeypatch):
    options = {"csv_text": '\ufeffid,x,y,label\r\n1,1.25,2,"nhãn, thứ nhất"\r\n2,3,4,"nhãn có khoảng trắng"', "has_header": True, "label_column": 3, "redundant_columns": [0]}
    from app.core import datasets
    original = datasets._compute_display_2d
    monkeypatch.setattr(datasets, "_compute_display_2d", lambda _x: (_ for _ in ()).throw(AssertionError("preview must not compute PCA")))
    preview = client.post("/api/datasets/preview-csv", json=options)
    assert preview.status_code == 200, preview.text
    assert preview.json()["valid"]
    assert preview.json()["rows"][0][3] == "nhãn, thứ nhất"
    monkeypatch.setattr(datasets, "_compute_display_2d", original)
    result = client.post("/api/datasets/parse-csv", json=options)
    assert result.status_code == 200, result.text
    assert result.json()["true_labels"] == ["nhãn, thứ nhất", "nhãn có khoảng trắng"]
    assert result.json()["points_raw"] == [[1.25, 2], [3, 4]]


@pytest.mark.parametrize("cell", ["", "NaN", "inf", "không phải số"])
def test_preview_marks_bad_cell_and_apply_rejects_it(cell):
    payload = {"csv_text": f'x;y\n1;2\n3;{cell}', "has_header": True, "delimiter": "semicolon"}
    data = client.post("/api/datasets/preview-csv", json=payload).json()
    assert not data["valid"]
    assert data["issues"][0]["row"] == 2
    assert data["issues"][0]["column"] == 2
    assert client.post("/api/datasets/parse-csv", json=payload).status_code == 400


@pytest.mark.parametrize("payload", [
    {"csv_text": "1,2\n3,4,5", "delimiter": "comma"},
    {"csv_text": "1,2\n3,4", "redundant_columns": [5]},
    {"csv_text": "1,2\n3,4", "redundant_columns": [0], "label_column": 0},
    {"csv_text": "x,x\n1,2\n3,4", "has_header": True},
    {"csv_text": "1,2"},
])
def test_invalid_table_configuration_is_never_applied(payload):
    assert client.post("/api/datasets/parse-csv", json=payload).status_code == 400


def test_preview_pagination_preserves_point_order_and_ids():
    text = "x,y\n" + "\n".join(f"{i},{i + 1}" for i in range(60))
    preview = client.post("/api/datasets/preview-csv", json={"csv_text": text, "has_header": True, "page": 1, "page_size": 25}).json()
    assert preview["n_rows"] == 60
    assert len(preview["rows"]) == 25
    assert preview["rows"][0] == ["25", "26"]


@pytest.mark.parametrize("points, labels, names", [
    ([[1, 2], [3]], None, None),
    ([[1, 2], [3, 4]], ["A"], None),
    ([[1, 2], [3, 4]], None, ["x"]),
    ([[1, 2], [3, 4]], ["A", ""], None),
    ([[1, 2], [3, 4]], None, ["x", "x"]),
    ([[1, 2]], None, None),
])
def test_edited_data_and_custom_api_inputs_are_validated(points, labels, names):
    payload = {"points": points, "true_labels": labels, "feature_names": names}
    assert client.post("/api/datasets/validate", json=payload).status_code == 400
    assert client.post("/api/simulate", json={"custom_dataset": payload}).status_code == 400


def test_one_feature_and_two_points_remain_usable():
    response = client.post("/api/datasets/parse-csv", json={"csv_text": "1\n2"})
    assert response.status_code == 200, response.text
    assert response.json()["suggested_k"] == 2
    assert response.json()["points_2d"] == [[1, 0], [2, 0]]


def test_large_history_is_rejected_before_algorithm_allocation():
    response = client.post("/api/simulate", json={"custom_dataset": {"points": [[i, i + 1] for i in range(2000)]}, "n_clusters": 3, "params": {"max_iter": 500}})
    assert response.status_code == 400
    assert "2 triệu" in response.json()["detail"]


def test_exact_silhouette_is_omitted_instead_of_relabeling_an_approximation():
    X = np.arange(1602, dtype=float).reshape(801, 2)
    metrics = evaluate_internal(X, np.arange(801) % 2, 2)
    assert "SSWC" in metrics
    assert "SWC" not in metrics and "ASWC" not in metrics
    small = evaluate_internal(X[:20], np.arange(20) % 2, 2, include_exact_silhouette=False)
    assert "SWC" not in small
