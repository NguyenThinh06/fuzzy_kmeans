from __future__ import annotations

import math
from typing import Optional

import numpy as np
from scipy.optimize import linear_sum_assignment
from sklearn import metrics as sk_metrics


def _safe_float(val: float, default: float = 0.0) -> float:
    if val is None or math.isnan(val) or math.isinf(val):
        return default
    return float(val)


def _cluster_centroids_from_labels(
    X: np.ndarray, labels: np.ndarray, n_clusters: int
) -> tuple[np.ndarray, list[int], list[np.ndarray]]:
    """Tính tâm cụm thực tế từ nhãn cứng; trả về danh sách chỉ số cụm khác rỗng."""
    centroids = []
    active_ids = []
    members = []
    for k in range(n_clusters):
        idx = np.where(labels == k)[0]
        if len(idx) > 0:
            active_ids.append(k)
            members.append(idx)
            centroids.append(np.mean(X[idx], axis=0))
    if not centroids:
        return np.zeros((0, X.shape[1])), [], []
    return np.vstack(centroids), active_ids, members


def compute_vrc(X: np.ndarray, labels: np.ndarray, n_clusters: int) -> float:
    """Calinski-Harabasz Index (VRC) — Vendramin (2010) Eq. (1), (5)-(8). Càng cao càng tốt."""
    n = len(X)
    centroids, _, members = _cluster_centroids_from_labels(X, labels, n_clusters)
    k_eff = len(members)
    if k_eff < 2 or k_eff >= n:
        return 0.0

    grand_mean = np.mean(X, axis=0)
    trace_t = float(np.sum((X - grand_mean) ** 2))
    trace_w = 0.0
    for c_idx, idx in enumerate(members):
        trace_w += float(np.sum((X[idx] - centroids[c_idx]) ** 2))
    trace_b = max(0.0, trace_t - trace_w)
    if trace_w <= 1e-15:
        return 0.0
    return _safe_float((trace_b / trace_w) * ((n - k_eff) / (k_eff - 1)))


def compute_dbi(X: np.ndarray, labels: np.ndarray, n_clusters: int) -> float:
    """Davies-Bouldin Index (DBI) — Vendramin (2010) Eq. (9). Càng thấp càng tốt."""
    centroids, _, members = _cluster_centroids_from_labels(X, labels, n_clusters)
    k_eff = len(members)
    if k_eff < 2:
        return 0.0

    intra = np.zeros(k_eff, dtype=float)
    for idx_c, idx in enumerate(members):
        dists = np.linalg.norm(X[idx] - centroids[idx_c], axis=1)
        intra[idx_c] = float(np.mean(dists))

    c_diff = centroids[:, None, :] - centroids[None, :, :]
    sep = np.linalg.norm(c_diff, axis=2)

    d_vals = []
    for l in range(k_eff):
        worst = 0.0
        for m in range(k_eff):
            if l != m:
                denom = sep[l, m]
                ratio = (intra[l] + intra[m]) / denom if denom > 1e-15 else 1e6
                if ratio > worst:
                    worst = ratio
        d_vals.append(worst)
    return _safe_float(float(np.mean(d_vals)))


def compute_pbm(X: np.ndarray, labels: np.ndarray, n_clusters: int) -> float:
    """PBM Index — Vendramin (2010) Eq. (21). Càng cao càng tốt."""
    centroids, _, members = _cluster_centroids_from_labels(X, labels, n_clusters)
    k_eff = len(members)
    if k_eff < 2:
        return 0.0

    grand_mean = np.mean(X, axis=0)
    e1 = float(np.sum(np.linalg.norm(X - grand_mean, axis=1)))
    ek = 0.0
    for idx_c, idx in enumerate(members):
        ek += float(np.sum(np.linalg.norm(X[idx] - centroids[idx_c], axis=1)))

    if ek <= 1e-15:
        return 0.0

    c_diff = centroids[:, None, :] - centroids[None, :, :]
    dk = float(np.max(np.linalg.norm(c_diff, axis=2)))
    return _safe_float(((1.0 / k_eff) * (e1 / ek) * dk) ** 2)


