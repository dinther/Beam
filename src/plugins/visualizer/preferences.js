/**
 * @file Application preferences.
 *
 * Settings that belong to the installation rather than to a show: how the
 * scene is rendered, which reference objects are drawn. They persist to their
 * own file in the application data directory, so opening someone else's show
 * does not rearrange your workspace, and your workspace does not travel inside
 * a file you send to someone else.
 *
 * Writes are debounced: these are driven by sliders and checkboxes, and there
 * is no reason to touch the disk on every frame of a drag.
 */

const STORE_NAME = 'preferences';
const SAVE_DELAY = 400;

const DEFAULTS = {
  /**
   * The NDI sender the scene draws its video from, by name.
   *
   * A **setting, not show data**, and the distinction is the whole reason it is
   * here: a connector's rectangle describes the design and travels in the
   * `.beam`, while "DEV1 (MadMapper - Video-Output-1)" is a fact about one
   * machine. Opening a show on another computer is the normal case.
   *
   * Restored on startup, so a project full of video panels comes up connected
   * instead of black until someone opens the Video inputs window. Reconnecting to a
   * sender the user themselves chose here is not opening a receiver behind
   * their back -- it is honouring the setting, the same way Art-Net input
   * being enabled is honoured.
   */
  videoSource: '',
  /**
   * Which NDI sender fills each NDI input on this machine, by the input's
   * uid. A sender's name means nothing on another computer, so this is a
   * setting, not show data. `videoSource` above is read once, to bind the
   * input an older show opens with.
   */
  videoBindings: {},
  globalFoggingState: 1,
  /**
   * Haze intensity, as a percentage.
   *
   * Half, not full. Full is a genuinely thick room -- the sort
   * that swallows a beam within a few metres -- and it is a poor thing to meet
   * first: everything looks soft and nothing looks like it is throwing light.
   * Fifty reads as hazed without deciding the whole scene.
   *
   * Only affects a fresh install; a stored setting wins.
   */
  globalFoggingDensity: 50,
  /** Width of one haze feature, in metres. Size, not amount. */
  globalFoggingScale: 10,
  /**
   * How fast the haze field churns, as a percentage.
   *
   * Well above still. Still air reads as a texture painted on the
   * scene rather than as something the beams are moving through, and the
   * churn is most of what sells it as air at all.
   *
   * Only affects a fresh install; a stored setting wins.
   */
  globalFoggingTurbulences: 33,
  /** Multiplier on the haze's travel and churn speed, as a percentage. */
  globalFoggingSpeed: 100,
  /**
   * House light with the house lights up, in lux on a white floor. The scene
   * keeps two, because looking at a rig and looking at a show want different
   * rooms, and the one you are not in should not have to be dialled back.
   */
  houseLuxUp: 300,
  /** House light with the house lights down, in lux on a white floor. */
  houseLuxDown: 6,
  /**
   * Camera exposure with the house lights up and down, as EV at ISO 100. A
   * lit room and a dark show want different exposures; each is fixed.
   */
  houseEVUp: 7,
  houseEVDown: 6.5,
  /** Which of the two is in force. */
  houseLights: true,
  /** Whether the window stays above other applications. */
  stayOnTop: false,
  /** Whether glossy surfaces reflect what is on screen. */
  reflections: true,
  /**
   * Environment image lighting the room, one per house-lights state.
   *
   * A file name in `Library/Environments`, or one of the built-in rooms:
   * `'room'` for the procedural studio three ships, `'venue'` for a dark room
   * lit mostly from the floor, or `'none'` for no bounce at all. A name rather
   * than a path so the setting survives the library moving between machines.
   *
   * Both default to the built-in room.
   */
  environmentHouseOn: 'room',
  /** Environment image with the house lights down. */
  environmentHouseOff: 'room',
  /**
   * Grid spacing, in metres, and the distance the gizmo snaps by. One number
   * for all three axes: a grid that reads as squares and a snap that lands on
   * the lines you can see are the same setting wearing two hats.
   */
  snapSpacing: 0.5,
  /** Whether the gizmo snaps at all. */
  snapEnabled: true,
  showGrid: true,
  /**
   * How strongly the reference grid draws, 0 to 1.
   *
   * A setting rather than a constant because what reads as "subtle" depends on
   * the background it is drawn against, and that is a colour the user picks.
   */
  gridOpacity: 0.4,
  /**
   * Grid line width in pixels. Under 1 the lines get fainter rather than
   * narrower, because a line cannot be drawn thinner than a pixel.
   */
  gridLineWidth: 0.3,
  showAxes: true,
  /** Whether the frame timings and the shader tuning panel are on screen. */
  debug: false,
  /**
   * What sender mode speaks: `'sacn'` (multicast) or `'artnet'`. The mode
   * itself is never stored -- every launch receives -- but the protocol and
   * target are facts about this machine's rig.
   */
  dmxSendProtocol: 'sacn',
  /** Where Art-Net goes in sender mode; broadcast when empty. */
  dmxSendTarget: '',
  /** Scene background, as a hex string. Matches SceneManager's own default. */
  backgroundColor: '#0C0D0A',
  /**
   * The studio recording settings: frame size, rate, quality and whether the
   * desktop audio goes in. Kept here rather than in the show because they are
   * about this machine's output; see `studio.js`.
   */
  studioFrameWidth: 1920,
  studioFrameHeight: 1080,
  studioFps: 30,
  studioQuality: 'medium',
  studioRecordAudio: true,
};

