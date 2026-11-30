import { test, expect } from "@playwright/test";
import { emptyMatrix, entriesToMatrix, matrixToEntries, matrixCsv, parseMatrixCsv, parseDelimited, toCsv } from "../src/matrix";

test("CSV round trip preserves multiple floors, zero rows and decimal precision", () => {
  const entries = [
    { point_index: 0, cluster_index: 0, value: 0.35 },
    { point_index: 0, cluster_index: 1, value: 0.25 },
    { point_index: 2, cluster_index: 2, value: 1 },
  ];
  const matrix = entriesToMatrix(entries, 4, 3);
  expect(matrixToEntries(parseMatrixCsv(matrixCsv(matrix, 3), 4, 3), 4, 3)).toEqual(entries);
  expect(matrix[1]).toEqual(["0", "0", "0"]);
});

test("CSV accepts sparse unordered IDs, BOM, quoted fields, CRLF and Excel separators", () => {
  for (const separator of [",", ";", "\t"]) {
    const text = '\uFEFFpoint_id,cluster_1,cluster_2\r\n"3","0.2","0.6"\r\n1,0.7,0\r\n'.replaceAll(",", separator);
    expect(parseMatrixCsv(text, 3, 2)).toEqual([["0.7", "0"], ["0", "0"], ["0.2", "0.6"]]);
  }
});

for (const [name, text, error] of [
  ["wrong header", "point_id,cluster_1\n1,0.2", /tiêu đề/],
  ["missing rows", "point_id,cluster_1,cluster_2", /chưa có hàng/],
  ["duplicate ID", "point_id,cluster_1,cluster_2\n1,0.2,0\n1,0.3,0", /bị trùng/],
  ["unknown ID", "point_id,cluster_1,cluster_2\n4,0.2,0", /point_id/],
  ["fractional ID", "point_id,cluster_1,cluster_2\n1.5,0.2,0", /point_id/],
  ["wrong columns", "point_id,cluster_1,cluster_2\n1,0.2", /Dòng 2/],
  ["empty cell", "point_id,cluster_1,cluster_2\n1,,0", /cụm 1/],
  ["negative", "point_id,cluster_1,cluster_2\n1,-0.1,0", /từ 0 đến 1/],
  ["above one", "point_id,cluster_1,cluster_2\n1,1.1,0", /từ 0 đến 1/],
  ["nonfinite", "point_id,cluster_1,cluster_2\n1,NaN,0", /từ 0 đến 1/],
  ["sum", "point_id,cluster_1,cluster_2\n1,0.8,0.4", /tổng hàng/],
  ["unclosed quote", 'point_id,cluster_1,cluster_2\n1,"0.2,0', /ngoặc kép/],
] as const) {
  test(`rejects ${name}`, () => expect(() => parseMatrixCsv(text, 3, 2)).toThrow(error));
}

test("spreadsheet paste, floating point sums and independent zero rows", () => {
  const matrix = parseDelimited("0.1\t0.2\t0.7\r\n0\t0\t0\r\n");
  expect(matrixToEntries(matrix, 2, 3)).toHaveLength(3);
  const empty = emptyMatrix(2, 3);
  empty[0][0] = "0.5";
  expect(empty[1][0]).toBe("0");
});

test("CSV output quotes labels and neutralizes spreadsheet formulas", () => {
  expect(toCsv([["iris,one", 'a"b', "=HYPERLINK(x)", -1.5]])).toBe('"iris,one","a""b",\'=HYPERLINK(x),-1.5');
});