def compute_simplified_silhouettes(
    X: np.ndarray, labels: np.ndarray, n_clusters: int, eps: float = 1e-6
) -> tuple[float, float]:
    """
    Tính SSWC (Simplified Silhouette) và ASSWC (Alternative Simplified Silhouette).
    Độ phức tạp O(nNk) theo Vendramin (2010) mục 2.1.7–2.1.8. Càng cao càng tốt.
    """
    centroids, active_ids, members = _cluster_centroids_from_labels(X, labels, n_clusters)
    k_eff = len(active_ids)
    if k_eff < 2:
        return 0.0, 0.0

    cluster_pos = {cid: pos for pos, cid in enumerate(active_ids)}
    cluster_sizes = {cid: len(members[pos]) for pos, cid in enumerate(active_ids)}

    # Khoảng cách từ mọi điểm tới tất cả các tâm cụm hoạt động: (N, k_eff)
    dist_to_centroids = np.linalg.norm(X[:, None, :] - centroids[None, :, :], axis=2)

    sswc_vals = np.zeros(len(X), dtype=float)
    asswc_vals = np.zeros(len(X), dtype=float)

    for j in range(len(X)):
        cid = int(labels[j])
        if cluster_sizes.get(cid, 0) <= 1:
            sswc_vals[j] = 0.0
            asswc_vals[j] = 0.0
            continue
        pos = cluster_pos[cid]
        a_pj = float(dist_to_centroids[j, pos])
        other_dists = np.delete(dist_to_centroids[j], pos)
        b_pj = float(np.min(other_dists))
        denom = max(a_pj, b_pj)
        sswc_vals[j] = (b_pj - a_pj) / denom if denom > 1e-15 else 0.0
        asswc_vals[j] = b_pj / (a_pj + eps)

    return _safe_float(float(np.mean(sswc_vals))), _safe_float(float(np.mean(asswc_vals)))


def compute_exact_silhouettes(
    X: np.ndarray, labels: np.ndarray, n_clusters: int, eps: float = 1e-6
) -> tuple[float, float]:
    """
    Tính SWC (Silhouette Width Criterion) và ASWC (Alternative Silhouette) đầy đủ.
    Khắc phục lỗi cộng dồn sum2 của bản khóa trước; độ phức tạp O(nN^2).
    """
    n = len(X)
    _, active_ids, members = _cluster_centroids_from_labels(X, labels, n_clusters)
    if len(active_ids) < 2 or n > 1200:
        # Với dữ liệu quá lớn (>1200 điểm), trả về SSWC/ASSWC để giữ phản hồi mượt
        if n > 1200:
            return compute_simplified_silhouettes(X, labels, n_clusters, eps)
        return 0.0, 0.0

    diff = X[:, None, :] - X[None, :, :]
    dist_mat = np.sqrt(np.sum(diff * diff, axis=2))

    swc_vals = np.zeros(n, dtype=float)
    aswc_vals = np.zeros(n, dtype=float)

    for pos_p, idx_p in enumerate(members):
        if len(idx_p) <= 1:
            swc_vals[idx_p] = 0.0
            aswc_vals[idx_p] = 0.0
            continue

        # Khoảng cách trung bình tới các điểm khác trong cùng cụm p
        sub_p = dist_mat[np.ix_(idx_p, idx_p)]
        a_vec = np.sum(sub_p, axis=1) / (len(idx_p) - 1)

        # Khoảng cách trung bình tới từng cụm khác q != p
        b_vec = np.full(len(idx_p), np.inf, dtype=float)
        for pos_q, idx_q in enumerate(members):
            if pos_q == pos_p:
                continue
            d_pq = np.mean(dist_mat[np.ix_(idx_p, idx_q)], axis=1)
            b_vec = np.minimum(b_vec, d_pq)

        denom = np.maximum(a_vec, b_vec)
        swc_vals[idx_p] = np.where(denom > 1e-15, (b_vec - a_vec) / denom, 0.0)
        aswc_vals[idx_p] = b_vec / (a_vec + eps)

    return _safe_float(float(np.mean(swc_vals))), _safe_float(float(np.mean(aswc_vals)))


def evaluate_internal(
    X: np.ndarray,
    labels: np.ndarray,
    n_clusters: int,
    include_exact_silhouette: bool = True,
) -> dict[str, float]:
    """Tính toàn bộ bộ chỉ số nội bộ (Relative Criteria)."""
    sswc, asswc = compute_simplified_silhouettes(X, labels, n_clusters)
    if include_exact_silhouette and len(X) <= 800:
        swc, aswc = compute_exact_silhouettes(X, labels, n_clusters)
    else:
        swc, aswc = sswc, asswc

    return {
        "SSWC": sswc,
        "ASSWC": asswc,
        "SWC": swc,
        "ASWC": aswc,
        "PBM": compute_pbm(X, labels, n_clusters),
        "VRC": compute_vrc(X, labels, n_clusters),
        "DBI": compute_dbi(X, labels, n_clusters),
    }


