import { useState, useEffect, useCallback, useRef } from "react";
import type { User, BenchmarkResult, PerformanceLog } from "./types";
import {
  buildObject,
  buildMap,
  runAllBenchmarks,
  formatTime,
  getSpeedRatio,
} from "./benchmark";
import "./App.css";

// ============================================
// Constants
// ============================================
const API_URL = "https://jsonplaceholder.typicode.com/users";

const VISIBLE_COLUMNS_DEFAULT = [
  "id",
  "name",
  "email",
  "phone",
  "company",
] as const;
type ColumnKey =
  | "id"
  | "name"
  | "username"
  | "email"
  | "phone"
  | "website"
  | "company"
  | "city";

const ALL_COLUMNS: { key: ColumnKey; label: string }[] = [
  { key: "id", label: "ID" },
  { key: "name", label: "Name" },
  { key: "username", label: "Username" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "website", label: "Website" },
  { key: "company", label: "Company" },
  { key: "city", label: "City" },
];

function getCellValue(user: User, col: ColumnKey): string {
  switch (col) {
    case "id":
      return String(user.id);
    case "name":
      return user.name;
    case "username":
      return user.username;
    case "email":
      return user.email;
    case "phone":
      return user.phone;
    case "website":
      return user.website;
    case "company":
      return user.company.name;
    case "city":
      return user.address.city;
  }
}

let logIdCounter = 0;
function createLogId(): string {
  return `log_${++logIdCounter}_${Date.now()}`;
}

