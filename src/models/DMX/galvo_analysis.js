/**
 * @file How hard a laser point stream is on the galvos.
 *
 * A stream is X and Y positions at a point rate. Per axis, per point:
 * step = |p[i+1] - p[i]| and acceleration = |p[i+1] - 2 p[i] + p[i-1]|, in
 * optical degrees, so streams at different rates and scan angles compare: a
 * step times the rate is degrees per second, an acceleration times the rate
 * squared degrees per second squared.
 *
 * The references are the galvo's rating and what LaserOS sends. The rating is
 * the ILDA test pattern (Revision 002, 1995) at the fixture's rated point rate
 * with its frame scanned at 8 degrees optical: a scanner rated "ILDA 30K" is
 * tuned to draw it so. Its numbers below are measured from the pattern's
 * points (public/lasers/ILDA test pattern 30K.ild, points 0-1171; the later
 * full-scale box around it is outside the 8 degree rating). LaserOS is the
 * stream LaserCubes ran for years, captured at 35,000 pps in DAC units of a
 * 4095 full scale: a mark known to be survivable, not a limit.
 */

/* eslint-disable no-bitwise */

/** Values per point in a played batch: x, y, r, g, b, i. */
const STRIDE = 6;

/** Energy above this frequency counts as shiver, in Hz. */
export const SHIVER_HZ = 2000;

/** A step smaller than this, as a fraction of full scale, is no direction. */
const REVERSAL_MIN = 2 / 4095;

/** A position beyond this fraction of the half scan counts as at the edge. */
const EDGE_FRACTION = 0.9;

/** Points per FFT segment; Welch averaging with half overlap. */
const FFT_SIZE = 4096;

/**
 * The ILDA test pattern at 8 degrees optical, per point at its rated rate:
 * degrees per point and per point squared, per axis. Multiply by the rated
 * rate, or its square, for per second.
 */
export const ILDA_PATTERN = Object.freeze({
  x: {
    stepMax: 3.32, step99: 1.25, accMax: 3.3405, acc99: 1.66, accRms: 0.3639,
  },
  y: {
    stepMax: 4.86, step99: 0.94, accMax: 4.8617, acc99: 2.51, accRms: 0.4844,
  },
  /** Direction reversals per point; 1,485 a second at 30K on each axis. */
  reversals: 0.0495,
  /** The inner circle: 1.77 degrees radius, 101 points per turn. */
  circle: { radius: 1.77, pointsPerTurn: 101 },
});

/**
 * LaserOS as captured: 35,000 pps, in DAC units of a 4095 full scale, per
 * point and per point squared. The same on both axes.
 */
export const LASEROS = Object.freeze({
  rate: 35000, fullScale: 4095, stepMax: 129, accMax: 129, acc99: 116, accRms: 29,
});

/**
 * The reference marks for one laser, in degrees per second and per second
 * squared.
 *
 * @param {Object} params the laser profile: `maxPointRate`, `scanAngleH`, `scanAngleV`
 * @returns {Object} `{ rate, x, y }`, each axis `{ ilda: {...}, laseros: {...} }`
 */
export function referencesFor(params) {
  const rate = Number(params && params.maxPointRate) || 30000;
  const scan = {
    x: Number(params && params.scanAngleH) || 50,
    y: Number(params && params.scanAngleV) || 50,
  };
  const out = { rate, scan };
  ['x', 'y'].forEach((k) => {
    const p = ILDA_PATTERN[k];
    // LaserOS's units are a share of full scale, and full scale is this
    // laser's scan angle.
    const unit = scan[k] / LASEROS.fullScale;
    const r = LASEROS.rate;
    out[k] = {
      ilda: {
        stepMax: p.stepMax * rate,
        step99: p.step99 * rate,
        accMax: p.accMax * rate * rate,
        acc99: p.acc99 * rate * rate,
        accRms: p.accRms * rate * rate,
        reversals: ILDA_PATTERN.reversals * rate,
      },
      laseros: {
        stepMax: LASEROS.stepMax * unit * r,
        accMax: LASEROS.accMax * unit * r * r,
        acc99: LASEROS.acc99 * unit * r * r,
      },
    };
  });
  return out;
}

/**
 * How a value stands against the rating: within the pattern's 99th
 * percentile, within its largest, or beyond what the scanner is tuned for.
 *
 * @param {Number} value
 * @param {{ acc99: Number, accMax: Number }|{ step99: Number, stepMax: Number }} ilda
 * @param {String} kind 'acc' or 'step'
 * @returns {String} 'ok', 'warn' or 'bad'
 */
export function grade(value, ilda, kind = 'acc') {
  const typical = kind === 'step' ? ilda.step99 : ilda.acc99;
  const most = kind === 'step' ? ilda.stepMax : ilda.accMax;
  if (value > most) return 'bad';
  if (value > typical) return 'warn';
  return 'ok';
}

