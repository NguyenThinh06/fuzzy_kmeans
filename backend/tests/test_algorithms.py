import numpy as np

from app.core.algorithms import (
    ConstraintSpec,
    initialize_centers,
    run_fcm,
    run_hcm,
    run_mc_fcm,
    run_pc_fcm,
    run_ssmc_fcm,
)
from app.core.datasets import YASUNORI_20_POINTS


def test_hcm_fcm_mc_fcm_basic_properties():
    rng = np.random.default_rng(7)
    X = np.vstack([rng.normal([0, 0], 0.4, (20, 2)), rng.normal([5, 5], 0.4, (20, 2))])
    V0 = initialize_centers(X, 2, "kmeans++", seed=7)

    for runner in (
        lambda: run_hcm(X, V0),
        lambda: run_fcm(X, V0, m=2.0),
        lambda: run_mc_fcm(X, V0, mL=1.5, mU=3.5, alpha=0.7),
    ):
        res = runner()
        assert res.iterations_run >= 1
        last = res.snapshots[-1]
        assert last.membership.shape == (40, 2)
        assert np.allclose(np.sum(last.membership, axis=1), 1.0)
        assert len(set(last.hard_labels.tolist())) == 2


def test_ssmc_fcm_monitored_and_zero_distance():
    X = YASUNORI_20_POINTS
    monitored = {8: 0, 9: 0, 0: 0, 12: 1}
    # Không rò rỉ nhãn: monitored_mean chỉ tính trên monitored
    V0 = initialize_centers(X, 2, "monitored_mean", seed=42, monitored_elements=monitored)
    assert V0.shape == (2, 2)

    res = run_ssmc_fcm(
        X,
        V0,
        ConstraintSpec(monitored_elements=monitored),
        M=2.0,
        M1=5.0,
        alpha=0.7,
        auto_M1=True,
    )
    last = res.snapshots[-1]
    assert np.allclose(np.sum(last.membership, axis=1), 1.0)
    assert last.hard_labels[8] == 0 and last.hard_labels[9] == 0

    # Trường hợp một tâm khởi tạo trùng khít lên điểm giám sát (d_min == 0) không gây NaN/ZeroDivisionError
    V_exact = np.array([X[8], X[12]], dtype=float)
    res_zero = run_ssmc_fcm(
        X, V_exact, ConstraintSpec(monitored_elements={8: 0}), M=2.0, M1=4.0, max_iter=5
    )
    assert not np.isnan(res_zero.snapshots[-1].membership).any()


def test_pc_fcm_pairwise_constraints_and_monotonic_objective():
    # 2 điểm biên x_9, x_10 trên Yasunori 2009 gắn Must-Link với các điểm lõi cụm 1 và Cannot-Link với cụm 2
    X = YASUNORI_20_POINTS
    V0 = np.array([[2.5, 5.0], [9.0, 5.0]], dtype=float)

    ml = [(8, 4), (9, 5), (8, 6), (9, 7)]
    cl = [(8, 12), (9, 12), (8, 17), (9, 17)]

    res = run_pc_fcm(
        X,
        V0,
        ConstraintSpec(must_link=ml, cannot_link=cl),
        m=2.0,
        ml_weight=3.0,
        cl_weight=3.0,
        max_iter=100,
    )
    objectives = [s.objective for s in res.snapshots]
    # Kiểm tra hàm mục tiêu không tăng (giảm đơn điệu trong sai số số học)
    for prev, nxt in zip(objectives, objectives[1:]):
        assert nxt <= prev + 1e-6

    last = res.snapshots[-1]
    assert np.allclose(np.sum(last.membership, axis=1), 1.0)
    assert np.all(last.membership >= 0.0)
    # Điểm 8, 9 phải cùng cụm với 4, 5 và khác cụm với 12, 17
    assert last.hard_labels[8] == last.hard_labels[4]
    assert last.hard_labels[9] == last.hard_labels[5]
    assert last.hard_labels[8] != last.hard_labels[12]
    assert last.constraint_stats["satisfaction_rate"] == 1.0


def test_pc_fcm_hybrid_u_bar_floor():
    from app.core.engine import execute_algorithm

    X = YASUNORI_20_POINTS
    V0 = np.array([[2.5, 5.0], [9.0, 5.0]], dtype=float)
    u_bar = np.zeros((20, 2), dtype=float)
    u_bar[8, 0] = 0.55
    constraints = ConstraintSpec(u_bar=u_bar, must_link=[(8, 9)], cannot_link=[(9, 12)])
    res = execute_algorithm(
        "PC-FCM",
        X,
        V0,
        constraints,
        {"m": 2.0, "ml_weight": 3.0, "cl_weight": 3.0, "include_u_bar_in_pc": True},
        record_metrics_each_step=False,
    )
    last = res.snapshots[-1]
    assert last.membership[8, 0] >= 0.55 - 1e-6
    assert last.hard_labels[8] == last.hard_labels[9]
    assert last.hard_labels[9] != last.hard_labels[12]
