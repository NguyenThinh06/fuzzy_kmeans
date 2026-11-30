import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_only_two_algorithm_choices():
    assert client.get("/api/health").json() == {"status": "ok"}
    metadata = client.get("/api/meta").json()
    assert [a["id"] for a in metadata["algorithms"]] == ["sSFCM", "KMeans"]
    assert {d["id"] for d in metadata["datasets"]} == {"iris", "wine", "ecoli", "glass", "wdbc", "vertebral"}
    paths = client.get("/openapi.json").json()["paths"]
    assert set(paths) == {"/api/health", "/api/meta", "/api/datasets/{dataset_id}", "/api/datasets/parse-csv", "/api/datasets/preview-csv", "/api/datasets/validate", "/api/constraints/auto", "/api/simulate"}


@pytest.mark.parametrize("dataset", ["yasunori_2009", "iris", "two_moons_2d", "glass"])
def test_dataset_loading(dataset):
    response = client.get(f"/api/datasets/{dataset}")
    assert response.status_code == 200
    data = response.json()
    assert len(data["points_2d"]) == data["n_samples"]


def test_ssfcm_automatically_runs_fcm_without_positive_floors():
    for constraints in [{}, {"u_bar_entries": [{"point_index": 8, "cluster_index": 0, "value": 0}]}]:
        response = client.post("/api/simulate", json={"algorithm": "sSFCM", "constraints": constraints})
        assert response.status_code == 200
        data = response.json()
        assert data["algorithm"] == "FCM"
        assert len(data["snapshots"]) == data["iterations_run"]
        assert data["snapshots"][-1]["constraint_stats"]["total"] == 0
        assert "SSWC" in data["snapshots"][-1]["internal_metrics"]


def test_ssfcm_floor_and_kmeans_modes():
    entries = [{"point_index": 8, "cluster_index": 0, "value": 0.6}]
    for algorithm in ["sSFCM", "KMeans"]:
        response = client.post("/api/simulate", json={"algorithm": algorithm, "constraints": {"u_bar_entries": entries}})
        assert response.status_code == 200, response.text
        data = response.json()
        last = data["snapshots"][-1]
        assert data["algorithm"] == algorithm
        if algorithm == "sSFCM":
            assert all(step["membership"][8][0] >= 0.6 - 1e-5 for step in data["snapshots"])
        else:
            assert set(np.unique(last["membership"])) <= {0, 1}
            assert data["warnings"]


def test_auto_constraints_rate_and_no_unused_fields():
    base = {"dataset_id": "yasunori_2009", "n_clusters": 2, "mode": "borderline"}
    response = client.post("/api/constraints/auto", json={**base, "supervised_rate": 20})
    assert response.status_code == 200
    assert set(response.json()) == {"u_bar_entries", "mislabelled_indices"}
    assert len(response.json()["u_bar_entries"]) == 4
    assert client.post("/api/constraints/auto", json={**base, "supervised_rate": 0}).json()["u_bar_entries"] == []
    invalid = client.post("/api/constraints/auto", json={"dataset_id": "iris", "n_clusters": 2})
    assert invalid.status_code == 400


def test_reject_unsupported_choices_and_invalid_constraints():
    assert client.post("/api/simulate", json={"algorithm": "unknown"}).status_code == 422
    assert client.post("/api/simulate", json={"algorithm": "FCM"}).status_code == 422
    assert client.post("/api/simulate", json={"params": {"m": 1}}).status_code == 422
    assert client.post("/api/simulate", json={"params": {"unused": 2}}).status_code == 422
    assert client.post("/api/simulate", json={"constraints": {"u_bar_entries": [{"point_index": 150, "cluster_index": 0, "value": 0.5}]}}).status_code == 400
    assert client.post("/api/simulate", json={"constraints": {"u_bar_entries": [{"point_index": 0, "cluster_index": 0, "value": 0.7}, {"point_index": 0, "cluster_index": 1, "value": 0.7}]}}).status_code == 400


def test_custom_centers_and_multidimensional_data():
    custom = client.post("/api/simulate", json={"dataset_id": "yasunori_2009", "n_clusters": 2, "scale_mode": "none", "init_method": "custom", "custom_centers_2d": [[2.5, 5], [9, 5]]})
    assert custom.status_code == 200
    iris = client.post("/api/simulate", json={"dataset_id": "iris", "n_clusters": 3, "scale_mode": "minmax"})
    assert iris.status_code == 200
    assert len(iris.json()["snapshots"][-1]["centers_raw"][0]) == 4


def test_parse_csv_endpoint():
    csv_text = "1,1.0,2.0,A\n2,1.2,2.1,A\n3,8.0,9.0,B\n4,8.2,9.1,B\n"
    res = client.post(
        "/api/datasets/parse-csv",
        json={
            "csv_text": csv_text,
            "label_column": 3,
            "redundant_columns": [0],
            "has_header": False,
            "name": "TestCSV",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["n_samples"] == 4
    assert body["n_features"] == 2
    assert body["suggested_k"] == 2
    assert body["true_labels"] == ["A", "A", "B", "B"]


def test_multiple_supervision_floors_on_one_point_are_preserved():
    entries = [
        {"point_index": 0, "cluster_index": 0, "value": 0.35},
        {"point_index": 0, "cluster_index": 1, "value": 0.25},
        {"point_index": 1, "cluster_index": 0, "value": 1.0},
    ]
    response = client.post("/api/simulate", json={
        "dataset_id": "iris", "n_clusters": 3, "scale_mode": "minmax",
        "constraints": {"u_bar_entries": entries},
    })
    assert response.status_code == 200, response.text
    for snapshot in response.json()["snapshots"]:
        membership = np.array(snapshot["membership"])
        assert membership[0, 0] >= 0.35 - 1e-5
        assert membership[0, 1] >= 0.25 - 1e-5
        assert membership[1, 0] == 1.0
        assert np.allclose(membership.sum(axis=1), 1, atol=2e-5)
        assert snapshot["constraint_stats"]["u_bar_total"] == 2  # Number of supervised points.


@pytest.mark.parametrize("entries, status", [
    ([{"point_index": 0, "cluster_index": 0, "value": 0.4}] * 2, 400),
    ([{"point_index": 0, "cluster_index": 0, "value": 0.8}, {"point_index": 0, "cluster_index": 1, "value": 0.3}], 400),
    ([{"point_index": 0, "cluster_index": 3, "value": 0.2}], 400),
    ([{"point_index": 150, "cluster_index": 0, "value": 0.2}], 400),
    ([{"point_index": 0, "cluster_index": 0, "value": -0.1}], 422),
    ([{"point_index": 0, "cluster_index": 0, "value": 1.1}], 422),
])
def test_reject_invalid_imported_supervision_entries(entries, status):
    response = client.post("/api/simulate", json={
        "dataset_id": "iris", "n_clusters": 3, "constraints": {"u_bar_entries": entries},
    })
    assert response.status_code == status