/**
 * Margin over the pattern's own figures before a stream counts as harder, so
 * the pattern measured back through `analyse` passes.
 */
const VERDICT_MARGIN = 1.01;

/**
 * Whether a capture asks no more of the galvos than the ILDA test pattern at
 * the rated rate, which a scanner with that rating is tuned to run without
 * pause.
 *
 * Two tests per axis. The peak: the largest acceleration against the
 * pattern's largest. The sustained load: drive current is proportional to
 * acceleration, so the RMS acceleration sets the coil's heating, compared
 * with the pattern's RMS.
 *
 * @param {Object} result from `analyse`
 * @param {Object} refs from `referencesFor`
 * @returns {{ up: Boolean, reasons: Array }} `reasons` are the tests failed,
 *   each `{ axis, test, ratio }`, ratio being the stream over the pattern
 */
export function verdict(result, refs) {
  const reasons = [];
  ['x', 'y'].forEach((k) => {
    const peak = result[k].accMax / refs[k].ilda.accMax;
    const sustained = result[k].accRms / refs[k].ilda.accRms;
    if (peak > VERDICT_MARGIN) reasons.push({ axis: k, test: 'peak', ratio: peak });
    if (sustained > VERDICT_MARGIN) reasons.push({ axis: k, test: 'sustained', ratio: sustained });
  });
  return { up: reasons.length === 0, reasons };
}

/** In-place radix-2 FFT of `re` and `im`, both of a power-of-two length. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/**
 * The share of a signal's energy above `cutoff`, and where its most energy
 * is, from Hann-windowed segments averaged (Welch).
 *
 * @param {Float32Array|Array} signal
 * @param {Number} rate samples per second
 * @param {Number} [cutoff] Hz
 * @returns {{ share: Number, peakHz: Number }}
 */
export function spectrum(signal, rate, cutoff = SHIVER_HZ) {
  const n = signal.length;
  let size = FFT_SIZE;
  while (size > 64 && size > n) size >>= 1;
  if (n < 64 || !rate) return { share: 0, peakHz: 0 };
  const power = new Float64Array(size / 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const hann = new Float64Array(size);
  for (let i = 0; i < size; i += 1) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  for (let start = 0; start + size <= n; start += size / 2) {
    for (let i = 0; i < size; i += 1) {
      re[i] = signal[start + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < size / 2; k += 1) power[k] += re[k] * re[k] + im[k] * im[k];
  }
  let total = 0;
  let high = 0;
  let peak = 1;
  // Bin 0 is the mean, not movement.
  for (let k = 1; k < size / 2; k += 1) {
    total += power[k];
    if ((k * rate) / size > cutoff) high += power[k];
    if (power[k] > power[peak]) peak = k;
  }
  return { share: total > 0 ? high / total : 0, peakHz: (peak * rate) / size };
}

/** The value at fraction `p` of a sorted copy. */
function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
}

/**
 * Reads a played batch into degrees.
 *
 * @param {Uint16Array} points `STRIDE` values each; X and Y are signed 16-bit
 * @param {{ x: Number, y: Number }} half the half scan angles in degrees
 * @returns {{ x: Float32Array, y: Float32Array, lit: Uint8Array, n: Number }}
 */
export function toDegrees(points, half) {
  const n = Math.floor(points.length / STRIDE);
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const lit = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const b = i * STRIDE;
    x[i] = (((points[b] << 16) >> 16) / 32768) * half.x;
    y[i] = (((points[b + 1] << 16) >> 16) / 32768) * half.y;
    lit[i] = points[b + 2] || points[b + 3] || points[b + 4] ? 1 : 0;
  }
  return {
    x, y, lit, n,
  };
}

/**
 * The live measures, kept in bins of a tenth of a second of stream.
 *
 * Fed every batch while the analysis window is open; keeps the last two
 * points per axis across batches, so steps and accelerations run on. While
 * capturing it also keeps every point for `analyse`.
 */
export class GalvoMeter {
  /**
   * @param {{ x: Number, y: Number }} half the half scan angles in degrees
   * @param {Number} [historyBins] bins kept for the graphs
   */
  constructor(half, historyBins = 200) {
    this.half = half;
    this.historyBins = historyBins;
    this.history = [];
    this.rate = 0;
    this.prev = null;
    this.prev2 = null;
    this.lastDir = { x: 0, y: 0 };
    this.bin = null;
    // The latest X and Y accelerations, for the live spectrum.
    this.recentAcc = { x: new Float32Array(FFT_SIZE), y: new Float32Array(FFT_SIZE) };
    this.recentAt = 0;
    this.recentCount = 0;
    this.capture = null;
  }