// ============================================
// App Component
// ============================================
function App() {
  // --- State ---
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Two data structures
  const [objectData, setObjectData] = useState<Record<string, User>>({});
  const [mapData, setMapData] = useState<Map<string, User>>(new Map());

  // Columns visibility
  const [visibleColumns, setVisibleColumns] = useState<Set<ColumnKey>>(
    new Set(VISIBLE_COLUMNS_DEFAULT),
  );

  // Performance logs
  const [perfLogs, setPerfLogs] = useState<PerformanceLog[]>([]);

  // Benchmark results
  const [benchmarkResults, setBenchmarkResults] = useState<BenchmarkResult[]>(
    [],
  );
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);

  // Edit modal
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ name: "", email: "", phone: "" });

  // Data size multiplier
  const [dataMultiplier, setDataMultiplier] = useState(100);

  // Refs
  const logsEndRef = useRef<HTMLDivElement>(null);

  // --- Fetch Data ---
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(API_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: User[] = await res.json();

      // Multiply data for larger dataset testing
      let expandedData = [...data];
      for (let i = 1; i < dataMultiplier; i++) {
        const batch = data.map((u) => ({
          ...u,
          id: u.id + i * 100,
          name: `${u.name} (${i + 1})`,
          email: `copy${i}_${u.email}`,
        }));
        expandedData = expandedData.concat(batch);
      }

      setUsers(expandedData);
      setObjectData(buildObject(expandedData));
      setMapData(buildMap(expandedData));
      setPerfLogs([]);
      setBenchmarkResults([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  }, [dataMultiplier]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // --- Add performance log ---
  const addLog = useCallback(
    (log: Omit<PerformanceLog, "id" | "timestamp">) => {
      setPerfLogs((prev) => [
        {
          ...log,
          id: createLogId(),
          timestamp: Date.now(),
        },
        ...prev,
      ]);
    },
    [],
  );

  // --- Delete row with benchmark ---
  const handleDelete = useCallback(
    (key: string) => {
      // Copy BEFORE timing — we only want to measure the delete operation itself
      const newObj = { ...objectData };
      const newMap = new Map(mapData);

      // Benchmark Object delete
      const objStart = performance.now();
      delete newObj[key];
      const objTime = performance.now() - objStart;

      // Benchmark Map delete
      const mapStart = performance.now();
      newMap.delete(key);
      const mapTime = performance.now() - mapStart;

      setObjectData(newObj);
      setMapData(newMap);
      setUsers((prev) => prev.filter((u) => String(u.id) !== key));

      addLog({
        operation: "DELETE",
        objectTime: objTime,
        mapTime: mapTime,
        detail: `Deleted key "${key}"`,
      });
    },
    [objectData, mapData, addLog],
  );

  // --- Update row with benchmark ---
  const handleUpdate = useCallback(
    (key: string, updates: Partial<User>) => {
      // Copy BEFORE timing — we only want to measure the update operation itself
      const newObj = { ...objectData };
      const newMap = new Map(mapData);

      // Benchmark Object update
      const objStart = performance.now();
      newObj[key] = { ...newObj[key], ...updates };
      const objTime = performance.now() - objStart;

      // Benchmark Map update
      const mapStart = performance.now();
      const existing = newMap.get(key);
      if (existing) {
        newMap.set(key, { ...existing, ...updates });
      }
      const mapTime = performance.now() - mapStart;

      setObjectData(newObj);
      setMapData(newMap);
      setUsers((prev) =>
        prev.map((u) => (String(u.id) === key ? { ...u, ...updates } : u)),
      );

      addLog({
        operation: "UPDATE",
        objectTime: objTime,
        mapTime: mapTime,
        detail: `Updated key "${key}" → ${Object.keys(updates).join(", ")}`,
      });
    },
    [objectData, mapData, addLog],
  );

  // --- Toggle column ---
  const toggleColumn = useCallback((col: ColumnKey) => {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col)) {
        if (next.size > 2) next.delete(col); // keep at least 2 columns
      } else {
        next.add(col);
      }
      return next;
    });
  }, []);

  // --- Run full benchmark ---
  const runBenchmark = useCallback(async () => {
    if (users.length === 0) return;
    setBenchmarkRunning(true);

    // Use setTimeout to allow UI to update
    await new Promise((resolve) => setTimeout(resolve, 50));

    const results = runAllBenchmarks(users);
    setBenchmarkResults(results);
    setBenchmarkRunning(false);

    // Add logs for each benchmark result
    for (const r of results) {
      addLog({
        operation: r.operation.toUpperCase(),
        objectTime: r.objectTime,
        mapTime: r.mapTime,
        detail: `Benchmark ${r.operation} × ${r.iterations.toLocaleString()} iterations`,
      });
    }
  }, [users, addLog]);

  // --- Edit modal ---
  const openEdit = useCallback((user: User) => {
    setEditingUser(user);
    setEditForm({ name: user.name, email: user.email, phone: user.phone });
  }, []);

  const submitEdit = useCallback(() => {
    if (!editingUser) return;
    handleUpdate(String(editingUser.id), {
      name: editForm.name,
      email: editForm.email,
      phone: editForm.phone,
    });
    setEditingUser(null);
  }, [editingUser, editForm, handleUpdate]);

  // --- Scoreboard ---
  const scoreBoard = benchmarkResults.reduce(
    (acc, r) => {
      if (r.winner === "object") acc.object++;
      else if (r.winner === "map") acc.map++;
      else acc.tie++;
      return acc;
    },
    { object: 0, map: 0, tie: 0 },
  );

  // --- Visible columns array ---
  const columns = ALL_COLUMNS.filter((c) => visibleColumns.has(c.key));

  // ============================================
  // Render
  // ============================================
  return (
    <>
      {/* ---- HERO ---- */}
      <section className="hero-section">
        <div className="hero-badge">
          <span className="dot" />
          Interactive Performance Demo
        </div>
        <h1 className="hero-title">Object vs Map</h1>
        <p className="hero-subtitle">
          When should you use <code>Object</code> and when should you use{" "}
          <code>Map</code>? Interact with the data tables below and observe the
          real-world performance of each operation.
        </p>
        <div className="hero-tags">
          <span className="hero-tag object">{`{ }`} Object</span>
          <span className="hero-tag map">Map()</span>
          <span className="hero-tag perf">⚡ Performance</span>
        </div>
      </section>

      {/* ---- THEORY ---- */}
      <section className="theory-section section">
        <div className="section-header">
          <div className="section-label">Theory</div>
          <h2 className="section-title">Core Differences</h2>
          <p className="section-desc">
            Both Object and Map store key-value pairs, but their underlying
            implementations are fundamentally different.
          </p>
        </div>
        <div className="theory-grid">
          <div className="theory-card object-card">
            <h4>🔶 Object</h4>
            <div className="code-signature">
              {`const obj: Record<string, User> = {}`}
            </div>
            <ul>
              <li>
                Keys can only be <strong>string</strong> or{" "}
                <strong>Symbol</strong>
              </li>
              <li>
                Has prototype chain → keys can be shadowed by built-in
                properties
              </li>
              <li>No guaranteed insertion order (except integer keys)</li>
              <li>
                No <code>.size</code> — must use{" "}
                <code>Object.keys().length</code>
              </li>
              <li>
                Optimized for <strong>static shapes</strong> that the engine can
                inline
              </li>
              <li>JSON.stringify / JSON.parse native support</li>
            </ul>
          </div>
          <div className="theory-card map-card">
            <h4>🔷 Map</h4>
            <div className="code-signature">
              {`const map = new Map<string, User>()`}
            </div>
            <ul>
              <li>
                Keys can be <strong>any data type</strong> (object, function,
                ...)
              </li>
              <li>No prototype chain pollution</li>
              <li>
                Guarantees <strong>insertion order</strong>
              </li>
              <li>
                Has <code>.size</code> property directly — O(1)
              </li>
              <li>
                Optimized for <strong>frequent additions/deletions</strong>
              </li>
              <li>
                Natively iterable — supports <code>for...of</code> and spread
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ---- DATA STATUS ---- */}
      <section className="section">
        <div className="section-header">
          <div className="section-label">Live Demo</div>
          <h2 className="section-title">Hands-on with Real Data</h2>
          <p className="section-desc">
            Data is fetched from the JSONPlaceholder API. Every operation
            (delete, edit) is performed simultaneously on both Object and Map,
            and the execution time is logged below.
          </p>
        </div>

        <div className="info-callout">
          <span className="callout-icon">💡</span>
          <p>
            <strong>How to use:</strong> Click <strong>✕</strong> to delete a
            row, or <strong>✎</strong> to edit. Toggle columns to change
            displayed data. All operations are benchmarked in realtime. Increase{" "}
            <strong>Data Size</strong> to see more noticeable differences.
          </p>
        </div>

        <div className="data-status-bar">
          <div className="data-status-info">
            {loading ? (
              <span className="status-chip loading">
                <span className="status-dot" /> Fetching...
              </span>
            ) : error ? (
              <span className="status-chip error">
                <span className="status-dot" /> Error
              </span>
            ) : (
              <span className="status-chip success">
                <span className="status-dot" /> {users.length} entries loaded
              </span>
            )}
            <span
              className="status-chip"
              style={{
                background: "var(--object-color-dim)",
                color: "var(--object-color)",
              }}
            >
              Object: {Object.keys(objectData).length} keys
            </span>
            <span
              className="status-chip"
              style={{
                background: "var(--map-color-dim)",
                color: "var(--map-color)",
              }}
            >
              Map: {mapData.size} entries
            </span>
          </div>
          <div className="data-status-actions">
            <div className="size-selector">
              <label>Data Size:</label>
              <select
                value={dataMultiplier}
                onChange={(e) => setDataMultiplier(Number(e.target.value))}
              >
                <option value={1}>×1 (10 rows)</option>
                <option value={5}>×5 (50 rows)</option>
                <option value={10}>×10 (100 rows)</option>
                <option value={50}>×50 (500 rows)</option>
                <option value={100}>×100 (1000 rows)</option>
              </select>
            </div>
            <button className="btn" onClick={fetchData} disabled={loading}>
              ↻ Reload
            </button>
          </div>
        </div>

        {/* ---- Loading / Error ---- */}
        {loading && (
          <div className="loading-state">
            <div className="loading-spinner" />
            <span className="loading-text">Fetching data from API...</span>
          </div>
        )}

        {error && (
          <div className="error-state">
            <div className="error-icon">⚠️</div>
            <p>{error}</p>
            <button className="btn primary" onClick={fetchData}>
              Retry
            </button>
          </div>
        )}

        {/* ---- Tables ---- */}
        {!loading && !error && (
          <>
            <div className="tables-grid">
              {/* Object Table */}
              <div className="table-panel object-panel">
                <div className="table-panel-header">
                  <div className="table-panel-title">
                    <span className="icon-badge">{`{ }`}</span>
                    <div>
                      <h3>Object</h3>
                      <span className="type-label">
                        Record&lt;string, User&gt;
                      </span>
                    </div>
                  </div>
                  <div className="table-panel-meta">
                    <span className="entries-count">
                      {Object.keys(objectData).length} keys
                    </span>
                  </div>
                </div>
                <div className="column-toggles">
                  {ALL_COLUMNS.map((col) => (
                    <button
                      key={col.key}
                      className={`column-toggle ${visibleColumns.has(col.key) ? "active" : ""}`}
                      onClick={() => toggleColumn(col.key)}
                    >
                      {col.label}
                    </button>
                  ))}
                </div>
                <div className="data-table-wrapper">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Key</th>
                        {columns.map((c) => (
                          <th key={c.key}>{c.label}</th>
                        ))}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(objectData).map(([key, user]) => (
                        <tr key={key}>
                          <td className="key-cell">{key}</td>
                          {columns.map((c) => (
                            <td
                              key={c.key}
                              className={c.key === "name" ? "name-cell" : ""}
                            >
                              {getCellValue(user, c.key)}
                            </td>
                          ))}
                          <td>
                            <div className="actions-cell">
                              <button
                                className="row-action-btn edit"
                                title="Edit"
                                onClick={() => openEdit(user)}
                              >
                                ✎
                              </button>
                              <button
                                className="row-action-btn delete"
                                title="Delete"
                                onClick={() => handleDelete(key)}
                              >
                                ✕
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Map Table */}
              <div className="table-panel map-panel">
                <div className="table-panel-header">
                  <div className="table-panel-title">
                    <span className="icon-badge">M</span>
                    <div>
                      <h3>Map</h3>
                      <span className="type-label">
                        Map&lt;string, User&gt;
                      </span>
                    </div>
                  </div>
                  <div className="table-panel-meta">
                    <span className="entries-count">
                      {mapData.size} entries
                    </span>
                  </div>
                </div>
                <div className="column-toggles">
                  {ALL_COLUMNS.map((col) => (
                    <button
                      key={col.key}
                      className={`column-toggle ${visibleColumns.has(col.key) ? "active" : ""}`}
                      onClick={() => toggleColumn(col.key)}
                    >
                      {col.label}
                    </button>
                  ))}
                </div>
                <div className="data-table-wrapper">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Key</th>
                        {columns.map((c) => (
                          <th key={c.key}>{c.label}</th>
                        ))}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(mapData.entries()).map(([key, user]) => (
                        <tr key={key}>
                          <td className="key-cell">{key}</td>
                          {columns.map((c) => (
                            <td
                              key={c.key}
                              className={c.key === "name" ? "name-cell" : ""}
                            >
                              {getCellValue(user, c.key)}
                            </td>
                          ))}
                          <td>
                            <div className="actions-cell">
                              <button
                                className="row-action-btn edit"
                                title="Edit"
                                onClick={() => openEdit(user)}
                              >
                                ✎
                              </button>
                              <button
                                className="row-action-btn delete"
                                title="Delete"
                                onClick={() => handleDelete(key)}
                              >
                                ✕
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* ---- Controls ---- */}
            <div className="controls-panel">
              <div className="controls-header">
                <h3>⚡ Quick Actions</h3>
                <span
                  style={{
                    fontSize: 12,
                    color: "var(--text-muted)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  Each action benchmarks both Object and Map
                </span>
              </div>
              <div className="controls-grid">
                <button
                  className="btn danger"
                  onClick={() => {
                    const keys = Object.keys(objectData);
                    if (keys.length === 0) return;
                    const randomKey =
                      keys[Math.floor(Math.random() * keys.length)];
                    handleDelete(randomKey);
                  }}
                  disabled={Object.keys(objectData).length === 0}
                >
                  <span className="btn-icon">🗑</span> Delete Random Row
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    const keys = Object.keys(objectData);
                    if (keys.length === 0) return;
                    const randomKey =
                      keys[Math.floor(Math.random() * keys.length)];
                    handleUpdate(randomKey, {
                      name: `Updated_${Date.now().toString(36)}`,
                      email: `updated_${Date.now().toString(36)}@bench.dev`,
                    });
                  }}
                  disabled={Object.keys(objectData).length === 0}
                >
                  <span className="btn-icon">✏️</span> Update Random Row
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    const keys = Object.keys(objectData);
                    const count = Math.min(5, keys.length);
                    for (let i = 0; i < count; i++) {
                      const randomKey =
                        keys[Math.floor(Math.random() * keys.length)];
                      handleDelete(randomKey);
                    }
                  }}
                  disabled={Object.keys(objectData).length === 0}
                >
                  <span className="btn-icon">💥</span> Bulk Delete (5 rows)
                </button>
                <button
                  className="btn success"
                  onClick={() => {
                    const newId = Date.now();
                    const newUser: User = {
                      id: newId,
                      name: `New User ${newId.toString(36)}`,
                      username: `user_${newId.toString(36)}`,
                      email: `new_${newId.toString(36)}@test.dev`,
                      phone: "000-000-0000",
                      website: "new.dev",
                      company: {
                        name: "NewCo",
                        catchPhrase: "New!",
                        bs: "testing",
                      },
                      address: {
                        street: "New St",
                        suite: "1",
                        city: "NewCity",
                        zipcode: "00000",
                      },
                    };
                    const key = String(newId);

                    // Copy BEFORE timing — only measure the insert itself
                    const newObj = { ...objectData };
                    const newMap = new Map(mapData);

                    // Benchmark Object insert
                    const objStart = performance.now();
                    newObj[key] = newUser;
                    const objTime = performance.now() - objStart;

                    // Benchmark Map insert
                    const mapStart = performance.now();
                    newMap.set(key, newUser);
                    const mapTime = performance.now() - mapStart;

                    setObjectData(newObj);
                    setMapData(newMap);
                    setUsers((prev) => [...prev, newUser]);

                    addLog({
                      operation: "INSERT",
                      objectTime: objTime,
                      mapTime: mapTime,
                      detail: `Inserted key "${key}"`,
                    });
                  }}
                >
                  <span className="btn-icon">➕</span> Insert New Row
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* ---- PERFORMANCE LOGS ---- */}
      <section className="section">
        <div className="section-header">
          <div className="section-label">Realtime Logs</div>
          <h2 className="section-title">Performance Timeline</h2>
          <p className="section-desc">
            Every table operation logs its execution time. Compare Object vs Map
            performance side by side.
          </p>
        </div>

        <div className="perf-logs">
          <div className="perf-logs-header">
            <h3>
              📊 Operation Logs
              {perfLogs.length > 0 && (
                <span className="log-count">{perfLogs.length}</span>
              )}
            </h3>
            {perfLogs.length > 0 && (
              <button className="btn" onClick={() => setPerfLogs([])}>
                Clear
              </button>
            )}
          </div>
          {perfLogs.length === 0 ? (
            <div className="perf-logs-empty">
              <div className="empty-icon">📋</div>
              <p>
                No logs yet. Interact with the tables above to start
                benchmarking!
              </p>
            </div>
          ) : (
            <div className="perf-logs-list">
              {perfLogs.map((log) => {
                const winner =
                  log.objectTime < log.mapTime
                    ? "object"
                    : log.mapTime < log.objectTime
                      ? "map"
                      : "tie";
                return (
                  <div key={log.id} className="perf-log-item">
                    <span className="log-operation">{log.operation}</span>
                    <span className="log-detail">{log.detail}</span>
                    <span className="log-time object-time">
                      🔶 {formatTime(log.objectTime)}
                    </span>
                    <span className="log-time map-time">
                      🔷 {formatTime(log.mapTime)}
                    </span>
                    <span
                      className={`log-winner ${winner === "object" ? "object-win" : winner === "map" ? "map-win" : "tie"}`}
                    >
                      {winner === "object"
                        ? "OBJ"
                        : winner === "map"
                          ? "MAP"
                          : "TIE"}
                    </span>
                  </div>
                );
              })}
              <div ref={logsEndRef} />
            </div>
          )}
        </div>
      </section>

      {/* ---- BENCHMARK ---- */}
      <section className="benchmark-section section">
        <div className="section-header">
          <div className="section-label">Bulk Benchmark</div>
          <h2 className="section-title">Comprehensive Benchmark</h2>
          <p className="section-desc">
            Run thousands of iterations per operation for statistically accurate
            results.
          </p>
        </div>

        <div className="benchmark-run-wrapper">
          <button
            className="btn-run-benchmark"
            onClick={runBenchmark}
            disabled={benchmarkRunning || users.length === 0}
          >
            {benchmarkRunning ? (
              <>
                <span className="spinner" /> Running benchmark...
              </>
            ) : (
              <>🚀 Run Full Benchmark</>
            )}
          </button>
        </div>

        {benchmarkResults.length > 0 && (
          <>
            {/* Scoreboard */}
            <div className="scoreboard">
              <div className="scoreboard-card object-score">
                <div className="score-value">{scoreBoard.object}</div>
                <div className="score-label">🔶 Object Wins</div>
              </div>
              <div className="scoreboard-card tie-score">
                <div className="score-value">{scoreBoard.tie}</div>
                <div className="score-label">🤝 Ties</div>
              </div>
              <div className="scoreboard-card map-score">
                <div className="score-value">{scoreBoard.map}</div>
                <div className="score-label">🔷 Map Wins</div>
              </div>
            </div>

            {/* Benchmark Cards */}
            <div className="benchmark-grid">
              {benchmarkResults.map((result) => {
                const maxTime = Math.max(result.objectTime, result.mapTime);
                const objPercent =
                  maxTime > 0 ? (result.objectTime / maxTime) * 100 : 0;
                const mapPercent =
                  maxTime > 0 ? (result.mapTime / maxTime) * 100 : 0;

                return (
                  <div key={result.operation} className="benchmark-card">
                    <div className="benchmark-card-header">
                      <span className="benchmark-card-op">
                        {result.operation}
                      </span>
                      <span className="benchmark-card-iterations">
                        ×{result.iterations.toLocaleString()}
                      </span>
                    </div>
                    <div className="benchmark-bars">
                      <div className="benchmark-bar-row">
                        <span className="benchmark-bar-label object-label">
                          Object
                        </span>
                        <div className="benchmark-bar-track">
                          <div
                            className={`benchmark-bar-fill object-bar ${result.winner === "object" || result.winner === "tie" ? "winner-bar" : "loser-bar"}`}
                            style={{ width: `${Math.max(objPercent, 3)}%` }}
                          >
                            <span className="benchmark-bar-value">
                              {formatTime(result.objectTime)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="benchmark-bar-row">
                        <span className="benchmark-bar-label map-label">
                          Map
                        </span>
                        <div className="benchmark-bar-track">
                          <div
                            className={`benchmark-bar-fill map-bar ${result.winner === "map" || result.winner === "tie" ? "winner-bar" : "loser-bar"}`}
                            style={{ width: `${Math.max(mapPercent, 3)}%` }}
                          >
                            <span className="benchmark-bar-value">
                              {formatTime(result.mapTime)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="benchmark-card-footer">
                      <span
                        className={`benchmark-winner-badge ${
                          result.winner === "object"
                            ? "object-winner"
                            : result.winner === "map"
                              ? "map-winner"
                              : "tie-winner"
                        }`}
                      >
                        {result.winner === "object"
                          ? "🔶 Object wins"
                          : result.winner === "map"
                            ? "🔷 Map wins"
                            : "🤝 Tie"}
                      </span>
                      <span className="benchmark-speed-ratio">
                        {result.winner !== "tie"
                          ? `${getSpeedRatio(result.objectTime, result.mapTime)} faster`
                          : "~equal"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* ---- FOOTER ---- */}
      <footer className="blog-footer">
        <p>
          Built with React + Vite · Data from{" "}
          <a
            href="https://jsonplaceholder.typicode.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            JSONPlaceholder
          </a>{" "}
          · Benchmarked with <code>performance.now()</code>
        </p>
      </footer>

      {/* ---- EDIT MODAL ---- */}
      {editingUser && (
        <div className="modal-overlay" onClick={() => setEditingUser(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Edit User #{editingUser.id}</h3>
            <div className="modal-field">
              <label>Name</label>
              <input
                value={editForm.name}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, name: e.target.value }))
                }
                autoFocus
              />
            </div>
            <div className="modal-field">
              <label>Email</label>
              <input
                value={editForm.email}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, email: e.target.value }))
                }
              />
            </div>
            <div className="modal-field">
              <label>Phone</label>
              <input
                value={editForm.phone}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, phone: e.target.value }))
                }
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setEditingUser(null)}>
                Cancel
              </button>
              <button className="btn primary" onClick={submitEdit}>
                💾 Save & Benchmark
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default App;
