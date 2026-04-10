import type { User, BenchmarkResult } from './types';

// ============================================
// Benchmark Utilities - Accurate Version
// ============================================

/**
 * Warmup: run the function a few times so the JIT compiler optimizes before actual measurement.
 */
function warmup(fn: () => void, runs: number = 50): void {
  for (let i = 0; i < runs; i++) {
    fn();
  }
}

/**
 * Measure: run multiple rounds, each with `batchSize` iterations,
 * then take the MEDIAN to eliminate outliers (GC spikes, etc.).
 */
function measureMedian(fn: () => void, batchSize: number, rounds: number = 7): number {
  const times: number[] = [];

  for (let r = 0; r < rounds; r++) {
    const start = performance.now();
    for (let i = 0; i < batchSize; i++) {
      fn();
    }
    times.push(performance.now() - start);
  }

  // Sort and take median
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

/**
 * Build an Object (Record) from user array
 */
export function buildObject(users: User[]): Record<string, User> {
  const obj: Record<string, User> = {};
  for (const user of users) {
    obj[String(user.id)] = user;
  }
  return obj;
}

/**
 * Build a Map from user array
 */
export function buildMap(users: User[]): Map<string, User> {
  const map = new Map<string, User>();
  for (const user of users) {
    map.set(String(user.id), user);
  }
  return map;
}

// ============================================
// Individual Benchmarks
// ============================================

/**
 * Benchmark: Insert (add a new key to an existing data structure)
 * - Object: obj[key] = value
 * - Map: map.set(key, value)
 *
 * Setup (building the structure) is separated from the actual insert operation.
 */
export function benchmarkInsert(
  users: User[],
  iterations: number = 5000
): BenchmarkResult {
  const newUser: User = {
    id: 99999,
    name: 'Benchmark User',
    username: 'benchuser',
    email: 'bench@test.com',
    phone: '000-000-0000',
    website: 'bench.dev',
    company: { name: 'BenchCo', catchPhrase: 'Fast', bs: 'speed' },
    address: { street: 'Test St', suite: '1', city: 'Testville', zipcode: '00000' },
  };

  // Pre-build so we don't measure construction time
  const baseObj = buildObject(users);
  const baseMap = buildMap(users);

  // Warmup
  warmup(() => { baseObj['__warmup__'] = newUser; delete baseObj['__warmup__']; });
  warmup(() => { baseMap.set('__warmup__', newUser); baseMap.delete('__warmup__'); });

  // Measure Object insert
  const objectTime = measureMedian(() => {
    baseObj[`insert_${Math.random()}`] = newUser;
  }, iterations);

  // Cleanup
  for (const key of Object.keys(baseObj)) {
    if (key.startsWith('insert_')) delete baseObj[key];
  }

  // Measure Map insert
  const mapTime = measureMedian(() => {
    baseMap.set(`insert_${Math.random()}`, newUser);
  }, iterations);

  // Cleanup
  for (const [key] of baseMap) {
    if (key.startsWith('insert_')) baseMap.delete(key);
  }

  return makeResult('Insert', objectTime, mapTime, iterations);
}

/**
 * Benchmark: Lookup (read value by key)
 * - Object: obj[key]
 * - Map: map.get(key)
 *
 * Map.get() vs property access — this is where Object often wins
 * thanks to V8 inline caching.
 */
export function benchmarkLookup(
  users: User[],
  iterations: number = 50000
): BenchmarkResult {
  const obj = buildObject(users);
  const map = buildMap(users);
  const keys = Object.keys(obj);

  // Warmup
  warmup(() => { void obj[keys[0]]; });
  warmup(() => { void map.get(keys[0]); });

  // Measure — use rotating key index to prevent branch prediction cheats
  let keyIdx = 0;
  const objectTime = measureMedian(() => {
    void obj[keys[keyIdx++ % keys.length]];
  }, iterations);

  keyIdx = 0;
  const mapTime = measureMedian(() => {
    void map.get(keys[keyIdx++ % keys.length]);
  }, iterations);

  return makeResult('Lookup', objectTime, mapTime, iterations);
}

/**
 * Benchmark: Update (modify value of an existing key)
 * - Object: obj[key] = { ...obj[key], ...newData }
 * - Map: map.set(key, { ...map.get(key), ...newData })
 */
export function benchmarkUpdate(
  users: User[],
  iterations: number = 5000
): BenchmarkResult {
  const obj = buildObject(users);
  const map = buildMap(users);
  const keys = Object.keys(obj);
  const update = { name: 'Updated', email: 'updated@test.com' };

  // Warmup
  warmup(() => { obj[keys[0]] = { ...obj[keys[0]], ...update }; });
  warmup(() => { map.set(keys[0], { ...map.get(keys[0])!, ...update }); });

  let keyIdx = 0;
  const objectTime = measureMedian(() => {
    const k = keys[keyIdx++ % keys.length];
    obj[k] = { ...obj[k], ...update };
  }, iterations);

  keyIdx = 0;
  const mapTime = measureMedian(() => {
    const k = keys[keyIdx++ % keys.length];
    map.set(k, { ...map.get(k)!, ...update });
  }, iterations);

  return makeResult('Update', objectTime, mapTime, iterations);
}

/**
 * Benchmark: Delete (remove a key)
 * - Object: delete obj[key]  ← slow because it breaks hidden classes
 * - Map: map.delete(key)     ← fast because Map is designed for dynamic changes
 *
 * This is where Map usually wins MOST CLEARLY.
 * Each iteration creates a new data structure so there are keys to delete.
 */
export function benchmarkDelete(
  users: User[],
  iterations: number = 2000
): BenchmarkResult {
  const keys = users.map(u => String(u.id));

  // Warmup
  warmup(() => {
    const o: Record<string, number> = { a: 1 };
    delete o['a'];
  });
  warmup(() => {
    const m = new Map([['a', 1]]);
    m.delete('a');
  });

  // Object: delete breaks hidden class → slower with many keys
  const objectTime = measureMedian(() => {
    const obj = buildObject(users);
    for (const k of keys) {
      delete obj[k];
    }
  }, iterations);

  // Map: delete is O(1) by design
  const mapTime = measureMedian(() => {
    const map = buildMap(users);
    for (const k of keys) {
      map.delete(k);
    }
  }, iterations);

  return makeResult('Delete', objectTime, mapTime, iterations);
}

/**
 * Benchmark: Has Key (check if a key exists)
 * - Object: key in obj
 * - Map: map.has(key)
 */
export function benchmarkHasKey(
  users: User[],
  iterations: number = 50000
): BenchmarkResult {
  const obj = buildObject(users);
  const map = buildMap(users);
  const keys = Object.keys(obj);
  // Mix existing and non-existing keys
  const testKeys = [...keys, 'nonexistent_1', 'nonexistent_2', 'nonexistent_3'];

  warmup(() => { void ('1' in obj); });
  warmup(() => { void map.has('1'); });

  let keyIdx = 0;
  const objectTime = measureMedian(() => {
    void (testKeys[keyIdx++ % testKeys.length] in obj);
  }, iterations);

  keyIdx = 0;
  const mapTime = measureMedian(() => {
    void map.has(testKeys[keyIdx++ % testKeys.length]);
  }, iterations);

  return makeResult('Has Key', objectTime, mapTime, iterations);
}

/**
 * Benchmark: Iterate (loop through all entries)
 * - Object: Object.keys() + for...of → must create an intermediate keys array
 * - Map: map.forEach() or for...of → native iterator, no array allocation
 *
 * Map usually wins here because it doesn't need to allocate a keys array.
 */
export function benchmarkIterate(
  users: User[],
  iterations: number = 2000
): BenchmarkResult {
  const obj = buildObject(users);
  const map = buildMap(users);

  warmup(() => { for (const k of Object.keys(obj)) void obj[k]; });
  warmup(() => { map.forEach(v => void v); });

  // Object iterate (must create keys array)
  const objectTime = measureMedian(() => {
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      void obj[keys[i]];
    }
  }, iterations);

  // Map iterate (native iterator)
  const mapTime = measureMedian(() => {
    map.forEach((value) => {
      void value;
    });
  }, iterations);

  return makeResult('Iterate', objectTime, mapTime, iterations);
}

