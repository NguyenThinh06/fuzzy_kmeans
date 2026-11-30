import type { UBarEntry } from "./types";

export function emptyMatrix(n: number, k: number): string[][] {
  return Array.from({ length: n }, () => Array<string>(k).fill("0"));
}

export function entriesToMatrix(entries: UBarEntry[], n: number, k: number): string[][] {
  const matrix = emptyMatrix(n, k);
  for (const entry of entries) {
    if (matrix[entry.point_index] && entry.cluster_index < k) {
      matrix[entry.point_index][entry.cluster_index] = String(entry.value);
    }
  }
  return matrix;
}

export function matrixToEntries(matrix: string[][], n: number, k: number): UBarEntry[] {
  if (matrix.length !== n) throw new Error(`Ma trận phải có ${n} hàng điểm dữ liệu.`);
  const entries: UBarEntry[] = [];
  matrix.forEach((row, i) => {
    if (row.length !== k) throw new Error(`Điểm #${i + 1}: cần đúng ${k} cột cụm.`);
    let sum = 0;
    row.forEach((cell, c) => {
      const text = cell.trim();
      const value = Number(text);
      if (!text || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(value) || value < 0 || value > 1) {
        throw new Error(`Điểm #${i + 1}, cụm ${c + 1}: nhập số từ 0 đến 1 (dùng dấu chấm thập phân).`);
      }
      sum += value;
      if (value > 0) entries.push({ point_index: i, cluster_index: c, value });
    });
    if (sum > 1 + 1e-9) throw new Error(`Điểm #${i + 1}: tổng hàng là ${Number(sum.toFixed(6))}, không được vượt quá 1.`);
  });
  return entries;
}

// RFC-style quoted fields, also accepting semicolon CSV and tab-separated Excel data.
export function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = source.split("\n").find((line) => line.trim()) ?? "";
  const delimiter = firstLine.includes("\t") ? "\t" : firstLine.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === delimiter || char === "\n") {
      row.push(cell.trim()); cell = ""; closed = false;
      if (char === "\n") { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (char === '"' && !cell.trim() && !closed) {
      quoted = true; cell = "";
    } else {
      if (char === '"' || (closed && char.trim())) throw new Error("File chứa dấu ngoặc kép không hợp lệ.");
      cell += char;
    }
  }
  if (quoted) throw new Error("File thiếu dấu ngoặc kép đóng.");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function parseMatrixCsv(text: string, n: number, k: number): string[][] {
  const rows = parseDelimited(text);
  const expected = ["point_id", ...Array.from({ length: k }, (_, c) => `cluster_${c + 1}`)];
  if (!rows.length || rows[0].join(",") !== expected.join(",")) {
    throw new Error(`Dòng tiêu đề phải là: ${expected.join(",")}. Hãy tải file mẫu theo số cụm hiện tại.`);
  }
  if (rows.length < 2) throw new Error("File chưa có hàng dữ liệu.");
  const matrix = emptyMatrix(n, k), seen = new Set<number>(), lines = new Map<number, number>();
  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    if (row.length !== k + 1) throw new Error(`Dòng ${line}: cần ${k + 1} cột gồm point_id và ${k} cụm.`);
    const id = Number(row[0]);
    if (!/^\d+$/.test(row[0]) || !Number.isSafeInteger(id) || id < 1 || id > n) {
      throw new Error(`Dòng ${line}, point_id: phải là số nguyên từ 1 đến ${n}.`);
    }
    if (seen.has(id)) throw new Error(`Dòng ${line}: point_id ${id} bị trùng.`);
    seen.add(id);
    lines.set(id, line);
    matrix[id - 1] = row.slice(1);
  });
  try { matrixToEntries(matrix, n, k); }
  catch (error) {
    const message = (error as Error).message;
    const point = /Điểm #(\d+)/.exec(message);
    throw new Error(point ? `Dòng ${lines.get(Number(point[1]))}: ${message}` : message);
  }
  return matrix;
}

export function matrixCsv(matrix: string[][], k: number): string {
  return toCsv([
    ["point_id", ...Array.from({ length: k }, (_, c) => `cluster_${c + 1}`)],
    ...matrix.map((row, i) => [i + 1, ...row.map(Number)]),
  ]);
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((row) => row.map((value) => {
    // Spreadsheet formula injection protection for user-supplied labels and headers.
    const text = typeof value === "string" && /^[\s]*[=+@-]/.test(value) ? `'${value}` : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(",")).join("\r\n");
}

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
