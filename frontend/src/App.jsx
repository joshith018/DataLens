import { useEffect, useMemo, useState } from "react";
import {
  compareDatasets,
  createDataset,
  deleteDataset,
  getDataset,
  listDatasets,
} from "./api";
import "./App.css";

const TABS = [
  { id: "overview", label: "Overview & Showtime" },
  { id: "charts", label: "Charts & Analytics" },
  { id: "compare", label: "Compare Versions" },
  { id: "columns", label: "Column Health" },
  { id: "preview", label: "Data Preview" },
];

const BAR_PALETTE = [
  "#f84464",
  "#2b3147",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
];

function parseNumericValue(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[$,€£₹,\s]/g, "");
    if (cleaned === "") return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function formatCompactNumber(num) {
  if (!Number.isFinite(num)) return "0";
  const abs = Math.abs(num);
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

export default function App() {
  const [datasets, setDatasets] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [previousDetail, setPreviousDetail] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [compareBaselineId, setCompareBaselineId] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  // Upload state
  const [file, setFile] = useState(null);
  const [name, setName] = useState("sales_data");
  const [notes, setNotes] = useState("");
  const [autoLinkPrevious, setAutoLinkPrevious] = useState(true);

  // Chart Explorer state
  const [categoryCol, setCategoryCol] = useState("");
  const [metricCol, setMetricCol] = useState("__count__");
  const [aggMode, setAggMode] = useState("sum");
  const [sortOrder, setSortOrder] = useState("desc");
  const [topN, setTopN] = useState(8);
  const [orientation, setOrientation] = useState("vertical");
  const [hoveredBar, setHoveredBar] = useState(null);
  const [pinnedLabel, setPinnedLabel] = useState(null);

  const [loadingList, setLoadingList] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function loadDatasets(query = search) {
    setLoadingList(true);
    setErrorMsg("");
    try {
      const items = await listDatasets(query);
      setDatasets(items);
      if (items.length > 0) {
        const stillExists = items.some((d) => d.id === selectedId);
        if (!stillExists) {
          setSelectedId(items[0].id);
        }
      } else {
        setSelectedId(null);
        setSelectedDetail(null);
        setPreviousDetail(null);
        setComparison(null);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingList(false);
    }
  }

  async function runComparison(currentId, baselineId = "") {
    if (!currentId) return;
    try {
      const comp = await compareDatasets(
        currentId,
        baselineId !== "" ? baselineId : null
      );
      setComparison(comp);
      if (comp?.previous_dataset_id) {
        setCompareBaselineId(String(comp.previous_dataset_id));
        try {
          const prev = await getDataset(comp.previous_dataset_id);
          setPreviousDetail(prev);
        } catch {
          setPreviousDetail(null);
        }
      } else {
        setPreviousDetail(null);
      }
    } catch {
      setComparison(null);
      setPreviousDetail(null);
    }
  }

  async function loadSelectedDataset(id) {
    if (!id) return;
    setLoadingDetail(true);
    setErrorMsg("");
    setComparison(null);
    setPreviousDetail(null);
    setHoveredBar(null);
    setPinnedLabel(null);
    try {
      const detail = await getDataset(id);
      setSelectedDetail(detail);
      const defaultPrev = detail.previous_dataset_id
        ? String(detail.previous_dataset_id)
        : "";
      setCompareBaselineId(defaultPrev);

      if (detail.previous_dataset_id) {
        await runComparison(detail.id, defaultPrev);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    loadDatasets("");
  }, []);

  useEffect(() => {
    if (selectedId) {
      loadSelectedDataset(selectedId);
    }
  }, [selectedId]);

  const profile = selectedDetail?.profile_data;
  const previewRows = profile?.preview || [];
  const columns = profile?.columns || [];
  const improvements = comparison?.improvements || {};
  const columnDiffs = comparison?.column_diffs || [];

  const allColumnNames = useMemo(() => {
    if (columns.length > 0) return columns.map((c) => c.name);
    if (previewRows.length > 0) return Object.keys(previewRows[0]);
    return [];
  }, [columns, previewRows]);

  const numericColumnNames = useMemo(() => {
    if (previewRows.length === 0) {
      return columns
        .filter((c) => /int|float|num|double|dec/i.test(String(c.dtype)))
        .map((c) => c.name);
    }
    return allColumnNames.filter((colName) => {
      const vals = previewRows
        .map((r) => parseNumericValue(r[colName]))
        .filter((v) => v !== null);
      return vals.length > 0;
    });
  }, [allColumnNames, columns, previewRows]);

  const categoryColumnNames = useMemo(() => {
    const nonNumeric = allColumnNames.filter(
      (colName) => !numericColumnNames.includes(colName)
    );
    return nonNumeric.length > 0 ? nonNumeric : allColumnNames;
  }, [allColumnNames, numericColumnNames]);

  useEffect(() => {
    if (categoryColumnNames.length === 0) return;
    const preferredCat =
      categoryColumnNames.find((c) =>
        /product|item|category|region|city|name|segment|type|label/i.test(c)
      ) || categoryColumnNames[0];

    setCategoryCol((prev) =>
      prev && allColumnNames.includes(prev) ? prev : preferredCat
    );

    const preferredNum = numericColumnNames.find((c) =>
      /sales|revenue|amount|price|total|profit|qty|quantity|count|score/i.test(c)
    );
    setMetricCol((prev) => {
      if (prev === "__count__") return preferredNum || "__count__";
      if (prev && (allColumnNames.includes(prev) || prev === "__count__")) {
        return prev;
      }
      return preferredNum || "__count__";
    });
  }, [allColumnNames, categoryColumnNames, numericColumnNames]);

  const chartSeries = useMemo(() => {
    if (!categoryCol || previewRows.length === 0) return [];

    const buckets = new Map();
    for (const row of previewRows) {
      const rawKey = row[categoryCol];
      const label =
        rawKey === null || rawKey === undefined || String(rawKey).trim() === ""
          ? "(Blank)"
          : String(rawKey).trim();

      if (!buckets.has(label)) {
        buckets.set(label, { label, sum: 0, count: 0, numericCount: 0 });
      }
      const entry = buckets.get(label);
      entry.count += 1;

      if (metricCol !== "__count__") {
        const numVal = parseNumericValue(row[metricCol]);
        if (numVal !== null) {
          entry.sum += numVal;
          entry.numericCount += 1;
        }
      }
    }

    const effectiveAgg = metricCol === "__count__" ? "count" : aggMode;
    const rows = Array.from(buckets.values()).map((b, idx) => {
      let value = b.count;
      if (effectiveAgg === "sum") value = b.sum;
      else if (effectiveAgg === "avg") {
        value = b.numericCount > 0 ? b.sum / b.numericCount : 0;
      }
      return {
        label: b.label,
        value: Number(value.toFixed(2)),
        count: b.count,
        color: BAR_PALETTE[idx % BAR_PALETTE.length],
      };
    });

    rows.sort((a, b) =>
      sortOrder === "asc" ? a.value - b.value : b.value - a.value
    );

    return rows.slice(0, topN);
  }, [categoryCol, previewRows, metricCol, aggMode, sortOrder, topN]);

  const chartMaxValue = useMemo(() => {
    if (chartSeries.length === 0) return 1;
    const max = Math.max(...chartSeries.map((d) => d.value));
    return max > 0 ? max : 1;
  }, [chartSeries]);

  const versionChartMetrics = useMemo(() => {
    if (!selectedDetail || !previousDetail) return [];
    return [
      {
        label: "Rows",
        prev: Number(previousDetail.row_count) || 0,
        curr: Number(selectedDetail.row_count) || 0,
      },
      {
        label: "Missing",
        prev: Number(previousDetail.total_missing) || 0,
        curr: Number(selectedDetail.total_missing) || 0,
      },
      {
        label: "Duplicates",
        prev: Number(previousDetail.duplicate_rows) || 0,
        curr: Number(selectedDetail.duplicate_rows) || 0,
      },
      {
        label: "Outliers",
        prev: Number(previousDetail.total_outliers) || 0,
        curr: Number(selectedDetail.total_outliers) || 0,
      },
    ];
  }, [selectedDetail, previousDetail]);

  const versionChartMax = useMemo(() => {
    if (versionChartMetrics.length === 0) return 1;
    const max = Math.max(
      ...versionChartMetrics.flatMap((m) => [m.prev, m.curr])
    );
    return max > 0 ? max : 1;
  }, [versionChartMetrics]);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setErrorMsg("Please choose a CSV file first.");
      return;
    }
    if (!name.trim()) {
      setErrorMsg("Please enter a dataset name.");
      return;
    }

    setUploading(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const created = await createDataset({
        file,
        name,
        notes,
        autoLinkPrevious,
      });
      setStatusMsg(`Uploaded "${created.filename}" as #${created.id}`);
      setFile(null);
      setNotes("");
      const fileInput = document.getElementById("csv-file-input");
      if (fileInput) fileInput.value = "";

      const updatedList = await listDatasets(search);
      setDatasets(updatedList);
      setSelectedId(created.id);
      setActiveTab("overview");
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await deleteDataset(id);
      setStatusMsg(`Deleted dataset #${id}`);
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedDetail(null);
        setPreviousDetail(null);
        setComparison(null);
      }
      await loadDatasets(search);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleBaselineChange(nextPrevId) {
    setCompareBaselineId(nextPrevId);
    if (!selectedDetail) return;
    if (!nextPrevId) {
      setComparison(null);
      setPreviousDetail(null);
      return;
    }
    await runComparison(selectedDetail.id, nextPrevId);
  }

  const otherDatasets = useMemo(
    () => datasets.filter((d) => d.id !== selectedDetail?.id),
    [datasets, selectedDetail]
  );

  const sideBySideMetrics = useMemo(() => {
    if (!selectedDetail || !previousDetail) return [];
    return [
      {
        label: "Row Count",
        prev: previousDetail.row_count,
        curr: selectedDetail.row_count,
        delta: improvements.rows_delta,
        fixed: null,
      },
      {
        label: "Columns",
        prev: previousDetail.column_count,
        curr: selectedDetail.column_count,
        delta: improvements.columns_delta,
        fixed: null,
      },
      {
        label: "Missing Cells",
        prev: previousDetail.total_missing,
        curr: selectedDetail.total_missing,
        delta: improvements.missing_values_delta,
        fixed: improvements.missing_values_reduced_by,
      },
      {
        label: "Duplicate Rows",
        prev: previousDetail.duplicate_rows,
        curr: selectedDetail.duplicate_rows,
        delta: improvements.duplicate_rows_delta,
        fixed: improvements.duplicate_rows_reduced_by,
      },
      {
        label: "Outliers",
        prev: previousDetail.total_outliers,
        curr: selectedDetail.total_outliers,
        delta: improvements.outliers_delta,
        fixed: improvements.outliers_reduced_by,
      },
    ];
  }, [selectedDetail, previousDetail, improvements]);

  const activeMetricTitle =
    metricCol === "__count__"
      ? `Record Count by ${categoryCol}`
      : `${
          aggMode === "sum" ? "Total" : aggMode === "avg" ? "Average" : "Count of"
        } ${metricCol} by ${categoryCol}`;

  return (
    <div className="bms-page">
      {/* Top BookMyShow-style dark nav + crimson brand */}
      <header className="bms-topbar">
        <div className="bms-topbar-inner">
          <div className="bms-brand-group">
            <div className="bms-logo">
              data<span>lens</span>
            </div>

            <div className="bms-top-search">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && loadDatasets(search)}
                placeholder="Search datasets, CSV files, or groups..."
              />
              <button
                type="button"
                className="bms-top-search-btn"
                onClick={() => loadDatasets(search)}
              >
                Find
              </button>
            </div>
          </div>

          <div className="bms-top-actions">
            {statusMsg && (
              <span className="bms-pill bms-pill-success">{statusMsg}</span>
            )}
            {errorMsg && (
              <span className="bms-pill bms-pill-error">{errorMsg}</span>
            )}
            <span className="bms-city-badge">
              {selectedDetail ? `Active: #${selectedDetail.id}` : "Ready"}
            </span>
          </div>
        </div>

        {/* Sub-navigation bar */}
        <nav className="bms-subnav">
          <div className="bms-subnav-inner">
            <div className="bms-subnav-links">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`bms-nav-link ${
                    activeTab === tab.id ? "is-active" : ""
                  }`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                  {tab.id === "columns" && columns.length > 0 ? (
                    <span className="bms-nav-badge">{columns.length}</span>
                  ) : null}
                  {tab.id === "preview" && previewRows.length > 0 ? (
                    <span className="bms-nav-badge">{previewRows.length}</span>
                  ) : null}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="bms-refresh-link"
              onClick={() => loadDatasets(search)}
            >
              Sync Library ({datasets.length})
            </button>
          </div>
        </nav>
      </header>

      {/* Featured Hero Banner for Active Dataset */}
      <section className="bms-hero">
        <div className="bms-hero-inner">
          {selectedDetail ? (
            <>
              <div className="bms-hero-content">
                <div className="bms-hero-tags">
                  <span className="bms-hero-badge">NOW PROFILING</span>
                  <span className="bms-hero-meta">{selectedDetail.name}</span>
                  <span className="bms-hero-meta">•</span>
                  <span className="bms-hero-meta">
                    {selectedDetail.row_count} rows · {selectedDetail.column_count} cols
                  </span>
                </div>
                <h1>{selectedDetail.filename}</h1>
                <p>
                  {selectedDetail.notes
                    ? selectedDetail.notes
                    : `Quality health: ${selectedDetail.total_missing} missing cells, ${selectedDetail.duplicate_rows} duplicate rows, and ${selectedDetail.total_outliers} outliers detected.`}
                </p>
              </div>

              <div className="bms-hero-stats">
                <div className="bms-hero-stat-box">
                  <span>ROWS</span>
                  <strong>{selectedDetail.row_count}</strong>
                </div>
                <div className="bms-hero-stat-box">
                  <span>MISSING</span>
                  <strong>{selectedDetail.total_missing}</strong>
                </div>
                <div className="bms-hero-stat-box">
                  <span>DUPES</span>
                  <strong>{selectedDetail.duplicate_rows}</strong>
                </div>
                <div className="bms-hero-stat-box">
                  <span>OUTLIERS</span>
                  <strong>{selectedDetail.total_outliers}</strong>
                </div>
              </div>
            </>
          ) : (
            <div className="bms-hero-content">
              <div className="bms-hero-tags">
                <span className="bms-hero-badge">DATASET STUDIO</span>
                <span className="bms-hero-meta">CSV PROFILING &amp; VERSION DIFFS</span>
              </div>
              <h1>Upload a CSV Dataset to Begin</h1>
              <p>
                Drop in <strong>sales_v1.csv</strong> and <strong>sales_v2.csv</strong> to
                inspect column health, explore interactive product bar charts, and compare
                versions side by side.
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="bms-container">
        {/* Left Column: Upload & Showtime Cards */}
        <aside className="bms-sidebar">
          <section className="bms-card">
            <div className="bms-card-header">
              <h2>Upload CSV Version</h2>
              <span className="bms-card-sub">Instant Profile</span>
            </div>

            <form onSubmit={handleUpload} className="bms-form">
              <div className="bms-field">
                <label htmlFor="dataset-name-input">Dataset Group</label>
                <input
                  id="dataset-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. sales_data"
                />
              </div>

              <div className="bms-field">
                <label htmlFor="csv-file-input">CSV File</label>
                <label htmlFor="csv-file-input" className="bms-dropzone">
                  <span className="bms-dropzone-tag">CSV</span>
                  <span className="bms-dropzone-title">
                    {file ? file.name : "Select CSV file to upload"}
                  </span>
                  <span className="bms-dropzone-hint">
                    {file
                      ? `${(file.size / 1024).toFixed(1)} KB ready`
                      : "Deterministic profiling on upload"}
                  </span>
                </label>
                <input
                  id="csv-file-input"
                  className="bms-file-hidden"
                  type="file"
                  accept=".csv"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </div>

              <div className="bms-field">
                <label htmlFor="dataset-notes-input">Notes (optional)</label>
                <input
                  id="dataset-notes-input"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Raw export or cleaned v2"
                />
              </div>

              <label className="bms-check">
                <input
                  type="checkbox"
                  checked={autoLinkPrevious}
                  onChange={(e) => setAutoLinkPrevious(e.target.checked)}
                />
                <span>Auto-link previous version by group</span>
              </label>

              <button type="submit" className="bms-btn-primary" disabled={uploading}>
                {uploading ? "Profiling CSV..." : "Upload & Profile"}
              </button>
            </form>
          </section>

          <section className="bms-card">
            <div className="bms-card-header">
              <h2>Saved Releases</h2>
              <span className="bms-count-pill">{datasets.length}</span>
            </div>

            {loadingList ? (
              <p className="bms-muted">Loading releases...</p>
            ) : datasets.length === 0 ? (
              <p className="bms-muted">No datasets uploaded yet.</p>
            ) : (
              <div className="bms-poster-list">
                {datasets.map((item) => {
                  const isActive = item.id === selectedId;
                  return (
                    <div
                      key={item.id}
                      className={`bms-poster-card ${isActive ? "is-selected" : ""}`}
                    >
                      <button
                        type="button"
                        className="bms-poster-main"
                        onClick={() => setSelectedId(item.id)}
                      >
                        <div className="bms-poster-top">
                          <span className="bms-ver-tag">V#{item.id}</span>
                          <span className="bms-rating-tag">
                            {item.total_missing === 0 ? "CLEAN" : `${item.total_missing} MISS`}
                          </span>
                        </div>
                        <strong className="bms-poster-title">{item.filename}</strong>
                        <div className="bms-poster-meta">
                          <span>{item.name}</span>
                          <span>•</span>
                          <span>{item.row_count}R</span>
                          <span>•</span>
                          <span>{item.column_count}C</span>
                          {item.previous_dataset_id ? (
                            <span className="bms-prev-tag">
                              ← #{item.previous_dataset_id}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      <button
                        type="button"
                        className="bms-poster-del"
                        onClick={() => handleDelete(item.id)}
                        title="Delete dataset"
                        aria-label={`Delete ${item.filename}`}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>

        {/* Right Column: Main Showtime & Analytics Stage */}
        <main className="bms-main">
          {!selectedDetail ? (
            <section className="bms-card bms-empty">
              <div className="bms-empty-logo">data<span>lens</span></div>
              <h2>No Dataset Selected</h2>
              <p>
                Upload <strong>sales_v1.csv</strong> and then <strong>sales_v2.csv</strong>{" "}
                under <code>sales_data</code> to inspect visual bar charts, column
                health, and side-by-side version comparisons.
              </p>
            </section>
          ) : loadingDetail ? (
            <section className="bms-card">
              <p className="bms-muted">Loading dataset analytics...</p>
            </section>
          ) : activeTab === "overview" ? (
            <>
              {comparison && (
                <section className="bms-card">
                  <div className="bms-card-header">
                    <div>
                      <h2>Version Comparison Showtime</h2>
                      <span className="bms-card-sub">
                        #{comparison.previous_dataset_id} ({comparison.previous_name}) → #
                        {comparison.current_dataset_id} ({comparison.current_name})
                      </span>
                    </div>
                    <button
                      type="button"
                      className="bms-btn-outline"
                      onClick={() => setActiveTab("compare")}
                    >
                      Side-by-Side Table →
                    </button>
                  </div>

                  <div className="bms-diff-grid">
                    {Object.entries(improvements).map(([key, val]) => {
                      const isPositiveFix =
                        key.endsWith("_reduced_by") && Number(val) > 0;
                      const label = key
                        .replaceAll("_", " ")
                        .replace(/\b\w/g, (c) => c.toUpperCase());
                      return (
                        <div
                          key={key}
                          className={`bms-diff-chip ${
                            isPositiveFix ? "is-improved" : ""
                          }`}
                        >
                          <span>{label}</span>
                          <strong>{String(val)}</strong>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {chartSeries.length > 0 && (
                <section className="bms-card">
                  <div className="bms-card-header">
                    <div>
                      <h2>{activeMetricTitle}</h2>
                      <span className="bms-card-sub">
                        Top {chartSeries.length} visual breakdown
                      </span>
                    </div>
                    <button
                      type="button"
                      className="bms-btn-outline"
                      onClick={() => setActiveTab("charts")}
                    >
                      Open Chart Studio →
                    </button>
                  </div>

                  <div className="bms-showtime-bars">
                    {chartSeries.slice(0, 6).map((item) => {
                      const widthPct = Math.max(
                        4,
                        Math.round((item.value / chartMaxValue) * 100)
                      );
                      return (
                        <div key={item.label} className="bms-showtime-row">
                          <span className="bms-showtime-label" title={item.label}>
                            {item.label}
                          </span>
                          <div className="bms-track">
                            <div
                              className="bms-fill"
                              style={{
                                width: `${widthPct}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                          <strong className="bms-showtime-val">
                            {formatCompactNumber(item.value)}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="bms-card">
                <div className="bms-card-header">
                  <div>
                    <h2>Column Missingness Health</h2>
                    <span className="bms-card-sub">
                      Showing first {Math.min(5, columns.length)} of {columns.length} columns
                    </span>
                  </div>
                  <button
                    type="button"
                    className="bms-btn-outline"
                    onClick={() => setActiveTab("columns")}
                  >
                    All Columns →
                  </button>
                </div>

                <div className="bms-health-list">
                  {columns.slice(0, 5).map((col) => {
                    const pct = Math.min(
                      100,
                      Math.max(0, Number(col.missing_pct) || 0)
                    );
                    return (
                      <div key={col.name} className="bms-health-row">
                        <div className="bms-health-col">
                          <strong>{col.name}</strong>
                          <span>{col.dtype}</span>
                        </div>
                        <div className="bms-track">
                          <div
                            className="bms-fill bms-fill-crimson"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="bms-health-pct">{pct}% missing</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : activeTab === "charts" ? (
            <>
              <section className="bms-card">
                <div className="bms-card-header">
                  <div>
                    <h2>{activeMetricTitle}</h2>
                    <span className="bms-card-sub">
                      Click any bar to pin details · Switch product/sales columns
                    </span>
                  </div>
                  {pinnedLabel ? (
                    <button
                      type="button"
                      className="bms-btn-outline"
                      onClick={() => setPinnedLabel(null)}
                    >
                      Unpin ({pinnedLabel}) ×
                    </button>
                  ) : null}
                </div>

                <div className="bms-chart-toolbar">
                  <label className="bms-select-group">
                    <span>Category / Product (X)</span>
                    <select
                      value={categoryCol}
                      onChange={(e) => {
                        setCategoryCol(e.target.value);
                        setPinnedLabel(null);
                      }}
                    >
                      {allColumnNames.map((colName) => (
                        <option key={colName} value={colName}>
                          {colName}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="bms-select-group">
                    <span>Metric / Sales (Y)</span>
                    <select
                      value={metricCol}
                      onChange={(e) => {
                        setMetricCol(e.target.value);
                        setPinnedLabel(null);
                      }}
                    >
                      <option value="__count__">Row Count (# records)</option>
                      {numericColumnNames.map((colName) => (
                        <option key={colName} value={colName}>
                          {colName}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="bms-select-group">
                    <span>Aggregation</span>
                    <select
                      value={metricCol === "__count__" ? "count" : aggMode}
                      disabled={metricCol === "__count__"}
                      onChange={(e) => setAggMode(e.target.value)}
                    >
                      <option value="sum">Sum (Total)</option>
                      <option value="avg">Average (Mean)</option>
                      <option value="count">Count</option>
                    </select>
                  </label>

                  <label className="bms-select-group">
                    <span>Sort</span>
                    <select
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value)}
                    >
                      <option value="desc">Highest First</option>
                      <option value="asc">Lowest First</option>
                    </select>
                  </label>

                  <label className="bms-select-group">
                    <span>Top Bars</span>
                    <select
                      value={topN}
                      onChange={(e) => setTopN(Number(e.target.value))}
                    >
                      <option value={5}>Top 5</option>
                      <option value={8}>Top 8</option>
                      <option value={12}>Top 12</option>
                      <option value={20}>Top 20</option>
                    </select>
                  </label>

                  <div className="bms-select-group">
                    <span>Orientation</span>
                    <div className="bms-toggle">
                      <button
                        type="button"
                        className={orientation === "vertical" ? "is-on" : ""}
                        onClick={() => setOrientation("vertical")}
                      >
                        Vertical
                      </button>
                      <button
                        type="button"
                        className={orientation === "horizontal" ? "is-on" : ""}
                        onClick={() => setOrientation("horizontal")}
                      >
                        Horizontal
                      </button>
                    </div>
                  </div>
                </div>

                {chartSeries.length === 0 ? (
                  <p className="bms-muted">
                    No preview rows available to build a chart for this dataset.
                  </p>
                ) : orientation === "vertical" ? (
                  <div className="bms-vbars">
                    {chartSeries.map((item) => {
                      const heightPct = Math.max(
                        4,
                        Math.round((item.value / chartMaxValue) * 100)
                      );
                      const isHi =
                        pinnedLabel === item.label ||
                        hoveredBar?.label === item.label;
                      return (
                        <div
                          key={item.label}
                          className={`bms-vbar-item ${isHi ? "is-hi" : ""}`}
                          onMouseEnter={() => setHoveredBar(item)}
                          onMouseLeave={() => setHoveredBar(null)}
                          onClick={() =>
                            setPinnedLabel((prev) =>
                              prev === item.label ? null : item.label
                            )
                          }
                        >
                          <span className="bms-vbar-num">
                            {formatCompactNumber(item.value)}
                          </span>
                          <div className="bms-vbar-well">
                            <div
                              className="bms-vbar-bar"
                              style={{
                                height: `${heightPct}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                          <span className="bms-vbar-name" title={item.label}>
                            {item.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bms-hbars">
                    {chartSeries.map((item) => {
                      const widthPct = Math.max(
                        3,
                        Math.round((item.value / chartMaxValue) * 100)
                      );
                      const isHi =
                        pinnedLabel === item.label ||
                        hoveredBar?.label === item.label;
                      return (
                        <div
                          key={item.label}
                          className={`bms-hbar-item ${isHi ? "is-hi" : ""}`}
                          onMouseEnter={() => setHoveredBar(item)}
                          onMouseLeave={() => setHoveredBar(null)}
                          onClick={() =>
                            setPinnedLabel((prev) =>
                              prev === item.label ? null : item.label
                            )
                          }
                        >
                          <span className="bms-hbar-name" title={item.label}>
                            {item.label}
                          </span>
                          <div className="bms-track bms-track-lg">
                            <div
                              className="bms-fill"
                              style={{
                                width: `${widthPct}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                          <span className="bms-hbar-num">
                            {formatCompactNumber(item.value)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(hoveredBar || pinnedLabel) && (
                  <div className="bms-inspect-bar">
                    {(() => {
                      const target =
                        chartSeries.find((d) => d.label === pinnedLabel) ||
                        hoveredBar;
                      if (!target) return null;
                      return (
                        <>
                          <span
                            className="bms-dot"
                            style={{ backgroundColor: target.color }}
                          />
                          <strong>{target.label}</strong>
                          <span>•</span>
                          <span>
                            Value: <strong>{target.value}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Sample rows: <strong>{target.count}</strong>
                          </span>
                        </>
                      );
                    })()}
                  </div>
                )}
              </section>

              {versionChartMetrics.length > 0 && previousDetail && (
                <section className="bms-card">
                  <div className="bms-card-header">
                    <div>
                      <h2>Version Comparison Bars</h2>
                      <span className="bms-card-sub">
                        #{previousDetail.id} ({previousDetail.filename}) vs. #
                        {selectedDetail.id} ({selectedDetail.filename})
                      </span>
                    </div>
                  </div>

                  <div className="bms-legend">
                    <span>
                      <i className="bms-sw-prev" /> Previous (#{previousDetail.id})
                    </span>
                    <span>
                      <i className="bms-sw-curr" /> Current (#{selectedDetail.id})
                    </span>
                  </div>

                  <div className="bms-cmp-bars">
                    {versionChartMetrics.map((m) => {
                      const prevPct = Math.max(
                        3,
                        Math.round((m.prev / versionChartMax) * 100)
                      );
                      const currPct = Math.max(
                        3,
                        Math.round((m.curr / versionChartMax) * 100)
                      );
                      return (
                        <div key={m.label} className="bms-cmp-row">
                          <div className="bms-cmp-head">
                            <strong>{m.label}</strong>
                            <span>
                              {m.prev} → <strong>{m.curr}</strong>
                            </span>
                          </div>
                          <div className="bms-cmp-pair">
                            <div className="bms-track">
                              <div
                                className="bms-fill bms-sw-prev"
                                style={{ width: `${prevPct}%` }}
                              />
                            </div>
                            <div className="bms-track">
                              <div
                                className="bms-fill bms-sw-curr"
                                style={{ width: `${currPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : activeTab === "compare" ? (
            <section className="bms-card">
              <div className="bms-card-header">
                <div>
                  <h2>Side-by-Side Version Comparison</h2>
                  <span className="bms-card-sub">
                    Compare quality metrics and schema differences
                  </span>
                </div>

                <div className="bms-picker">
                  <label htmlFor="baseline-select">Baseline:</label>
                  <select
                    id="baseline-select"
                    value={compareBaselineId}
                    onChange={(e) => handleBaselineChange(e.target.value)}
                  >
                    <option value="">Select baseline...</option>
                    {otherDatasets.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        #{d.id} · {d.filename} ({d.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!comparison || !previousDetail ? (
                <p className="bms-muted">
                  Choose a baseline dataset above to compare against{" "}
                  <strong>
                    #{selectedDetail.id} ({selectedDetail.filename})
                  </strong>
                  .
                </p>
              ) : (
                <>
                  <div className="bms-table-wrap">
                    <table className="bms-table">
                      <thead>
                        <tr>
                          <th>Metric</th>
                          <th>
                            Previous (#{previousDetail.id} · {previousDetail.filename})
                          </th>
                          <th>
                            Current (#{selectedDetail.id} · {selectedDetail.filename})
                          </th>
                          <th>Delta</th>
                          <th>Cleaned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sideBySideMetrics.map((m) => {
                          const hasFixed = m.fixed !== null && m.fixed !== undefined;
                          const isImproved = hasFixed && Number(m.fixed) > 0;
                          return (
                            <tr key={m.label}>
                              <td className="bms-strong">{m.label}</td>
                              <td>{m.prev}</td>
                              <td className="bms-strong">{m.curr}</td>
                              <td>
                                <span className="bms-code-chip">{m.delta ?? "—"}</span>
                              </td>
                              <td>
                                {hasFixed ? (
                                  <span
                                    className={`bms-fixed-chip ${
                                      isImproved ? "is-good" : ""
                                    }`}
                                  >
                                    {m.fixed}
                                  </span>
                                ) : (
                                  <span className="bms-muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {columnDiffs.length > 0 && (
                    <div className="bms-subtable">
                      <h3>Column-Level Changes</h3>
                      <div className="bms-table-wrap">
                        <table className="bms-table">
                          <thead>
                            <tr>
                              <th>Column</th>
                              <th>Status</th>
                              <th>Details</th>
                            </tr>
                          </thead>
                          <tbody>
                            {columnDiffs.map((diff, idx) => {
                              const colName =
                                diff.column || diff.name || `Column ${idx + 1}`;
                              const status = diff.status || diff.change || "updated";
                              const rest = Object.fromEntries(
                                Object.entries(diff).filter(
                                  ([k]) =>
                                    !["column", "name", "status", "change"].includes(k)
                                )
                              );
                              return (
                                <tr key={`${colName}-${idx}`}>
                                  <td className="bms-strong">{colName}</td>
                                  <td>
                                    <span className="bms-code-chip">
                                      {String(status)}
                                    </span>
                                  </td>
                                  <td className="bms-detail-cell">
                                    {Object.keys(rest).length > 0
                                      ? Object.entries(rest)
                                          .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
                                          .join(" · ")
                                      : "—"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          ) : activeTab === "columns" ? (
            <section className="bms-card">
              <div className="bms-card-header">
                <div>
                  <h2>Column Health &amp; Schema</h2>
                  <span className="bms-card-sub">
                    {columns.length} profiled columns
                  </span>
                </div>
              </div>

              <div className="bms-table-wrap">
                <table className="bms-table">
                  <thead>
                    <tr>
                      <th>Column</th>
                      <th>Type</th>
                      <th>Missing</th>
                      <th>Unique</th>
                      <th>Outliers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {columns.map((col) => {
                      const pct = Math.min(
                        100,
                        Math.max(0, Number(col.missing_pct) || 0)
                      );
                      const outliers = col.stats?.outlier_count ?? 0;
                      return (
                        <tr key={col.name}>
                          <td className="bms-strong">{col.name}</td>
                          <td>
                            <span className="bms-code-chip">{col.dtype}</span>
                          </td>
                          <td>
                            <div className="bms-inline-bar">
                              <div className="bms-track bms-track-sm">
                                <div
                                  className="bms-fill bms-fill-crimson"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span>
                                {col.missing_count}{" "}
                                <span className="bms-muted">({pct}%)</span>
                              </span>
                            </div>
                          </td>
                          <td>{col.unique_count}</td>
                          <td>
                            {outliers > 0 ? (
                              <span className="bms-warn-chip">{outliers}</span>
                            ) : (
                              <span>0</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <section className="bms-card">
              <div className="bms-card-header">
                <div>
                  <h2>Data Preview</h2>
                  <span className="bms-card-sub">
                    First {previewRows.length} rows of {selectedDetail.filename}
                  </span>
                </div>
              </div>

              <div className="bms-table-wrap">
                <table className="bms-table">
                  <thead>
                    <tr>
                      {previewRows[0] &&
                        Object.keys(previewRows[0]).map((key) => (
                          <th key={key}>{key}</th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, i) => (
                          <td key={i}>
                            {val === null || val === undefined || val === "" ? (
                              <span className="bms-null">null</span>
                            ) : (
                              String(val)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}