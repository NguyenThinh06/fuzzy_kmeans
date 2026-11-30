import numpy as np

from app.core.algorithms import ConstraintSpec, run_esfcm, run_ssfcm
from app.core.datasets import YASUNORI_20_POINTS


def _ordered_centers(V: np.ndarray, U: np.ndarray):
    """Đảm bảo cụm 0 là cụm bên trái (gần x_1) để khớp thứ tự bảng của Yasunori (2009)."""
    if V[0, 0] > V[1, 0]:
        return V[[1, 0]], U[:, [1, 0]]
    return V, U


def test_yasunori_2009_ssfcm_m2_cases():
    X = YASUNORI_20_POINTS
    V0 = np.array([[2.5, 5.0], [9.0, 5.0]], dtype=float)

    # Case 1: không giám sát (u_bar = 0) -> x_9 (idx 8), x_10 (idx 9) bị phân nhầm sang cụm 2
    res1 = run_ssfcm(X, V0, ConstraintSpec(), m=2.0, max_iter=200, epsilon=1e-7)
    V1, U1 = _ordered_centers(res1.snapshots[-1].centers, res1.snapshots[-1].membership)
    assert np.allclose(V1[0], [2.72, 5.00], atol=0.05)
    assert np.allclose(V1[1], [9.02, 5.00], atol=0.05)
    assert np.isclose(U1[8, 0], 0.19, atol=0.02)
    assert np.isclose(U1[10, 0], 0.28, atol=0.02)
    assert U1[8, 1] > U1[8, 0]

    # Case 2: u_bar[8, 0] = u_bar[9, 0] = 0.3 -> khớp Bảng II & Bảng V
    u_bar2 = np.zeros((20, 2), dtype=float)
    u_bar2[8, 0] = 0.3
    u_bar2[9, 0] = 0.3
    res2 = run_ssfcm(
        X, V0, ConstraintSpec(u_bar=u_bar2), m=2.0, max_iter=200, epsilon=1e-7
    )
    V2, U2 = _ordered_centers(res2.snapshots[-1].centers, res2.snapshots[-1].membership)
    assert np.allclose(V2[0], [2.71, 5.00], atol=0.05)
    assert np.allclose(V2[1], [9.21, 5.00], atol=0.05)
    assert np.isclose(U2[8, 0], 0.45, atol=0.02)

    # Case 3: u_bar[8, 0] = u_bar[9, 0] = 0.6 -> cả x_9 và x_10 trở về đúng cụm 1
    u_bar3 = np.zeros((20, 2), dtype=float)
    u_bar3[8, 0] = 0.6
    u_bar3[9, 0] = 0.6
    res3 = run_ssfcm(
        X, V0, ConstraintSpec(u_bar=u_bar3), m=2.0, max_iter=200, epsilon=1e-7
    )
    V3, U3 = _ordered_centers(res3.snapshots[-1].centers, res3.snapshots[-1].membership)
    assert np.allclose(V3[0], [2.70, 5.00], atol=0.05)
    assert np.allclose(V3[1], [9.34, 5.00], atol=0.05)
    assert np.isclose(U3[8, 0], 0.69, atol=0.02)
    assert U3[8, 0] > U3[8, 1] and U3[9, 0] > U3[9, 1]
    assert np.all(U3 >= u_bar3 - 1e-9)


def test_yasunori_2009_ssfcm_m1_cases():
    X = YASUNORI_20_POINTS
    V0 = np.array([[2.5, 5.0], [9.0, 5.0]], dtype=float)

    res1 = run_ssfcm(X, V0, ConstraintSpec(), m=1.0, max_iter=200, epsilon=1e-7)
    V1, U1 = _ordered_centers(res1.snapshots[-1].centers, res1.snapshots[-1].membership)
    assert np.allclose(V1[0], [2.625, 5.00], atol=0.02)
    assert np.allclose(V1[1], [9.083, 5.00], atol=0.02)
    assert U1[8, 1] == 1.0

    u_bar3 = np.zeros((20, 2), dtype=float)
    u_bar3[8, 0] = 0.6
    u_bar3[9, 0] = 0.6
    res3 = run_ssfcm(
        X, V0, ConstraintSpec(u_bar=u_bar3), m=1.0, max_iter=200, epsilon=1e-7
    )
    V3, U3 = _ordered_centers(res3.snapshots[-1].centers, res3.snapshots[-1].membership)
    assert np.allclose(V3[0], [2.63, 5.00], atol=0.05)
    assert np.allclose(V3[1], [9.31, 5.00], atol=0.05)
    assert np.allclose(U3[8], [0.6, 0.4], atol=1e-6)
    assert np.allclose(U3[9], [0.6, 0.4], atol=1e-6)


def test_yasunori_2009_esfcm_properties_and_constraints():
    X = YASUNORI_20_POINTS
    V0 = np.array([[2.5, 5.0], [9.0, 5.0]], dtype=float)

    # Kiểm tra phương trình (9), (10), (14) và điều kiện u >= u_bar
    u_bar3 = np.zeros((20, 2), dtype=float)
    u_bar3[8, 0] = 0.6
    u_bar3[9, 0] = 0.6
    res3 = run_esfcm(
        X, V0, ConstraintSpec(u_bar=u_bar3), lam=0.05, max_iter=300, epsilon=1e-7
    )
    V3, U3 = _ordered_centers(res3.snapshots[-1].centers, res3.snapshots[-1].membership)
    assert np.all(U3 >= u_bar3 - 1e-9)
    assert np.allclose(np.sum(U3, axis=1), 1.0)
    assert U3[8, 0] > U3[8, 1] and U3[9, 0] > U3[9, 1]

    # Kiểm tra hàm mục tiêu không tăng ở eSFCM với lam=1.0
    res_lam1 = run_esfcm(
        X, V0, ConstraintSpec(u_bar=u_bar3), lam=1.0, max_iter=200, epsilon=1e-7
    )
    objs = [s.objective for s in res_lam1.snapshots]
    for prev, nxt in zip(objs, objs[1:]):
        assert nxt <= prev + 1e-7
    # Tại u_bar = 0.6, điểm x_9 và x_10 vẫn được giữ về đúng cụm 0
    _, U_lam1 = _ordered_centers(
        res_lam1.snapshots[-1].centers, res_lam1.snapshots[-1].membership
    )
    assert U_lam1[8, 0] >= 0.6 and U_lam1[9, 0] >= 0.6
