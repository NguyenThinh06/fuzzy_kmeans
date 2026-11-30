from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_metadata():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    meta = client.get("/api/meta").json()
    assert len(meta["datasets"]) >= 10
    assert len(meta["algorithms"]) == 8


def test_datasets_and_auto_constraints():
    for ds_id in ("yasunori_2009", "iris", "two_moons_2d", "glass"):
        res = client.get(f"/api/datasets/{ds_id}")
        assert res.status_code == 200
        body = res.json()
        assert body["n_samples"] > 0
        assert len(body["points_2d"]) == body["n_samples"]

    auto = client.post(
        "/api/constraints/auto",
        json={
            "dataset_id": "overlapping_2d",
            "mode": "borderline",
            "supervised_rate": 15,
            "n_ml_pairs": 6,
            "n_cl_pairs": 6,
        },
    )
    assert auto.status_code == 200
    data = auto.json()
    assert len(data["must_link"]) == 6
    assert len(data["cannot_link"]) == 6
    assert len(data["u_bar_entries"]) > 0


def test_simulate_all_algorithms_and_compare_and_sweeps():
    algs = ["HCM", "FCM", "MC-FCM", "sSFCM", "sSFCM_m1", "eSFCM", "sSMC-FCM", "PC-FCM"]
    for alg in algs:
        resp = client.post(
            "/api/simulate",
            json={
                "dataset_id": "yasunori_2009",
                "algorithm": alg,
                "n_clusters": 2,
                "scale_mode": "none",
                "constraints": {
                    "u_bar_entries": [
                        {"point_index": 8, "cluster_index": 0, "value": 0.6},
                        {"point_index": 9, "cluster_index": 0, "value": 0.6},
                    ],
                    "monitored_entries": [
                        {"point_index": 8, "cluster_index": 0},
                        {"point_index": 9, "cluster_index": 0},
                    ],
                    "must_link": [[8, 4], [9, 5]],
                    "cannot_link": [[8, 12], [9, 12]],
                },
            },
        )
        assert resp.status_code == 200, f"{alg} failed: {resp.text}"
        payload = resp.json()
        assert payload["iterations_run"] >= 1
        assert len(payload["snapshots"]) == payload["iterations_run"]
        assert "SSWC" in payload["snapshots"][-1]["internal_metrics"]

    comp = client.post(
        "/api/compare",
        json={
            "dataset_id": "yasunori_2009",
            "algorithms": ["FCM", "sSFCM", "eSFCM", "PC-FCM"],
            "n_clusters": 2,
            "scale_mode": "none",
        },
    )
    assert comp.status_code == 200
    assert len(comp.json()["runs"]) == 4

    ksweep = client.post(
        "/api/k-sweep",
        json={
            "dataset_id": "iris",
            "algorithm": "FCM",
            "k_min": 2,
            "k_max": 6,
        },
    )
    assert ksweep.status_code == 200
    assert len(ksweep.json()["records"]) == 5
    assert "ARI" in ksweep.json()["correlations"]

    sens = client.post(
        "/api/sensitivity",
        json={
            "dataset_id": "yasunori_2009",
            "algorithm": "sSFCM",
            "n_clusters": 2,
            "sweep_param": "u_bar_scale",
            "sweep_values": [0.0, 0.3, 0.6, 0.9],
            "constraints": {
                "u_bar_entries": [
                    {"point_index": 8, "cluster_index": 0, "value": 0.6},
                    {"point_index": 9, "cluster_index": 0, "value": 0.6},
                ]
            },
        },
    )
    assert sens.status_code == 200
    assert len(sens.json()["points"]) == 4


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
