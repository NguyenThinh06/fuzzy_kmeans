import numpy as np
import pytest
from sklearn.cluster import KMeans

from app.core.algorithms import ConstraintSpec, initialize_centers, run_kmeans, run_ssfcm
from app.core.datasets import YASUNORI_20_POINTS
from app.core.algorithms.base import compute_constraint_stats
from app.core.algorithms.base import standard_fcm_membership


def test_kmeans_matches_sklearn_on_separated_clusters():
    rng = np.random.default_rng(7)
    X = np.vstack([rng.normal([0, 0], 0.4, (20, 2)), rng.normal([5, 5], 0.4, (20, 2))])
    initial = initialize_centers(X, 2, seed=7)
    result = run_kmeans(X, initial, epsilon=1e-9)
    reference = KMeans(n_clusters=2, init=initial, n_init=1, tol=1e-9).fit(X)
    last = result.snapshots[-1]
    assert np.array_equal(last.hard_labels, reference.labels_)
    assert np.allclose(last.centers, reference.cluster_centers_)
    assert np.isclose(last.objective, reference.inertia_)
    assert set(np.unique(last.membership)) <= {0, 1}


def test_ssfcm_without_constraints_has_fcm_stationary_membership():
    X = YASUNORI_20_POINTS
    initial = np.array([[2.5, 5.0], [9.0, 5.0]])
    result = run_ssfcm(X, initial, m=2.0, epsilon=1e-10, max_iter=500)
    last = result.snapshots[-1]
    distances = np.linalg.norm(X[:, None] - last.centers[None, :], axis=2)
    # Independent ratio form of standard FCM, checked at the converged solution.
    expected = 1 / np.sum((distances[:, :, None] / distances[:, None, :]) ** 2, axis=2)
    assert result.algorithm == "FCM"
    assert np.allclose(last.membership, expected, atol=1e-8)
    assert np.allclose(np.sum(last.membership, axis=1), 1)


def test_floor_and_zero_distance_remain_finite_and_objective_matches_snapshot():
    X = YASUNORI_20_POINTS
    floor = np.zeros((len(X), 2))
    floor[8, 0] = 0.6
    result = run_ssfcm(X, np.array([X[8], X[12]]), ConstraintSpec(floor), m=2.0)
    assert result.algorithm == "sSFCM"
    for snapshot in result.snapshots:
        assert np.isfinite(snapshot.membership).all()
        assert np.all(snapshot.membership >= floor - 1e-10)
        assert np.allclose(snapshot.membership.sum(axis=1), 1)
        d2 = np.sum((X[:, None] - snapshot.centers[None, :]) ** 2, axis=2)
        assert np.isclose(snapshot.objective, np.sum((snapshot.membership - floor) ** 2 * d2))
    assert np.all(np.diff([s.objective for s in result.snapshots]) <= 1e-7)


def test_invalid_floor_and_hard_fuzzifier_are_rejected():
    X = YASUNORI_20_POINTS
    initial = initialize_centers(X, 2)
    floor = np.zeros((len(X), 2))
    floor[0] = [0.7, 0.7]
    with pytest.raises(ValueError):
        run_ssfcm(X, initial, ConstraintSpec(floor))
    with pytest.raises(ValueError):
        run_ssfcm(X, initial, m=1)


def test_supervision_satisfaction_checks_all_floors_without_forcing_hard_label():
    membership = np.array([[0.35, 0.25, 0.4], [0.1, 0.8, 0.1]])
    constraints = ConstraintSpec(np.array([[0.3, 0.2, 0], [0.2, 0.6, 0]]))
    stats = compute_constraint_stats(membership, np.argmax(membership, axis=1), constraints)
    assert stats["u_bar_total"] == 2
    assert stats["u_bar_satisfied"] == 1
    assert stats["satisfaction_rate"] == 0.5


@pytest.mark.parametrize("value", [float("nan"), float("inf"), 1.1])
def test_nonfinite_or_out_of_range_floor_is_rejected(value):
    floor = np.zeros((20, 2))
    floor[0, 0] = value
    with pytest.raises(ValueError):
        run_ssfcm(YASUNORI_20_POINTS, initialize_centers(YASUNORI_20_POINTS, 2), ConstraintSpec(floor))


def test_membership_remains_finite_for_fuzzifier_close_to_one():
    distances = np.array([[1e-16, 1e12, 1], [1e6, 1e6, 1e6], [0, 0, 10]])
    with np.errstate(over="raise", invalid="raise"):
        membership = standard_fcm_membership(distances, 1.000001)
    assert np.isfinite(membership).all()
    assert np.allclose(membership.sum(axis=1), 1)
    assert membership[0, 0] == 1
    assert np.allclose(membership[1], [1 / 3] * 3)
    assert np.allclose(membership[2], [0.5, 0.5, 0])
