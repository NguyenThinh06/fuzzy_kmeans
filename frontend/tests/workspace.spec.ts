import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const header = "point_id,cluster_1,cluster_2,cluster_3\n";
const matrixDialog = (page: Page) => page.getByRole("dialog", { name: "Ma trận bán giám sát Ū", exact: true });
const dataDialog = (page: Page) => page.getByRole("dialog", { name: "Dữ liệu & kết quả", exact: true });
async function load(page: Page, matrix = true) {
  await page.goto("/");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await expect(page.getByRole("button", { name: "Tải CSV", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Công thức & Chỉ số", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Vẽ 2D", exact: true })).toHaveCount(0);
  if (matrix) await openMatrix(page);
}
async function openMatrix(page: Page) { await page.getByRole("button", { name: /^Ma trận bán giám sát Ū/ }).click(); }
async function closeMatrix(page: Page) { await matrixDialog(page).getByRole("button", { name: "Đóng Ma trận bán giám sát Ū", exact: true }).click(); }
async function openData(page: Page) { await page.getByRole("button", { name: "Dữ liệu & kết quả", exact: true }).click(); }
async function closeData(page: Page) { await dataDialog(page).getByRole("button", { name: "Đóng Dữ liệu & kết quả", exact: true }).click(); }
async function importMatrix(page: Page, text: string) {
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import ma trận CSV", exact: true }).click();
  await (await choosing).setFiles({ name: "supervision.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await expect(page.getByText("supervision.csv", { exact: true })).toBeVisible();
}
async function run(page: Page) {
  const response = page.waitForResponse((r) => r.url().endsWith("/api/simulate") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Chạy mô phỏng từng bước" }).click();
  const result = await (await response).json();
  expect(result.snapshots).toBeTruthy();
  return result;
}
async function importData(page: Page, text: string) {
  await page.getByRole("button", { name: "Nhập dữ liệu CSV", exact: true }).click();
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Chọn file CSV", exact: true }).click();
  await (await choosing).setFiles({ name: "custom.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await expect(page.getByText("custom.csv", { exact: true })).toBeVisible();
}

test("matrix import, simulation, filtering, CSV download and graph selection", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.35,0.25,0\n3,0,0,0.6");
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.35");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await closeMatrix(page);
  const result = await run(page);
  expect(result.algorithm).toBe("sSFCM");
  for (const snapshot of result.snapshots) {
    expect(snapshot.membership[0][0]).toBeGreaterThanOrEqual(0.35 - 1e-5);
    expect(snapshot.membership[0][1]).toBeGreaterThanOrEqual(0.25 - 1e-5);
  }
  await openData(page);
  const table = page.getByRole("region", { name: "Bảng dữ liệu và kết quả phân cụm", exact: true });
  await page.getByLabel("Chỉ điểm có ràng buộc").check();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(table.locator("tbody tr").first()).toContainText("C1 ≥ 0.35; C2 ≥ 0.25");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải kết quả CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain("u_1,u_2,u_3");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(3);
  await page.getByRole("button", { name: "Soi điểm 3", exact: true }).click();
  await page.getByRole("button", { name: "Xem trên đồ thị", exact: true }).click();
  await expect(dataDialog(page)).not.toBeVisible();
  await openData(page);
  await expect(page.getByLabel("Chỉ điểm có ràng buộc")).toBeChecked();
  await page.getByLabel("Chỉ điểm có ràng buộc").uncheck();
  await dataDialog(page).getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByRole("button", { name: "Soi điểm 26", exact: true })).toBeVisible();
});

test("invalid matrix draft survives close and Escape, and can be discarded", async ({ page }) => {
  await load(page);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.8");
  await page.getByLabel("Điểm 1, cụm 2", { exact: true }).fill("0.4");
  await expect(page.getByRole("alert")).toContainText("tổng hàng");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Giữ bản nháp và đóng", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chạy mô phỏng từng bước" })).toBeDisabled();
  await openMatrix(page);
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0.4");
  await page.getByLabel("Điểm 1, cụm 2", { exact: true }).fill("0.2");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeEnabled();
  await page.getByRole("button", { name: "Hủy chỉnh sửa" }).click();
  await closeMatrix(page);
  await expect(page.getByRole("button", { name: "Chạy mô phỏng từng bước" })).toBeEnabled();
});

