/* eslint-disable no-console */
/**
 * The galvo analysis, checked against streams whose answers are known.
 *
 * The ILDA test pattern at 8 degrees and its rated rate must measure as the
 * rating it defines; a sine must show its own frequency and acceleration; a
 * step from still must be found and called one.
 *
 * Usage:
 *   npm test
 */
import fs from 'fs';
import path from 'path';
import {
  analyse, referencesFor, spectrum, GalvoMeter, ILDA_PATTERN, grade, verdict,
} from '@/models/DMX/galvo_analysis';

let failures = 0;

function near(label, got, want, tolerance) {
  const ok = Math.abs(got - want) <= tolerance;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(56)} got ${got}  want ${want} +-${tolerance}`);
}

function check(label, got, want) {
  const ok = Object.is(got, want);
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(56)} got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`);
}

/** A capture from positions in degrees. */
function captureOf(xs, ys, rate) {
  const n = xs.length;
  return {
    x: Float32Array.from(xs), y: Float32Array.from(ys), lit: new Uint8Array(n).fill(1), n, rate,
  };
}

console.log('the ILDA test pattern at 8 degrees and 30K measures as its rating');
{
  const file = path.resolve(process.cwd(), 'public/lasers/ILDA test pattern 30K.ild');
  const buf = fs.readFileSync(file);
  const xs = [];
  const ys = [];
  // Points 0-1171, the 1995 pattern; its frame spans 13,095 units.
  const span = 13095;
  for (let loop = 0; loop < 30; loop += 1) {
    for (let i = 0; i < 1172; i += 1) {
      const b = 32 + i * 8;
      xs.push((buf.readInt16BE(b) / span) * 8);
      ys.push((buf.readInt16BE(b + 2) / span) * 8);
    }
  }
  const rate = 30000;
  const result = analyse(captureOf(xs, ys, rate), { x: 25, y: 25 });
  const r2 = rate * rate;
  near('X largest acceleration, deg/pt^2', result.x.accMax / r2, ILDA_PATTERN.x.accMax, 0.01);
  near('Y largest acceleration, deg/pt^2', result.y.accMax / r2, ILDA_PATTERN.y.accMax, 0.01);
  near('X largest step, deg/pt', result.x.stepMax / rate, ILDA_PATTERN.x.stepMax, 0.01);
  near('Y largest step, deg/pt', result.y.stepMax / rate, ILDA_PATTERN.y.stepMax, 0.01);
  const refs = referencesFor({ maxPointRate: 30000, scanAngleH: 50, scanAngleV: 50 });
  check('the pattern grades within its own largest', grade(result.x.accMax * 0.999, refs.x.ilda), 'warn');
  near('X RMS acceleration, deg/pt^2', result.x.accRms / r2, ILDA_PATTERN.x.accRms, 0.005);
  near('Y RMS acceleration, deg/pt^2', result.y.accRms / r2, ILDA_PATTERN.y.accRms, 0.005);
  check('the pattern itself gets a thumbs up', verdict(result, refs).up, true);
  // The same pattern at 10% over the rated rate asks 21% more acceleration.
  const faster = analyse(captureOf(xs, ys, rate * 1.1), { x: 25, y: 25 });
  const v = verdict(faster, refs);
  check('10% faster gets a thumbs down', v.up, false);
  check('on both tests, both axes', v.reasons.length, 4);
  console.log(`      shiver share X ${result.x.shiverShare.toFixed(3)} Y ${result.y.shiverShare.toFixed(3)}, `
    + `peak X ${result.x.peakHz.toFixed(0)} Hz Y ${result.y.peakHz.toFixed(0)} Hz, `
    + `reversals X ${result.x.reversals.toFixed(0)}/s Y ${result.y.reversals.toFixed(0)}/s`);
}

console.log('a 500 Hz sine shows its frequency and its acceleration');
{
  const rate = 30000;
  const amp = 5;
  const xs = [];
  const ys = [];
  for (let i = 0; i < 30000; i += 1) {
    xs.push(amp * Math.sin((2 * Math.PI * 500 * i) / rate));
    ys.push(0);
  }
  const result = analyse(captureOf(xs, ys, rate), { x: 25, y: 25 });
  near('peak frequency, Hz', result.x.peakHz, 500, 8);
  // A sine's acceleration peaks at amplitude times (2 pi f) squared.
  const want = amp * (2 * Math.PI * 500) ** 2;
  near('largest acceleration, relative', result.x.accMax / want, 1, 0.01);
  near('shiver share', result.x.shiverShare, 0, 0.01);
  near('reversals per second', result.x.reversals, 1000, 2);
  check('all the work on X', result.xShare, 1);
}

console.log('a jump from still is found and called a start');
{
  const rate = 30000;
  const xs = [];
  for (let i = 0; i < 3000; i += 1) xs.push(i < 1500 ? 0 : (i - 1499) * 0.1);
  const result = analyse(captureOf(xs, new Array(3000).fill(0), rate), { x: 25, y: 25 });
  check('worst event kind', result.events[0].kind, 'start from still');
  near('worst event time, s', result.events[0].t, 1499 / rate, 1 / rate);
  near('its acceleration, deg/pt^2', result.events[0].acc / (rate * rate), 0.1, 1e-4);
}

console.log('the live meter reads a batch of played points');
{
  const meter = new GalvoMeter({ x: 25, y: 25 });
  const n = 6000;
  const points = new Uint16Array(n * 6);
  for (let i = 0; i < n; i += 1) {
    // A square wave on X: still, then a jump of a quarter of half scale.
    const v = Math.floor(i / 100) % 2 ? 8192 : 0;
    points[i * 6] = v;
    points[i * 6 + 2] = 65535;
  }
  meter.startCapture();
  meter.push(30000, points);
  const cap = meter.stopCapture();
  check('history bins of 3000 points', meter.history.length, 2);
  // 8192 of 32768 is a quarter of 25 degrees: a 6.25 degree jump.
  near('live largest step, deg/pt', meter.history[0].x.step / 30000, 6.25, 1e-3);
  check('capture keeps every point', cap.n, n);
  // 29 jumps in the first 3000 points, each after the first a reversal.
  near('reversals per second', meter.history[0].x.reversals, 280, 1);
}

console.log('spectrum of a pure tone above the cutoff');
{
  const s = new Float32Array(8192);
  for (let i = 0; i < s.length; i += 1) s[i] = Math.sin((2 * Math.PI * 3000 * i) / 30000);
  near('share above 2 kHz', spectrum(s, 30000).share, 1, 0.01);
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
