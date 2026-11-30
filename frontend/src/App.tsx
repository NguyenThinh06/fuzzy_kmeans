import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  FileSpreadsheet,
  GitBranch,
  Link2,
  MousePointer,
  Pause,
  Play,
  PlusCircle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Unlink2,
} from "lucide-react";
import {
  fetchDataset,
  fetchHealth,
  fetchMeta,
  generateAutoConstraintsApi,
  runSimulationApi,
} from "./api";
import { AlgorithmParamsPanel } from "./components/AlgorithmParamsPanel";
import { BenchmarkTab } from "./components/BenchmarkTab";
import { CompareTab } from "./components/CompareTab";
import { CsvModal } from "./components/CsvModal";
import { LineChartSvg } from "./components/LineChartSvg";
import { ScatterCanvas } from "./components/ScatterCanvas";
import { TheoryDrawer } from "./components/TheoryDrawer";
import {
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
  monitored_entries: [],
  must_link: [],
  cannot_link: [],
};

const DEFAULT_PARAMS: AlgorithmParams = {
  m: 2.0,
  mL: 1.5,
  mU: 4.0,
  alpha: 0.7,
  lam: 0.05,
  M: 2.0,
  M1: 4.0,
  auto_M1: false,
  ml_weight: 2.0,
  cl_weight: 2.0,
  include_u_bar_in_pc: false,
  max_iter: 100,
  epsilon: 1e-5,
};

type MainTab = "simulate" | "compare" | "benchmark";
type InspectorSubTab = "point" | "constraints" | "centers";

