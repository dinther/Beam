<template>
  <uk-popup
    v-model="state"
    :header="headerData"
    no-validation
    @input="update()"
  >
    <div class="body">
      <p
        v-if="!fixture"
        class="subtitle"
      >
        No laser is selected.
      </p>
      <p
        v-else-if="!feed"
        class="subtitle"
      >
        {{ fixture.name }} has no input stream: its Protocol feeds it nothing.
      </p>
      <p
        v-else-if="!readable"
        class="subtitle"
      >
        {{ fixture.name }} is fed by {{ protocolName }}. The analysis reads a DAC
        stream: IDN, Ether Dream or LaserCube.
      </p>
      <template v-else>
        <div class="source_row">
          <span class="source">{{ sourceText }}</span>
          <span class="rating">{{ ratingText }}</span>
          <span style="flex: 1" />
          <span
            v-if="capturing"
            class="recording"
          >Recording {{ captureSeconds.toFixed(1) }} s</span>
          <uk-button
            v-if="!capturing"
            label="Capture"
            @click="startCapture"
          />
          <uk-button
            v-else
            label="Stop"
            @click="stopCapture"
          />
        </div>
        <p
          v-if="!live"
          class="subtitle"
        >
          {{ waitingText }}
        </p>

        <!-- Live: the worst of the last second, against the rating. -->
        <div class="cards">
          <div
            v-for="card in cards"
            :key="card.key"
            class="card"
            :class="card.grade"
          >
            <div class="card_head">
              <span class="dot" />
              <span class="card_title">{{ card.title }}</span>
              <span class="card_note">{{ card.note }}</span>
            </div>
            <div class="axes">
              <div
                v-for="row in card.rows"
                :key="row.axis"
                class="axis_row"
              >
                <span
                  class="axis"
                  :class="row.axis"
                >{{ row.axis.toUpperCase() }}</span>
                <span
                  class="value"
                  :class="row.grade"
                >{{ row.text }}</span>
                <span class="detail">{{ row.detail }}</span>
              </div>
            </div>
            <canvas
              :ref="`graph_${card.key}`"
              class="graph"
              width="440"
              height="90"
            />
          </div>
        </div>
        <p class="legend">
          <span class="x">X</span> and <span class="y">Y</span>, the last 20 s.
          Solid line: the ILDA test pattern's largest at the rated rate (100%).
          Dashed: its 99th percentile. Dotted: LaserOS, known survivable.
        </p>

        <!-- The capture, analysed when it stops. -->
        <template v-if="result">
          <h3 class="section">
            Capture: {{ result.seconds.toFixed(1) }} s at
            {{ Math.round(result.rate).toLocaleString() }} pps,
            {{ Math.round(result.lit * 100) }}% lit
          </h3>
          <div
            class="verdict"
            :class="judged.up ? 'up' : 'down'"
          >
            <span class="thumb">{{ judged.up ? '👍' : '👎' }}</span>
            <div class="verdict_text">
              <span class="verdict_title">{{ judged.title }}</span>
              <span
                v-for="reason in judged.lines"
                :key="reason"
                class="verdict_reason"
              >{{ reason }}</span>
              <span class="verdict_basis">
                Compared with the ILDA test pattern at the rated
                {{ Math.round(refs.rate).toLocaleString() }} pps, which the scanner is
                tuned on. Not a damage rating: none is published.
              </span>
            </div>
          </div>
          <div class="summary">
            <div
              v-for="line in summary"
              :key="line.label"
              class="summary_row"
              :class="line.grade"
            >
              <span class="dot" />
              <span class="summary_label">{{ line.label }}</span>
              <span class="summary_value">{{ line.text }}</span>
            </div>
          </div>
          <canvas
            ref="timeline"
            class="timeline"
            width="900"
            height="140"
          />
          <p class="legend">
            Largest acceleration in each 10 ms, as a share of the ILDA largest.
            Numbered marks are the worst moments below.
          </p>
          <div class="events">
            <div
              v-for="(event, i) in eventRows"
              :key="i"
              class="event_row"
              :class="event.grade"
            >
              <span class="event_number">{{ i + 1 }}</span>
              <span class="event_time">{{ event.time }}</span>
              <span
                class="axis"
                :class="event.axis"
              >{{ event.axis.toUpperCase() }}</span>
              <span class="event_kind">{{ event.kind }}</span>
              <span class="event_value">{{ event.text }}</span>
            </div>
          </div>
        </template>
      </template>
    </div>
  </uk-popup>
