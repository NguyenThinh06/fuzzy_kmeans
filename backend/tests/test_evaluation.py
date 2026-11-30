import numpy as np

from app.core.evaluation import (
    compute_dbi,
    compute_exact_silhouettes,
    compute_hungarian_accuracy_and_cm,
    compute_jaccard,
    compute_pbm,
    compute_simplified_silhouettes,
    compute_vrc,
    evaluate_external,
)


def test_vendramin_2010_fig5_external_indices():
    # Ví dụ Hình 5 (trang 221, Vendramin 2010):
    # Class 1 = {1,2,3,4}, Class 2 = {5,6,7,8}
    # Cluster 1 (black) = {4,5,6}, Cluster 2 (white) = {1,2,3}, Cluster 3 (gray) = {7,8}
    y_true = np.array([1, 1, 1, 1, 2, 2, 2, 2])
    y_pred = np.array([2, 2, 2, 1, 1, 1, 3, 3])
    ext, _ = evaluate_external(y_true, y_pred)
    assert np.isclose(ext["RI"], 0.6786, atol=1e-4)
    assert np.isclose(ext["Jaccard"], 5.0 / 14.0, atol=1e-6)
    assert np.isclose(compute_jaccard(y_true, y_pred), 5.0 / 14.0, atol=1e-6)


def test_hungarian_accuracy_permutation_invariant():
    y_true = np.array([0, 0, 0, 1, 1, 1, 2, 2, 2])
    # Hoán vị tên cụm: 0->2, 1->0, 2->1
    y_pred = np.array([2, 2, 2, 0, 0, 0, 1, 1, 1])
    acc, cm = compute_hungarian_accuracy_and_cm(y_true, y_pred)
    assert acc == 1.0
    assert len(cm["true_labels"]) == 3


def test_aswc_three_clusters_no_accumulation_bug():
    # 3 cụm tách biệt rõ trên trục thực (9 điểm) -> đối chiếu công thức giải tích của SWC và ASWC
    X = np.array(
        [
            [0.0, 0.0],
            [0.1, 0.0],
            [0.0, 0.1],
            [10.0, 0.0],
            [10.1, 0.0],
            [10.0, 0.1],
            [0.0, 10.0],
            [0.1, 10.0],
            [0.0, 10.1],
        ],
        dtype=float,
    )
    labels = np.array([0, 0, 0, 1, 1, 1, 2, 2, 2])
    swc, aswc = compute_exact_silhouettes(X, labels, 3)
    sswc, asswc = compute_simplified_silhouettes(X, labels, 3)

    assert swc > 0.98
    assert sswc > 0.98
    # Khoảng cách liên cụm gần nhất ~10, nội cụm ~0.12 => ASWC ~ 80-95 (không bị cộng dồn thành số sai)
    assert 50.0 < aswc < 150.0
    assert 50.0 < asswc < 200.0
    assert compute_vrc(X, labels, 3) > 1000.0
    assert compute_pbm(X, labels, 3) > 100.0
    assert compute_dbi(X, labels, 3) < 0.05


def test_vectorized_simplified_silhouette_matches_independent_pointwise_formula():
    X = np.random.default_rng(13).normal(size=(37, 5))
    labels = np.array([0] * 12 + [2] * 12 + [3] * 12 + [5])  # Missing clusters and one singleton.
    ids = np.unique(labels)
    centers = {cid: X[labels == cid].mean(axis=0) for cid in ids}
    expected = []
    for point, cid in zip(X, labels):
        if np.sum(labels == cid) == 1:
            expected.append((0, 0))
            continue
        a = np.linalg.norm(point - centers[cid])
        b = min(np.linalg.norm(point - centers[other]) for other in ids if other != cid)
        expected.append(((b - a) / max(a, b), b / (a + 1e-6)))
    assert np.allclose(compute_simplified_silhouettes(X, labels, 6), np.mean(expected, axis=0))