test("invalid import preserves applied matrix and export round trips", async ({ page }) => {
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

test("cluster changes require confirmation and dataset changes clear supervision", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.7,0,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await closeMatrix(page);
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByLabel("Số cụm (k)").fill("2");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Số cụm (k)").fill("2");
  await openMatrix(page);
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0");
  await expect(page.getByLabel("Điểm 1, cụm 3", { exact: true })).toHaveCount(0);
  await closeMatrix(page);
  await page.getByLabel("Bộ dữ liệu", { exact: true }).selectOption("wine");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
});

test("auto constraint UI is removed and K-Means stays independent of supervision", async ({ page }) => {
  await load(page, true);
  await expect(page.getByRole("button", { name: "Sinh ràng buộc tự động", exact: true })).toHaveCount(0);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.6");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await expect(page.getByText("1 ô ràng buộc đang áp dụng", { exact: true })).toBeVisible();
  await closeMatrix(page);
  await page.getByLabel("Thuật toán", { exact: true }).selectOption("KMeans");
  await expect(page.getByRole("button", { name: /^Ma trận bán giám sát Ū/ })).toHaveCount(0);
  const result = await run(page);
  expect(result.algorithm).toBe("KMeans");
  expect(result.snapshots.at(-1).membership.flat().every((x: number) => x === 0 || x === 1)).toBe(true);
});

test("Excel range paste and template CSV use the current dimensions", async ({ page }) => {
  await load(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu", exact: true }).click();
  const csv = await readFile((await (await downloading).path())!, "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(151);
  await importMatrix(page, csv);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).evaluate((input) => {
    const clipboard = new DataTransfer(); clipboard.setData("text", "0.2\t0.3\n0.6\t0");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  });
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0.3");
  await expect(page.getByLabel("Điểm 2, cụm 1", { exact: true })).toHaveValue("0.6");
});

test("quick point edits preserve other cluster floors", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.35,0.25,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await closeMatrix(page);
  await page.getByLabel("Cụm sửa ràng buộc").selectOption("1");
  await page.getByLabel("Sàn độ thuộc của điểm đang chọn").fill("0.3");
  await openMatrix(page);
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.35");
  await expect(page.getByLabel("Điểm 1, cụm 2", { exact: true })).toHaveValue("0.3");
});

test("CSV preview handles quoted labels, column roles and applies only on request", async ({ page }) => {
  await load(page, false);
  await importData(page, 'id,x,y,label\n1,1.25,2,"nhãn, A"\n2,3,4,"nhãn có khoảng trắng"\n3,5,6,B');
  await page.getByLabel("Dòng đầu là tiêu đề", { exact: true }).check();
  await expect(page.getByRole("region", { name: "Bảng xem trước CSV", exact: true })).toContainText("nhãn, A");
  await page.getByLabel("Cột nhãn", { exact: true }).selectOption("3");
  await page.getByLabel("Bỏ qua cột 1", { exact: true }).check();
  await expect(page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toBeVisible();
  await expect(dataDialog(page).getByRole("columnheader", { name: "x", exact: true })).toBeVisible();
  await expect(dataDialog(page)).toContainText("nhãn, A");
  await expect(dataDialog(page).getByRole("columnheader", { name: "id", exact: true })).toHaveCount(0);
  await closeData(page);
  await expect(page.getByRole("button", { name: "+ Điểm 2D", exact: true })).toHaveCount(0);
});

test("CSV errors block apply; closing and reopening preserves the file preview", async ({ page }) => {
  await load(page, false);
  await importData(page, "x;y\n1;2\n3;NaN");
  await page.getByLabel("Dòng đầu là tiêu đề", { exact: true }).check();
  await expect(page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true })).toBeDisabled();
  await expect(page.getByRole("dialog", { name: "Nhập dữ liệu CSV", exact: true })).toContainText("Dòng dữ liệu 2, cột 2");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Nhập dữ liệu CSV", exact: true }).click();
  await expect(page.getByRole("region", { name: "Bảng xem trước CSV", exact: true })).toContainText("NaN");
});