</template>

<script>
import PopupMixin from '@/views/mixins/popup.mixin';
import LaserStream from '@/plugins/laser_stream';
import Laser from '@/plugins/visualizer/laser';
import {
  GalvoMeter, analyse, referencesFor, grade, verdict,
} from '@/models/DMX/galvo_analysis';

/** The protocols whose points arrive as a played stream. */
const READABLE = ['idn', 'etherdream', 'lasercube'];

const PROTOCOL_NAMES = {
  idn: 'IDN', etherdream: 'Ether Dream', lasercube: 'LaserCube', ponk: 'Ponk', clips: 'its clip list',
};

/** Live bins of 0.1 s that make up the live value. */
const LIVE_BINS = 10;

const COLOURS = {
  x: '#db3d3d', y: '#39ac39', grid: 'rgba(255,255,255,0.12)', ref: 'rgba(255,255,255,0.55)',
};

/** The axis colours the fields use, read from the theme for the canvases. */
function readAxisColours() {
  const style = getComputedStyle(document.documentElement);
  ['x', 'y'].forEach((k) => {
    const value = style.getPropertyValue(`--axis-${k}-field`).trim();
    if (value) COLOURS[k] = value;
  });
}

const GRADE_ORDER = {
  ok: 0, warn: 1, bad: 2, none: -1,
};

