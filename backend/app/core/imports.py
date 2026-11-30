"""CSV inspection shared by preview and application; no projection during preview."""
from __future__ import annotations

import csv
import io
import shlex

import numpy as np

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_POINTS = 10000
MAX_FEATURES = 100
MAX_CELLS = 500000


def read_table(text: str, delimiter: str = "auto", has_header: bool = False):
    if len(text.encode("utf-8")) > MAX_FILE_BYTES:
        raise ValueError("File tối đa 5 MB.")
    source = text.lstrip("\ufeff").strip()
    if not source:
        raise ValueError("File chưa có dữ liệu.")
    separators = {"comma": ",", "semicolon": ";", "tab": "\t"}
    selected = delimiter
    if selected == "auto":
        try:
            found = csv.Sniffer().sniff(source[:65536], delimiters=",;\t").delimiter
            selected = next(key for key, value in separators.items() if value == found)
        except csv.Error:
            first_line = source.splitlines()[0]
            selected = next((key for key, value in separators.items() if value in first_line), "space")
    if selected == "space":
        rows = [shlex.split(line, comments=False) for line in source.splitlines() if line.strip()]
    else:
        try:
            rows = [row for row in csv.reader(io.StringIO(source), delimiter=separators[selected], strict=True) if row]
        except (csv.Error, KeyError) as exc:
            raise ValueError("CSV sai định dạng; kiểm tra dấu phân cách và dấu ngoặc kép.") from exc
    if not rows:
        raise ValueError("File chưa có dữ liệu.")
    rows = [[value.strip() for value in row] for row in rows]
    width = len(rows[0])
    if width > MAX_FEATURES + 10:
        raise ValueError(f"File có quá nhiều cột; hỗ trợ tối đa {MAX_FEATURES} thuộc tính.")
    headers = rows.pop(0) if has_header else [f"Cột {i + 1}" for i in range(width)]
    if len(rows) > MAX_POINTS or len(rows) * width > MAX_CELLS:
        raise ValueError(f"Hỗ trợ tối đa {MAX_POINTS} điểm và {MAX_CELLS} ô dữ liệu.")
    for i, row in enumerate(rows):
        if len(row) != width:
            raise ValueError(f"Dòng dữ liệu {i + 1}: có {len(row)} cột, cần {width} cột.")
    if not rows:
        raise ValueError("File có tiêu đề nhưng chưa có dòng dữ liệu.")
    return headers, rows, selected


def inspect_table(text, label_column=None, redundant_columns=None, has_header=False, delimiter="auto"):
    headers, rows, selected = read_table(text, delimiter, has_header)
    width = len(headers)
    excluded = list(redundant_columns or [])
    if len(set(excluded)) != len(excluded) or any(not 0 <= c < width for c in excluded):
        raise ValueError("Cột bỏ qua bị trùng hoặc nằm ngoài bảng dữ liệu.")
    if label_column is not None:
        if not 0 <= label_column < width:
            raise ValueError("Cột nhãn nằm ngoài bảng dữ liệu.")
        if label_column in excluded:
            raise ValueError("Cột nhãn không thể đồng thời là cột bỏ qua.")
    features = [c for c in range(width) if c not in excluded and c != label_column]
    if not features or len(features) > MAX_FEATURES:
        raise ValueError(f"Cần từ 1 đến {MAX_FEATURES} cột thuộc tính.")
    if any(not h for h in headers) or len(set(headers)) != len(headers):
        raise ValueError("Tên cột phải có nội dung và không trùng nhau.")
    issues = []
    for i, row in enumerate(rows):
        for c in features:
            try:
                value = float(row[c])
                valid = np.isfinite(value) and abs(value) <= 1e100
            except ValueError:
                valid = False
            if not valid and len(issues) < 100:
                issues.append({"row": i + 1, "column": c + 1, "message": "Cần số hữu hạn, không để trống (dùng dấu chấm thập phân)."})
        if label_column is not None and not row[label_column] and len(issues) < 100:
            issues.append({"row": i + 1, "column": label_column + 1, "message": "Nhãn không được để trống."})
    if len(rows) < 2:
        issues.append({"row": 1, "column": 1, "message": "Cần ít nhất 2 điểm để phân cụm và chiếu dữ liệu."})
    return headers, rows, selected, features, issues


def validate_points(points, labels=None, feature_names=None):
    try:
        X = np.asarray(points, dtype=float)
    except (ValueError, TypeError) as exc:
        raise ValueError("Mỗi hàng phải có cùng số thuộc tính dạng số.") from exc
    if X.ndim != 2 or X.shape[0] < 2 or not 1 <= X.shape[1] <= MAX_FEATURES:
        raise ValueError(f"Cần ít nhất 2 điểm và từ 1 đến {MAX_FEATURES} thuộc tính.")
    if len(X) > MAX_POINTS or X.size > MAX_CELLS:
        raise ValueError(f"Hỗ trợ tối đa {MAX_POINTS} điểm và {MAX_CELLS} ô dữ liệu.")
    if not np.isfinite(X).all() or np.any(np.abs(X) > 1e100):
        raise ValueError("Thuộc tính phải là số hữu hạn, trị tuyệt đối không vượt quá 1e100.")
    if labels is not None and (len(labels) != len(X) or any(not str(label).strip() for label in labels)):
        raise ValueError("Nhãn phải đủ cho mọi điểm và không để trống.")
    if feature_names is not None and (len(feature_names) != X.shape[1] or any(not name.strip() for name in feature_names) or len(set(feature_names)) != len(feature_names)):
        raise ValueError("Tên thuộc tính phải đủ số cột, không trống và không trùng.")
    return X
