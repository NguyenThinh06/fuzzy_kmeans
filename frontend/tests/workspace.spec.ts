import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const header = "point_id,cluster_1,cluster_2,cluster_3\n";

async function load(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Ma trận bán giám sát Ū" })).toBeVisible();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
}

async function importMatrix(page: Page, text: string) {
  await page.getByLabel("File ma trận bán giám sát").setInputFiles({ name: "supervision.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
}

test("import, apply and simulate preserve floors; result table filters and exports", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.35,0.25,0\n3,0,0,0.6");
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.35");
  await expect(page.getByRole("button", { name: "Chạy mô phỏng từng bước" })).toBeDisabled();
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  const response = page.waitForResponse((r) => r.url().endsWith("/api/simulate") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Chạy mô phỏng từng bước" }).click();
  const result = await (await response).json();
  expect(result.algorithm).toBe("sSFCM");
  for (const snapshot of result.snapshots) {
    expect(snapshot.membership[0][0]).toBeGreaterThanOrEqual(0.35 - 1e-5);
    expect(snapshot.membership[0][1]).toBeGreaterThanOrEqual(0.25 - 1e-5);
  }
  const table = page.getByRole("region", { name: "Bảng dữ liệu và kết quả phân cụm", exact: true });
  await expect(table.getByRole("columnheader", { name: "U · Cụm 3" })).toBeVisible();
  await page.getByLabel("Chỉ điểm có ràng buộc").check();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(table.locator("tbody tr").first()).toContainText("C1 ≥ 0.35; C2 ≥ 0.25");
  await page.getByRole("button", { name: "Soi điểm 3", exact: true }).click();
  await expect(page.getByRole("button", { name: "Soi điểm 3", exact: true })).toHaveAttribute("aria-pressed", "true");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải kết quả CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain("point_id,");
  expect(csv).toContain("u_1,u_2,u_3");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(3);
  await page.getByLabel("Chỉ điểm có ràng buộc").uncheck();
  const results = table.locator("..");
  await results.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByRole("button", { name: "Soi điểm 26", exact: true })).toBeVisible();
  await page.getByLabel("Theo vòng lặp đang xem").check();
  await expect(results).toContainText("đang xem");
});

test("manual matrix editing validates row sum and can be discarded", async ({ page }) => {
  await load(page);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.8");
  await page.getByLabel("Điểm 1, cụm 2", { exact: true }).fill("0.4");
  await expect(page.getByRole("alert")).toContainText("tổng hàng");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeDisabled();
  await page.getByLabel("Điểm 1, cụm 2", { exact: true }).fill("0.2");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeEnabled();
  await page.getByRole("button", { name: "Hủy chỉnh sửa" }).click();
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0");
  await expect(page.getByRole("button", { name: "Chạy mô phỏng từng bước" })).toBeEnabled();
});

test("invalid file never overwrites applied matrix and export round trips", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "2,0.2,0.3,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await importMatrix(page, header + "2,0.9,0.9,0");
  await expect(page.getByRole("alert")).toContainText("tổng hàng");
  await expect(page.getByLabel("Điểm 2, cụm 1", { exact: true })).toHaveValue("0.2");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất ma trận CSV" }).click();
  const csv = await readFile((await (await downloading).path())!, "utf8");
  expect(csv).toContain("2,0.2,0.3,0");
  await importMatrix(page, csv);
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeEnabled();
});

test("cluster change requires a decision; dataset change clears supervision", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.7,0,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByLabel("Số cụm (k)").fill("2");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Số cụm (k)").fill("2");
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0");
  await expect(page.getByLabel("Điểm 1, cụm 3", { exact: true })).toHaveCount(0);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.6");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await page.getByLabel("Bộ dữ liệu", { exact: true }).selectOption("wine");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0");
});

test("auto-generated constraints populate matrix and K-Means remains independent", async ({ page }) => {
  await load(page);
  const response = page.waitForResponse((r) => r.url().endsWith("/api/constraints/auto"));
  await page.getByRole("button", { name: "Sinh ràng buộc tự động", exact: true }).click();
  const entries = (await (await response).json()).u_bar_entries;
  expect(entries.length).toBe(30);
  await expect(page.getByText("30 ô ràng buộc đang áp dụng", { exact: true })).toBeVisible();
  const first = entries.find((e: { point_index: number }) => e.point_index < 20);
  if (first) await expect(page.getByLabel(`Điểm ${first.point_index + 1}, cụm ${first.cluster_index + 1}`, { exact: true })).toHaveValue(String(first.value));
  await page.getByLabel("Thuật toán", { exact: true }).selectOption("KMeans");
  await expect(page.getByRole("heading", { name: "Ma trận bán giám sát Ū" })).toHaveCount(0);
  const simulation = page.waitForResponse((r) => r.url().endsWith("/api/simulate"));
  await page.getByRole("button", { name: "Chạy mô phỏng từng bước" }).click();
  const result = await (await simulation).json();
  expect(result.algorithm).toBe("KMeans");
  expect(result.snapshots.at(-1).membership.flat().every((x: number) => x === 0 || x === 1)).toBe(true);
  await expect(page.getByRole("button", { name: "Tải kết quả CSV" })).toBeEnabled();
});

test("matrix accepts an Excel range pasted at a cell", async ({ page }) => {
  await load(page);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).evaluate((input) => {
    const clipboard = new DataTransfer(); clipboard.setData("text", "0.2\t0.3\n0.6\t0");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  });
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0.3");
  await expect(page.getByLabel("Điểm 2, cụm 1", { exact: true })).toHaveValue("0.6");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeEnabled();
});

test("quick point edits preserve other cluster floors and remove only the selected cell", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.35,0.25,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await page.getByLabel("Cụm sửa ràng buộc").selectOption("1");
  await expect(page.getByLabel("Sàn độ thuộc của điểm đang chọn")).toHaveValue("0.25");
  await page.getByLabel("Sàn độ thuộc của điểm đang chọn").fill("0.3");
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.35");
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0.3");
  await page.getByTitle("Bỏ ràng buộc tại cụm đang chọn", { exact: true }).click();
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.35");
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0");
});

test("downloaded template matches dataset dimensions and can be reimported", async ({ page }) => {
  await load(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu", exact: true }).click();
  const csv = await readFile((await (await downloading).path())!, "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(151);
  await importMatrix(page, csv);
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await expect(page.getByText("0 ô ràng buộc đang áp dụng", { exact: true })).toBeVisible();
});

test("tables fit desktop and mobile with horizontal scrolling", async ({ page }, testInfo) => {
  await load(page);
  await page.screenshot({ path: testInfo.outputPath("desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#supervision-matrix").scrollIntoViewIfNeeded();
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("mobile.png"), fullPage: true });
});