export function App() {
  const [activeTab, setActiveTab] = useState<MainTab>("simulate");
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [datasetsMeta, setDatasetsMeta] = useState<DatasetMeta[]>([]);
  const [algorithmsMeta, setAlgorithmsMeta] = useState<AlgorithmMeta[]>([]);

  // Cấu hình dữ liệu & mô phỏng
  const [selectedDatasetId, setSelectedDatasetId] = useState("yasunori_2009");
  const [dataset, setDataset] = useState<DatasetData | null>(null);
  const [algorithm, setAlgorithm] = useState("sSFCM");
  const [nClusters, setNClusters] = useState(2);
  const [scaleMode, setScaleMode] = useState("none");
  const [initMethod, setInitMethod] = useState("kmeans++");
  const [seed, setSeed] = useState(42);
  const [params, setParams] = useState<AlgorithmParams>(DEFAULT_PARAMS);

  // Ràng buộc
  const [constraints, setConstraints] = useState<ConstraintState>(EMPTY_CONSTRAINTS);
  const [brushCluster, setBrushCluster] = useState(0);
  const [brushUBar, setBrushUBar] = useState(0.6);

  // Tự động sinh ràng buộc
  const [autoMode, setAutoMode] = useState<"stratified" | "borderline">("borderline");
  const [autoRate, setAutoRate] = useState(20);
  const [autoConf, setAutoConf] = useState(0.7);
  const [autoMlCount, setAutoMlCount] = useState(6);
  const [autoClCount, setAutoClCount] = useState(6);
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
  const [selectedPoint, setSelectedPoint] = useState<number | null>(8);
  const [pendingPairStart, setPendingPairStart] = useState<number | null>(null);
  const [customCenters2d, setCustomCenters2d] = useState<number[][]>([]);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [showContour, setShowContour] = useState(true);
  const [showPairwise, setShowPairwise] = useState(true);
  const [showPointIds, setShowPointIds] = useState(true);

  // Drawer & Modals & Inspector subtab
  const [theoryOpen, setTheoryOpen] = useState(false);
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
        await loadDatasetById("yasunori_2009", true);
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

  const loadDatasetById = async (id: string, applyYasunoriDemo = false) => {
    setErrorMsg(null);
    setIsPlaying(false);
    try {
      const ds = await fetchDataset(id, seed);
      setDataset(ds);
      setSelectedDatasetId(id);
      setNClusters(ds.suggested_k);
      setBrushCluster(0);
      setCustomCenters2d([]);
      setPendingPairStart(null);
      setSimulation(null);
      setCurrentStep(0);

      if (id === "yasunori_2009") {
        setScaleMode("none");
        setShowPointIds(true);
        setParams((p) => ({ ...p, lam: 0.05 }));
        if (applyYasunoriDemo && ds.preset_constraints?.yasunori_case3) {
          const entries = ds.preset_constraints.yasunori_case3;
          const initConstraints: ConstraintState = {
            u_bar_entries: entries,
            monitored_entries: entries.map((e) => ({
              point_index: e.point_index,
              cluster_index: e.cluster_index,
            })),
            must_link: [],
            cannot_link: [],
          };
          setConstraints(initConstraints);
          setSelectedPoint(8);
          const simRes = await runSimulationApi({
            dataset: ds,
            algorithm: "sSFCM",
            n_clusters: ds.suggested_k,
            scale_mode: "none",
            init_method: "kmeans++",
            custom_centers_2d: null,
            seed: 42,
            params: { ...DEFAULT_PARAMS, lam: 0.05 },
            constraints: initConstraints,
          });
          setSimulation(simRes);
          setCurrentStep(Math.max(0, simRes.snapshots.length - 1));
        } else {
          setConstraints(EMPTY_CONSTRAINTS);
        }
      } else {
        const nextScale = ds.is_2d_native ? "none" : "minmax";
        setScaleMode(nextScale);
        setShowPointIds(ds.n_samples <= 50);
        setParams((p) => ({
          ...p,
          lam: nextScale === "minmax" ? 8.0 : 0.2,
        }));
        setConstraints(EMPTY_CONSTRAINTS);
        setSelectedPoint(0);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không tải được dữ liệu.");
    }
  };

  const handleScaleChange = (mode: string) => {
    setScaleMode(mode);
    if (algorithm === "eSFCM") {
      setParams((p) => ({ ...p, lam: mode === "minmax" ? 8.0 : 0.1 }));
    }
  };

  const handleCreateBlank2d = () => {
    const blank: DatasetData = {
      dataset_id: "custom",
      name: "Bảng vẽ 2D tự tạo",
      description: "Chấm thêm các điểm trực tiếp trên đồ thị để thử nghiệm.",
      n_samples: 0,
      n_features: 2,
      suggested_k: 2,
      is_2d_native: true,
      feature_names: ["x₁", "x₂"],
      points_raw: [],
      points_2d: [],
      true_labels: null,
      true_label_indices: null,
    };
    setDataset(blank);
    setSelectedDatasetId("custom");
    setConstraints(EMPTY_CONSTRAINTS);
    setSimulation(null);
    setCustomCenters2d([]);
    setSelectedPoint(null);
    setToolMode("add_point");
    setScaleMode("none");
  };

  const handleRunSimulation = async (autoPlay = true) => {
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
      setSimulation(res);
      if (autoPlay && res.snapshots.length > 1) {
        setCurrentStep(0);
        setIsPlaying(true);
      } else {
        setCurrentStep(Math.max(0, res.snapshots.length - 1));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi chạy mô phỏng.");
    } finally {
      setSimLoading(false);
    }
  };

  const handleAutoGenerateConstraints = async () => {
    if (!dataset) return;
    setErrorMsg(null);
    try {
      const res = await generateAutoConstraintsApi({
        dataset,
        scale_mode: scaleMode,
        mode: autoMode,
        supervised_rate: autoRate,
        u_bar_confidence: autoConf,
        n_ml_pairs: autoMlCount,
        n_cl_pairs: autoClCount,
        mislabel_rate: autoMislabel,
        seed,
      });
      setConstraints({
        u_bar_entries: res.u_bar_entries,
        monitored_entries: res.monitored_entries,
        must_link: res.must_link,
        cannot_link: res.cannot_link,
      });
      setInspectorTab("constraints");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể sinh ràng buộc mẫu.");
    }
  };

  const applyYasunoriPreset = (val: number) => {
    if (!dataset || dataset.dataset_id !== "yasunori_2009") return;
    if (val === 0) {
      setConstraints(EMPTY_CONSTRAINTS);
      return;
    }
    const entries = [
      { point_index: 8, cluster_index: 0, value: val },
      { point_index: 9, cluster_index: 0, value: val },
    ];
    setConstraints((prev) => ({
      ...prev,
      u_bar_entries: entries,
      monitored_entries: [
        { point_index: 8, cluster_index: 0 },
        { point_index: 9, cluster_index: 0 },
      ],
    }));
    setSelectedPoint(8);
  };

  const upsertUBarAndMonitored = (pointIdx: number, clusterIdx: number, val: number) => {
    setConstraints((prev) => {
      const filteredU = prev.u_bar_entries.filter((e) => e.point_index !== pointIdx);
      const filteredMon = prev.monitored_entries.filter((e) => e.point_index !== pointIdx);
      if (val <= 0) {
        return { ...prev, u_bar_entries: filteredU, monitored_entries: filteredMon };
      }
      return {
        ...prev,
        u_bar_entries: [
          ...filteredU,
          { point_index: pointIdx, cluster_index: clusterIdx, value: val },
        ],
        monitored_entries: [
          ...filteredMon,
          { point_index: pointIdx, cluster_index: clusterIdx },
        ],
      };
    });
  };

  const handlePointClick = (idx: number) => {
    setSelectedPoint(idx);
    if (toolMode === "inspect") {
      setInspectorTab("point");
      return;
    }
    if (toolMode === "u_bar") {
      upsertUBarAndMonitored(idx, brushCluster, brushUBar);
      setInspectorTab("point");
      return;
    }
    if (toolMode === "must_link" || toolMode === "cannot_link") {
      if (pendingPairStart === null) {
        setPendingPairStart(idx);
        return;
      }
      if (pendingPairStart === idx) {
        setPendingPairStart(null);
        return;
      }
      const a = Math.min(pendingPairStart, idx);
      const b = Math.max(pendingPairStart, idx);
      setConstraints((prev) => {
        const cleanML = prev.must_link.filter(([x, y]) => !(x === a && y === b));
        const cleanCL = prev.cannot_link.filter(([x, y]) => !(x === a && y === b));
        if (toolMode === "must_link") {
          cleanML.push([a, b]);
        } else {
          cleanCL.push([a, b]);
        }
        return { ...prev, must_link: cleanML, cannot_link: cleanCL };
      });
      setPendingPairStart(null);
      setInspectorTab("constraints");
    }
  };

  const handleCanvasBlankClick = (wx: number, wy: number) => {
    if (toolMode === "add_point" && dataset?.is_2d_native) {
      const rounded: [number, number] = [
        Number(wx.toFixed(3)),
        Number(wy.toFixed(3)),
      ];
      setDataset((prev) => {
        if (!prev) return prev;
        const nextRaw = [...prev.points_raw, rounded];
        const next2d = [...prev.points_2d, rounded];
        const nextIdx = nextRaw.length - 1;
        setSelectedPoint(nextIdx);
        return {
          ...prev,
          dataset_id: "custom",
          n_samples: nextRaw.length,
          points_raw: nextRaw,
          points_2d: next2d,
        };
      });
      setSimulation(null);
      return;
    }

    if (toolMode === "custom_center" && dataset?.is_2d_native) {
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

  const groupedAlgorithms = useMemo(() => {
    const groups: Record<string, AlgorithmMeta[]> = {};
    for (const a of algorithmsMeta) {
      groups[a.group] = groups[a.group] || [];
      groups[a.group].push(a);
    }
    return groups;
  }, [algorithmsMeta]);

  const selectedPointUBar = constraints.u_bar_entries.find(
    (e) => e.point_index === selectedPoint
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f7fa] text-slate-900">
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
                <span>Mô phỏng phân cụm mờ bán giám sát &amp; ràng buộc cặp điểm</span>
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

          <nav className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: "simulate", label: "Mô phỏng & Tương tác", icon: Play },
              { id: "compare", label: "So sánh đối đầu", icon: GitBranch },
              { id: "benchmark", label: "Kiểm định & Độ nhạy", icon: Sliders },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as MainTab)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[13px] font-medium transition ${
                    active
                      ? "bg-white text-blue-800 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setTheoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <BookOpen className="h-4 w-4 text-blue-700" />
            Công thức &amp; Chỉ số
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeTab === "compare" ? (
        <main className="w-full flex-1 px-3.5 py-3">
          <CompareTab
            dataset={dataset}
            algorithmsMeta={algorithmsMeta}
            nClusters={nClusters}
            scaleMode={scaleMode}
            initMethod={initMethod}
            seed={seed}
            params={params}
            constraints={constraints}
          />
        </main>
      ) : activeTab === "benchmark" ? (
        <main className="w-full flex-1 px-3.5 py-3">
          <BenchmarkTab
            dataset={dataset}
            algorithmsMeta={algorithmsMeta}
            algorithm={algorithm}
            nClusters={nClusters}
            scaleMode={scaleMode}
            initMethod={initMethod}
            seed={seed}
            params={params}
            constraints={constraints}
          />
        </main>
      ) : (
        <main className="grid w-full flex-1 grid-cols-1 gap-2.5 px-2.5 py-2.5 lg:grid-cols-[312px_minmax(0,1fr)_330px] xl:grid-cols-[328px_minmax(0,1fr)_348px]">
          {/* CỘT TRÁI: Cấu hình Dữ liệu, Thuật toán & Ràng buộc */}
          <aside className="space-y-2.5 lg:max-h-[calc(100vh-76px)] lg:overflow-y-auto lg:pr-0.5">
            {/* Khối 1: Dữ liệu & Khởi tạo */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-1">
                <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800 whitespace-nowrap">
                  Dữ liệu &amp; Khởi tạo
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCsvOpen(true)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Tải CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateBlank2d}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    title="Tạo mặt phẳng trống để tự vẽ điểm 2D"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Vẽ 2D
                  </button>
                </div>
              </div>

              <select
                value={selectedDatasetId}
                onChange={(e) => loadDatasetById(e.target.value, true)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[13px] font-medium text-slate-900"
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
              </select>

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
                    value={nClusters}
                    onChange={(e) => {
                      const nextK = Math.max(2, Math.min(15, Number(e.target.value)));
                      setNClusters(nextK);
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
                    <option value="monitored_mean">Từ điểm giám sát</option>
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
                    onChange={(e) => setSeed(Number(e.target.value))}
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

              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-[13px] font-semibold text-slate-900"
              >
                {Object.entries(groupedAlgorithms).map(([grp, algs]) => (
                  <optgroup key={grp} label={grp}>
                    {algs.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {activeAlgMeta && (
                <p className="text-xs leading-snug text-slate-600">
                  {activeAlgMeta.description}
                </p>
              )}

              <AlgorithmParamsPanel
                algorithm={algorithm}
                params={params}
                scaleMode={scaleMode}
                onChange={setParams}
              />

              <button
                type="button"
                disabled={simLoading || !dataset}
                onClick={() => handleRunSimulation(true)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-[13px] font-semibold text-white shadow-xs hover:bg-blue-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {simLoading ? "Đang tính toán..." : "Chạy mô phỏng từng bước"}
              </button>
            </section>

            {/* Khối 3: Công cụ Ràng buộc nhanh */}
            <section className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-800">
                  Thiết lập Ràng buộc
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setConstraints(EMPTY_CONSTRAINTS);
                    setPendingPairStart(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Xóa hết
                </button>
              </div>

              {dataset?.dataset_id === "yasunori_2009" && (
                <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/70 p-2.5">
                  <div className="text-xs font-semibold text-amber-900">
                    Mẫu nhanh cho điểm ranh giới (#9, #10):
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { label: "Mức 0.0", val: 0 },
                      { label: "Mức 0.3", val: 0.3 },
                      { label: "Mức 0.6", val: 0.6 },
                    ].map((c) => (
                      <button
                        key={c.val}
                        type="button"
                        onClick={() => applyYasunoriPreset(c.val)}
                        className="rounded border border-amber-300 bg-white px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {dataset?.true_label_indices ? (
                <div className="space-y-2.5 text-[13px]">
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
                        min={5}
                        max={80}
                        value={autoRate}
                        onChange={(e) => setAutoRate(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="mb-1 block text-xs text-slate-600">Độ tin cậy ū</label>
                      <input
                        type="number"
                        step={0.1}
                        min={0.1}
                        max={1.0}
                        value={autoConf}
                        onChange={(e) => setAutoConf(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-emerald-700">Số cặp ML</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={autoMlCount}
                        onChange={(e) => setAutoMlCount(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-red-700">Số cặp CL</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={autoClCount}
                        onChange={(e) => setAutoClCount(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num text-xs"
                      />
                    </div>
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
                    onClick={handleAutoGenerateConstraints}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-[13px] font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    Sinh ràng buộc tự động
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Dữ liệu chưa có nhãn thật: dùng thanh công cụ phía trên đồ thị để gắn{" "}
                  <span className="font-semibold">ū</span>,{" "}
                  <span className="font-semibold text-emerald-700">Must-Link</span> hoặc{" "}
                  <span className="font-semibold text-red-700">Cannot-Link</span> bằng tay.
                </p>
              )}
            </section>
          </aside>

          {/* CỘT GIỮA: Canvas Tương tác & Thanh Playback */}
          <section className="flex min-w-0 flex-col gap-2.5 lg:h-[calc(100vh-72px)]">
            {/* Thanh công cụ thao tác trực tiếp trên Canvas */}
            <div className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: "inspect", label: "Soi điểm", icon: MousePointer },
                    { id: "u_bar", label: "Gán ū / Giám sát", icon: Crosshair },
                    { id: "must_link", label: "Must-Link", icon: Link2 },
                    { id: "cannot_link", label: "Cannot-Link", icon: Unlink2 },
                    ...(dataset?.is_2d_native
                      ? [
                          { id: "add_point", label: "+ Điểm 2D", icon: PlusCircle },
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
                          setPendingPairStart(null);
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
                    Vùng mờ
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
                      checked={showPairwise}
                      onChange={(e) => setShowPairwise(e.target.checked)}
                    />
                    ML/CL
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

              {(toolMode === "must_link" || toolMode === "cannot_link") && (
                <div
                  className={`rounded border px-3 py-1.5 text-xs ${
                    toolMode === "must_link"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-900"
                  }`}
                >
                  {pendingPairStart === null
                    ? `Nhấn chọn điểm thứ nhất để tạo ràng buộc ${
                        toolMode === "must_link" ? "Must-Link (cùng cụm)" : "Cannot-Link (khác cụm)"
                      }.`
                    : `Đã chọn điểm #${pendingPairStart + 1} — nhấn chọn điểm thứ hai để hoàn tất cặp.`}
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
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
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
            <div className="flex min-h-[420px] flex-1 flex-col rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <ScatterCanvas
                  points2d={simulation ? simulation.points_2d : dataset?.points_2d ?? []}
                  trueLabelIndices={dataset?.true_label_indices ?? null}
                  simulation={simulation}
                  currentStep={currentStep}
                  constraints={constraints}
                  toolMode={toolMode}
                  pendingPairStart={pendingPairStart}
                  selectedPoint={selectedPoint}
                  customCenters2d={customCenters2d}
                  showTrajectories={showTrajectories}
                  showContour={showContour}
                  showPairwise={showPairwise}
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
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-cyan-600" />
                  Giám sát sSMC
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 bg-emerald-600" />
                  Must-Link
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-red-500" />
                  Cannot-Link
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
          <aside className="space-y-2.5 lg:max-h-[calc(100vh-76px)] lg:overflow-y-auto lg:pl-0.5">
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
                {simulation?.effective_M1 && (
                  <span className="rounded bg-cyan-50 px-2 py-0.5 font-mono-num text-xs font-semibold text-cyan-800">
                    M&#39; = {simulation.effective_M1}
                  </span>
                )}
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
              <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold">
                {[
                  { id: "point", label: "Soi điểm" },
                  {
                    id: "constraints",
                    label: `Ràng buộc (${
                      constraints.u_bar_entries.length +
                      constraints.must_link.length +
                      constraints.cannot_link.length
                    })`,
                  },
                  { id: "centers", label: "Tâm & CM" },
                ].map((st) => (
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

                        {simulation?.fuzzification_weights && (
                          <div className="font-mono-num text-xs text-slate-600">
                            Hệ số mờ riêng m_i ={" "}
                            <strong>
                              {simulation.fuzzification_weights[selectedPoint]?.toFixed(3)}
                            </strong>
                          </div>
                        )}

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

                        {/* Sửa nhanh u_bar của điểm đang soi */}
                        <div className="border-t border-slate-100 pt-2 space-y-1.5">
                          <div className="text-xs font-semibold text-amber-800">
                            Ràng buộc độ thuộc điểm #{selectedPoint + 1}:
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedPointUBar?.cluster_index ?? brushCluster}
                              onChange={(e) => {
                                const cIdx = Number(e.target.value);
                                setBrushCluster(cIdx);
                                upsertUBarAndMonitored(
                                  selectedPoint,
                                  cIdx,
                                  selectedPointUBar?.value ?? brushUBar
                                );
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
                              value={selectedPointUBar?.value ?? 0}
                              onChange={(e) =>
                                upsertUBarAndMonitored(
                                  selectedPoint,
                                  selectedPointUBar?.cluster_index ?? brushCluster,
                                  Math.max(0, Math.min(1, Number(e.target.value)))
                                )
                              }
                              className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs"
                            />
                            {selectedPointUBar && (
                              <button
                                type="button"
                                onClick={() => upsertUBarAndMonitored(selectedPoint, 0, 0)}
                                className="text-red-600 hover:text-red-700"
                                title="Bỏ ràng buộc điểm này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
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
                              key={e.point_index}
                              className="flex items-center justify-between rounded bg-amber-50/70 px-2 py-1 font-mono-num text-[11px]"
                            >
                              <span>
                                Điểm #{e.point_index + 1} → Cụm {e.cluster_index + 1} (ū=
                                {e.value})
                              </span>
                              <button
                                type="button"
                                onClick={() => upsertUBarAndMonitored(e.point_index, 0, 0)}
                                className="text-red-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="mb-1 font-semibold text-emerald-800">
                        Must-Link ({constraints.must_link.length})
                      </div>
                      {constraints.must_link.length === 0 ? (
                        <div className="text-[11px] text-slate-400">Chưa có.</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {constraints.must_link.map(([a, b], i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono-num text-[11px] text-emerald-900"
                            >
                              (#{a + 1}, #{b + 1})
                              <button
                                type="button"
                                onClick={() =>
                                  setConstraints((p) => ({
                                    ...p,
                                    must_link: p.must_link.filter((_, idx) => idx !== i),
                                  }))
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="mb-1 font-semibold text-red-800">
                        Cannot-Link ({constraints.cannot_link.length})
                      </div>
                      {constraints.cannot_link.length === 0 ? (
                        <div className="text-[11px] text-slate-400">Chưa có.</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {constraints.cannot_link.map(([a, b], i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono-num text-[11px] text-red-900"
                            >
                              (#{a + 1} ≠ #{b + 1})
                              <button
                                type="button"
                                onClick={() =>
                                  setConstraints((p) => ({
                                    ...p,
                                    cannot_link: p.cannot_link.filter((_, idx) => idx !== i),
                                  }))
                                }
                              >
                                ×
                              </button>
                            </span>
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
      )}

      <TheoryDrawer open={theoryOpen} onClose={() => setTheoryOpen(false)} />
      <CsvModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        onLoaded={(loaded) => {
          setDataset(loaded);
          setSelectedDatasetId(loaded.dataset_id);
          setNClusters(loaded.suggested_k);
          setScaleMode(loaded.is_2d_native ? "none" : "minmax");
          setConstraints(EMPTY_CONSTRAINTS);
          setSimulation(null);
        }}
      />
    </div>
  );
}

export default App;