function worse(a, b) {
  return GRADE_ORDER[a] >= GRADE_ORDER[b] ? a : b;
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

/** Degrees per second squared, readably. */
function accText(value) {
  return `${(value / 1e6).toFixed(0)} M°/s²`;
}

/**
 * @file Galvo analysis: how hard one laser's input stream is on its scanners.
 *
 * Live while open: the worst acceleration, step, reversals and reach of the
 * last second per axis, graded against the ILDA test pattern at the laser's
 * rated rate, with 20 s graphs. Capture keeps every point; Stop analyses them
 * all and lists the worst moments. Nothing is measured while it is closed.
 */
export default {
  name: 'GalvoPopup',
  compatConfig: { MODE: 3 },
  mixins: [PopupMixin],
  props: {
    /** The laser analysed, by fixture id. */
    fixtureId: {
      type: Number,
      default: null,
    },
  },
  data() {
    return {
      headerData: { title: 'Galvo analysis' },
      feed: null,
      /** Bumped each refresh so the live view reads the meter again. */
      tick: 0,
      capturing: false,
      captureStarted: 0,
      captureSeconds: 0,
      result: null,
      /** Each axis's live acceleration spectrum, `{ share, peakHz }`. */
      spectrum: null,
    };
  },
  computed: {
    fixture() {
      const pool = this.$show && this.$show.fixturePool;
      const fixtures = (pool && pool.fixtures) || [];
      return fixtures.find((fixture) => fixture.id === this.fixtureId) || null;
    },
    readable() {
      return !!this.feed && READABLE.includes(this.feed.protocol);
    },
    protocolName() {
      return (this.feed && PROTOCOL_NAMES[this.feed.protocol]) || '';
    },
    params() {
      return (this.feed && this.feed.params) || {};
    },
    half() {
      return {
        x: (Number(this.params.scanAngleH) || 50) / 2,
        y: (Number(this.params.scanAngleV) || 50) / 2,
      };
    },
    refs() {
      return referencesFor(this.params);
    },
    sourceText() {
      const f = this.feed;
      if (!f) return '';
      let text = this.protocolName;
      if (f.service !== null) text += ` service ${f.service}`;
      if (f.address) text += ` at ${f.address}`;
      return f.via ? `Thru from ${f.via}: ${text}` : text;
    },
    ratingText() {
      const r = this.refs;
      const rate = this.meterRate;
      const now = rate ? `${Math.round(rate).toLocaleString()} pps now, ` : '';
      return `${now}rated ILDA ${Math.round(r.rate / 1000)}K, scan ${r.scan.x}° × ${r.scan.y}°`;
    },
    meterRate() {
      void this.tick; // eslint-disable-line no-void
      return this.meter ? this.meter.rate : 0;
    },
    live() {
      void this.tick; // eslint-disable-line no-void
      return !!(this.meter && this.meter.history.length);
    },
    /** What the stream this laser reads is doing, while no points arrive. */
    waitingText() {
      void this.tick; // eslint-disable-line no-void
      const f = this.feed;
      if (!f) return '';
      let name = this.protocolName;
      if (f.service !== null) name += ` service ${f.service}`;
      const row = LaserStream.report().find((r) => r.protocol === f.protocol
        && (r.address || null) === (f.address || null)
        && (r.service === undefined ? null : r.service) === f.service);
      if (!row || !row.received) {
        return `Waiting for points on ${name}: nothing has arrived there since Beam started.`;
      }
      return `Waiting for points on ${name}: it has stopped sending.`;
    },
    /** The worst of the last second, per axis. */
    recent() {
      void this.tick; // eslint-disable-line no-void
      const bins = this.meter ? this.meter.history.slice(-LIVE_BINS) : [];
      const out = {};
      ['x', 'y'].forEach((k) => {
        out[k] = {
          acc: Math.max(0, ...bins.map((b) => b[k].acc)),
          step: Math.max(0, ...bins.map((b) => b[k].step)),
          reversals: bins.length ? bins.reduce((s, b) => s + b[k].reversals, 0) / bins.length : 0,
          edge: bins.length ? bins.reduce((s, b) => s + b[k].edge, 0) / bins.length : 0,
          work: bins.reduce((s, b) => s + b[k].work, 0),
        };
      });
      return out;
    },
    cards() {
      const r = this.recent;
      const { refs } = this;
      const spectrum = this.spectrum || { x: { share: 0, peakHz: 0 }, y: { share: 0, peakHz: 0 } };
      const work = r.x.work + r.y.work;
      const xShare = work > 0 ? r.x.work / work : 0.5;
      const axes = ['x', 'y'];
      const acc = axes.map((k) => {
        const g = this.live ? grade(r[k].acc, refs[k].ilda, 'acc') : 'none';
        return {
          axis: k,
          grade: g,
          text: percent(r[k].acc / refs[k].ilda.accMax),
          detail: `${accText(r[k].acc)} · LaserOS ${percent(refs[k].laseros.accMax / refs[k].ilda.accMax)}`,
        };
      });
      const step = axes.map((k) => {
        const g = this.live ? grade(r[k].step, refs[k].ilda, 'step') : 'none';
        return {
          axis: k,
          grade: g,
          text: percent(r[k].step / refs[k].ilda.stepMax),
          detail: `${Math.round(r[k].step).toLocaleString()} °/s · LaserOS ${percent(refs[k].laseros.stepMax / refs[k].ilda.stepMax)}`,
        };
      });
      const shiver = axes.map((k) => {
        const g = this.live && r[k].reversals > refs[k].ilda.reversals ? 'warn' : 'ok';
        return {
          axis: k,
          grade: this.live ? g : 'none',
          text: `${Math.round(r[k].reversals).toLocaleString()}/s`,
          detail: `ILDA ${Math.round(refs[k].ilda.reversals).toLocaleString()}/s · `
            + `${percent(spectrum[k].share)} above 2 kHz, most at ${Math.round(spectrum[k].peakHz)} Hz`,
        };
      });
      const range = axes.map((k) => ({
        axis: k,
        grade: 'none',
        text: percent(k === 'x' ? xShare : 1 - xShare),
        detail: `of the work · ${percent(r[k].edge)} of the time past 90% of the scan`,
      }));
      const card = (key, title, note, rows) => ({
        key, title, note, rows, grade: rows.reduce((g, row) => worse(g, row.grade), 'none'),
      });
      return [
        card('acc', 'Starts and stops', 'largest acceleration, % of ILDA', acc),
        card('step', 'Speed', 'largest step, % of ILDA', step),
        card('shiver', 'Shiver', 'direction reversals', shiver),
        card('range', 'Range', 'share of the acceleration', range),
      ];
    },
    /** Thumbs up or down for the capture, and why. */
    judged() {
      const res = this.result;
      if (!res) return { up: true, title: '', lines: [] };
      const v = verdict(res, this.refs);
      const rated = `${Math.round(this.refs.rate / 1000)}K`;
      const lines = v.reasons.map((r) => (r.test === 'peak'
        ? `${r.axis.toUpperCase()} peak acceleration ${percent(r.ratio)} of the pattern's largest`
        : `${r.axis.toUpperCase()} sustained acceleration (RMS, coil heating) `
          + `${percent(r.ratio)} of the pattern's`));
      return {
        up: v.up,
        title: v.up
          ? `No harder on the galvos than the ILDA test pattern at ${rated}`
          : `Harder on the galvos than the ILDA test pattern at ${rated}`,
        lines,
      };
    },
    summary() {
      const res = this.result;
      if (!res) return [];
      const { refs } = this;
      const lines = [];
      ['x', 'y'].forEach((k) => {
        const a = res[k];
        const u = k.toUpperCase();
        lines.push({
          label: `${u} largest acceleration`,
          grade: grade(a.accMax, refs[k].ilda, 'acc'),
          text: `${percent(a.accMax / refs[k].ilda.accMax)} of ILDA (99.9th percentile ${percent(a.acc999 / refs[k].ilda.accMax)}, RMS ${percent(a.accRms / refs[k].ilda.accMax)})`,
        });
        lines.push({
          label: `${u} largest step`,
          grade: grade(a.stepMax, refs[k].ilda, 'step'),
          text: `${percent(a.stepMax / refs[k].ilda.stepMax)} of ILDA (99th percentile ${percent(a.step99 / refs[k].ilda.stepMax)})`,
        });
        lines.push({
          label: `${u} shiver`,
          grade: a.reversals > refs[k].ilda.reversals ? 'warn' : 'ok',
          text: `${Math.round(a.reversals).toLocaleString()} reversals/s (ILDA ${Math.round(refs[k].ilda.reversals).toLocaleString()}), `
            + `${percent(a.shiverShare)} of the energy above 2 kHz, most at ${Math.round(a.peakHz)} Hz`,
        });
        lines.push({
          label: `${u} range`,
          grade: 'none',
          text: `reaches ${percent(a.reach)} of the scan, ${percent(a.atEdge)} of the time past 90%`,
        });
      });
      lines.push({
        label: 'Work split',
        grade: 'none',
        text: `X ${percent(res.xShare)}, Y ${percent(1 - res.xShare)} of the acceleration`,
      });
      return lines;
    },
    eventRows() {
      const res = this.result;
      if (!res) return [];
      return res.events.map((e) => {
        const { ilda } = this.refs[e.axis];
        return {
          axis: e.axis,
          kind: e.kind,
          time: `${e.t.toFixed(3)} s`,
          grade: grade(e.acc, ilda, 'acc'),
          text: `${percent(e.acc / ilda.accMax)} of ILDA · ${accText(e.acc)}`,
        };
      });
    },
  },
  watch: {
    modelValue(value) {
      if (value) this.open();
      else this.closeDown();
    },
    fixtureId() {
      if (this.modelValue) this.open();
    },
  },
  beforeUnmount() {
    this.closeDown();
  },
  methods: {
    /** Taps the laser's input and starts the live view. */
    open() {
      this.closeDown();
      this.result = null;
      readAxisColours();
      this.connect();
      this.timer = setInterval(() => this.refresh(), 250);
    },
    /** Stops tapping; nothing is measured while the window is closed. */
    closeDown() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      if (this.untap) this.untap();
      this.untap = null;
      this.meter = null;
      this.capturing = false;
    },
    /** Follows the laser's input, tapping a new stream when it changes. */
    connect() {
      const feed = this.fixture && Laser.inputFeedFor ? Laser.inputFeedFor(this.fixture) : null;
      const key = feed ? `${feed.protocol}@${feed.address}#${feed.service}` : null;
      if (key === this.feedKey && this.meter) {
        this.feed = feed;
        return;
      }
      if (this.untap) this.untap();
      this.untap = null;
      this.feedKey = key;
      this.feed = feed;
      this.meter = null;
      this.capturing = false;
      if (!feed || !READABLE.includes(feed.protocol)) return;
      this.meter = new GalvoMeter(this.half);
      this.untap = LaserStream.tap(feed.protocol, feed.address, feed.service, (rate, points) => {
        if (this.meter) this.meter.push(rate, points);
      });
    },
    refresh() {
      this.refreshCount = (this.refreshCount || 0) + 1;
      if (this.refreshCount % 4 === 0) this.connect();
      if (this.meter && this.meter.history.length) this.spectrum = this.meter.liveSpectrum();
      if (this.capturing) this.captureSeconds = (Date.now() - this.captureStarted) / 1000;
      this.tick += 1;
      this.$nextTick(() => this.drawGraphs());
    },
    startCapture() {
      if (!this.meter) return;
      this.result = null;
      this.meter.startCapture();
      this.capturing = true;
      this.captureStarted = Date.now();
      this.captureSeconds = 0;
    },
    stopCapture() {
      if (!this.meter) return;
      const capture = this.meter.stopCapture();
      this.capturing = false;
      this.result = capture ? Object.freeze(analyse(capture, this.half)) : null;
      this.$nextTick(() => this.drawTimeline());
    },
    canvasFor(key) {
      const ref = this.$refs[`graph_${key}`];
      return Array.isArray(ref) ? ref[0] : ref;
    },
    /** One graph per card: each axis as a share of its ILDA largest. */
    drawGraphs() {
      const { meter } = this;
      if (!meter) return;
      const { refs } = this;
      const { history } = meter;
      const series = {
        acc: (b, k) => b[k].acc / refs[k].ilda.accMax,
        step: (b, k) => b[k].step / refs[k].ilda.stepMax,
        shiver: (b, k) => b[k].reversals / refs[k].ilda.reversals,
        range: (b, k) => b[k].edge,
      };
      const marks = {
        acc: (k) => ({
          dash: refs[k].ilda.acc99 / refs[k].ilda.accMax,
          dot: refs[k].laseros.accMax / refs[k].ilda.accMax,
        }),
        step: (k) => ({
          dash: refs[k].ilda.step99 / refs[k].ilda.stepMax,
          dot: refs[k].laseros.stepMax / refs[k].ilda.stepMax,
        }),
        shiver: () => ({}),
        range: () => ({}),
      };
      Object.keys(series).forEach((key) => {
        const canvas = this.canvasFor(key);
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        let top = key === 'range' ? 1 : 1.25;
        history.forEach((b) => ['x', 'y'].forEach((k) => { top = Math.max(top, series[key](b, k) * 1.1); }));
        const yOf = (v) => h - 2 - (v / top) * (h - 4);
        // 100%: the ILDA largest, or for range the whole scan.
        ctx.strokeStyle = COLOURS.ref;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, yOf(1));
        ctx.lineTo(w, yOf(1));
        ctx.stroke();
        ['x', 'y'].forEach((k) => {
          const m = marks[key](k);
          ctx.strokeStyle = COLOURS[k];
          ctx.globalAlpha = 0.5;
          if (m.dash) {
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(0, yOf(m.dash));
            ctx.lineTo(w, yOf(m.dash));
            ctx.stroke();
          }
          if (m.dot) {
            ctx.setLineDash([1, 3]);
            ctx.beginPath();
            ctx.moveTo(0, yOf(m.dot));
            ctx.lineTo(w, yOf(m.dot));
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.setLineDash([]);
          ctx.beginPath();
          const step = w / Math.max(1, meter.historyBins - 1);
          const start = meter.historyBins - history.length;
          history.forEach((b, i) => {
            const x = (start + i) * step;
            const y = yOf(series[key](b, k));
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          });
          ctx.stroke();
        });
      });
    },
    /** The capture's worst acceleration per 10 ms, with the worst moments numbered. */
    drawTimeline() {
      const canvas = this.$refs.timeline;
      const res = this.result;
      if (!canvas || !res) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const { refs } = this;
      let top = 1.25;
      res.timeline.forEach((b) => {
        top = Math.max(top, (b.x / refs.x.ilda.accMax) * 1.1, (b.y / refs.y.ilda.accMax) * 1.1);
      });
      const yOf = (v) => h - 14 - (v / top) * (h - 18);
      const xOf = (t) => (t / Math.max(res.seconds, 0.01)) * w;
      ctx.fillStyle = COLOURS.grid;
      for (let s = 1; s < res.seconds; s += 1) ctx.fillRect(xOf(s), 0, 1, h - 12);
      ctx.strokeStyle = COLOURS.ref;
      ctx.beginPath();
      ctx.moveTo(0, yOf(1));
      ctx.lineTo(w, yOf(1));
      ctx.stroke();
      ['x', 'y'].forEach((k) => {
        ctx.strokeStyle = COLOURS[k];
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        const dash = refs[k].ilda.acc99 / refs[k].ilda.accMax;
        ctx.moveTo(0, yOf(dash));
        ctx.lineTo(w, yOf(dash));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.beginPath();
        res.timeline.forEach((b, i) => {
          const x = xOf(b.t);
          const y = yOf(b[k] / refs[k].ilda.accMax);
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      });
      ctx.fillStyle = '#fff';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      res.events.forEach((e, i) => {
        const v = e.acc / refs[e.axis].ilda.accMax;
        ctx.fillText(String(i + 1), xOf(e.t), Math.max(10, yOf(v) - 4));
      });
      ctx.fillStyle = COLOURS.ref;
      ctx.textAlign = 'left';
      for (let s = 0; s < res.seconds; s += Math.max(1, Math.ceil(res.seconds / 10))) {
        ctx.fillText(`${s} s`, xOf(s) + 2, h - 2);
      }
    },
  },
};
</script>

<style scoped>
.body {
  padding: 16px;
  width: 940px;
  max-width: 96vw;
  max-height: 86vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--secondary-lighter);
}
.source_row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.source {
  font-family: Roboto-Medium, sans-serif;
}
.rating,
.legend,
.detail,
.card_note {
  font-size: 11px;
  color: var(--secondary-lighter-alt);
}
.recording {
  color: #ff5a5a;
  font-family: Roboto-Medium, sans-serif;
}
.legend {
  margin: 0;
}
.cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.card {
  background: var(--primary-dark-alt);
  border: 1px solid var(--primary-dark);
  border-left: 4px solid var(--secondary-dark);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.card.ok { border-left-color: #3fae5a; }
.card.warn { border-left-color: #e0a020; }
.card.bad { border-left-color: #e04545; }
.card_head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.card_title {
  font-family: Roboto-Medium, sans-serif;
  font-size: 13px;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--secondary-dark);
  align-self: center;
}
.ok > .dot, .ok > .card_head > .dot { background: #3fae5a; }
.warn > .dot, .warn > .card_head > .dot { background: #e0a020; }
.bad > .dot, .bad > .card_head > .dot { background: #e04545; }
.axis_row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.axis {
  width: 12px;
  font-family: Roboto-Medium, sans-serif;
}
.axis.x, .legend .x { color: var(--axis-x-field); }
.axis.y, .legend .y { color: var(--axis-y-field); }
.value {
  width: 64px;
  font-size: 18px;
  font-family: Roboto-Medium, sans-serif;
  text-align: right;
}
.value.warn { color: #e0a020; }
.value.bad { color: #e04545; }
.graph {
  width: 100%;
  height: 90px;
  background: rgba(0, 0, 0, 0.25);
}
.section {
  margin: 8px 0 0;
  font-size: 13px;
  font-family: Roboto-Medium, sans-serif;
}
.verdict {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  background: var(--primary-dark-alt);
  border-left: 4px solid #3fae5a;
}
.verdict.down {
  border-left-color: #e04545;
}
.thumb {
  font-size: 32px;
  line-height: 1;
}
.verdict_text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.verdict_title {
  font-family: Roboto-Medium, sans-serif;
  font-size: 14px;
}
.verdict_reason {
  font-size: 12px;
  color: #e04545;
}
.verdict_basis {
  font-size: 11px;
  color: var(--secondary-lighter-alt);
}
.summary,
.events {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}
.summary_row,
.event_row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.summary_label {
  width: 170px;
}
.summary_row.warn .summary_value,
.event_row.warn .event_value { color: #e0a020; }
.summary_row.bad .summary_value,
.event_row.bad .event_value { color: #e04545; }
.timeline {
  width: 100%;
  height: 140px;
  background: rgba(0, 0, 0, 0.25);
}
.event_number {
  width: 18px;
  text-align: right;
  color: var(--secondary-lighter-alt);
}
.event_time {
  width: 70px;
}
.event_kind {
  width: 120px;
}
</style>