  // eslint-disable-next-line class-methods-use-this
  newBin() {
    return {
      points: 0,
      lit: 0,
      x: {
        step: 0, acc: 0, reversals: 0, edge: 0, work: 0,
      },
      y: {
        step: 0, acc: 0, reversals: 0, edge: 0, work: 0,
      },
    };
  }

  /** Starts keeping every point for analysis. */
  startCapture() {
    this.capture = {
      chunks: [], n: 0, rateSum: 0, started: Date.now(),
    };
  }

  /**
   * Stops keeping points.
   *
   * @returns {Object|null} the capture, ready for `analyse`
   */
  stopCapture() {
    const c = this.capture;
    this.capture = null;
    if (!c || !c.n) return null;
    const x = new Float32Array(c.n);
    const y = new Float32Array(c.n);
    const lit = new Uint8Array(c.n);
    let o = 0;
    c.chunks.forEach((chunk) => {
      x.set(chunk.x, o);
      y.set(chunk.y, o);
      lit.set(chunk.lit, o);
      o += chunk.n;
    });
    return {
      x, y, lit, n: c.n, rate: c.rateSum / c.n, seconds: (Date.now() - c.started) / 1000,
    };
  }

  /**
   * Takes one played batch.
   *
   * @param {Number} rate points per second
   * @param {Uint16Array} points
   */
  push(rate, points) {
    if (rate > 0) this.rate = rate;
    if (!this.rate) return;
    const d = toDegrees(points, this.half);
    if (this.capture) {
      this.capture.chunks.push(d);
      this.capture.n += d.n;
      this.capture.rateSum += this.rate * d.n;
    }
    const perBin = Math.max(1, Math.round(this.rate / 10));
    const minStep = { x: REVERSAL_MIN * 2 * this.half.x, y: REVERSAL_MIN * 2 * this.half.y };
    const edge = { x: EDGE_FRACTION * this.half.x, y: EDGE_FRACTION * this.half.y };
    for (let i = 0; i < d.n; i += 1) {
      if (!this.bin) this.bin = this.newBin();
      const p = { x: d.x[i], y: d.y[i] };
      const { bin } = this;
      bin.points += 1;
      if (d.lit[i]) bin.lit += 1;
      ['x', 'y'].forEach((k) => {
        const a = bin[k];
        if (Math.abs(p[k]) > edge[k]) a.edge += 1;
        if (!this.prev) return;
        const s = p[k] - this.prev[k];
        if (Math.abs(s) > a.step) a.step = Math.abs(s);
        if (Math.abs(s) >= minStep[k]) {
          const dir = Math.sign(s);
          if (this.lastDir[k] && dir !== this.lastDir[k]) a.reversals += 1;
          this.lastDir[k] = dir;
        }
        if (!this.prev2) return;
        const acc = p[k] - 2 * this.prev[k] + this.prev2[k];
        if (Math.abs(acc) > a.acc) a.acc = Math.abs(acc);
        a.work += Math.abs(acc);
        this.recentAcc[k][this.recentAt] = acc;
      });
      if (this.prev2) {
        this.recentAt = (this.recentAt + 1) % FFT_SIZE;
        this.recentCount = Math.min(this.recentCount + 1, FFT_SIZE);
      }
      this.prev2 = this.prev;
      this.prev = p;
      if (bin.points >= perBin) this.closeBin();
    }
  }

  /** Converts the open bin to per-second units and adds it to the history. */
  closeBin() {
    const { bin, rate } = this;
    this.bin = null;
    const seconds = bin.points / rate;
    const entry = { rate, lit: bin.lit / bin.points };
    ['x', 'y'].forEach((k) => {
      const a = bin[k];
      entry[k] = {
        step: a.step * rate,
        acc: a.acc * rate * rate,
        reversals: a.reversals / seconds,
        edge: a.edge / bin.points,
        work: a.work,
      };
    });
    this.history.push(entry);
    if (this.history.length > this.historyBins) this.history.shift();
  }

  /**
   * The share of each axis's acceleration energy above SHIVER_HZ over the
   * last FFT_SIZE points.
   *
   * @returns {{ x: Object, y: Object }} each `{ share, peakHz }`
   */
  liveSpectrum() {
    const out = {};
    ['x', 'y'].forEach((k) => {
      if (this.recentCount < FFT_SIZE) {
        out[k] = { share: 0, peakHz: 0 };
        return;
      }
      // Oldest first.
      const ring = this.recentAcc[k];
      const ordered = new Float32Array(FFT_SIZE);
      ordered.set(ring.subarray(this.recentAt));
      ordered.set(ring.subarray(0, this.recentAt), FFT_SIZE - this.recentAt);
      out[k] = spectrum(ordered, this.rate);
    });
    return out;
  }
}

/** A capture's graph resolution, in seconds per bin. */
const TIMELINE_BIN = 0.01;

/** Events listed, worst first. */
const EVENT_COUNT = 12;

