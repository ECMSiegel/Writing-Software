// Checks that a function scales linearly instead of using a fixed time limit.
// A fixed limit measures how busy the machine is as well as the code. The ratio
// here uses CPU time (user + system) of this process, which other programs
// running on the machine cannot inflate by taking the core away; wall time is
// used only for the absolute backstop.

export interface ExpectLinearOptions {
  /** Base size in characters (or bytes). Default 256 KB. */
  n?: number;
  /** Largest wall-clock time any single run may take before the check fails. Default 30 s. */
  backstopMs?: number;
  /** Largest allowed ratio of CPU time at 4n over CPU time at n. Linear is about 4, quadratic about 16. Default 8. */
  maxRatio?: number;
}

interface Timing {
  wallMs: number;
  cpuMs: number;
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
  return { wallMs, cpuMs: (cpu.user + cpu.system) / 1000 };
}

/** Warms up once, then returns the fastest of three timed runs. Outside load only adds time. */
async function fastest<T>(fn: (input: T) => unknown, input: T, label: string, backstopMs: number): Promise<Timing> {
  await timeRun(fn, input, `${label} warm-up`, backstopMs);
  let best: Timing = { wallMs: Infinity, cpuMs: Infinity };
  for (let run = 0; run < 3; run++) {
    const timing = await timeRun(fn, input, `${label} run`, backstopMs);
    best = { wallMs: Math.min(best.wallMs, timing.wallMs), cpuMs: Math.min(best.cpuMs, timing.cpuMs) };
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
  const maxRatio = options.maxRatio ?? 8;
  const small = await makeInput(n);
  const big = await makeInput(4 * n);
  const tSmall = await fastest(fn, small, `size ${n}`, backstopMs);
  const tBig = await fastest(fn, big, `size ${4 * n}`, backstopMs);
  // Too fast to time reliably: only check that the big run is nowhere near slow.
  if (tSmall.cpuMs < 1) {
    if (tBig.cpuMs >= 200) throw new Error(`size ${4 * n} took ${tBig.cpuMs.toFixed(1)} ms of CPU, over the 200 ms bound for a fast function`);
    return;
  }
  const ratio = tBig.cpuMs / tSmall.cpuMs;
  if (ratio >= maxRatio) {
    throw new Error(
      `CPU time grows ${ratio.toFixed(1)}x when input grows 4x (${tSmall.cpuMs.toFixed(1)} ms at ${n}, ${tBig.cpuMs.toFixed(1)} ms at ${4 * n}); limit ${maxRatio}x, linear is about 4x`,
    );
  }
}
