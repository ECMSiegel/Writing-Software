// Checks that a function scales linearly instead of using a fixed time limit.
// A fixed limit measures how busy the machine is as well as the code. Each run
// is measured twice: CPU time (user + system) of this process, which other
// programs cannot inflate by taking the core away but which also counts this
// process's own garbage-collector and compiler threads, and wall time, which
// those threads do not add to but other programs can. Both are at least the
// work the function did on this thread, so the smaller of the two is used:
// it never under-counts that work, so it cannot hide a slow big run.

export interface ExpectLinearOptions {
  /** Base size in characters (or bytes). Default 256 KB. */
  n?: number;
  /** Largest wall-clock time any single run may take before the check fails. Default 30 s. */
  backstopMs?: number;
  /** The big input is this many times the base size. Default 4. */
  factor?: number;
  /** Largest allowed ratio of the time at factor * n over the time at n. Linear is about factor, quadratic about factor squared.
   * Default factor ** 1.5, halfway between the two on a log scale (8 for the default factor). */
  maxRatio?: number;
}

interface Timing {
  wallMs: number;
  /** The smaller of CPU time and wall time. */
  ms: number;
}

/** Returns exactly `size` characters made by repeating `pattern`. */
export function repeatTo(pattern: string, size: number): string {
  return pattern.repeat(Math.ceil(size / pattern.length)).slice(0, size);
}

async function timeRun<T>(fn: (input: T) => unknown, input: T, label: string, backstopMs: number): Promise<Timing> {
  const wallStart = performance.now();
  const cpuStart = process.cpuUsage();
  await fn(input);
  const cpu = process.cpuUsage(cpuStart);
  const wallMs = performance.now() - wallStart;
  if (wallMs > backstopMs) throw new Error(`${label} took ${wallMs.toFixed(0)} ms, over the ${backstopMs} ms backstop`);
  return { wallMs, ms: Math.min((cpu.user + cpu.system) / 1000, wallMs) };
}

/** Warms up once, then returns the fastest of three timed runs. Outside load only adds time. */
async function fastest<T>(fn: (input: T) => unknown, input: T, label: string, backstopMs: number): Promise<Timing> {
  await timeRun(fn, input, `${label} warm-up`, backstopMs);
  let best: Timing = { wallMs: Infinity, ms: Infinity };
  for (let run = 0; run < 3; run++) {
    const timing = await timeRun(fn, input, `${label} run`, backstopMs);
    best = { wallMs: Math.min(best.wallMs, timing.wallMs), ms: Math.min(best.ms, timing.ms) };
  }
  return best;
}

export async function expectLinear<T>(
  fn: (input: T) => unknown,
  makeInput: (size: number) => T | Promise<T>,
  options: ExpectLinearOptions = {},
): Promise<void> {
  const n = options.n ?? 256 * 1024;
  const backstopMs = options.backstopMs ?? 30_000;
  const factor = options.factor ?? 4;
  const maxRatio = options.maxRatio ?? factor ** 1.5;
  const small = await makeInput(n);
  const big = await makeInput(factor * n);
  const tSmall = await fastest(fn, small, `size ${n}`, backstopMs);
  const tBig = await fastest(fn, big, `size ${factor * n}`, backstopMs);
  // Too fast to time reliably: only check that the big run is nowhere near slow.
  if (tSmall.ms < 1) {
    if (tBig.ms >= 200) throw new Error(`size ${factor * n} took ${tBig.ms.toFixed(1)} ms, over the 200 ms bound for a fast function`);
    return;
  }
  const ratio = tBig.ms / tSmall.ms;
  if (ratio >= maxRatio) {
    throw new Error(
      `Time grows ${ratio.toFixed(1)}x when input grows ${factor}x (${tSmall.ms.toFixed(1)} ms at ${n}, ${tBig.ms.toFixed(1)} ms at ${factor * n}); limit ${maxRatio}x, linear is about ${factor}x`,
    );
  }
}
