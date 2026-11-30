import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  MousePointer,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Save,
  FolderOpen,
} from "lucide-react";
import {
  fetchDataset,
  fetchHealth,
  fetchMeta,
  generateAutoConstraintsApi,
  runSimulationApi,
  validateDataset,
} from "./api";
import { AlgorithmParamsPanel } from "./components/AlgorithmParamsPanel";
import { CsvModal } from "./components/CsvModal";
import { LineChartSvg } from "./components/LineChartSvg";
import { ScatterCanvas } from "./components/ScatterCanvas";
import { MatrixEditor } from "./components/MatrixEditor";
import { ResultsTable, DEFAULT_RESULTS_VIEW } from "./components/ResultsTable";
import { WorkspaceDialog } from "./components/WorkspaceDialog";
import { DataEditor } from "./components/DataEditor";
import { downloadSession, parseSession, type DataDraft } from "./workspace";
import { entriesToMatrix, matrixToEntries } from "./matrix";
import { deleteSavedDataset, isSavedDataset, listSavedDatasets, readSavedDataset, saveDataset, type SavedDatasetSummary } from "./datasetLibrary";
import {
  AlgorithmId,
  AlgorithmMeta,
  AlgorithmParams,
  CanvasToolMode,
  ConstraintState,
  DatasetData,
  DatasetMeta,
  SimulationResponse,
  getClusterColor,
} from "./types";

const EMPTY_CONSTRAINTS: ConstraintState = {
  u_bar_entries: [],
};

const DEFAULT_PARAMS: AlgorithmParams = {
  m: 2.0,
  max_iter: 100,
  epsilon: 1e-5,
};

type InspectorSubTab = "point" | "constraints" | "centers";