let values = { ...DEFAULTS };
let saveTimer = null;
let loaded = false;

/** Whether a native store is present, i.e. running under Electron. */
function available() {
  return typeof window !== 'undefined' && !!window.jsonStore;
}

/**
 * Loads preferences from disk, falling back to defaults.
 *
 * @async
 * @returns {Object} the loaded preferences
 */
async function load() {
  if (available()) {
    const stored = await window.jsonStore.read(STORE_NAME);
    if (stored) values = { ...DEFAULTS, ...stored };
  }
  loaded = true;
  return values;
}

/**
 * What is worth writing down: everything that differs from the default.
 *
 * Writing the merged set would write every default the first time anything
 * was saved -- and a stored value always beats a default, so no later default
 * could ever reach that installation again.
 *
 * A value the user chose that happens to equal the default is left out too, so
 * it would follow the default if that ever moved. That is the trade for a file
 * that only records decisions.
 *
 * Keys the defaults do not know about are kept as they are: they belong to a
 * version that did know, and dropping them would lose that setting on a
 * downgrade.
 *
 * @returns {Object} the settings to store
 */
function departures() {
  const changed = {};
  Object.keys(values).forEach((key) => {
    if (values[key] !== DEFAULTS[key]) changed[key] = values[key];
  });
  return changed;
}

/** Queues a write, collapsing rapid changes into one. */
function save() {
  // Before the first load a write would persist defaults over whatever is on
  // disk, so nothing is saved until the stored values are actually in hand.
  if (!loaded || !available()) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    window.jsonStore.write(STORE_NAME, JSON.stringify(departures(), null, 2));
  }, SAVE_DELAY);
}

/**
 * Writes any pending change immediately.
 *
 * Saving is debounced because these are driven by sliders, which is right
 * until something is about to take the page away -- reloading for a new
 * project throws away a queued write, and the setting silently reverts. Anyone
 * changing a preference and then reloading has to wait for this.
 *
 * @async
 * @returns {Promise} resolved once the file is written
 */
async function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!loaded || !available()) return;
  await window.jsonStore.write(STORE_NAME, JSON.stringify(departures(), null, 2));
}

/**
 * @param {String} key
 * @returns {*} the stored value, or its default
 */
/**
 * Puts every preference, debug tuning included, back to its default and
 * writes the empty file at once. Nothing reapplies the defaults here: the
 * caller reloads, so every module starts from its own constants.
 *
 * @returns {Promise}
 */
async function reset() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  values = { ...DEFAULTS };
  if (!available()) return;
  await window.jsonStore.write(STORE_NAME, JSON.stringify({}, null, 2));
}

function get(key) {
  return key in values ? values[key] : DEFAULTS[key];
}

/**
 * @param {String} key
 * @param {*} value
 */
function set(key, value) {
  if (values[key] === value) return;
  values[key] = value;
  save();
}

/** @returns {Object} a copy of every preference */
function all() {
  return { ...values };
}

export default {
  load, get, set, all, flush, reset, DEFAULTS,
};