/**
 * The full analysis of a capture.
 *
 * @param {{ x: Float32Array, y: Float32Array, lit: Uint8Array, n: Number, rate: Number }} cap
 * @param {{ x: Number, y: Number }} half the half scan angles in degrees
 * @returns {Object} per axis the step, acceleration, shiver and range
 *   measures in per-second units; a timeline of the worst acceleration per
 *   10 ms; and the worst moments, at most one per 10 ms
 */
export function analyse(cap, half) {
  const { n, rate } = cap;
  const out = {
    points: n, rate, seconds: n / rate, lit: 0, timeline: [], events: [],
  };
  let lit = 0;
  for (let i = 0; i < n; i += 1) lit += cap.lit[i];
  out.lit = n ? lit / n : 0;
  const perBin = Math.max(1, Math.round(rate * TIMELINE_BIN));
  const bins = Math.ceil(n / perBin);
  const worst = {};
  ['x', 'y'].forEach((k) => {
    const p = cap[k];
    const steps = new Float32Array(Math.max(0, n - 1));
    const accs = new Float32Array(Math.max(0, n - 2));
    const signed = new Float32Array(Math.max(0, n - 2));
    // The worst acceleration in each bin and the point it is at.
    const binAcc = new Float32Array(bins);
    const binAt = new Int32Array(bins);
    let reversals = 0;
    let lastDir = 0;
    let stepMax = 0;
    const minStep = REVERSAL_MIN * 2 * half[k];
    for (let i = 1; i < n; i += 1) {
      const s = Math.abs(p[i] - p[i - 1]);
      steps[i - 1] = s;
      if (s > stepMax) stepMax = s;
      if (s >= minStep) {
        const dir = Math.sign(p[i] - p[i - 1]);
        if (lastDir && dir !== lastDir) reversals += 1;
        lastDir = dir;
      }
    }
    let sumSq = 0;
    let work = 0;
    let accMax = 0;
    for (let i = 1; i < n - 1; i += 1) {
      const a = p[i + 1] - 2 * p[i] + p[i - 1];
      const m = Math.abs(a);
      signed[i - 1] = a;
      accs[i - 1] = m;
      sumSq += a * a;
      work += m;
      if (m > accMax) accMax = m;
      const b = Math.floor(i / perBin);
      if (m > binAcc[b]) {
        binAcc[b] = m;
        binAt[b] = i;
      }
    }
    const edge = EDGE_FRACTION * half[k];
    let atEdge = 0;
    let reach = 0;
    for (let i = 0; i < n; i += 1) {
      const a = Math.abs(p[i]);
      if (a > edge) atEdge += 1;
      if (a > reach) reach = a;
    }
    const sp = spectrum(signed, rate);
    const r2 = rate * rate;
    out[k] = {
      stepMax: stepMax * rate,
      step99: percentile(steps, 0.99) * rate,
      accMax: accMax * r2,
      acc999: percentile(accs, 0.999) * r2,
      accRms: (accs.length ? Math.sqrt(sumSq / accs.length) : 0) * r2,
      reversals: n > 1 ? reversals / (n / rate) : 0,
      shiverShare: sp.share,
      peakHz: sp.peakHz,
      reach: reach / half[k],
      atEdge: n ? atEdge / n : 0,
      work,
    };
    worst[k] = { binAcc, binAt };
  });
  const totalWork = out.x.work + out.y.work;
  out.xShare = totalWork > 0 ? out.x.work / totalWork : 0.5;
  const r2 = rate * rate;
  const candidates = [];
  for (let b = 0; b < bins; b += 1) {
    out.timeline.push({
      t: b * TIMELINE_BIN, x: worst.x.binAcc[b] * r2, y: worst.y.binAcc[b] * r2,
    });
    const axis = worst.x.binAcc[b] >= worst.y.binAcc[b] ? 'x' : 'y';
    if (worst[axis].binAcc[b] > 0) {
      candidates.push({ i: worst[axis].binAt[b], axis, acc: worst[axis].binAcc[b] });
    }
  }
  candidates.sort((a, b) => b.acc - a.acc);
  const still = (axis, s) => Math.abs(s) < REVERSAL_MIN * 2 * half[axis];
  out.events = candidates.slice(0, EVENT_COUNT).map((e) => {
    const p = cap[e.axis];
    const before = p[e.i] - p[e.i - 1];
    const after = p[e.i + 1] - p[e.i];
    let kind = 'change of speed';
    if (still(e.axis, before) && !still(e.axis, after)) kind = 'start from still';
    else if (!still(e.axis, before) && still(e.axis, after)) kind = 'stop to still';
    else if (Math.sign(before) !== Math.sign(after)) kind = 'reversal';
    return {
      t: e.i / rate, axis: e.axis, acc: e.acc * r2, kind,
    };
  });
  return out;
}
