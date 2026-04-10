# Object vs Map – JavaScript Performance Comparison

An interactive blog demo that benchmarks `Object` vs `Map` performance in JavaScript using real API data. Every operation is measured with `performance.now()` so you can see the difference yourself.

## 🚀 Live Demo

```bash
npm install
npm run dev
# → http://localhost:5173/
```

## ✨ Features

### Interactive Data Tables
- Two side-by-side tables — one powered by `Object`, one by `Map`
- **Delete**, **Edit**, and **Insert** rows with realtime performance logging
- Toggle visible columns (ID, Name, Username, Email, Phone, Website, Company, City)
- Adjustable data size: ×1 (10 rows) → ×100 (1,000 rows)

### Bulk Benchmark
- Runs thousands of iterations for 6 operations: **Insert**, **Lookup**, **Update**, **Delete**, **Has Key**, **Iterate**
- **Warmup** phase to let the JIT compiler optimize before measuring
- **Median of 7 rounds** to eliminate GC spikes and outliers
- Visual bar charts with speed ratios and a scoreboard

### Performance Timeline
- Every interactive operation is logged with Object time vs Map time
- Color-coded winner badges (🔶 OBJ / 🔷 MAP / 🤝 TIE)

## 🧠 Key Insights

| Data Size | Best for Object | Best for Map |
|-----------|----------------|--------------|
| Small (< 30 keys) | ✅ V8 Hidden Class + Inline Cache = blazing fast | Overhead of hash table not worth it |
| Large (1000+ keys) | Falls into "dictionary mode" (slow hash) | ✅ Purpose-built hash table, no prototype overhead |

**Rule of thumb:**
- Use **Object** as a **struct** (fixed shape, few keys, JSON-friendly)
- Use **Map** as a **dictionary** (dynamic keys, frequent add/delete, any key type)

### Why Map usually wins with large datasets

| Operation | Why Map wins |
|-----------|-------------|
| **Delete** | `delete obj[key]` breaks V8 hidden classes. `Map.delete()` is O(1) by design |
| **Insert** | Map is optimized for frequent additions |
| **Iterate** | Map has a native iterator; Object must allocate a `keys()` array first |
| **Has Key** | `map.has()` is a direct hash lookup; `key in obj` traverses prototype chain |
| **Lookup** | With 1000+ keys, Object enters dictionary mode — Map's hash table is faster |

## 🛠 Tech Stack

- **React 19** + **TypeScript**
- **Vite 8** (dev server + build)
- **Vanilla CSS** (dark theme, glassmorphism, micro-animations)
- **JSONPlaceholder API** for demo data

## 📁 Project Structure

```
src/
├── types.ts        # Type definitions (User, BenchmarkResult, PerformanceLog)
├── benchmark.ts    # Benchmark engine (warmup, median, all 6 operations)
├── App.tsx         # Main interactive component
├── App.css         # Component styles (tables, cards, modals, logs)
├── index.css       # Design system (colors, typography, scrollbar, selection)
└── main.tsx        # Entry point
```

## 📜 Benchmark Methodology

```
1. Warmup (50 runs)
   └─ Let JIT compiler optimize the hot path

2. Measure (7 rounds × N iterations each)
   └─ Round 1: 12.3ms
   └─ Round 2: 11.8ms
   └─ Round 3: 45.1ms  ← GC spike (outlier)
   └─ Round 4: 12.1ms
   └─ ...

3. Sort & take MEDIAN
   └─ [11.8, 11.9, 12.0, 12.1, 12.2, 12.3, 45.1]
                         ↑ median = 12.1ms
   └─ Eliminates GC spikes and cold-start noise

4. Compare
   └─ Difference < 10% → TIE
   └─ Otherwise → winner declared
```

## 📦 Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server (HMR) |
| `npm run build` | Type-check + production build |
| `npm run preview` | Preview production build locally |
| `npm run lint` | Run ESLint |
