import type { DatasetData } from "./types";

export interface SavedDatasetSummary {
  id: string;
  name: string;
  n_samples: number;
  n_features: number;
  updated_at: number;
}

const DB_NAME = "fuzzy-kmeans-data";
export const isSavedDataset = (id: string) => id.startsWith("local:");

function storageError(error: DOMException | null): Error {
  return new Error(error?.name === "QuotaExceededError"
    ? "Bộ nhớ trình duyệt đã đầy. Xóa bớt dữ liệu đã nhập hoặc xuất file để lưu riêng."
    : "Không truy cập được dữ liệu đã lưu trên trình duyệt này. Kiểm tra quyền lưu trữ của trình duyệt.");
}

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(storageError(null)); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("datasets", { keyPath: "dataset_id" });
      db.createObjectStore("catalog", { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(storageError(request.error));
    request.onblocked = () => reject(new Error("Đóng các tab ứng dụng cũ rồi thử mở lại danh sách dữ liệu."));
  });
}

export async function listSavedDatasets(): Promise<SavedDatasetSummary[]> {
  const db = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("catalog").objectStore("catalog").getAll();
      request.onsuccess = () => resolve((request.result as SavedDatasetSummary[]).sort((a, b) => b.updated_at - a.updated_at));
      request.onerror = () => reject(storageError(request.error));
    });
  } finally { db.close(); }
}

export async function readSavedDataset(id: string): Promise<DatasetData> {
  const db = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("datasets").objectStore("datasets").get(id);
      request.onsuccess = () => request.result ? resolve(request.result as DatasetData) : reject(new Error("Bộ dữ liệu đã bị xóa hoặc không còn trong trình duyệt này."));
      request.onerror = () => reject(storageError(request.error));
    });
  } finally { db.close(); }
}

export async function saveDataset(dataset: DatasetData, existingId?: string): Promise<DatasetData> {
  if (existingId && !isSavedDataset(existingId)) throw new Error("Chỉ có thể cập nhật bộ dữ liệu đã nhập.");
  const db = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(["datasets", "catalog"], "readwrite");
      const catalog = tx.objectStore("catalog");
      const request = catalog.getAll();
      let result: DatasetData;
      let error: Error | null = null;
      request.onsuccess = () => {
        const entries = request.result as SavedDatasetSummary[];
        if (existingId && !entries.some((item) => item.id === existingId)) {
          error = new Error("Bộ dữ liệu đã bị xóa ở tab khác. Hãy nhập lại file để lưu mới."); tx.abort(); return;
        }
        const id = existingId ?? `local:${crypto.randomUUID()}`;
        const names = new Set(entries.filter((item) => item.id !== id).map((item) => item.name));
        const base = dataset.name.trim() || "Dữ liệu đã nhập";
        let name = base, number = 2;
        while (names.has(name)) name = `${base} (${number++})`;
        result = { ...dataset, dataset_id: id, name };
        tx.objectStore("datasets").put(result);
        catalog.put({ id, name, n_samples: dataset.n_samples, n_features: dataset.n_features, updated_at: Date.now() } satisfies SavedDatasetSummary);
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(error ?? storageError(tx.error));
      tx.onerror = () => reject(storageError(tx.error));
    });
  } finally { db.close(); }
}

export async function deleteSavedDataset(id: string): Promise<void> {
  if (!isSavedDataset(id)) throw new Error("Không thể xóa dữ liệu tích hợp.");
  const db = await openLibrary();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["datasets", "catalog"], "readwrite");
      tx.objectStore("datasets").delete(id);
      tx.objectStore("catalog").delete(id);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(storageError(tx.error));
      tx.onerror = () => reject(storageError(tx.error));
    });
  } finally { db.close(); }
}