// ============================================
// Helpers
// ============================================

function makeResult(
  operation: string,
  objectTime: number,
  mapTime: number,
  iterations: number
): BenchmarkResult {
  // Use 10% threshold for tie — avoids small noise being misinterpreted
  const diff = Math.abs(objectTime - mapTime);
  const avg = (objectTime + mapTime) / 2;
  const threshold = avg * 0.10;

  return {
    operation,
    objectTime,
    mapTime,
    winner: diff < threshold ? 'tie' : objectTime > mapTime ? 'map' : 'object',
    iterations,
  };
}

/**
 * Run all benchmarks
 */
export function runAllBenchmarks(users: User[]): BenchmarkResult[] {
  return [
    benchmarkInsert(users),
    benchmarkLookup(users),
    benchmarkUpdate(users),
    benchmarkDelete(users),
    benchmarkHasKey(users),
    benchmarkIterate(users),
  ];
}

/**
 * Format time for display
 */
export function formatTime(ms: number): string {
  if (ms < 0.001) return '<0.001ms';
  if (ms < 1) return `${ms.toFixed(3)}ms`;
  if (ms < 1000) return `${ms.toFixed(2)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

/**
 * Calculate speed ratio
 */
export function getSpeedRatio(objectTime: number, mapTime: number): string {
  if (objectTime === 0 || mapTime === 0) return '~1x';
  const ratio = objectTime > mapTime
    ? objectTime / mapTime
    : mapTime / objectTime;
  return `${ratio.toFixed(1)}x`;
}