test("data edits persist as drafts, apply invalidates results, row deletion clears matrix", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.7,0,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await closeMatrix(page);
  await run(page);
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByLabel("Dữ liệu điểm 1, cột 1", { exact: true }).fill("9.25");
  await closeData(page);
  await page.getByRole("button", { name: "Giữ bản nháp và đóng", exact: true }).click();
  await openData(page);
  await expect(page.getByLabel("Dữ liệu điểm 1, cột 1", { exact: true })).toHaveValue("9.25");
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tải kết quả CSV", exact: true })).toBeDisabled();
  await expect(dataDialog(page)).toContainText("9.25");
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByRole("button", { name: "Xóa điểm 1", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await closeData(page);
  await openMatrix(page);
  await expect(page.getByText("0 ô ràng buộc đang áp dụng", { exact: true })).toBeVisible();
});

test("saved session restores data, settings, applied floors and an invalid draft", async ({ page }) => {
  await load(page);
  await importMatrix(page, header + "1,0.3,0.2,0");
  await page.getByRole("button", { name: "Áp dụng ma trận" }).click();
  await page.getByLabel("Điểm 2, cụm 1", { exact: true }).fill("bad");
  await closeMatrix(page);
  await page.getByRole("button", { name: "Giữ bản nháp và đóng", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Lưu phiên", exact: true }).click();
  const json = await readFile((await (await downloading).path())!, "utf8");
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await page.getByLabel("File phiên làm việc", { exact: true }).setInputFiles({ name: "session.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(dataDialog(page)).toBeVisible();
  await closeData(page);
  await openMatrix(page);
  await expect(page.getByLabel("Điểm 1, cụm 1", { exact: true })).toHaveValue("0.3");
  await expect(page.getByLabel("Điểm 2, cụm 1", { exact: true })).toHaveValue("bad");
  await expect(page.getByRole("button", { name: "Áp dụng ma trận" })).toBeDisabled();
});

test("desktop and mobile dialogs fit their viewport; application loads fonts locally", async ({ page }, testInfo) => {
  const external: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1") && !r.url().startsWith("data:")) external.push(r.url()); });
  await load(page, false);
  await page.screenshot({ path: testInfo.outputPath("desktop-main.png") });
  await openData(page);
  await page.screenshot({ path: testInfo.outputPath("desktop-data.png") });
  await closeData(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openMatrix(page);
  const box = await matrixDialog(page).boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(box!.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: testInfo.outputPath("mobile-matrix.png") });
  expect(external).toEqual([]);
});

test("preview, keyboard focus and unsaved CSV contents survive close on mobile", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, false);
  await importData(page, 'x,y,label\n1,2,"Hoa, một"\n3,4,"Hoa hai"');
  await page.getByLabel("Dòng đầu là tiêu đề", { exact: true }).check();
  await page.getByLabel("Cột nhãn", { exact: true }).selectOption("2");
  await expect(page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("mobile-csv-preview.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Nhập dữ liệu CSV", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Nhập dữ liệu CSV", exact: true }).click();
  await expect(page.getByLabel("Cột nhãn", { exact: true })).toHaveValue("2");
  await expect(page.getByRole("region", { name: "Bảng xem trước CSV", exact: true })).toContainText("Hoa, một");
});

test("a delayed simulation cannot restore results after settings change", async ({ page }) => {
  await load(page, false);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let fetched!: () => void;
  const ready = new Promise<void>((resolve) => { fetched = resolve; });
  await page.route("**/api/simulate", async (route) => {
    const response = await route.fetch(); fetched(); await held; await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Chạy mô phỏng từng bước" }).click();
  await ready;
  await page.getByLabel("Số cụm (k)").fill("4");
  release();
  await expect(page.getByRole("button", { name: "Chạy mô phỏng từng bước" })).toBeEnabled();
  await openData(page);
  await expect(page.getByRole("button", { name: "Tải kết quả CSV", exact: true })).toBeDisabled();
});

test("an invalid session never replaces the active dataset", async ({ page }) => {
  await load(page, false);
  await page.getByLabel("File phiên làm việc", { exact: true }).setInputFiles({ name: "wrong.json", mimeType: "application/json", buffer: Buffer.from('{"format":"wrong","version":1}') });
  await expect(page.getByRole("alert")).toContainText("không hợp lệ");
  await expect(page.getByLabel("Bộ dữ liệu", { exact: true })).toHaveValue("iris");
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
});

test("matrix pagination and cell drafts survive closing the popup", async ({ page }) => {
  await load(page);
  await matrixDialog(page).getByRole("button", { name: "Trang sau", exact: true }).click();
  await page.getByLabel("Điểm 21, cụm 1", { exact: true }).fill("0.4");
  await closeMatrix(page);
  await page.getByRole("button", { name: "Giữ bản nháp và đóng", exact: true }).click();
  await openMatrix(page);
  await expect(page.getByLabel("Điểm 21, cụm 1", { exact: true })).toHaveValue("0.4");
  await expect(matrixDialog(page)).toContainText("Trang 2 / 8");
});

test("session file also restores an unapplied data edit", async ({ page }) => {
  await load(page, false);
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByLabel("Dữ liệu điểm 1, cột 1", { exact: true }).fill("15.75");
  await closeData(page);
  await page.getByRole("button", { name: "Giữ bản nháp và đóng", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Lưu phiên", exact: true }).click();
  const content = await readFile((await (await downloading).path())!, "utf8");
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await page.getByLabel("File phiên làm việc", { exact: true }).setInputFiles({ name: "data-draft.json", mimeType: "application/json", buffer: Buffer.from(content) });
  await expect(dataDialog(page)).toBeVisible();
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu · Bản nháp", exact: true }).click();
  await expect(page.getByLabel("Dữ liệu điểm 1, cột 1", { exact: true })).toHaveValue("15.75");
});

test("imported CSV persists in the data selector and still simulates after reload", async ({ page }, testInfo) => {
  await load(page, false);
  await importData(page, "0,0\n1,1\n5,5\n6,6");
  await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toBeVisible();
  await closeData(page);
  const id = await page.getByLabel("Bộ dữ liệu", { exact: true }).inputValue();
  expect(id.startsWith("local:")).toBe(true);
  await expect(page.locator('optgroup[label="Dữ liệu đã nhập"] option')).toHaveText(["custom · 4 điểm"]);
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await expect(page.locator('optgroup[label="Dữ liệu đã nhập"] option')).toHaveCount(1);
  await page.getByLabel("Bộ dữ liệu", { exact: true }).selectOption(id);
  await page.getByLabel("Số cụm (k)").fill("2");
  const result = await run(page);
  expect(result.points_2d).toHaveLength(4);
  await openData(page);
  await expect(dataDialog(page)).toContainText("6");
  await closeData(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const row = page.getByLabel("Bộ dữ liệu", { exact: true }).locator("..");
  expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator("aside section").first().screenshot({ path: testInfo.outputPath("saved-data-mobile.png") });
});

test("cancel deletion keeps imported data; confirmed deletion removes it across reload", async ({ page }) => {
  await load(page, false);
  await importData(page, "0,0\n1,1\n5,5\n6,6");
  await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toBeVisible();
  await closeData(page);
  const id = await page.getByLabel("Bộ dữ liệu", { exact: true }).inputValue();
  await page.getByRole("button", { name: "Xóa bộ dữ liệu đã nhập", exact: true }).click();
  const deleteBox = await page.getByRole("dialog", { name: "Xóa dữ liệu đã nhập?", exact: true }).boundingBox();
  expect(deleteBox!.width).toBeLessThanOrEqual(500);
  expect(deleteBox!.height).toBeLessThanOrEqual(400);
  await page.getByRole("button", { name: "Giữ dữ liệu", exact: true }).click();
  await expect(page.getByLabel("Bộ dữ liệu", { exact: true })).toHaveValue(id);
  await openMatrix(page);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.6");
  await page.getByRole("button", { name: "Áp dụng ma trận", exact: true }).click();
  await closeMatrix(page);
  await page.getByRole("button", { name: "Xóa bộ dữ liệu đã nhập", exact: true }).click();
  await page.getByRole("button", { name: "Xóa dữ liệu", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Xóa dữ liệu đã nhập?", exact: true })).not.toBeVisible();
  await expect(page.getByLabel("Bộ dữ liệu", { exact: true })).toHaveValue("iris");
  await openMatrix(page);
  await expect(page.getByText("0 ô ràng buộc đang áp dụng", { exact: true })).toBeVisible();
  await closeMatrix(page);
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await expect(page.locator('optgroup[label="Dữ liệu đã nhập"]')).toHaveCount(0);
});

test("repeated filenames stay distinct and edits update the saved dataset", async ({ page }) => {
  await load(page, false);
  for (let i = 0; i < 2; i++) {
    await importData(page, "0,0\n1,1\n5,5\n6,6");
    await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
    await expect(dataDialog(page)).toBeVisible();
    await closeData(page);
  }
  const options = page.locator('optgroup[label="Dữ liệu đã nhập"] option');
  await expect(options).toHaveCount(2);
  expect((await options.allTextContents()).sort()).toEqual(["custom (2) · 4 điểm", "custom · 4 điểm"]);
  const id = await page.getByLabel("Bộ dữ liệu", { exact: true }).inputValue();
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByLabel("Dữ liệu điểm 1, cột 1", { exact: true }).fill("12.5");
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tải dữ liệu CSV", exact: true })).toBeVisible();
  await closeData(page);
  await expect(page.getByLabel("Bộ dữ liệu", { exact: true })).toHaveValue(id);
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await page.getByLabel("Bộ dữ liệu", { exact: true }).selectOption(id);
  await openData(page);
  await expect(dataDialog(page)).toContainText("12.5");
  await expect(page.locator('optgroup[label="Dữ liệu đã nhập"] option')).toHaveCount(2);
});

test("CSV remains usable with a clear notice when browser storage is unavailable", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "indexedDB", { value: undefined }); });
  await load(page, false);
  await importData(page, "0,0\n1,1\n5,5\n6,6");
  await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toBeVisible();
  await closeData(page);
  await expect(page.getByText("Đã nạp dữ liệu tạm thời nhưng chưa lưu được vào danh sách. Xuất CSV hoặc lưu phiên để giữ dữ liệu.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Bộ dữ liệu", { exact: true })).toHaveValue("custom_upload");
  const result = await run(page);
  expect(result.points_2d).toHaveLength(4);
});

test("ignored attributes are excluded from simulation, persist, and can be enabled again", async ({ page }, testInfo) => {
  await load(page, false);
  await importData(page, "-1,10,100\n1,11,101\n5,15,105\n6,16,106");
  await page.getByRole("button", { name: "Sử dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toBeVisible();
  await closeData(page);
  const id = await page.getByLabel("Bộ dữ liệu", { exact: true }).inputValue();
  await openMatrix(page);
  await page.getByLabel("Điểm 1, cụm 1", { exact: true }).fill("0.6");
  await page.getByRole("button", { name: "Áp dụng ma trận", exact: true }).click();
  await closeMatrix(page);
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByLabel("Dữ liệu điểm 1, cột 2", { exact: true }).fill("keep original");
  await page.getByLabel("Bỏ qua thuộc tính 2", { exact: true }).check();
  await expect(page.getByLabel("Dữ liệu điểm 1, cột 2", { exact: true })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath("attribute-controls.png") });
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page)).toContainText("Đang bỏ qua 1 thuộc tính");
  await expect(dataDialog(page).getByRole("columnheader", { name: "Cột 2", exact: true })).toHaveCount(0);
  const exporting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải dữ liệu CSV", exact: true }).click();
  const dataCsv = await readFile((await (await exporting).path())!, "utf8");
  expect(dataCsv).toContain("-1,keep original,100");
  await closeData(page);
  const result = await run(page);
  expect(result.snapshots.at(-1).centers_raw[0]).toHaveLength(2);
  expect(result.snapshots.every((step: any) => step.membership[0][0] >= 0.6 - 1e-5)).toBe(true);
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Lưu phiên", exact: true }).click();
  const session = await readFile((await (await saving).path())!, "utf8");
  await page.reload();
  await expect(page.getByLabel("Số cụm (k)")).toHaveValue("3");
  await page.getByLabel("Bộ dữ liệu", { exact: true }).selectOption(id);
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await expect(page.getByLabel("Bỏ qua thuộc tính 2", { exact: true })).toBeChecked();
  await expect(page.getByLabel("Dữ liệu điểm 1, cột 2", { exact: true })).toHaveValue("keep original");
  await page.getByLabel("Bỏ qua thuộc tính 2", { exact: true }).uncheck();
  await page.getByLabel("Dữ liệu điểm 1, cột 2", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page).getByRole("columnheader", { name: "Cột 2", exact: true })).toBeVisible();
  await closeData(page);
  await page.getByLabel("File phiên làm việc", { exact: true }).setInputFiles({ name: "ignored-columns.json", mimeType: "application/json", buffer: Buffer.from(session) });
  await expect(dataDialog(page)).toBeVisible();
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await expect(page.getByLabel("Bỏ qua thuộc tính 2", { exact: true })).toBeChecked();
  await expect(page.getByLabel("Dữ liệu điểm 1, cột 2", { exact: true })).toHaveValue("keep original");
});

test("column deletion stays a draft until applied and keeps the last active attribute", async ({ page }) => {
  await load(page, false);
  await openData(page);
  await page.getByRole("button", { name: "Chỉnh sửa dữ liệu", exact: true }).click();
  await page.getByRole("button", { name: "Xóa thuộc tính 2", exact: true }).click();
  await expect(page.getByLabel("Tên thuộc tính 4", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Tên thuộc tính 2", { exact: true })).toHaveValue("Thuộc tính 3");
  await page.getByRole("button", { name: "Hủy sửa dữ liệu", exact: true }).click();
  await expect(page.getByLabel("Tên thuộc tính 4", { exact: true })).toBeVisible();
  await page.getByLabel("Bỏ qua thuộc tính 4", { exact: true }).check();
  await page.getByRole("button", { name: "Xóa thuộc tính 2", exact: true }).click();
  await expect(page.getByLabel("Bỏ qua thuộc tính 3", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Xóa thuộc tính 2", exact: true }).click();
  await expect(page.getByLabel("Bỏ qua thuộc tính 1", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Xóa thuộc tính 1", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Xóa thuộc tính 2", exact: true }).click();
  await page.getByRole("button", { name: "Áp dụng dữ liệu", exact: true }).click();
  await expect(dataDialog(page).getByRole("columnheader", { name: "Thuộc tính 1", exact: true })).toBeVisible();
  await expect(dataDialog(page).getByRole("columnheader", { name: "Thuộc tính 2", exact: true })).toHaveCount(0);
  await closeData(page);
  const result = await run(page);
  expect(result.snapshots.at(-1).centers_raw[0]).toHaveLength(1);
});