export function App() {
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [datasetsMeta, setDatasetsMeta] = useState<DatasetMeta[]>([]);
  const [algorithmsMeta, setAlgorithmsMeta] = useState<AlgorithmMeta[]>([]);
  const [savedDatasets, setSavedDatasets] = useState<SavedDatasetSummary[]>([]);
  const [libraryError, setLibraryError] = useState("");
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedDatasetSummary | null>(null);

  const refreshLibrary = useCallback(async () => {
    try { setSavedDatasets(await listSavedDatasets()); setLibraryError(""); }
    catch (error) { setLibraryError((error as Error).message); }
  }, []);

  useEffect(() => {
    void refreshLibrary();
    const refresh = () => { void refreshLibrary(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refreshLibrary]);

  // Cấu hình dữ liệu & mô phỏng
  const [selectedDatasetId, setSelectedDatasetId] = useState("iris");
  const [dataset, setDataset] = useState<DatasetData | null>(null);
  const [algorithm, setAlgorithm] = useState<AlgorithmId>("sSFCM");
  const [nClusters, setNClusters] = useState(2);
  const [scaleMode, setScaleMode] = useState("none");
  const [initMethod, setInitMethod] = useState("kmeans++");
  const [seed, setSeed] = useState(42);
  const [params, setParams] = useState<AlgorithmParams>(DEFAULT_PARAMS);

  // Ràng buộc
  const [constraints, setConstraintsState] = useState<ConstraintState>(EMPTY_CONSTRAINTS);
  const [matrixDraft, setMatrixDraft] = useState<string[][] | null>(null);
  const matrixDirty = matrixDraft !== null;
  const [dataDraft, setDataDraft] = useState<DataDraft | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [dataEditing, setDataEditing] = useState(false);
  const [resultsView, setResultsView] = useState(DEFAULT_RESULTS_VIEW);
  const [matrixPage, setMatrixPage] = useState(0);
  const [dataPage, setDataPage] = useState(0);
  const [closePrompt, setClosePrompt] = useState<"matrix" | "data" | null>(null);
  const [notice, setNotice] = useState("");
  const [sessionLoading, setSessionLoading] = useState(false);
  const sessionInput = useRef<HTMLInputElement>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const configRevision = useRef(0);
  const datasetLoadVersion = useRef(0);
  const draftRevision = useRef(0);
  const handleMatrixDraftChange = useCallback((draft: string[][] | null) => {
    draftRevision.current += 1;
    setMatrixDraft(draft);
  }, []);
  const setConstraints = useCallback((next: ConstraintState) => {
    setConstraintsState(next);
    setMatrixDraft(null);
    draftRevision.current += 1;
  }, []);
  const [brushCluster, setBrushCluster] = useState(0);
  const [brushUBar, setBrushUBar] = useState(0.6);

  // Tự động sinh ràng buộc
  const [autoMode, setAutoMode] = useState<"stratified" | "borderline">("borderline");
  const [autoRate, setAutoRate] = useState(20);
  const [autoConf, setAutoConf] = useState(0.7);
  const [autoMislabel, setAutoMislabel] = useState(0);

  // Trạng thái chạy & Playback
  const [simulation, setSimulation] = useState<SimulationResponse | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeedMs, setPlaySpeedMs] = useState(320);
  const [simLoading, setSimLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Tương tác trên Canvas
  const [toolMode, setToolMode] = useState<CanvasToolMode>("inspect");
  const [selectedPoint, setSelectedPoint] = useState<number | null>(0);
  const [customCenters2d, setCustomCenters2d] = useState<number[][]>([]);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [showContour, setShowContour] = useState(true);
  const [showPointIds, setShowPointIds] = useState(true);

  // Drawer & Modals & Inspector subtab
  const [csvOpen, setCsvOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorSubTab>("point");

  // Khởi tạo metadata & dataset ban đầu
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await fetchHealth();
        if (mounted) setApiOk(true);
        const meta = await fetchMeta();
        if (!mounted) return;
        setDatasetsMeta(meta.datasets);
        setAlgorithmsMeta(meta.algorithms);
        await loadDatasetById("iris");
      } catch {
        if (mounted) {
          setApiOk(false);
          setErrorMsg("Không kết nối được tới Backend API tại cổng 8000.");
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Timer phát mô phỏng từng bước
  useEffect(() => {
    if (!isPlaying || !simulation || simulation.snapshots.length === 0) return;
    const lastIdx = simulation.snapshots.length - 1;
    const timer = window.setInterval(() => {
      setCurrentStep((prev) => {
        if (prev >= lastIdx) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, playSpeedMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, simulation, playSpeedMs]);

  // A changed configuration needs a fresh run before showing results.
  useEffect(() => {
    configRevision.current += 1;
    setSimulation(null);
    setIsPlaying(false);
    setCurrentStep(0);
  }, [algorithm, constraints, params, nClusters, scaleMode, initMethod, seed, customCenters2d, dataset]);

  const loadDatasetById = async (id: string) => {
    if ((matrixDirty || dataDraft) && !window.confirm("Đổi dữ liệu sẽ xóa các bản nháp và ma trận đang có. Tiếp tục?")) return;
    const version = ++datasetLoadVersion.current;
    configRevision.current += 1;
    setErrorMsg(null);
    setIsPlaying(false);
    try {
      const ds = isSavedDataset(id) ? await readSavedDataset(id) : await fetchDataset(id, seed);
      if (version !== datasetLoadVersion.current) return;
      setDataset(ds);
      setSelectedDatasetId(id);
      setNClusters(ds.suggested_k);
      setInitMethod("kmeans++");
      setToolMode("inspect");
      setBrushCluster(0);
      setCustomCenters2d([]);

      setSimulation(null);
      setCurrentStep(0);

      setScaleMode(ds.is_2d_native ? "none" : "minmax");
      setShowPointIds(ds.n_samples <= 50);
      setConstraints(EMPTY_CONSTRAINTS);
      setDataDraft(null);
      setSelectedPoint(0);
      setResultsView(DEFAULT_RESULTS_VIEW);
      setMatrixPage(0); setDataPage(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không tải được dữ liệu.");
    }
  };

  const handleScaleChange = (mode: string) => {
    setScaleMode(mode);
  };

  const handleRunSimulation = async (autoPlay = true) => {
    if (matrixDirty || dataDraft) {
      setErrorMsg("Hãy áp dụng hoặc hủy bản nháp dữ liệu / ma trận trước khi chạy mô phỏng.");
      return;
    }
    if (!dataset || dataset.points_raw.length < nClusters) {
      setErrorMsg(`Cần ít nhất ${nClusters} điểm dữ liệu để chạy phân cụm.`);
      return;
    }
    if (initMethod === "custom" && customCenters2d.length !== nClusters) {
      setErrorMsg(
        `Bạn đã chọn khởi tạo tâm bằng tay: hãy đặt đủ ${nClusters} tâm trên đồ thị (hiện có ${customCenters2d.length}).`
      );
      return;
    }

    setSimLoading(true);
    setErrorMsg(null);
    setIsPlaying(false);
    const revision = configRevision.current;
    try {
      const res = await runSimulationApi({
        dataset,
        algorithm,
        n_clusters: nClusters,
        scale_mode: scaleMode,
        init_method: initMethod,
        custom_centers_2d: initMethod === "custom" ? customCenters2d : null,
        seed,
        params,
        constraints,
      });
      if (revision !== configRevision.current) return;
      setSimulation(res);
      if (autoPlay && res.snapshots.length > 1) {
        setCurrentStep(0);
        setIsPlaying(true);
      } else {
        setCurrentStep(Math.max(0, res.snapshots.length - 1));
      }
    } catch (err) {
      if (revision === configRevision.current) setErrorMsg(err instanceof Error ? err.message : "Lỗi khi chạy mô phỏng.");
    } finally {
      setSimLoading(false);
    }
  };

  const handleAutoGenerateConstraints = async () => {
    if (!dataset) return;
    if (matrixDirty && !window.confirm("Sinh tự động sẽ thay bản nháp ma trận chưa áp dụng. Bạn muốn tiếp tục?")) return;
    setErrorMsg(null);
    setAutoLoading(true);
    const revision = configRevision.current;
    const draftVersion = draftRevision.current;
    try {
      const res = await generateAutoConstraintsApi({
        dataset,
        scale_mode: scaleMode,
        n_clusters: nClusters,
        mode: autoMode,
        supervised_rate: autoRate,
        u_bar_confidence: autoConf,
        mislabel_rate: autoMislabel,
        seed,
      });
      if (revision !== configRevision.current || draftVersion !== draftRevision.current) return;
      setConstraints({
        u_bar_entries: res.u_bar_entries,
      });
      setInspectorTab("constraints");
    } catch (err) {
      if (revision === configRevision.current) setErrorMsg(err instanceof Error ? err.message : "Không thể sinh ràng buộc mẫu.");
    } finally {
      setAutoLoading(false);
    }
  };

  const upsertUBar = (pointIdx: number, clusterIdx: number, val: number) => {
    if (!dataset) return;
    if (matrixDirty && !window.confirm("Gán trên đồ thị sẽ thay bản nháp ma trận chưa áp dụng. Bạn muốn tiếp tục?")) return;
    const next = [
      ...constraints.u_bar_entries.filter((entry) => entry.point_index !== pointIdx || entry.cluster_index !== clusterIdx),
      ...(val !== 0 ? [{ point_index: pointIdx, cluster_index: clusterIdx, value: val }] : []),
    ];
    try {
      matrixToEntries(entriesToMatrix(next, dataset.points_raw.length, nClusters), dataset.points_raw.length, nClusters);
      setConstraints({ u_bar_entries: next });
      setErrorMsg(null);
    } catch (error) { setErrorMsg((error as Error).message); }
  };

  const handlePointClick = (idx: number) => {
    setSelectedPoint(idx);
    setInspectorTab("point");
    if (algorithm === "sSFCM" && toolMode === "u_bar") {
      upsertUBar(idx, brushCluster, brushUBar);
    }
  };

  const handleCanvasBlankClick = (wx: number, wy: number) => {
    if (toolMode === "custom_center" && dataset?.is_2d_native && dataset.n_features === 2) {
      setInitMethod("custom");
      setCustomCenters2d((prev) => {
        const pt = [Number(wx.toFixed(3)), Number(wy.toFixed(3))];
        if (prev.length >= nClusters) {
          return [...prev.slice(1), pt];
        }
        return [...prev, pt];
      });
    }
  };

  const activeSnap = useMemo(() => {
    if (!simulation || simulation.snapshots.length === 0) return null;
    const idx = Math.max(0, Math.min(currentStep, simulation.snapshots.length - 1));
    return simulation.snapshots[idx];
  }, [simulation, currentStep]);

  const activeAlgMeta = algorithmsMeta.find((a) => a.id === algorithm);

  const groupedDatasets = useMemo(() => {
    const groups: Record<string, DatasetMeta[]> = {};
    for (const d of datasetsMeta) {
      groups[d.category] = groups[d.category] || [];
      groups[d.category].push(d);
    }
    return groups;
  }, [datasetsMeta]);

  const selectedPointUBar = constraints.u_bar_entries.find(
    (e) => e.point_index === selectedPoint && e.cluster_index === brushCluster
  );

  const openMatrix = () => { setIsPlaying(false); setMatrixOpen(true); };
  const closeMatrix = () => { if (matrixDirty) setClosePrompt("matrix"); else setMatrixOpen(false); };
  const closeData = () => { if (dataDraft) setClosePrompt("data"); else setDataOpen(false); };

  const applyImportedDataset = (loaded: DatasetData) => {
    datasetLoadVersion.current += 1;
    configRevision.current += 1;
    setDataset(loaded); setSelectedDatasetId(loaded.dataset_id);
    setNClusters(Math.min(15, Math.max(2, loaded.suggested_k)));
    setInitMethod("kmeans++"); setCustomCenters2d([]); setToolMode("inspect");
    setBrushCluster(0); setSelectedPoint(0); setShowPointIds(loaded.n_samples <= 50);
    setScaleMode(loaded.is_2d_native ? "none" : "minmax");
    setConstraints(EMPTY_CONSTRAINTS); setDataDraft(null); setSimulation(null); setCurrentStep(0); setIsPlaying(false);
    setCsvOpen(false); setDataEditing(false); setDataOpen(true);
    setResultsView(DEFAULT_RESULTS_VIEW);
    setMatrixPage(0); setDataPage(0);
    setNotice("Đã nạp dữ liệu. Kiểm tra bảng và cấu hình rồi chạy mô phỏng.");
  };

  const saveWorkspace = () => {
    if (!dataset || dataset.points_raw.length < 2) return;
    try {
      downloadSession({ format: "fuzzy-kmeans-session", version: 1, dataset, algorithm, nClusters, scaleMode, initMethod, seed, params, customCenters2d, constraints, matrixDraft, dataDraft, autoSettings: { mode: autoMode, rate: autoRate, confidence: autoConf, mislabel: autoMislabel } });
      setNotice("Đã tải file phiên, gồm dữ liệu, cấu hình, ma trận và các bản nháp. Giữ file này để mở lại sau.");
    } catch (error) { setErrorMsg((error as Error).message); }
  };

  const importAndSaveDataset = async (loaded: DatasetData) => {
    setLibraryBusy(true);
    try {
      const saved = await saveDataset(loaded);
      await refreshLibrary();
      applyImportedDataset(saved);
      setNotice(`Đã lưu “${saved.name}” vào Dữ liệu đã nhập trên trình duyệt này. Bạn có thể chọn lại hoặc xóa trong danh sách dữ liệu.`);
    } catch (error) {
      applyImportedDataset(loaded);
      setLibraryError((error as Error).message);
      setNotice("Đã nạp dữ liệu tạm thời nhưng chưa lưu được vào danh sách. Xuất CSV hoặc lưu phiên để giữ dữ liệu.");
    } finally { setLibraryBusy(false); }
  };

  const removeImportedDataset = async () => {
    if (!deleteTarget) return;
    setLibraryBusy(true);
    try {
      // Prepare the replacement before deleting the active data, so API failure cannot strand the UI.
      const fallback = selectedDatasetId === deleteTarget.id ? await fetchDataset("iris", seed) : null;
      await deleteSavedDataset(deleteTarget.id);
      await refreshLibrary();
      if (fallback) { applyImportedDataset(fallback); setDataOpen(false); }
      setDeleteTarget(null);
      setNotice(`Đã xóa “${deleteTarget.name}” khỏi dữ liệu đã nhập trên trình duyệt này.`);
    } catch (error) { setLibraryError((error as Error).message); }
    finally { setLibraryBusy(false); }
  };

  const loadWorkspace = async (file: File) => {
    if (file.size > 20 * 1024 * 1024) { setErrorMsg("File phiên tối đa 20 MB."); return; }
    if ((matrixDirty || dataDraft) && !window.confirm("Mở phiên sẽ thay dữ liệu và các bản nháp đang có. Bạn muốn tiếp tục?")) return;
    setSessionLoading(true); setErrorMsg("");
    configRevision.current += 1;
    const revision = configRevision.current;
    try {
      const saved = parseSession(await file.text());
      const restored = await validateDataset({ points: saved.dataset.points_raw, true_labels: saved.dataset.true_labels, feature_names: saved.dataset.feature_names, name: saved.dataset.name });
      if (revision !== configRevision.current) return;
      applyImportedDataset({ ...restored, source_table: saved.dataset.source_table });
      setAlgorithm(saved.algorithm); setNClusters(saved.nClusters); setScaleMode(saved.scaleMode); setInitMethod(saved.initMethod); setSeed(saved.seed); setParams(saved.params);
      setCustomCenters2d(saved.customCenters2d); setConstraints(saved.constraints); setMatrixDraft(saved.matrixDraft); setDataDraft(saved.dataDraft);
      if (saved.autoSettings) { setAutoMode(saved.autoSettings.mode); setAutoRate(saved.autoSettings.rate); setAutoConf(saved.autoSettings.confidence); setAutoMislabel(saved.autoSettings.mislabel); }
      setNotice("Đã mở phiên và khôi phục các bản nháp. Kết quả cần chạy lại để khớp dữ liệu và cấu hình.");
    } catch (error) { if (revision === configRevision.current) setErrorMsg((error as Error).message); }
    finally { setSessionLoading(false); }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f7fa] text-slate-900 lg:h-dvh lg:overflow-hidden">
      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-3.5 py-2">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white font-bold text-sm">
              FK
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-slate-900">
                Phòng Thí Nghiệm Mô Phỏng Fuzzy K-Means Có Ràng Buộc
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Mô phỏng sSFCM và K-Means từng vòng lặp</span>
                <span className="text-slate-300">|</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    apiOk === true
                      ? "text-emerald-700"
                      : apiOk === false
                      ? "text-red-600"
                      : "text-slate-400"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      apiOk === true
                        ? "bg-emerald-600"
                        : apiOk === false
                        ? "bg-red-500"
                        : "bg-slate-400"
                    }`}
                  />
                  {apiOk === true
                    ? "API sẵn sàng"
                    : apiOk === false
                    ? "Chưa kết nối API"
                    : "Đang kiểm tra..."}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="data-button" disabled={!dataset || dataset.points_raw.length < 2 || sessionLoading} onClick={saveWorkspace}><Save size={15} />Lưu phiên</button>
            <button type="button" className="data-button" disabled={sessionLoading} onClick={() => sessionInput.current?.click()}><FolderOpen size={15} />{sessionLoading ? "Đang mở phiên…" : "Mở phiên"}</button>
            <input ref={sessionInput} type="file" accept=".json" aria-label="File phiên làm việc" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void loadWorkspace(file); }} />
          </div>
        </div>
      </header>

      {notice && <div role="status" className="flex items-start justify-between gap-3 bg-blue-50 px-4 py-2 text-sm text-blue-900"><span>{notice}</span><button type="button" className="underline" onClick={() => setNotice("")}>Ẩn thông báo</button></div>}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <button type="button" className="data-button" disabled={!dataset} onClick={() => { setDataOpen(true); setIsPlaying(false); }}>Dữ liệu &amp; kết quả</button>
        {algorithm === "sSFCM" && <button type="button" className="data-button" disabled={!dataset} onClick={openMatrix}>Ma trận bán giám sát Ū{matrixDirty ? " · Bản nháp" : ""}</button>}
        <button type="button" className="data-button" onClick={() => setCsvOpen(true)}>Nhập dữ liệu CSV</button>
        {(matrixDirty || dataDraft) && <span className="text-xs text-amber-800">Có bản nháp chưa áp dụng. Mở popup để tiếp tục sửa hoặc lưu phiên.</span>}
      </div>

      {/* Main Content */}
        <main className="grid w-full flex-1 grid-cols-1 gap-2.5 px-2.5 py-2.5 lg:min-h-0 lg:grid-cols-[312px_minmax(0,1fr)_330px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[328px_minmax(0,1fr)_348px]">
          {/* CỘT TRÁI: Cấu hình Dữ liệu, Thuật toán & Ràng buộc */}
          <aside className="space-y-2.5 lg:min-h-0 lg:overflow-y-auto lg:pr-0.5">
            {/* Khối 1: Dữ liệu & Khởi tạo */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-1">
                <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800 whitespace-nowrap">
                  Dữ liệu &amp; Khởi tạo
                </h2>
              </div>

              <div className="flex min-w-0 items-center gap-2">
              <select
                aria-label="Bộ dữ liệu"
                disabled={libraryBusy}
                value={selectedDatasetId}
                onChange={(e) => loadDatasetById(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[13px] font-medium text-slate-900"
              >
                {(selectedDatasetId === "custom" || selectedDatasetId === "custom_upload") && (
                  <option value={selectedDatasetId}>
                    {dataset?.name ?? "Dữ liệu tùy chỉnh"}
                  </option>
                )}
                {Object.entries(groupedDatasets).map(([cat, list]) => (
                  <optgroup key={cat} label={cat}>
                    {list.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {!!savedDatasets.length && <optgroup label="Dữ liệu đã nhập">
                  {savedDatasets.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.n_samples} điểm</option>)}
                </optgroup>}
                {isSavedDataset(selectedDatasetId) && !savedDatasets.some((item) => item.id === selectedDatasetId) && <option value={selectedDatasetId}>{dataset?.name} · Phiên hiện tại</option>}
              </select>
              {isSavedDataset(selectedDatasetId) && <button type="button" className="data-button shrink-0" aria-label="Xóa bộ dữ liệu đã nhập" disabled={libraryBusy || !savedDatasets.some((item) => item.id === selectedDatasetId)} onClick={() => setDeleteTarget(savedDatasets.find((item) => item.id === selectedDatasetId) ?? null)}><Trash2 size={15} /><span>Xóa</span></button>}
              </div>
              {savedDatasets.length > 0 && <p className="text-xs text-slate-600">Dữ liệu đã nhập được lưu trên trình duyệt này, có thể chọn lại sau khi tải lại trang.</p>}
              {libraryError && <div className="space-y-1 text-xs text-amber-800"><p>{libraryError}</p><button type="button" className="underline" onClick={() => { void refreshLibrary(); }}>Tải lại dữ liệu đã lưu</button></div>}

              {dataset && (
                <p className="text-xs leading-snug text-slate-600">
                  {dataset.description} ({dataset.n_samples} điểm · {dataset.n_features} chiều)
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Số cụm (k)</label>
                  <input
                    type="number"
                    min={2}
                    max={15}
                    aria-label="Số cụm (k)"
                    value={nClusters}
                    onChange={(e) => {
                      const nextK = Math.max(2, Math.min(15, Number(e.target.value)));
                      if (!Number.isInteger(nextK) || nextK === nClusters) return;
                      if ((constraints.u_bar_entries.length || matrixDirty) && !window.confirm("Đổi số cụm sẽ xóa ma trận bán giám sát và bản nháp hiện tại. Bạn muốn tiếp tục?")) return;
                      setNClusters(nextK);
                      setConstraints(EMPTY_CONSTRAINTS);
                      setMatrixDraft(null);
                      setResultsView(DEFAULT_RESULTS_VIEW);
                      setCustomCenters2d([]);
                      setSimulation(null);
                      setIsPlaying(false);
                      if (brushCluster >= nextK) setBrushCluster(0);
                    }}
                    className="w-full rounded border border-slate-300 px-2 py-1 font-mono-num"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Chuẩn hóa</label>
                  <select
                    value={scaleMode}
                    onChange={(e) => handleScaleChange(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1"
                  >
                    <option value="none">Không chuẩn hóa</option>
                    <option value="minmax">Min-Max [0, 1]</option>
                    <option value="standard">Z-Score</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Khởi tạo tâm</label>
                  <select
                    value={initMethod}
                    onChange={(e) => {
                      setInitMethod(e.target.value);
                      if (e.target.value === "custom") setToolMode("custom_center");
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                  >
                    <option value="kmeans++">K-Means++</option>
                    <option value="random">Ngẫu nhiên</option>
                    {dataset?.is_2d_native && (
                      <option value="custom">Đặt tay trên đồ thị</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Seed ngẫu nhiên</label>
                  <input
                    type="number"
                    value={seed}
                    min={0}
                    max={4294967295}
                    onChange={(e) => setSeed(Math.max(0, Math.min(4294967295, Math.floor(Number(e.target.value)))))}
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Max lặp</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={params.max_iter}
                    onChange={(e) =>
                      setParams({ ...params, max_iter: Number(e.target.value) })
                    }
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Epsilon (ε)</label>
                  <input
                    type="number"
                    step={0.00001}
                    value={params.epsilon}
                    onChange={(e) =>
                      setParams({ ...params, epsilon: Number(e.target.value) })
                    }
                    className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num"
                  />
                </div>
              </div>
            </section>

            {/* Khối 2: Thuật toán & Tham số */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800">
                Thuật toán phân cụm
              </h2>

              <label htmlFor="algorithm" className="block text-xs font-medium text-slate-700">
                Chọn thuật toán
              </label>
              <select
                id="algorithm"
                aria-label="Thuật toán"
                value={algorithm}
                disabled={simLoading}
                onChange={(event) => {
                  setAlgorithm(event.target.value as AlgorithmId);
                  setSimulation(null);
                  setIsPlaying(false);
                  setCurrentStep(0);
                  setToolMode("inspect");
                  setMatrixDraft(null);
                  setResultsView(DEFAULT_RESULTS_VIEW);
                  setInspectorTab("point");
                  if (event.target.value === "KMeans") setConstraints(EMPTY_CONSTRAINTS);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[13px] font-semibold text-slate-900 disabled:opacity-50"
              >
                {algorithmsMeta.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>

              {activeAlgMeta && (
                <p className="text-xs leading-snug text-slate-600">
                  {activeAlgMeta.description}
                </p>
              )}

              {algorithm === "sSFCM" && !constraints.u_bar_entries.some((entry) => entry.value > 0) && (
                <p className="text-xs font-medium text-blue-800" role="status">
                  Không có ràng buộc: chạy FCM chuẩn.
                </p>
              )}

              <AlgorithmParamsPanel
                algorithm={algorithm}
                params={params}
                onChange={setParams}
              />

              <button
                type="button"
                disabled={simLoading || autoLoading || sessionLoading || libraryBusy || !dataset || matrixDirty || !!dataDraft}
                onClick={() => handleRunSimulation(true)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-[13px] font-semibold text-white shadow-xs hover:bg-blue-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {simLoading ? "Đang tính toán..." : "Chạy mô phỏng từng bước"}
              </button>
              {(matrixDirty || dataDraft) && <p role="status" className="text-xs text-amber-800">Có bản nháp dữ liệu hoặc ma trận. Áp dụng hoặc hủy chỉnh sửa trước khi chạy.</p>}
            </section>

            {/* Thiết lập sàn độ thuộc cho sSFCM */}
            {algorithm === "sSFCM" && (
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800">
                  Sinh ràng buộc tự động
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setConstraints(EMPTY_CONSTRAINTS);

                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Xóa hết
                </button>
              </div>

              {dataset?.true_label_indices ? (
                <div className="space-y-2.5 text-[13px]">
                  <p className="text-xs text-slate-600">Dùng nhãn thật để tạo ràng buộc thử nghiệm. Mở Ma trận bán giám sát Ū để xem và chỉnh sửa các giá trị.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Chiến lược chọn điểm
                      </label>
                      <select
                        value={autoMode}
                        onChange={(e) =>
                          setAutoMode(e.target.value as "stratified" | "borderline")
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="borderline">Điểm biên mơ hồ</option>
                        <option value="stratified">Phân tầng đều</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Tỷ lệ giám sát (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={autoRate}
                        onChange={(e) => setAutoRate(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Độ tin cậy ū
                      <input type="number" step={0.1} min={0} max={1} value={autoConf}
                        onChange={(event) => setAutoConf(Number(event.target.value))}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs" />
                    </label>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Thử nghiệm gán sai nhãn (%)</span>
                      <span className="font-mono-num font-semibold">{autoMislabel}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={5}
                      value={autoMislabel}
                      onChange={(e) => setAutoMislabel(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={autoLoading || simLoading}
                    onClick={handleAutoGenerateConstraints}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-[13px] font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    {autoLoading ? "Đang sinh ràng buộc…" : "Sinh ràng buộc tự động"}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Dữ liệu chưa có nhãn thật: dùng thanh công cụ phía trên đồ thị để gắn{" "}
                  <span className="font-semibold">sàn độ thuộc ū</span> bằng tay.
                </p>
              )}
              <button type="button" className="data-button w-full" disabled={!dataset} onClick={openMatrix}>Nhập / import ma trận bán giám sát Ū</button>
            </section>
            )}
          </aside>

          {/* CỘT GIỮA: Canvas Tương tác & Thanh Playback */}
          <section className="flex min-w-0 flex-col gap-2.5 lg:min-h-0">
            {/* Thanh công cụ thao tác trực tiếp trên Canvas */}
            <div className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: "inspect", label: "Soi điểm", icon: MousePointer },
                    ...(algorithm === "sSFCM" ? [{ id: "u_bar", label: "Gán sàn ū", icon: Crosshair }] : []),
                    ...(dataset?.is_2d_native && dataset.n_features === 2
                      ? [
                          { id: "custom_center", label: "+ Tâm V₀", icon: Crosshair },
                        ]
                      : []),
                  ].map((tool) => {
                    const Icon = tool.icon;
                    const active = toolMode === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setToolMode(tool.id as CanvasToolMode);

                          if (tool.id === "custom_center") setInitMethod("custom");
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[13px] font-medium transition ${
                          active
                            ? "border-blue-700 bg-blue-50 text-blue-800"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {tool.label}
                      </button>
                    );
                  })}
                </div>

                {/* Toggles lớp phủ */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showContour}
                      onChange={(e) => setShowContour(e.target.checked)}
                    />
                    Vùng phân cụm
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showTrajectories}
                      onChange={(e) => setShowTrajectories(e.target.checked)}
                    />
                    Quỹ đạo V
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPointIds}
                      onChange={(e) => setShowPointIds(e.target.checked)}
                    />
                    Mã điểm
                  </label>
                </div>
              </div>

              {/* Thanh cấu hình cọ gán ū khi đang ở chế độ u_bar */}
              {toolMode === "u_bar" && (
                <div className="flex flex-wrap items-center gap-3 rounded border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs">
                  <span className="font-medium text-amber-900">
                    Click lên một điểm để gán vào:
                  </span>
                  <select
                    value={brushCluster}
                    onChange={(e) => setBrushCluster(Number(e.target.value))}
                    className="rounded border border-amber-300 bg-white px-2 py-0.5 text-xs"
                  >
                    {Array.from({ length: nClusters }, (_, c) => (
                      <option key={c} value={c}>
                        Cụm {c + 1}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-amber-900">
                    Độ tin cậy ū ={" "}
                    <span className="font-mono-num font-bold">{brushUBar.toFixed(2)}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={brushUBar}
                      onChange={(e) => setBrushUBar(Number(e.target.value))}
                      className="w-28"
                    />
                  </label>
                </div>
              )}

              {toolMode === "custom_center" && (
                <div className="flex items-center justify-between rounded border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
                  <span>
                    Click trên đồ thị để đặt đủ {nClusters} tâm khởi tạo ({customCenters2d.length}/
                    {nClusters}).
                  </span>
                  {customCenters2d.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCustomCenters2d([])}
                      className="font-medium underline"
                    >
                      Xóa tâm V₀
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Lỗi hoặc Cảnh báo thuật toán */}
            {errorMsg && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            {simulation?.warnings && simulation.warnings.length > 0 && (
              <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {simulation.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Canvas đồ thị chính */}
            <div className="flex min-h-[420px] flex-1 flex-col rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs lg:min-h-[260px]">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <ScatterCanvas
                  points2d={simulation ? simulation.points_2d : dataset?.points_2d ?? []}
                  trueLabelIndices={dataset?.true_label_indices ?? null}
                  simulation={simulation}
                  currentStep={currentStep}
                  constraints={constraints}
                  toolMode={toolMode}
                  selectedPoint={selectedPoint}
                  customCenters2d={customCenters2d}
                  showTrajectories={showTrajectories}
                  showContour={showContour}
                  fuzziness={params.m}
                  isHard={algorithm === "KMeans"}
                  showPointIds={showPointIds}
                  onPointClick={handlePointClick}
                  onCanvasBlankClick={handleCanvasBlankClick}
                />
              </div>

              {/* Chú giải trực quan */}
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rotate-45 border border-slate-800 bg-blue-600" />
                  Tâm cụm V(t)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-amber-600" />
                  Ràng buộc ū
                </span>
              </div>
            </div>

            {/* Thanh Playback từng vòng lặp */}
            <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!simulation}
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentStep(0);
                    }}
                    className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    title="Vòng đầu tiên"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!simulation || currentStep <= 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentStep((s) => Math.max(0, s - 1));
                    }}
                    className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    title="Lùi 1 vòng"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!simulation}
                    onClick={() => {
                      if (!simulation) return;
                      if (currentStep >= simulation.snapshots.length - 1) {
                        setCurrentStep(0);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" /> Tạm dừng
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" /> Phát
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!simulation || currentStep >= simulation.snapshots.length - 1}
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentStep((s) =>
                        simulation ? Math.min(simulation.snapshots.length - 1, s + 1) : 0
                      );
                    }}
                    className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    title="Tiến 1 vòng"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!simulation}
                    onClick={() => {
                      setIsPlaying(false);
                      if (simulation) {
                        setCurrentStep(simulation.snapshots.length - 1);
                      }
                    }}
                    className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    title="Tới khi hội tụ"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="range"
                  min={0}
                  max={simulation ? Math.max(0, simulation.snapshots.length - 1) : 0}
                  value={currentStep}
                  disabled={!simulation}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setCurrentStep(Number(e.target.value));
                  }}
                  className="flex-1 min-w-28"
                />

                <select
                  value={playSpeedMs}
                  onChange={(e) => setPlaySpeedMs(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                >
                  <option value={650}>Chậm (0.65s)</option>
                  <option value={320}>Vừa (0.32s)</option>
                  <option value={120}>Nhanh (0.12s)</option>
                </select>
              </div>

              {activeSnap ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[13px] font-mono-num text-slate-700">
                  <span>
                    Vòng lặp:{" "}
                    <strong className="text-slate-900">
                      {activeSnap.iteration} / {simulation?.iterations_run}
                    </strong>{" "}
                    {simulation?.converged ? "(Đã hội tụ)" : "(Đạt max lặp)"}
                  </span>
                  <span>
                    J = <strong className="text-slate-900">{activeSnap.objective.toFixed(4)}</strong>
                  </span>
                  <span>
                    ΔV = <strong className="text-slate-900">{activeSnap.delta_v.toFixed(6)}</strong>
                  </span>
                  {activeSnap.constraint_stats.total > 0 && (
                    <span className="text-emerald-700">
                      Thỏa mãn RB:{" "}
                      <strong>
                        {activeSnap.constraint_stats.satisfied}/
                        {activeSnap.constraint_stats.total} (
                        {(activeSnap.constraint_stats.satisfaction_rate * 100).toFixed(0)}%)
                      </strong>
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Nhấn <strong>Chạy mô phỏng từng bước</strong> ở cột trái để bắt đầu quan sát quá
                  trình tối ưu.
                </div>
              )}
            </div>
          </section>

          {/* CỘT PHẢI: Hội tụ, Chỉ số Hiệu năng & Point Inspector */}
          <aside className="space-y-2.5 lg:min-h-0 lg:overflow-y-auto lg:pl-0.5">
            {/* Đồ thị hội tụ J(U, V) */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs">
              <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-slate-800">
                Đường cong hội tụ J(U, V)
              </h2>
              {simulation ? (
                <LineChartSvg
                  xValues={simulation.snapshots.map((s) => s.iteration)}
                  activeIndex={currentStep}
                  height={145}
                  series={[
                    {
                      id: "J",
                      label: "Hàm mục tiêu J",
                      color: "#1d4ed8",
                      values: simulation.snapshots.map((s) => s.objective),
                    },
                  ]}
                />
              ) : (
                <div className="flex h-32 items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-400">
                  Chưa có lịch sử chạy
                </div>
              )}
            </section>

            {/* Bảng chỉ số hiệu năng */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800">
                  Chỉ số đánh giá hiệu năng
                </h2>
              </div>

              {activeSnap ? (
                <>
                  <div className="grid grid-cols-2 gap-2 text-[13px]">
                    {[
                      { key: "SSWC", label: "SSWC ↑", val: activeSnap.internal_metrics.SSWC },
                      { key: "ASSWC", label: "ASSWC ↑", val: activeSnap.internal_metrics.ASSWC },
                      { key: "PBM", label: "PBM ↑", val: activeSnap.internal_metrics.PBM },
                      { key: "VRC", label: "VRC ↑", val: activeSnap.internal_metrics.VRC },
                      { key: "DBI", label: "DBI ↓", val: activeSnap.internal_metrics.DBI },
                      ...(activeSnap.internal_metrics.SWC !== undefined
                        ? [{ key: "SWC", label: "SWC ↑", val: activeSnap.internal_metrics.SWC }]
                        : []),
                      ...(activeSnap.internal_metrics.ASWC !== undefined
                        ? [{ key: "ASWC", label: "ASWC ↑", val: activeSnap.internal_metrics.ASWC }]
                        : []),
                    ].map((m) => (
                      <div
                        key={m.key}
                        className="flex items-center justify-between rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                      >
                        <span className="text-xs font-medium text-slate-600">
                          {m.label}
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-slate-900">
                          {m.val !== undefined
                            ? m.key === "VRC" || m.key === "PBM"
                              ? m.val.toFixed(2)
                              : m.val.toFixed(4)
                            : "—"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {Object.keys(activeSnap.external_metrics).length > 0 && (
                    <div className="border-t border-slate-100 pt-2">
                      <div className="mb-1.5 text-xs font-semibold text-slate-600">
                        Đánh giá ngoại bộ (so với nhãn thật):
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[13px]">
                        {[
                          { key: "ARI", label: "ARI ↑", val: activeSnap.external_metrics.ARI },
                          {
                            key: "Jaccard",
                            label: "Jaccard ↑",
                            val: activeSnap.external_metrics.Jaccard,
                          },
                          { key: "RI", label: "RI ↑", val: activeSnap.external_metrics.RI },
                          {
                            key: "Accuracy",
                            label: "Accuracy ↑",
                            val: activeSnap.external_metrics.Accuracy,
                          },
                        ].map((m) => (
                          <div
                            key={m.key}
                            className="flex items-center justify-between rounded border border-blue-100 bg-blue-50/40 px-2.5 py-1.5"
                          >
                            <span className="text-xs font-medium text-blue-900">
                              {m.label}
                            </span>
                            <span className="font-mono-num text-sm font-bold text-blue-800">
                              {m.val !== undefined
                                ? m.key === "Accuracy"
                                  ? `${(m.val * 100).toFixed(1)}%`
                                  : m.val.toFixed(4)
                                : "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[13px] text-slate-400 py-2">
                  Chạy mô phỏng để xem các chỉ số chất lượng phân cụm.
                </div>
              )}
            </section>

            {/* Inspector / Danh sách ràng buộc / Tâm cụm */}
            <section className="rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden">
              <div className={`grid ${algorithm === "sSFCM" ? "grid-cols-3" : "grid-cols-2"} border-b border-slate-200 bg-slate-50 text-xs font-semibold`}>
                {[
                  { id: "point", label: "Soi điểm" },
                  {
                    id: "constraints",
                    label: `Ràng buộc (${constraints.u_bar_entries.length})`,
                  },
                  { id: "centers", label: "Tâm & CM" },
                ].filter((st) => algorithm === "sSFCM" || st.id !== "constraints").map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setInspectorTab(st.id as InspectorSubTab)}
                    className={`py-2 text-center transition ${
                      inspectorTab === st.id
                        ? "border-b-2 border-blue-700 bg-white text-blue-800"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="max-h-80 overflow-y-auto p-3 text-[13px]">
                {inspectorTab === "point" && (
                  <>
                    {selectedPoint !== null && dataset?.points_raw[selectedPoint] ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            Điểm #{selectedPoint + 1}
                          </span>
                          {dataset.true_labels?.[selectedPoint] && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              Nhãn thật: {dataset.true_labels[selectedPoint]}
                            </span>
                          )}
                        </div>

                        <div className="rounded bg-slate-50 p-2 font-mono-num text-xs text-slate-700">
                          Tọa độ:{" "}
                          {dataset.points_raw[selectedPoint]
                            .slice(0, 4)
                            .map((v) => v.toFixed(2))
                            .join(", ")}
                          {dataset.points_raw[selectedPoint].length > 4 ? ", ..." : ""}
                        </div>


                        {activeSnap && activeSnap.membership[selectedPoint] && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-600">
                              Độ thuộc tại vòng {activeSnap.iteration}:
                            </div>
                            {activeSnap.membership[selectedPoint].map((uVal, cIdx) => (
                              <div key={cIdx} className="space-y-0.5">
                                <div className="flex justify-between font-mono-num text-xs">
                                  <span>Cụm {cIdx + 1}</span>
                                  <span className="font-semibold">{uVal.toFixed(4)}</span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full transition-all"
                                    style={{
                                      width: `${Math.max(2, uVal * 100)}%`,
                                      backgroundColor: getClusterColor(cIdx),
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Sửa nhanh sàn độ thuộc */}
                        {algorithm === "sSFCM" && (
                        <div className="border-t border-slate-100 pt-2 space-y-1.5">
                          <div className="text-xs font-semibold text-amber-800">
                            Ràng buộc độ thuộc điểm #{selectedPoint + 1}:
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              aria-label="Cụm sửa ràng buộc"
                              value={brushCluster}
                              onChange={(e) => {
                                const cIdx = Number(e.target.value);
                                setBrushCluster(cIdx);
                              }}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {Array.from({ length: nClusters }, (_, c) => (
                                <option key={c} value={c}>
                                  Cụm {c + 1}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.1}
                              aria-label="Sàn độ thuộc của điểm đang chọn"
                              value={selectedPointUBar?.value ?? 0}
                              onChange={(e) =>
                                upsertUBar(
                                  selectedPoint,
                                  brushCluster,
                                  Math.max(0, Math.min(1, Number(e.target.value)))
                                )
                              }
                              className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs"
                            />
                            {selectedPointUBar && (
                              <button
                                type="button"
                                onClick={() => upsertUBar(selectedPoint, brushCluster, 0)}
                                className="text-red-600 hover:text-red-700"
                                title="Bỏ ràng buộc tại cụm đang chọn"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        )}
                      </div>
                    ) : (
                      <div className="py-6 text-center text-slate-400">
                        Click một điểm trên đồ thị để xem chi tiết độ thuộc u_ki.
                      </div>
                    )}
                  </>
                )}

                {inspectorTab === "constraints" && (
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 font-semibold text-amber-800">
                        Độ thuộc giám sát ū ({constraints.u_bar_entries.length})
                      </div>
                      {constraints.u_bar_entries.length === 0 ? (
                        <div className="text-[11px] text-slate-400">Chưa có.</div>
                      ) : (
                        <div className="space-y-1">
                          {constraints.u_bar_entries.map((e) => (
                            <div
                              key={`${e.point_index}-${e.cluster_index}`}
                              className="flex items-center justify-between rounded bg-amber-50/70 px-2 py-1 font-mono-num text-[11px]"
                            >
                              <span>
                                Điểm #{e.point_index + 1} → Cụm {e.cluster_index + 1} (ū=
                                {e.value})
                              </span>
                              <button
                                type="button"
                                onClick={() => upsertUBar(e.point_index, e.cluster_index, 0)}
                                aria-label={`Xóa ràng buộc điểm ${e.point_index + 1}, cụm ${e.cluster_index + 1}`}
                                className="text-red-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </div>
                )}

                {inspectorTab === "centers" && (
                  <div className="space-y-3">
                    {activeSnap ? (
                      <>
                        <div>
                          <div className="mb-1 font-semibold text-slate-700">
                            Tọa độ tâm cụm V (không gian gốc):
                          </div>
                          <div className="space-y-1 font-mono-num text-[11px]">
                            {activeSnap.centers_raw.map((row, cIdx) => (
                              <div
                                key={cIdx}
                                className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1"
                              >
                                <span
                                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                                  style={{ backgroundColor: getClusterColor(cIdx) }}
                                />
                                <span className="font-semibold">V{cIdx + 1}:</span>
                                <span className="truncate">
                                  [{row.slice(0, 4).map((v) => v.toFixed(2)).join(", ")}
                                  {row.length > 4 ? ", ..." : ""}]
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {simulation?.confusion_matrix && (
                          <div>
                            <div className="mb-1 font-semibold text-slate-700">
                              Ma trận nhầm lẫn (cuối kỳ):
                            </div>
                            <div className="overflow-x-auto rounded border border-slate-200">
                              <table className="w-full text-[10.5px] font-mono-num">
                                <thead className="bg-slate-50">
                                  <tr>
                                    <th className="px-1.5 py-1 text-left">Thật \ Cụm</th>
                                    {simulation.confusion_matrix.pred_clusters.map((c) => (
                                      <th key={c} className="px-1.5 py-1 text-right">
                                        C{c + 1}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {simulation.confusion_matrix.true_labels.map((tl, rIdx) => (
                                    <tr key={tl}>
                                      <td className="px-1.5 py-1 font-sans font-medium text-slate-700">
                                        {tl}
                                      </td>
                                      {simulation.confusion_matrix!.matrix[rIdx].map(
                                        (val, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className={`px-1.5 py-1 text-right ${
                                              val > 0 ? "font-bold text-slate-900" : "text-slate-300"
                                            }`}
                                          >
                                            {val}
                                          </td>
                                        )
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-6 text-center text-slate-400">
                        Chưa có dữ liệu tâm cụm.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </aside>
        </main>

      <WorkspaceDialog open={dataOpen && !!dataset} title="Dữ liệu & kết quả" onClose={closeData}>
        {dataOpen && dataset && <>
          <div className="flex flex-wrap gap-2 border-b border-slate-200 p-3">
            <button type="button" className="data-button" aria-pressed={!dataEditing} onClick={() => setDataEditing(false)}>Xem dữ liệu và kết quả</button>
            <button type="button" className="data-button" aria-pressed={dataEditing} onClick={() => setDataEditing(true)}>Chỉnh sửa dữ liệu{dataDraft ? " · Bản nháp" : ""}</button>
          </div>
          {!dataEditing ? <ResultsTable dataset={dataset} simulation={simulation} currentStep={currentStep} view={resultsView} onViewChange={setResultsView}
            constraints={constraints} selectedPoint={selectedPoint} onSelectPoint={(point) => { setSelectedPoint(point); setInspectorTab("point"); }}
            onViewPoint={() => { setDataOpen(false); setInspectorTab("point"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
            : <DataEditor dataset={dataset} draft={dataDraft} onChange={setDataDraft} page={dataPage} onPageChange={setDataPage} onApply={async (loaded, structureChanged) => {
              if (structureChanged && (constraints.u_bar_entries.length || matrixDirty) && !window.confirm("Thêm/xóa điểm sẽ xóa ma trận và bản nháp ràng buộc vì ID điểm thay đổi. Tiếp tục?")) return;
              let next = loaded;
              const revision = configRevision.current;
              if (isSavedDataset(dataset.dataset_id)) {
                next = await saveDataset(loaded, dataset.dataset_id);
                await refreshLibrary();
                if (revision !== configRevision.current) return;
              }
              configRevision.current += 1;
              if (structureChanged) setConstraints(EMPTY_CONSTRAINTS);
              setDataset(next); setSelectedDatasetId(next.dataset_id); setDataDraft(null); setSimulation(null); setIsPlaying(false); setCurrentStep(0);
              if (nClusters > next.n_samples) setNClusters(Math.max(2, next.n_samples));
              setCustomCenters2d([]); setInitMethod("kmeans++"); setSelectedPoint(0); setDataEditing(false); setResultsView(DEFAULT_RESULTS_VIEW);
              setNotice("Đã áp dụng dữ liệu chỉnh sửa. Chạy lại mô phỏng để xem kết quả mới.");
            }} />}
        </>}
      </WorkspaceDialog>

      <WorkspaceDialog open={deleteTarget !== null} title="Xóa dữ liệu đã nhập?" onClose={() => { if (!libraryBusy) setDeleteTarget(null); }}>
        <div className="space-y-4 p-5 text-sm">
          <p>Xóa “{deleteTarget?.name}” khỏi danh sách đã lưu trên trình duyệt này. File CSV gốc trên máy vẫn giữ nguyên.</p>
          {deleteTarget?.id === selectedDatasetId && <p>Bộ này đang được sử dụng. Sau khi xóa, ứng dụng chuyển về Iris và xóa ràng buộc, bản nháp cùng kết quả hiện tại.</p>}
          {libraryError && <p role="alert" className="text-red-800">{libraryError}</p>}
          <div className="flex flex-wrap justify-end gap-2"><button type="button" className="data-button" disabled={libraryBusy} onClick={() => setDeleteTarget(null)}>Giữ dữ liệu</button><button type="button" className="rounded-md bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-50" disabled={libraryBusy} onClick={() => { void removeImportedDataset(); }}>{libraryBusy ? "Đang xóa…" : "Xóa dữ liệu"}</button></div>
        </div>
      </WorkspaceDialog>
      <WorkspaceDialog open={matrixOpen && algorithm === "sSFCM" && !!dataset} title="Ma trận bán giám sát Ū" onClose={closeMatrix}>
        {matrixOpen && dataset && algorithm === "sSFCM" && <MatrixEditor dataset={dataset} nClusters={nClusters}
          constraints={constraints} draft={matrixDraft} onDraftChange={handleMatrixDraftChange} page={matrixPage} onPageChange={setMatrixPage} onApply={(next) => { setConstraints(next); setErrorMsg(null); setNotice("Đã áp dụng ma trận. Chạy lại mô phỏng để cập nhật kết quả."); }} />}
      </WorkspaceDialog>
      <WorkspaceDialog open={closePrompt !== null} title="Giữ bản nháp trước khi đóng?" onClose={() => setClosePrompt(null)}>
        <div className="space-y-4 p-5 text-sm">
          <p>Bản nháp chưa áp dụng. Bạn có thể giữ để sửa tiếp hoặc lưu cùng phiên làm việc.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="data-button" onClick={() => setClosePrompt(null)}>Tiếp tục sửa</button>
            <button type="button" className="data-button" onClick={() => { if (closePrompt === "matrix") { handleMatrixDraftChange(null); setMatrixOpen(false); } else { setDataDraft(null); setDataOpen(false); } setClosePrompt(null); }}>Bỏ thay đổi và đóng</button>
            <button type="button" className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800" onClick={() => { if (closePrompt === "matrix") setMatrixOpen(false); else setDataOpen(false); setClosePrompt(null); }}>Giữ bản nháp và đóng</button>
          </div>
        </div>
      </WorkspaceDialog>

      <CsvModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        onLoaded={importAndSaveDataset}
      />
    </div>
  );
}

export default App;