def _comb2(x: np.ndarray) -> float:
    return float(np.sum(x * (x - 1.0) * 0.5))


def compute_jaccard(true_labels: np.ndarray, pred_labels: np.ndarray) -> float:
    """Jaccard Coefficient — Vendramin (2010) Eq. (53): a / (a + b + c)."""
    contingency = sk_metrics.cluster.contingency_matrix(true_labels, pred_labels)
    a = _comb2(contingency)
    sum_true = np.sum(contingency, axis=1)
    sum_pred = np.sum(contingency, axis=0)
    a_plus_b = _comb2(sum_true)
    a_plus_c = _comb2(sum_pred)
    denom = a_plus_b + a_plus_c - a
    if denom <= 0:
        return 1.0 if len(true_labels) > 0 else 0.0
    return _safe_float(a / denom)


def compute_hungarian_accuracy_and_cm(
    true_labels: np.ndarray, pred_labels: np.ndarray
) -> tuple[float, dict[str, object]]:
    """
    Ghép nhãn cụm dự đoán với nhãn thật bằng thuật toán Hungarian (tối ưu toàn cục)
    và tính Accuracy + Ma trận nhầm lẫn.
    """
    unique_true = sorted(set(true_labels.tolist()), key=lambda v: str(v))
    true_to_idx = {val: i for i, val in enumerate(unique_true)}
    y_true = np.array([true_to_idx[v] for v in true_labels], dtype=int)

    unique_pred = sorted(set(pred_labels.tolist()))
    pred_to_idx = {val: i for i, val in enumerate(unique_pred)}
    y_pred = np.array([pred_to_idx[v] for v in pred_labels], dtype=int)

    n_true = len(unique_true)
    n_pred = len(unique_pred)
    dim = max(n_true, n_pred)
    cost = np.zeros((dim, dim), dtype=int)
    for t_i, p_i in zip(y_true, y_pred):
        cost[t_i, p_i] += 1

    row_ind, col_ind = linear_sum_assignment(cost.max() - cost)
    matched = int(sum(cost[r, c] for r, c in zip(row_ind, col_ind)))
    acc = matched / len(true_labels) if len(true_labels) > 0 else 0.0

    # Tạo ánh xạ pred_cluster -> tên nhãn thật tương ứng
    pred_map: dict[int, str] = {}
    for r, c in zip(row_ind, col_ind):
        if c < n_pred and r < n_true:
            pred_map[unique_pred[c]] = str(unique_true[r])
        elif c < n_pred:
            pred_map[unique_pred[c]] = f"Cụm {unique_pred[c]}"

    # Ma trận nhầm lẫn theo hàng = true class, cột = các cụm dự đoán sắp theo ánh xạ
    cm_matrix = np.zeros((n_true, n_pred), dtype=int)
    for t_i, p_i in zip(y_true, y_pred):
        cm_matrix[t_i, p_i] += 1

    cm_payload = {
        "true_labels": [str(v) for v in unique_true],
        "pred_clusters": [int(c) for c in unique_pred],
        "pred_mapped_names": [pred_map.get(c, str(c)) for c in unique_pred],
        "matrix": cm_matrix.tolist(),
    }
    return _safe_float(acc), cm_payload


def evaluate_external(
    true_labels: Optional[np.ndarray], pred_labels: np.ndarray
) -> tuple[dict[str, float], Optional[dict[str, object]]]:
    """Tính các chỉ số ngoại bộ: ARI, Jaccard, RI, Accuracy (Hungarian)."""
    if true_labels is None or len(true_labels) == 0:
        return {}, None

    ari = _safe_float(float(sk_metrics.adjusted_rand_score(true_labels, pred_labels)))
    ri = _safe_float(float(sk_metrics.rand_score(true_labels, pred_labels)))
    jaccard = compute_jaccard(true_labels, pred_labels)
    acc, cm = compute_hungarian_accuracy_and_cm(true_labels, pred_labels)
    return {
        "ARI": ari,
        "Jaccard": jaccard,
        "RI": ri,
        "Accuracy": acc,
    }, cm
