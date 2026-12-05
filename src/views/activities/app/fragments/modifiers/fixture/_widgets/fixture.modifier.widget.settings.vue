<template>
  <uk-widget
    class="fixture_settings"
    dockable
    :header="headerShown"
  >
    <uk-flex
      v-if="fixture"
      ref="body"
      :gap="8"
      col
      class="fixture_settings_body"
      @scroll="rememberScroll"
    >
      <uk-flex
        v-if="!many"
        :gap="8"
      >
        <uk-txt-input
          v-model.lazy="name"
          style="flex: 1"
          label="Name"
        />
      </uk-flex>
      <span
        v-if="many"
        class="hint"
      >{{ targets.length }} fixtures of one model: a field shows * where they differ, and
        what you set is written to all of them. Addresses and names are set one
        fixture at a time.</span>
      <uk-flex
        v-if="!many"
        :gap="8"
      >
        <uk-num-input
          v-model.lazy="universe"
          style="width: 70px"
          class="field"
          label="Universe"
          :min="0"
          :max="32767"
        />
        <uk-num-input
          v-model.lazy="channel"
          style="width: 70px"
          class="field"
          label="Channel"
          :min="1"
          :max="512"
        />
        <uk-txt-input
          v-show="lastAddress"
          :model-value="lastAddress"
          readonly
          style="flex: 1"
          label="Ends at"
        />
      </uk-flex>
      <uk-checkbox
        v-show="canSpan"
        v-model="universeAligned"
        :mixed="alignedMixed"
        label="Prevent cross universe pixels"
      />
      <uk-txt-input
        v-model="fixture.model"
        readonly
        label="Model"
      />
      <uk-select-input
        v-if="fixture.modeIndex != null"
        :model-value="modeShown"
        label="Mode"
        :options="modeOptions"
        @input="pickMode"
      />
      <uk-num-input
        v-if="hasManualFocus"
        :mixed="focusMixed"
        :model-value="fixture.focusDistance"
        style="width: 92px"
        label="Focus at (m)"
        :precision="1"
        :min="2.5"
        :max="100"
        @update:model-value="writeFocus"
      />
      <uk-num-input
        v-if="handTiltRange"
        :mixed="handTiltMixed"
        :model-value="fixture.handTilt"
        style="width: 92px"
        label="Tilt (°)"
        :precision="0"
        :min="handTiltRange[0]"
        :max="handTiltRange[1]"
        @update:model-value="writeHandTilt"
      />
      <uk-button
        v-if="hasSwappableWheels"
        label="Gobos and discs…"
        @click="editWheels"
      />

      <!-- A video device's own settings live here because they belong to
           *this* placement, and a
           fixture's placement settings are what this widget is. The Model
           widget beside it is profile-scoped -- it speaks for every device of
           the model -- so a projector's throw *range* belongs there and its
           throw ratio belongs here. Every row shows whether or not a channel
           drives it: most projectors and most displays have no DMX at all,
           plenty have a couple of channels and nothing else, and the panel
           must not change shape between them. -->
      <template v-if="device">
        <!-- Optics only for a projector: a screen has no lens to zoom or
             shift. Everything below is shared, because a source, a dimmer and
             a blank mean the same thing to both. -->
        <template v-if="isProjector">
          <span class="section_label">Optics</span>
          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-num-input
              v-show="byHand('zoom')"
              :mixed="isMixed('zoom')"
              :model-value="read('zoom')"
              style="width: 92px"
              label="Throw ratio"
              :precision="2"
              :min="device.range.min"
              :max="device.range.max"
              :disabled="!device.zooms"
              @update:model-value="writeDevice('zoom', $event)"
            />
            <span class="hint">{{ throwHint }}</span>
          </uk-flex>

          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-num-input
              v-show="byHand('shiftH')"
              :mixed="isMixed('shiftH')"
              :model-value="read('shiftH')"
              style="width: 92px"
              label="Shift H %"
              :precision="1"
              :min="-device.shiftLimitH"
              :max="device.shiftLimitH"
              :disabled="!device.shiftLimitH"
              @update:model-value="writeDevice('shiftH', $event)"
            />
            <uk-num-input
              v-show="byHand('shiftV')"
              :mixed="isMixed('shiftV')"
              :model-value="read('shiftV')"
              style="width: 92px"
              label="Shift V %"
              :precision="1"
              :min="-device.shiftLimitV"
              :max="device.shiftLimitV"
              :disabled="!device.shiftLimitV"
              @update:model-value="writeDevice('shiftV', $event)"
            />
          </uk-flex>

          <!-- Per edge, because the end machine of an array ramps on its inner
               edge only: ramping both would fade the outside of the picture
               against nothing. No DMX, because a blend is set once when the rig
               is built and never ridden from a desk. -->
          <span class="section_label">Soft edge %</span>
          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-num-input
              :mixed="isMixed('blendLeft')"
              :model-value="read('blendLeft')"
              style="width: 72px"
              label="Left"
              :precision="1"
              :min="0"
              :max="45"
              @update:model-value="writeDevice('blendLeft', $event)"
            />
            <uk-num-input
              :mixed="isMixed('blendRight')"
              :model-value="read('blendRight')"
              style="width: 72px"
              label="Right"
              :precision="1"
              :min="0"
              :max="45"
              @update:model-value="writeDevice('blendRight', $event)"
            />
            <uk-num-input
              :mixed="isMixed('blendTop')"
              :model-value="read('blendTop')"
              style="width: 72px"
              label="Top"
              :precision="1"
              :min="0"
              :max="45"
              @update:model-value="writeDevice('blendTop', $event)"
            />
            <uk-num-input
              :mixed="isMixed('blendBottom')"
              :model-value="read('blendBottom')"
              style="width: 72px"
              label="Bottom"
              :precision="1"
              :min="0"
              :max="45"
              @update:model-value="writeDevice('blendBottom', $event)"
            />
          </uk-flex>
        </template>

        <span class="section_label">{{ deviceSectionLabel }}</span>

        <!-- A laser says how it is fed: which protocol it presents itself as,
             and for a DAC which of the machine's addresses it lives at. That
             pair is what decides how many lasers a protocol can carry -- Ether
             Dream and LaserCube name a device by its address alone, so one
             laser each, while IDN offers a named service per laser at one
             address. -->
        <!-- Overrides whatever the laser is fed, as a projector's service test
             does. Several lasers at once is how a rig is aligned. -->
        <uk-flex
          v-if="isLaser"
          :gap="8"
          class="row"
        >
          <uk-select-input
            :model-value="testPatternIndex"
            style="flex: 1"
            label="Test pattern"
            :options="testPatternOptions"
            @input="pickTestPattern"
          />
        </uk-flex>
        <!-- Not for several at once: an address is where one device lives. -->
        <template v-if="isLaser && !many">
          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-select-input
              :model-value="protocolIndex"
              style="flex: 1"
              label="Protocol"
              :options="protocolOptions"
              @input="pickProtocol"
            />
            <uk-select-input
              v-if="usesAddress"
              :model-value="addressIndex"
              style="flex: 1"
              label="Address"
              :options="addressOptions"
              @input="pickAddress"
            />
            <!-- IDN: which service of the unit this laser is. Lasers given
                 the same number draw the same stream. -->
            <uk-num-input
              v-if="usesService"
              :model-value="serviceNumber"
              style="width: 70px"
              label="Service"
              :min="1"
              :max="255"
              @update:model-value="writeService"
            />
          </uk-flex>
          <uk-flex
            v-if="usesStream"
            :gap="8"
            class="row"
          >
            <uk-select-input
              :model-value="sourceIndex"
              style="flex: 1"
              :label="sourceLabel"
              :options="sourceOptions"
              @input="pickSource"
            />
          </uk-flex>
          <!-- The standalone list: the user's ILDA files, as a laser's memory
               card holds them, managed in the Clip list window. The number is
               what a Clip channel picks. -->
          <template v-if="usesClips">
            <uk-flex
              :gap="6"
              class="row clip_controls"
            >
              <uk-select-input
                :model-value="clipIndex"
                style="flex: 1"
                label="Clip"
                :options="clipOptions"
                @input="pickClip"
              />
              <uk-button
                label="Edit clip list…"
                @click="editClips"
              />
            </uk-flex>
          </template>
          <span class="hint">{{ inputStatus }}</span>
          <!-- How hard the input stream is on the galvos. -->
          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-button
              label="Galvo analysis…"
              @click="openGalvo"
            />
          </uk-flex>
        </template>

        <uk-flex
          v-if="!isLaser && !isStrobe"
          :gap="8"
          class="row level"
        >
          <uk-select-input
            v-show="byHand('source')"
            :key="`source-${sourceListKey}`"
            :model-value="sourceIndex"
            style="flex: 1"
            label="Input"
            :options="sourceOptions"
            @input="pickSource"
          />
          <button
            v-show="byHand('source')"
            type="button"
            class="more_button"
            title="Edit this input"
            @click="editInput"
          >
            …
          </button>
        </uk-flex>

        <!-- What the panel, its processor or the projector does to the picture
             it receives. A row the definition fixes is hidden. -->
        <uk-flex
          v-if="isScreen && showsAny(['rotation', 'mirrorH', 'mirrorV'])"
          :gap="8"
          class="row level"
        >
          <uk-select-input
            v-show="byHand('rotation')"
            :model-value="rotationIndex"
            style="flex: 1"
            label="Rotation"
            :options="rotationOptions"
            @input="pickRotation"
          />
          <uk-checkbox
            v-show="byHand('mirrorH')"
            :mixed="isMixed('mirrorH')"
            :model-value="!!read('mirrorH')"
            label="Mirror H"
            @update:model-value="writeDevice('mirrorH', $event)"
          />
          <uk-checkbox
            v-show="byHand('mirrorV')"
            :mixed="isMixed('mirrorV')"
            :model-value="!!read('mirrorV')"
            label="Mirror V"
            @update:model-value="writeDevice('mirrorV', $event)"
          />
        </uk-flex>
        <template v-if="isScreen && showsAny(['cropLeft', 'cropRight', 'cropTop', 'cropBottom'])">
          <span class="section_label">Crop px</span>
          <uk-flex
            :gap="8"
            class="row"
          >
            <uk-num-input
              v-show="byHand('cropLeft')"
              :mixed="isMixed('cropLeft')"
              :model-value="read('cropLeft')"
              style="width: 72px"
              label="Left"
              :precision="0"
              :min="0"
              :max="8192"
              @update:model-value="writeDevice('cropLeft', $event)"
            />
            <uk-num-input
              v-show="byHand('cropRight')"
              :mixed="isMixed('cropRight')"
              :model-value="read('cropRight')"
              style="width: 72px"
              label="Right"
              :precision="0"
              :min="0"
              :max="8192"
              @update:model-value="writeDevice('cropRight', $event)"
            />
            <uk-num-input
              v-show="byHand('cropTop')"
              :mixed="isMixed('cropTop')"
              :model-value="read('cropTop')"
              style="width: 72px"
              label="Top"
              :precision="0"
              :min="0"
              :max="8192"
              @update:model-value="writeDevice('cropTop', $event)"
            />
            <uk-num-input
              v-show="byHand('cropBottom')"
              :mixed="isMixed('cropBottom')"
              :model-value="read('cropBottom')"
              style="width: 72px"
              label="Bottom"
              :precision="0"
              :min="0"
              :max="8192"
              @update:model-value="writeDevice('cropBottom', $event)"
            />
          </uk-flex>
        </template>
        <uk-flex
          v-if="isScreen && showsAny(['scale', 'pictureZoom'])"
          :gap="8"
          class="row level"
        >
          <uk-select-input
            v-show="byHand('scale')"
            :model-value="scaleIndex"
            style="flex: 1"
            label="Scale"
            :options="scaleOptions"
            @input="pickScale"
          />
          <uk-num-input
            v-show="byHand('pictureZoom')"
            :mixed="isMixed('pictureZoom')"
            :model-value="read('pictureZoom')"
            style="width: 92px"
            label="Zoom %"
            :precision="0"
            :min="25"
            :max="400"
            @update:model-value="writeDevice('pictureZoom', $event)"
          />
        </uk-flex>

        <!-- A strobe's lamp: how it flashes, how bright, what colour. A fixed
             parameter is baked in the profile and dropped; a driven one is
             greyed and holds the live DMX value. -->
        <template v-if="isStrobe">
          <uk-flex
            :gap="6"
            class="control_wrap"
          >
            <uk-select-input
              v-show="byHand('mode')"
              :model-value="strobeModeIndex"
              style="flex: 1 1 96px; min-width: 96px"
              label="Mode"
              :options="strobeModeOptions"
              @input="pickStrobeMode"
            />
            <uk-num-input
              v-show="byHand('rate')"
              :mixed="isMixed('rate')"
              :model-value="Number(read('rate')) || 0"
              style="flex: 1 1 72px; min-width: 72px"
              label="Rate Hz"
              :precision="1"
              :min="strobeRateRange.min"
              :max="strobeRateRange.max"
              @update:model-value="writeDevice('rate', $event)"
            />
            <uk-num-input
              v-show="byHand('duration')"
              :mixed="isMixed('duration')"
              :model-value="Math.round(read('duration') || 0)"
              style="flex: 1 1 72px; min-width: 72px"
              label="Duration ms"
              :precision="0"
              :min="strobeDurationRange.min"
              :max="strobeDurationRange.max"
              @update:model-value="writeDevice('duration', $event)"
            />
          </uk-flex>
          <uk-flex
            :gap="6"
            class="control_wrap"
          >
            <uk-num-input
              v-show="byHand('dimmer')"
              :mixed="isMixed('dimmer')"
              :model-value="Math.round(read('dimmer') || 0)"
              style="flex: 1 1 72px; min-width: 72px"
              label="Dimmer %"
              :precision="0"
              :min="0"
              :max="100"
              @update:model-value="writeDevice('dimmer', $event)"
            />
            <uk-checkbox
              v-show="byHand('blinder')"
              :mixed="isMixed('blinder')"
              :model-value="!!read('blinder')"
              label="Blinder"
              @update:model-value="writeDevice('blinder', $event)"
            />
            <uk-button
              label="Flash"
              @click="fireStrobe"
            />
          </uk-flex>
          <!-- A scroller: where the string stands. A whole number is one gel;
               a half is two, side by side across the lamp. The caption says
               which. -->
          <uk-flex
            v-if="device.usesScroller && byHand('gel')"
            :gap="6"
            class="control_wrap"
          >
            <uk-num-input
              :mixed="isMixed('gel')"
              :model-value="device.gelPosition"
              style="flex: 0 1 80px; min-width: 72px"
              label="Scroller"
              :precision="1"
              :min="1"
              :max="device.gels.length"
              @update:model-value="writeDevice('gel', $event)"
            />
            <span class="hint">{{ strobeGelName }}</span>
          </uk-flex>
          <uk-flex
            v-if="device.mixesColour"
            :gap="6"
            class="control_wrap"
          >
            <uk-num-input
              v-for="hue in ['red', 'green', 'blue']"
              v-show="byHand(hue)"
              :key="hue"
              :mixed="isMixed(hue)"
              :model-value="Math.round(read(hue) || 0)"
              style="flex: 1 1 56px; min-width: 56px"
              :label="hue.charAt(0).toUpperCase() + hue.slice(1)"
              :precision="0"
              :min="0"
              :max="100"
              @update:model-value="writeDevice(hue, $event)"
            />
          </uk-flex>
        </template>

        <!-- Projector and display: a plain dimmer and blank. A laser carries a
             fuller output stage, below, so its dimmer lives there instead. -->
        <uk-flex
          v-if="!isLaser && !isStrobe"
          :gap="8"
          class="row"
        >
          <uk-num-input
            v-show="byHand('dimmer')"
            :mixed="isMixed('dimmer')"
            :model-value="Math.round(read('dimmer') || 0)"
            style="width: 92px"
            label="Dimmer %"
            :precision="0"
            :min="0"
            :max="100"
            @update:model-value="writeDevice('dimmer', $event)"
          />
          <uk-checkbox
            v-show="byHand('shutter')"
            :mixed="isMixed('shutter')"
            :model-value="!!read('shutter')"
            :label="isProjector ? 'Shutter open' : 'Picture on'"
            @update:model-value="writeDevice('shutter', $event)"
          />
        </uk-flex>

        <!-- A laser's output stage: what it lays over the DAC's stream, grouped
             and laid out across so it is not one tall column. A fixed parameter
             is baked in the profile and dropped from the panel, and a group with
             nothing left is dropped whole; a driven one is greyed and holds the
             live DMX value; an adjustable one is yours to set here. -->
        <template v-if="isLaser">
          <template
            v-for="group in laserGroups"
            :key="group.label"
          >
            <span
              v-if="groupShown(group)"
              class="section_label"
            >{{ group.label }}</span>
            <!-- Lines are declared, not left to wrap: which fields sit together
                 is a statement about what they are -- the two scales, then the
                 two positions -- and letting flex decide put them wherever the
                 widget's width happened to break. -->
            <uk-flex
              v-for="(line, at) in group.lines"
              v-show="line.some((row) => byHand(row.key))"
              :key="`${group.label}-${at}`"
              :gap="6"
              class="control_wrap"
            >
              <uk-num-input
                v-for="row in line"
                v-show="byHand(row.key)"
                :key="row.key"
                :mixed="isMixed(row.key)"
                :model-value="Math.round(read(row.key) || 0)"
                :style="{ flex: `1 1 ${row.basis}px`, minWidth: `${row.basis}px` }"
                :label="row.label"
                :precision="0"
                :min="row.min"
                :max="row.max"
                @update:model-value="writeDevice(row.key, $event)"
              />
            </uk-flex>
            <uk-flex
              v-if="(group.shutter && byHand('shutter'))
                || (group.toggles || []).some((toggle) => byHand(toggle.key))"
              :gap="6"
              class="control_wrap"
            >
              <uk-checkbox
                v-if="group.shutter && byHand('shutter')"
                :mixed="isMixed('shutter')"
                :model-value="!!read('shutter')"
                label="Shutter open"
                @update:model-value="writeDevice('shutter', $event)"
              />
              <!-- A mounting flip is a picture, not a sentence: the icon turns
                   over with the field it controls, so the button shows what it
                   does and not merely whether it is on. -->
              <button
                v-for="toggle in (group.toggles || [])"
                v-show="byHand(toggle.key)"
                :key="toggle.key"
                type="button"
                class="icon_toggle"
                :class="[`axis_${toggle.axis}`, { on: !!read(toggle.key) }]"
                :title="toggle.label"
                :aria-label="toggle.label"
                :aria-pressed="!!read(toggle.key)"
                @click="writeDevice(toggle.key, !read(toggle.key))"
              >
                <uk-icon :name="toggle.icon" />
              </button>
            </uk-flex>
          </template>
        </template>
      </template>

      <!-- A library fixture's channels, driveable by hand.
           Here rather than beside the channel map in the Model widget, because
           that widget is profile-scoped -- "applies to every one in the show" --
           and a channel value belongs to this placement. The map there says
           what the model answers to; this says what this one is set to. -->
      <template v-if="handChannels.length">
        <uk-flex
          :gap="8"
          class="channel_head"
        >
          <span class="section_label">DMX Channels</span>
          <span style="flex: 1" />
          <!-- The patch sheet: number, address and name, for a spreadsheet or
               a desk. Here because the addresses are this placement's. -->
          <uk-button
            :label="copyLabel"
            @click="copyChannels"
          />
        </uk-flex>
        <span
          v-if="channelHint"
          class="hint"
        >{{ channelHint }}</span>
        <div class="channel_table">
          <table>
            <thead>
              <tr>
                <th class="num">
                  #
                </th>
                <th class="num">
                  Addr
                </th>
                <th>Channel</th>
                <th class="num">
                  DMX
                </th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in handChannels"
                :key="row.index"
              >
                <!-- The fixture's own channel number, as its manual counts. -->
                <td class="num">
                  {{ row.index + 1 }}
                </td>
                <td class="num">
                  {{ row.address }}
                </td>
                <td
                  class="channel_name"
                  :title="row.isFine ? `${row.name} (fine)` : row.name"
                >
                  {{ row.name }}<span
                    v-if="row.isFine"
                    class="fine_tag"
                  >fine</span>
                </td>
                <td class="num">
                  <channel-value-field
                    :model-value="row.value"
                    :mixed="row.mixed"
                    :ranges="channelMaps[row.index] || null"
                    @update:model-value="setChannelValue(row.index, $event)"
                  />
                </td>
                <td
                  class="channel_text"
                  :title="row.text"
                >
                  {{ row.text }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </uk-flex>
  </uk-widget>
</template>

<script>
import { DMX_UNIVERSE_LENGTH } from '@/models/DMX/patch.model';
import { ROTATIONS } from '@/models/DMX/video_input';
import { SCALE_MODES, PICTURE_KEYS } from '@/models/DMX/picture_controls';
import { imageSizeAt } from '@/models/DMX/generic/projector';
import { GENERIC_KINDS } from '@/models/DMX/generic/kinds';
import EventBus from '@/plugins/eventbus';
import LaserStream from '@/plugins/laser_stream';
import Laser from '@/plugins/visualizer/laser';
import {
  SELECTABLE_PROTOCOLS, PROTOCOL_LABELS, CLIPS_PROTOCOL, THRU_PROTOCOL,
} from '@/models/DMX/laser_settings';
import { TEST_PATTERN_IDS, TEST_PATTERN_LABELS, selectedClip } from '@/models/DMX/laser_clips';
import { cardFor } from '@/plugins/visualizer/laser_cards';
import { SHUTTER_MODE_ORDER, SHUTTER_MODE_LABELS } from '@/plugins/visualizer/shutter';
import { formatAddress } from '@/models/DMX/address_format';
import fixtureGuide from '@/models/DMX/fixture_guide';
import gdtfGuide from '@/models/DMX/gdtf/gdtf_guide';
import { channelRanges } from '@/models/DMX/channel_ranges';
import ChannelValueField from './channel.value.field.vue';

/**
 * The Ponk stream list always begins with "first live one", so a laser that
 * has never been pointed at anything still shows something.
 */
const PONK_AUTO = { value: null, label: '— first live stream —' };

/** Protocols that advertise a device, and so need an address to live at. */
const ADDRESSED = ['idn', 'etherdream', 'lasercube'];

/** How often the Ponk stream list is re-read while a laser is shown, in ms. */
const STREAM_POLL_MS = 1000;

/**
 * How often the values are re-read while a patched fixture is shown, in ms.
 *
 * A frame from the wire writes into the fixture outside Vue, so nothing
 * re-renders on its own; this is what makes the byte boxes and the value
 * column follow a running desk. Ten times a second is enough for the eye, and
 * it is one fixture's dozen channels formatted per tick, nowhere near the
 * wire's own rate.
 */
const WIRE_POLL_MS = 100;

/** How long the copy button confirms for, in ms. */
const COPY_FEEDBACK_MS = 1500;

/**
 * Where the panel was scrolled to for each model, by profile key, so any
 * fixture of that model opens where the panel was left: fixtures of one
 * model have the same rows. For the session only.
 */
const scrollByModel = new Map();

/** The action at the bottom of a device's Input list. */
const CREATE_INPUT = 'Create input…';

/** How each scale mode reads in the list. */
const SCALE_NAMES = {
  stretch: 'Stretch', fit: 'Fit', fill: 'Fill', native: 'Native',
};

/** How each rotation reads in the list. */
const ROTATION_NAMES = {
  0: '0°', 90: '90° clockwise', 180: '180°', 270: '90° anticlockwise',
};

export default {
  name: 'FixtureModifierWidgetSettings',
  compatConfig: {
    // or, for full vue 3 compat in this component:
    MODE: 3,
  },
  components: { ChannelValueField },
  props: {
    /**
     * Handle to fixture instance: the one shown, or with several selected the
     * first of them, which answers for what the model is.
     */
    fixture: {
      type: Object,
      default: null,
    },
    /**
     * Every fixture the panel writes to when several of one definition are
     * selected; empty for one.
     */
    fixtures: {
      type: Array,
      default: () => [],
    },
  },
  data() {
    return {
      /**
       * Bumped on a timer while a laser is shown, so a MadMapper output that
       * starts publishing appears in the Source list without a click.
       */
      streamTick: 0,
      streamTimer: null,
      /** Re-reads the values while a patched fixture is shown; see WIRE_POLL_MS. */
      wireTimer: null,
      /** Whether the Copy button is confirming a copy. */
      copied: false,
      /** Bumped on every hand-set channel write, to re-read the values. */
      channelRevision: 0,
      /** The machine's bindable addresses, read once from the main process. */
      laserAddresses: [],
      /** What the running devices report, refreshed on the same tick. */
      laserDevices: [],
      /**
       * Widget header data
       */
      header: {
        title: 'Fixture Settings',
        icon: 'wrench',
      },
      /**
       * Bumped on every device write, to re-read the settings.
       *
       * They are a plain model, and DMX writes into them from outside Vue
       * entirely, so nothing here re-evaluates on its own. Same staleness the
       * video popup hit reading a frame's size off a class instance.
       */
      deviceRevision: 0,
      /** Bumped to redraw the Input list after its action entry is picked. */
      sourceListKey: 0,
    };
  },
  computed: {
    /**
     * What the panel writes to: the selected fixtures of one definition, or
     * the one fixture.
     *
     * @type {Array}
     */
    targets() {
      if (this.fixtures && this.fixtures.length > 1) return this.fixtures;
      return this.fixture ? [this.fixture] : [];
    },
    /** The ids of the fixtures this panel stands for. */
    targetIds() {
      return this.targets.map((target) => target.id);
    },
    /** Whether the fixture has a gobo or animation wheel to swap images into. */
    hasSwappableWheels() {
      const f = this.fixture;
      return !!(f && f.swappableWheels && f.swappableWheels.length);
    },
    /** Whether the panel stands for several fixtures. */
    many() {
      return this.targets.length > 1;
    },
    headerShown() {
      if (!this.many) return this.header;
      return { ...this.header, title: `${this.header.title} · ${this.targets.length}` };
    },
    /** Whether the selected fixtures run different modes. */
    modeMixed() {
      if (!this.many) return false;
      const first = this.fixture.modeIndex;
      return this.targets.some((target) => target.modeIndex !== first);
    },
    /** The mode list, led by "*" while the fixtures disagree. */
    modeOptions() {
      const names = (this.fixture && this.fixture.modeNames) || [];
      return this.modeMixed ? ['*', ...names] : names;
    },
    modeShown() {
      if (this.modeMixed) return 0;
      return this.fixture ? this.fixture.modeIndex : 0;
    },
    alignedMixed() {
      if (!this.many) return false;
      const first = !!this.fixture.universeAligned;
      return this.targets.some((target) => !!target.universeAligned !== first);
    },
    /**
     * Whether the lens is focused by hand, so the placement holds the focus.
     *
     * @type {Boolean}
     */
    hasManualFocus() {
      return !!(this.fixture && this.fixture.hasManualFocus);
    },
    focusMixed() {
      if (!this.many) return false;
      const first = this.fixture.focusDistance;
      return this.targets.some((target) => target.focusDistance !== first);
    },
    /**
     * The travel of a head tilted by hand, so the placement holds the tilt;
     * null for anything else.
     *
     * @type {Array<Number>|null}
     */
    handTiltRange() {
      return this.fixture ? this.fixture.handTiltRange : null;
    },
    handTiltMixed() {
      if (!this.many) return false;
      const first = this.fixture.handTilt;
      return this.targets.some((target) => target.handTilt !== first);
    },
    /**
     * This projector's placement settings, or null for anything else.
     *
     * @type {Object|null}
     */
    device() {
      return (this.fixture && this.fixture.device) || null;
    },
    /** A screen has no lens, so the Optics rows are a projector's alone. */
    isProjector() {
      return !!(this.fixture && this.fixture.deviceKind === GENERIC_KINDS.PROJECTOR);
    },
    /** A laser carries the output stage below rather than a plain dimmer. */
    isLaser() {
      return !!(this.fixture && this.fixture.deviceKind === GENERIC_KINDS.LASER);
    },
    /** A strobe has no source and no shutter; it has a lamp, below. */
    isStrobe() {
      return !!(this.fixture && this.fixture.deviceKind === GENERIC_KINDS.STROBE);
    },
    /** What the device section is about, by kind. */
    deviceSectionLabel() {
      if (this.isLaser) return 'Input';
      if (this.isStrobe) return 'Lamp';
      return 'Output';
    },
    copyLabel() {
      return this.copied ? 'copied' : 'copy';
    },
    /** What the scroller has in front of the lamp, in words. */
    strobeGelName() {
      // Read through `deviceState`, so a write or a channel re-evaluates it.
      if (!this.isStrobe || !this.device || this.read('gel') === undefined) return '';
      if (this.isMixed('gel')) return '';
      return this.device.gelName;
    },
    /** The strobe's modes, as the select lists them. */
    strobeModeOptions() {
      const labels = SHUTTER_MODE_ORDER.map((mode) => SHUTTER_MODE_LABELS[mode] || mode);
      return this.isMixed('mode') ? ['*', ...labels] : labels;
    },
    strobeModeIndex() {
      if (this.isMixed('mode')) return 0;
      const at = SHUTTER_MODE_ORDER.indexOf(this.read('mode'));
      return at < 0 ? 0 : at;
    },
    /** The rates and flash lengths this strobe's profile allows. */
    strobeRateRange() {
      return this.device && this.device.rateRange ? this.device.rateRange : { min: 0, max: 100 };
    },
    strobeDurationRange() {
      return this.device && this.device.durationRange
        ? this.device.durationRange : { min: 0, max: 5000 };
    },
    /**
     * The laser's output stage, grouped and laid out several across so the
     * panel is not a tall single column. A fixed parameter is dropped from the
     * panel; a driven one is shown greyed, holding the live DMX value.
     *
     * @type {Array}
     */
    laserGroups() {
      // A basis rather than a width: the controls share whatever the widget
      // is, so three colours fit across one row and four geometry fields fall
      // into two, whatever width the widget has.
      const pct = (key, label, min = 0, basis = 88, max = 100) => ({
        key, label, min, max, basis,
      });
      return [
        { label: 'Intensity', lines: [[pct('dimmer', 'Dimmer %')]], shutter: true },
        {
          label: 'Colour %',
          lines: [[
            pct('red', 'Red', 0, 56), pct('green', 'Green', 0, 56), pct('blue', 'Blue', 0, 56),
          ]],
        },
        {
          label: 'Geometry %',
          lines: [
            [pct('xScale', 'X scale', 0, 80), pct('yScale', 'Y scale', 0, 80)],
            [pct('xPos', 'X pos', -100, 80), pct('yPos', 'Y pos', -100, 80)],
          ],
          // Mounting flips sit with the geometry because that is what they are:
          // the field turned over, not the content changed.
          toggles: [
            {
              key: 'mirrorX', label: 'Mirror X', icon: 'flip_x', axis: 'x',
            },
            {
              key: 'mirrorY', label: 'Mirror Y', icon: 'flip_y', axis: 'y',
            },
          ],
        },
        {
          label: 'Playback %',
          lines: [[pct('scanRate', 'Scan rate', 0, 80, 200), pct('speed', 'Speed', 0, 80, 400)]],
        },
      ];
    },
    /**
     * Everything the projector rows show, read in one place.
     *
     * Carrying `projectorRevision` in is what makes a write, or a channel
     * arriving, reach the screen -- see the data property for why.
     *
     * @type {Object|null}
     */
    deviceState() {
      const at = this.deviceRevision;
      const { device } = this;
      if (!device) return null;
      const state = this.deviceSnapshot(device);
      state.at = at;
      // Several fixtures: the first one's values, and which of them the rest
      // do not share.
      state.mixed = new Set();
      if (this.many) {
        this.targets.slice(1).forEach((target) => {
          if (!target.device) return;
          const other = this.deviceSnapshot(target.device);
          Object.keys(other).forEach((key) => {
            if (other[key] !== state[key]) state.mixed.add(key);
          });
        });
      }
      return state;
    },
    /**
     * Every setting the device rows show, from one device.
     *
     * @type {Function}
     */
    deviceSnapshot() {
      return (device) => ({
        zoom: device.value('zoom'),
        shiftH: device.value('shiftH'),
        shiftV: device.value('shiftV'),
        dimmer: device.value('dimmer'),
        shutter: device.value('shutter'),
        source: device.value('source'),
        // How a laser is fed. Absent here, every read would fall back to the
        // default and the Address row would never appear.
        protocol: device.value('protocol'),
        address: device.value('address'),
        // A laser's clip list and the clip playing from it.
        clips: device.value('clips'),
        clip: device.value('clip'),
        testPattern: device.value('testPattern'),
        card: device.value('card'),
        // The laser output stage. Undefined for any device without these, which
        // reads as nothing to show -- the rows are gated on the kind anyway.
        red: device.value('red'),
        green: device.value('green'),
        blue: device.value('blue'),
        xScale: device.value('xScale'),
        yScale: device.value('yScale'),
        xPos: device.value('xPos'),
        yPos: device.value('yPos'),
        // Absent here, `read('mirrorX')` would be undefined: the control would
        // never show its state, and `!undefined` writes true every time, so it
        // could be turned on and never off.
        mirrorX: device.value('mirrorX'),
        mirrorY: device.value('mirrorY'),
        // The strobe's lamp. Undefined for any other device.
        mode: device.value('mode'),
        rate: device.value('rate'),
        duration: device.value('duration'),
        blinder: device.value('blinder'),
        gel: device.value('gel'),
        // A display's or projector's picture: turn, mirrors, crop, scale and
        // zoom. Absent here, every row would read empty -- a zoom showing its
        // minimum, a mirror that a click could only ever turn on.
        ...Object.fromEntries(PICTURE_KEYS.map((key) => [key, device.value(key)])),
      });
    },
    /**
     * The channels this fixture can be driven by hand.
     *
     * Only for fixtures that carry a plain channel list -- a generic device
     * has its own named controls above, and a bar's channels are one thing
     * repeated thousands of times, which is a texture rather than a list.
     */
    /**
     * Each channel's ranges as a map, by channel index, from the profile's
     * own words; null for a channel with none. What the value fields show
     * beside themselves while they move.
     *
     * @type {Array}
     */
    channelMaps() {
      const { fixture } = this;
      if (!fixture || !fixture.OFLData || !fixture.mode) return [];
      if (fixture.fixtureType && fixture._engine) {
        return gdtfGuide(fixture.fixtureType, fixture._engine).channels.map(channelRanges);
      }
      return fixtureGuide(fixture.OFLData, fixture.mode).channels.map(channelRanges);
    },
    handChannels() {
      // Read so a write re-evaluates this; channels are a plain model and DMX
      // writes into them from outside Vue entirely. A device's controls are
      // written the same way, so their revision is read too.
      void this.channelRevision; // eslint-disable-line no-void
      void this.deviceRevision; // eslint-disable-line no-void
      const { fixture } = this;
      if (!fixture || !Array.isArray(fixture.channels)) return [];
      // Several fixtures share a table only when their channels line up,
      // which is one definition in one mode.
      if (this.many) {
        if (this.modeMixed) return [];
        const { length } = fixture.channels;
        if (this.targets.some((target) => !Array.isArray(target.channels)
          || target.channels.length !== length)) return [];
      }
      const byteOf = (target, index) => {
        const channel = target.channels[index];
        return channel && channel.value ? channel.value.DMX : 0;
      };
      return fixture.channels.map((channel, index) => {
        const value = byteOf(fixture, index);
        const mixed = this.many && this.targets.some((target) => byteOf(target, index) !== value);
        return {
          index,
          // Each fixture has its own address, so several show none.
          address: this.many ? '*' : this.addressFor(fixture, index),
          name: channel.name || channel.type || 'Unset',
          isFine: !!channel.isFine,
          value,
          mixed,
          text: mixed ? '' : this.channelValueText(index) || this.rangeTextAt(index, value),
        };
      });
    },
    /**
     * What these fields are, said once rather than per row.
     *
     * Which it is depends on whether anything is driving the fixture, and that
     * is a question about the patch rather than about whether a frame happens
     * to have landed -- a field that changed meaning whenever a console paused
     * would be telling a different story every few seconds.
     */
    channelHint() {
      const { fixture } = this;
      if (!fixture) return '';
      if (this.many) {
        return this.handChannels.length
          ? 'A value set here is written to every selected fixture. Held until DMX arrives.'
          : '';
      }
      // A device's rows say what each byte means beside it; no sentence needed.
      if (fixture.device) return '';
      return fixture.address > -1
        ? 'Held until DMX arrives, then whatever is driving wins.'
        : 'Not patched, so these are the only thing driving this fixture.';
    },
    /** Every video input in the show. */
    videoInputs() {
      return (this.$show && this.$show.videoInputs) || [];
    },
    /** A screen: it turns and mirrors its picture. */
    isDisplay() {
      return !!(this.fixture && this.fixture.deviceKind === GENERIC_KINDS.DISPLAY);
    },
    /** Shows a picture: a display or a projector. */
    isScreen() {
      return this.isDisplay || this.isProjector;
    },
    scaleOptions() {
      const list = SCALE_MODES.map((mode) => SCALE_NAMES[mode]);
      return this.isMixed('scale') ? ['*', ...list] : list;
    },
    scaleIndex() {
      if (this.isMixed('scale')) return 0;
      const at = SCALE_MODES.indexOf(this.read('scale'));
      return at < 0 ? 0 : at;
    },
    rotationOptions() {
      const list = ROTATIONS.map((r) => ROTATION_NAMES[r]);
      return this.isMixed('rotation') ? ['*', ...list] : list;
    },
    rotationIndex() {
      if (this.isMixed('rotation')) return 0;
      const at = ROTATIONS.indexOf(Number(this.read('rotation')) || 0);
      return at < 0 ? 0 : at;
    },
    /** How this laser is fed. */
    protocol() {
      return (this.isLaser && this.read('protocol')) || 'ponk';
    },
    /** Only a laser advertising a device needs an address. */
    usesAddress() {
      return this.isLaser && ADDRESSED.includes(this.protocol);
    },
    /**
     * Ponk has several streams arriving at once to choose between; Thru has
     * the other lasers to take the input of.
     */
    usesStream() {
      return this.isLaser && (this.protocol === 'ponk' || this.protocol === THRU_PROTOCOL);
    },
    /** IDN names a laser by its service on the unit. */
    usesService() {
      return this.isLaser && this.protocol === 'idn';
    },
    /** The service number set by hand, or the one the laser was given. */
    serviceNumber() {
      void this.streamTick; // eslint-disable-line no-void
      const set = Number(this.read('service')) || 0;
      if (set) return set;
      return (Laser.serviceFor && Laser.serviceFor(this.fixture)) || 1;
    },
    sourceLabel() {
      return this.protocol === THRU_PROTOCOL ? 'From laser' : 'Stream';
    },
    /** A laser playing its own clip list. */
    usesClips() {
      return this.isLaser && this.protocol === CLIPS_PROTOCOL;
    },
    /** The laser's clip list, as stored. */
    clips() {
      const list = this.read('clips');
      return Array.isArray(list) ? list : [];
    },
    /** The id of the clip playing: the chosen one, or the first. */
    playingClipId() {
      const clip = selectedClip(this.clips, this.read('clip'));
      return clip ? clip.id : null;
    },
    clipOptions() {
      return this.clips.length
        ? this.clips.map((clip, i) => `${i + 1}  ${clip.name}`)
        : ['— add an ILDA file —'];
    },
    testPatternOptions() {
      const list = TEST_PATTERN_IDS.map((id) => TEST_PATTERN_LABELS[id]);
      return this.isMixed('testPattern') ? ['*', ...list] : list;
    },
    testPatternIndex() {
      if (this.isMixed('testPattern')) return 0;
      const at = TEST_PATTERN_IDS.indexOf(this.read('testPattern'));
      return at < 0 ? 0 : at;
    },
    clipIndex() {
      const at = this.clips.findIndex((clip) => clip.id === this.playingClipId);
      return at < 0 ? 0 : at;
    },
    /**
     * The protocols on offer, plus whatever this laser is already set to --
     * so a show holding a withdrawn one still shows the truth rather than
     * silently reading as something else.
     */
    protocolChoices() {
      const list = [...SELECTABLE_PROTOCOLS];
      if (this.protocol && !list.includes(this.protocol)) list.push(this.protocol);
      return list;
    },
    protocolOptions() {
      return this.protocolChoices.map((key) => PROTOCOL_LABELS[key] || key);
    },
    protocolIndex() {
      const at = this.protocolChoices.indexOf(this.protocol);
      return at < 0 ? 0 : at;
    },
    /**
     * The addresses this laser's device may be bound to.
     *
     * An address being listed is not a promise that a producer will find it --
     * MadMapper's discovery reached this machine's Ethernet address but not its
     * Wi-Fi one. The status line below is what tells the truth about that.
     */
    addressChoices() {
      // The address alone: an interface name does not fit beside it, and a
      // marker on the end of one reads as text that has been cut off.
      const list = this.laserAddresses.map((a) => ({
        value: a.address,
        label: a.address,
      }));
      const bound = this.read('address');
      if (bound && !list.some((a) => a.value === bound)) {
        list.push({ value: bound, label: `${bound} (not on this machine)` });
      }
      return list;
    },
    addressOptions() {
      return this.addressChoices.map((a) => a.label);
    },
    addressIndex() {
      const bound = this.read('address');
      if (!bound) return 0;
      const at = this.addressChoices.findIndex((a) => a.value === bound);
      return at < 0 ? 0 : at;
    },
    /**
     * Every Ponk stream heard -- MadMapper's laser outputs by their own names
     * -- and, if the show binds this laser to a stream nobody is sending right
     * now, that one too, marked, so the binding is visible rather than
     * silently reading as the first live one.
     */
    laserSources() {
      // Read so a tick re-evaluates this; the stream list is not reactive.
      void this.streamTick; // eslint-disable-line no-void
      if (this.protocol === THRU_PROTOCOL) return this.thruSources;
      const list = [
        PONK_AUTO,
        ...LaserStream.ponkStreams().map((s) => ({
          value: `ponk:${s.id}`,
          label: s.live ? s.name : `${s.name} (quiet)`,
        })),
      ];
      const bound = this.device ? this.device.value('source') : null;
      if (typeof bound === 'string' && bound.startsWith('ponk:')
        && !list.some((source) => source.value === bound)) {
        list.push({ value: bound, label: `Ponk stream ${bound.slice(5)} (absent)` });
      }
      return list;
    },
    /**
     * The lasers this one may take the input of, and the one it is set to if
     * that is no longer in the show, marked.
     */
    thruSources() {
      const list = [
        { value: null, label: '— choose a laser —' },
        ...(Laser.thruChoices ? Laser.thruChoices(this.fixture) : []),
      ];
      const bound = this.device ? this.device.value('source') : null;
      if (typeof bound === 'string' && bound.startsWith('laser:')
        && !list.some((source) => source.value === bound)) {
        list.push({ value: bound, label: 'A laser no longer in the show' });
      }
      return list;
    },
    /**
     * The input status, said as Thru from the laser it comes from when it
     * does.
     */
    inputStatus() {
      void this.streamTick; // eslint-disable-line no-void
      if (!this.isLaser || !this.fixture || !Laser.inputStateFor) return '';
      const state = Laser.inputStateFor(this.fixture);
      if (state && state.protocol === THRU_PROTOCOL) {
        return this.read('source')
          ? 'No input: the laser named is fed nothing, is hidden, or takes its input from this one.'
          : 'Choose the laser to take the input of.';
      }
      const base = this.inputStatusOwn;
      return state && state.via ? `Thru from "${state.via}". ${base}` : base;
    },
    /**
     * What this laser's input is doing -- which is the question a "scan"
     * button would have been pressed to ask, answered without one.
     *
     * The renderer answers, from the stream it actually draws: asking here by
     * protocol alone would have every laser on a protocol claim the first live
     * stream on it.
     */
    inputStatusOwn() {
      void this.streamTick; // eslint-disable-line no-void
      if (!this.isLaser || !this.fixture || !Laser.inputStateFor) return '';
      const state = Laser.inputStateFor(this.fixture);
      if (!state) return '';
      // A device that never started -- a port another program owns, most often
      // -- is the answer whatever else the streams say.
      if (state.mode === 'off' && !state.test) return 'Off by the Mode channel.';
      if (state.protocol === CLIPS_PROTOCOL) {
        const fed = PROTOCOL_LABELS[state.fed] || state.fed;
        const over = state.test && state.fed !== CLIPS_PROTOCOL ? `, over ${fed}` : '';
        const byMode = !state.test && state.mode === 'standalone' && state.fed !== CLIPS_PROTOCOL
          ? ' (standalone by the Mode channel)' : '';
        if (!state.name) return `Add an ILDA file to play${byMode}.`;
        if (state.test && state.live) {
          return `Test pattern ${state.name}${over}: ${state.points} points at ${Math.round(state.rate / 1000)} kpps.`;
        }
        if (state.error) return `${state.name}: ${state.error}.`;
        if (state.clipState === 'missing') return `${state.name}: the file is not in the library or the project.`;
        if (!state.live) return `Loading ${state.name}…`;
        const frames = state.frames > 1 ? `, ${state.frames} frames` : '';
        const cardKey = this.read('card');
        const card = cardKey ? ` from card ${(cardFor(cardKey) || {}).name || cardKey}` : '';
        return `Playing ${state.name}${card}${byMode}: ${state.points} points${frames} at ${Math.round(state.rate / 1000)} kpps.`;
      }
      if (state.error) return `Not connected — ${state.error}.`;
      if (state.protocol === 'ponk') {
        if (!state.live) return 'Waiting — no Ponk stream. Turn on "Publish to PONK" in MadMapper.';
        return `Receiving ${state.points} points a frame from "${state.name}".`;
      }
      const where = state.address || 'the default address';
      // A host can stream points at a device and never arm it, which leaves one
      // that looks perfectly healthy and draws nothing. Say so.
      const device = this.laserDevices.find((d) => d.protocol === state.protocol
        && (d.address || null) === (state.address || null));
      if (device && device.outputEnabled === false && device.host) {
        return `Connected, but ${device.host.split(':')[0]} has not enabled this laser's output.`;
      }
      if (!state.live) {
        return device && device.host
          ? `${device.host.split(':')[0]} is connected, but no points for this laser yet.`
          : `Listening on ${where} — nothing has connected yet.`;
      }
      return `Receiving${state.rate ? ` at ${Math.round(state.rate / 1000)} kpps` : ''}.`;
    },
    sourceOptions() {
      // A laser's source is which Ponk stream feeds it, not a video input.
      // The last entry of a video list is an action: it opens the window
      // where inputs are made.
      const list = this.isLaser
        ? this.laserSources.map((source) => source.label)
        : ['— none —', ...this.videoInputs.map((input) => input.name), CREATE_INPUT];
      return this.isMixed('source') ? ['*', ...list] : list;
    },
    sourceIndex() {
      if (this.isMixed('source')) return 0;
      const value = this.read('source');
      if (this.isLaser) {
        const at = this.laserSources.findIndex((source) => source.value === value);
        return at < 0 ? 0 : at;
      }
      if (value === null || value === undefined) return 0;
      // A channel names an input by position, one-based, which is what makes
      // `Source Select = 1` read as the first one. A hand-set value is an id,
      // which survives inputs being reordered.
      if (this.device.isDriven('source') && this.device.hasLive('source')) {
        return Math.min(Math.max(value, 0), this.videoInputs.length);
      }
      const at = this.videoInputs.findIndex((input) => input.id === value);
      return at < 0 ? 0 : at + 1;
    },
    /**
     * What the picture comes to at a plausible throw -- the number that says
     * whether a zoom setting covers the thing it is aimed at.
     *
     * @type {String}
     */
    throwHint() {
      if (!this.device) return '';
      if (this.isMixed('zoom')) return 'throw ratios differ';
      const params = this.fixture.OFLData.beam.projector;
      const at = imageSizeAt(5, this.read('zoom'), params);
      const size = `at 5 m ${at.width.toFixed(2)} × ${at.height.toFixed(2)} m`;
      if (!this.device.zooms) return `prime · ${size}`;
      return `${this.device.range.min} – ${this.device.range.max} · ${size}`;
    },
    /**
     * Universe the fixture starts in. Setting it slides the fixture by whole
     * universes, keeping its channel.
     */
    /**
     * Fixture name, kept unique across the show. Typing a name already in use
     * gains a number rather than being refused, so renaming never fails.
     *
     * @type {String}
     */
    name: {
      get() {
        return this.fixture ? this.fixture.name : '';
      },
      set(value) {
        if (!this.fixture) return;
        this.$show.renameItem(this.fixture, value);
      },
    },
    universe: {
      get() {
        return this.fixture ? this.fixture.universe : 0;
      },
      set(value) {
        if (this.fixture) {
          this.fixture.universe = Math.max(0, Number(value));
        }
      },
    },
    /**
     * 1-based start channel within that universe. A fixture whose channels run
     * past 512 continues into the next universe.
     */
    channel: {
      get() {
        return this.fixture ? this.fixture.chStart + 1 : 1;
      },
      set(value) {
        if (this.fixture) {
          this.fixture.chStart = Math.max(0, Number(value) - 1);
        }
      },
    },
    /**
     * The fixture's last channel, in the chosen address format, so the next
     * fixture can be patched from the one after it. Its universe shows where
     * a fixture runs on past a boundary.
     */
    lastAddress() {
      if (!this.fixture || !this.fixture.channels.length) return '';
      return formatAddress(this.fixture.addressStop - 1);
    },
    /**
     * Whether the fixture skips the last two channels of each universe, so its
     * channels tile 510 to a universe rather than running over the boundary.
     */
    universeAligned: {
      get() {
        return this.fixture ? this.fixture.universeAligned : false;
      },
      set(value) {
        this.targets.forEach((target) => { target.universeAligned = !!value; });
      },
    },
    /**
     * The skip changes nothing for a fixture too short to reach a boundary, so
     * the option stays hidden for the rest.
     */
    canSpan() {
      return this.targets.some((target) => target.channels
        && target.chStart + target.channels.length > DMX_UNIVERSE_LENGTH);
    },
  },
  watch: {
    fixture() {
      this.restoreScroll();
    },
  },
  mounted() {
    // The Ponk stream list lives outside Vue; a timer is what makes a new
    // MadMapper output show up in the Source dropdown while it is open.
    this.streamTimer = setInterval(() => {
      this.streamTick += 1;
      if (this.isLaser) {
        LaserStream.devices().then((list) => { this.laserDevices = list || []; });
      }
    }, STREAM_POLL_MS);
    LaserStream.addresses().then((list) => { this.laserAddresses = list || []; });
    // Only a patched fixture can change underneath the panel, and only its
    // channel list and device values are what the wire writes.
    this.wireTimer = setInterval(() => {
      const patched = this.targets.filter((target) => target.address > -1);
      if (!patched.length) return;
      this.channelRevision += 1;
      if (this.device) this.deviceRevision += 1;
    }, WIRE_POLL_MS);
    // The Video inputs window can set a device's input; the rows re-read.
    EventBus.on('video_input_assigned', this.onInputAssigned);
    EventBus.on('laser_clips_changed', this.onClipsChanged);
    this.restoreScroll();
  },
  beforeUnmount() {
    EventBus.off('video_input_assigned', this.onInputAssigned);
    EventBus.off('laser_clips_changed', this.onClipsChanged);
    if (this.streamTimer) clearInterval(this.streamTimer);
    this.streamTimer = null;
    if (this.wireTimer) clearInterval(this.wireTimer);
    this.wireTimer = null;
  },
  methods: {
    /** The panel's scrolling body, or null while no fixture is shown. */
    scrollBody() {
      const { body } = this.$refs;
      return body ? body.$el || body : null;
    },
    /** Keeps the shown model's scroll position as the user scrolls. */
    rememberScroll() {
      const body = this.scrollBody();
      if (this.restoringScroll || !body || !this.fixture) return;
      scrollByModel.set(this.fixture.profileKey, body.scrollTop);
    },
    /**
     * Scrolls to where the panel was left for the shown fixture's model, once
     * its rows are drawn; again a frame later, as some rows fill in after the
     * first draw.
     */
    restoreScroll() {
      this.restoringScroll = true;
      this.$nextTick(() => {
        const apply = () => {
          const body = this.scrollBody();
          if (!body || !this.fixture) return;
          body.scrollTop = scrollByModel.get(this.fixture.profileKey) || 0;
        };
        apply();
        requestAnimationFrame(() => {
          apply();
          this.restoringScroll = false;
        });
      });
    },
    /**
     * One device attribute out of the snapshot.
     *
     * @public
     * @param {String} key attribute name
     * @returns {*}
     */
    read(key) {
      return this.deviceState ? this.deviceState[key] : null;
    },
    /**
     * Whether the selected fixtures disagree about a device setting.
     *
     * @public
     * @param {String} key attribute name
     * @returns {Boolean}
     */
    isMixed(key) {
      return !!(this.many && this.deviceState && this.deviceState.mixed.has(key));
    },
    /**
     * A channel's absolute address, 1-based, or its number when unpatched.
     *
     * @public
     * @param {Object} fixture
     * @param {Number} index
     * @returns {Number}
     */
    addressFor(fixture, index) {
      // The address when there is one, spelled as the user chose; otherwise
      // the channel's own number, since an unpatched fixture has no address
      // for it to be an offset from -- and unpatched is the case this list
      // exists for.
      return fixture.address > -1 && fixture.addressOf
        ? formatAddress(fixture.addressOf(index))
        : String(index + 1);
    },
    /**
     * Sets the mode on every fixture the panel stands for.
     *
     * @public
     * @param {Number} index into `modeOptions`
     */
    pickMode(index) {
      const at = Number(index) - (this.modeMixed ? 1 : 0);
      if (!(at >= 0)) return;
      this.targets.forEach((target) => {
        if (target.modeIndex !== at) target.modeIndex = at;
      });
    },
    /**
     * Whether a control is set here, by hand: neither baked into the profile
     * nor on a channel. A driven control is shown in the channel table
     * instead, as its byte and its meaning, so it is not on screen twice.
     *
     * @public
     * @param {String} key attribute name
     * @returns {Boolean}
     */
    byHand(key) {
      if (!this.device) return false;
      return !this.device.isFixed(key) && !this.device.isDriven(key);
    },
    /**
     * Whether a laser control group has anything set by hand, so a group whose
     * every control is fixed or driven shows no heading.
     *
     * @public
     * @param {Object} group one of `laserGroups`
     * @returns {Boolean}
     */
    groupShown(group) {
      const keys = group.lines.flat().map((row) => row.key)
        .concat((group.toggles || []).map((toggle) => toggle.key))
        .concat(group.shutter ? ['shutter'] : []);
      return keys.some((key) => this.byHand(key));
    },
    /**
     * The name of the range a channel's byte falls in, from the profile.
     *
     * @public
     * @param {Number} index channel index
     * @param {Number} value 0..255
     * @returns {String}
     */
    rangeTextAt(index, value) {
      const ranges = this.channelMaps[index];
      if (!ranges) return '';
      const range = ranges.find((r) => value >= r.lo && value <= r.hi);
      return range ? range.text : '';
    },
    /**
     * What a channel's byte means on a device, in the control's own units:
     * "100%", "15.0Hz", "Strobe", "5.5 Red / Orange". Empty for a fixture
     * without a device, and for the further bytes of a wide control.
     *
     * @public
     * @param {Number} index byte offset within the fixture
     * @returns {String}
     */
    channelValueText(index) {
      const { device } = this;
      if (!device || !device.controlAt) return '';
      const entry = device.controlAt(index);
      if (!entry || entry.byteIndex > 0) return '';
      const control = device.controls.get(entry.key);
      if (!control) return '';
      const value = device.value(entry.key);
      const { type } = control;
      if (entry.key === 'gel' && device.gelName !== undefined) {
        return `${Number(value).toFixed(1)} ${device.gelName}`;
      }
      if (type.editor === 'switch') return value ? type.onLabel : 'Off';
      if (Array.isArray(type.options)) return (type.labels || {})[value] || String(value);
      if (type.editor === 'choice') return value === null || value === undefined ? 'None' : String(value);
      const number = Number(value);
      if (!Number.isFinite(number)) return '';
      return `${number.toFixed(type.precision || 0)}${type.unit || ''}`;
    },
    /**
     * Writes a parked value and lets the renderer redraw the throw.
     *
     * @public
     * @param {String} key attribute name
     * @param {*} value
     */
    writeFocus(value) {
      this.targets.forEach((target) => { target.focusDistance = value; });
    },
    writeHandTilt(value) {
      this.targets.forEach((target) => {
        if (target.handTiltRange) target.handTilt = value;
      });
    },
    writeDevice(key, value) {
      if (!this.device) return;
      this.targets.forEach((target) => {
        if (!target.device) return;
        target.device.set(key, value);
        const model = target._3DModel;
        if (model && model.refresh) model.refresh();
      });
      // A device value is saved with the project, so changing one is an edit.
      if (this.$show && this.$show.touch) this.$show.touch();
      this.deviceRevision += 1;
    },
    /**
     * Binds this projector to a video connector, by id.
     *
     * @public
     * @param {Number} index into `sourceOptions`, nought being unbound
     */
    pickSource(pick) {
      if (!this.device) return;
      // "*" leads the list while the fixtures disagree, and says nothing.
      const index = Number(pick) - (this.isMixed('source') ? 1 : 0);
      if (index < 0) return;
      if (this.isLaser) {
        // Index 0 is the first live stream, or for Thru no laser (null);
        // otherwise the chosen one.
        this.writeDevice('source', (this.laserSources[index] || {}).value || null);
        return;
      }
      if (index === this.videoInputs.length + 1) {
        EventBus.emit('open_video_inputs', { inputId: null, fixtureIds: this.targetIds });
        // Redrawn so the list shows the input it had, not the action.
        this.sourceListKey += 1;
        return;
      }
      const input = index > 0 ? this.videoInputs[index - 1] : null;
      // Through `writeDevice` rather than writing here: that is the one path
      // that also tells the renderer to redraw; without it, picking a source
      // would leave a display black until some *other* field was touched.
      this.writeDevice('source', input ? input.id : null);
    },
    /** Whether any of these is set by hand here, so its row is worth drawing. */
    showsAny(keys) {
      return keys.some((key) => this.byHand(key));
    },
    pickScale(pick) {
      const index = Number(pick) - (this.isMixed('scale') ? 1 : 0);
      if (index < 0 || index >= SCALE_MODES.length) return;
      this.writeDevice('scale', SCALE_MODES[index]);
    },
    onInputAssigned() {
      this.deviceRevision += 1;
      this.sourceListKey += 1;
    },
    /** Opens the Video inputs window on this device's input, if it has one. */
    editInput() {
      const value = this.isMixed('source') ? null : this.read('source');
      const input = this.videoInputs.find((candidate) => candidate.id === value);
      EventBus.emit('open_video_inputs', {
        inputId: input ? input.id : null,
        fixtureIds: this.targetIds,
      });
    },
    pickRotation(pick) {
      const index = Number(pick) - (this.isMixed('rotation') ? 1 : 0);
      if (index < 0 || index >= ROTATIONS.length) return;
      this.writeDevice('rotation', ROTATIONS[index]);
    },
    /**
     * Sets how this laser is fed.
     *
     * @public
     * @param {Number} index into `protocolOptions`
     */
    /**
     * Sets one channel by hand.
     *
     * @public
     * @param {Number} index 0-based channel index
     * @param {Number} value 0-255
     */
    setChannelValue(index, value) {
      this.targets.forEach((target) => {
        // Held and saved for every fixture, so the table loads as it was
        // left; a device's control values are restored after its bytes.
        if (target.parkChannel) target.parkChannel(index, value);
        // The renderer reads the fixture rather than watching it, the same as
        // every other write in this widget.
        const model = target._3DModel;
        if (model && model.refresh) model.refresh();
      });
      // A held value is saved with the project, and the proxy does not see
      // it written, so changing one is marked as an edit here.
      if (this.$show && this.$show.touch) this.$show.touch();
      if (this.device) this.deviceRevision += 1;
      this.channelRevision += 1;
    },
    /**
     * Sets how the strobe's lamp runs.
     *
     * @public
     * @param {Number} index into `strobeModeOptions`
     */
    pickStrobeMode(index) {
      const mode = SHUTTER_MODE_ORDER[Number(index) - (this.isMixed('mode') ? 1 : 0)];
      if (mode) this.writeDevice('mode', mode);
    },
    /**
     * Copies the patch sheet: one line per channel, number, address and name,
     * tab-separated for a spreadsheet.
     *
     * @public
     * @async
     */
    async copyChannels() {
      // Several fixtures: every one's sheet, one after another, named.
      const lines = this.many
        ? [
          ['Fixture', '#', 'Addr', 'Channel'].join('\t'),
          ...this.targets.flatMap((target) => this.handChannels.map((row) => [
            target.label,
            row.index + 1,
            this.addressFor(target, row.index),
            row.name + (row.isFine ? ' (fine)' : ''),
          ].join('\t'))),
        ]
        : [
          ['#', 'Addr', 'Channel'].join('\t'),
          ...this.handChannels.map((row) => [
            row.index + 1,
            row.address,
            row.name + (row.isFine ? ' (fine)' : ''),
          ].join('\t')),
        ];
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        this.copied = true;
        setTimeout(() => { this.copied = false; }, COPY_FEEDBACK_MS);
      } catch (err) {
        // A refused clipboard leaves the button reading "copy", which is the
        // signal that nothing was copied.
        this.copied = false;
      }
    },
    /**
     * One flash, now. The renderer fires on the trigger's rising edge and
     * re-arms when it drops, so the pair of writes is one flash.
     *
     * @public
     */
    fireStrobe() {
      this.writeDevice('flash', true);
      this.writeDevice('flash', false);
    },
    /**
     * Sets the laser's IDN service number. Lasers on one number share a
     * stream, as two projectors on one ILDA cable would.
     *
     * @public
     * @param {Number} value 1-255
     */
    writeService(value) {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n) || n < 1 || n > 255) return;
      this.writeDevice('service', n);
    },
    pickProtocol(index) {
      const protocol = this.protocolChoices[index];
      if (!protocol || protocol === this.protocol) return;
      this.writeDevice('protocol', protocol);
      // A source is a Ponk stream or, for Thru, a laser: neither means
      // anything under another protocol.
      if (this.read('source')) this.writeDevice('source', null);
    },
    /**
     * Sets the test pattern, which overrides whatever the laser is fed.
     *
     * @public
     * @param {Number} index into `testPatternOptions`
     */
    pickTestPattern(index) {
      const id = TEST_PATTERN_IDS[Number(index) - (this.isMixed('testPattern') ? 1 : 0)];
      if (id) this.writeDevice('testPattern', id);
    },
    /**
     * Plays one clip of the list.
     *
     * @public
     * @param {Number} index into the list
     */
    pickClip(index) {
      const clip = this.clips[index];
      if (clip) this.writeDevice('clip', clip.id);
    },
    /** Opens the Gobos and discs window on the fixtures this panel stands for. */
    editWheels() {
      EventBus.emit('open_wheels', { fixtureIds: this.targetIds });
    },
    /** Opens the Clip list window on this laser. */
    editClips() {
      if (this.fixture) EventBus.emit('open_laser_clips', { fixtureId: this.fixture.id });
    },
    openGalvo() {
      if (this.fixture) EventBus.emit('open_galvo_analysis', { fixtureId: this.fixture.id });
    },
    /** The Clip list window changed this laser; read it again. */
    onClipsChanged() {
      this.deviceRevision += 1;
    },

    /**
     * Binds this laser's device to one of the machine's addresses.
     *
     * @public
     * @param {Number} index into `addressOptions`
     */
    pickAddress(index) {
      const choice = this.addressChoices[index];
      this.writeDevice('address', choice ? choice.value : null);
    },
  },
};
</script>

<style scoped>
.fixture_settings {
  /* A laser's input is a protocol beside an address, and two selects in 230px
     leave neither readable; the channel table wants the rest of the width
     for its names. */
  max-width: 340px;
  min-width: 340px;
}
.fixture_settings_body {
  height: 100%;
  width: 100%;
  overflow-y: auto;
  padding: 6px;
  /* The body follows the widget rather than repeating its number, or a
     widened frame leaves the content and its scrollbar short of the right
     edge. */
  box-sizing: border-box;
}
.empty_text {
  display: flex;
  flex: 1;
  flex-direction: row;
  align-items: center;
  color: var(--secondary-light);
  justify-content: center;
}

/* --- projector rows ---------------------------------------------------- */

/* Top, not centred: a row mixes a labelled field with a bare hint or a DMX
   marker, and centring floats the short ones half way down beside the tall
   ones. Every widget in this app lines its rows up at the top. */
/* A button or checkbox has no label above it, so it sits on the bottom edge
   of the field beside it rather than level with that field's label. */
.row.level {
  align-items: flex-end;
}

/* The ellipsis that opens a list's window, drawn as the field beside it
   is: same height, frame and ground, square. */
.more_button {
  flex: 0 0 auto;
  width: 25px;
  height: 25px;
  padding: 0;
  border: 1px solid var(--secondary-dark);
  border-radius: 0;
  background: var(--primary-dark);
  color: var(--secondary-lighter);
  font-family: Roboto-Regular, sans-serif;
  font-size: 14px;
  line-height: 1;
  text-transform: none;
  cursor: pointer;
}
.more_button:hover {
  background: var(--secondary-dark);
}

.row {
  align-items: flex-start;
}
/* A group of output-stage fields, packed across and wrapping, so a laser's
   nine parameters do not run down one tall column. */
.control_wrap {
  flex-wrap: wrap;
  align-items: flex-start;
}
.clip_controls {
  align-items: flex-end;
}
.icon_toggle:disabled {
  opacity: 0.4;
  cursor: default;
}
.icon_toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  background: var(--primary-dark);
  border: 1px solid var(--secondary-dark);
  /* Not `--secondary-light`: that is what the disabled controls use, and it
     made a perfectly live button read as greyed out. */
  color: var(--secondary-lighter);
  cursor: pointer;
}
/* The icon turns over with the field it controls, so the button shows what it
   does rather than only whether it is on. */
.icon_toggle :deep(.icon) {
  transition: transform 0.12s ease;
}
/* Icons whose paths carry no fill of their own would draw black; they take
   the button's colour like the rest. */
.icon_toggle :deep(.icon path) {
  fill: currentColor;
}
.icon_toggle.on {
  background: var(--accent-blue);
  border-color: var(--accent-blue);
  color: var(--secondary-lighter);
}
.icon_toggle.on.axis_x :deep(.icon) {
  transform: scaleX(-1);
}
.icon_toggle.on.axis_y :deep(.icon) {
  transform: scaleY(-1);
}
.icon_toggle:disabled {
  background: var(--secondary-darker);
  color: var(--secondary-dark);
  cursor: unset;
}
/* The channel table: the same table the Model widget draws for a bar, with
   the byte's box in a cell. Rows are as tight as the box allows. */
.channel_table {
  /* A scroll box in the body's column: without this it shrinks to nothing. */
  flex-shrink: 0;
  overflow-x: auto;
  border: 1px solid var(--primary-dark);
  border-radius: 3px;
}
.channel_table table {
  border-collapse: collapse;
  width: 100%;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.channel_table th {
  position: sticky;
  top: 0;
  background: var(--primary-lighter);
  text-align: left;
  font-family: Roboto-Medium;
  color: var(--secondary-lighter-alt);
  padding: 3px 6px;
  white-space: nowrap;
}
.channel_table td {
  padding: 1px 6px;
  border-top: 1px solid var(--primary-dark);
  color: var(--secondary-lighter);
  white-space: nowrap;
  vertical-align: middle;
}
.channel_table .num {
  text-align: right;
}
/* The name takes whatever the other columns leave and cuts off with an
   ellipsis, the full name in its tooltip. `max-width: 0` is what lets a table
   cell shrink below its text at all: without it the cell grows to fit, the
   table outgrows the widget, and a long name brings a horizontal scrollbar. */
.channel_name {
  width: 100%;
  max-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* What the byte means, in the control's own units, beside its box. Capped
   for the same reason, since a range's comment can run to a sentence. */
.channel_text {
  color: var(--secondary-lighter-alt);
  max-width: 90px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fine_tag {
  margin-left: 4px;
  font-size: 9px;
  color: var(--secondary-light);
}
.channel_head {
  align-items: baseline;
}
.section_label {
  font-family: Roboto-Medium, sans-serif;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--secondary-lighter-alt);
  border-bottom: 1px solid var(--primary-dark);
  padding-bottom: 4px;
}
.hint {
  font-family: Roboto-Regular, sans-serif;
  font-size: 11px;
  color: var(--secondary-lighter-alt);
  margin: 0;
  /* The widget is nowrap so its rows stay on one line; a sentence is not a
     row, and cut off halfway it says nothing. */
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
/* The marker that says a row is not yours to set. Teal rather than red: a
   channel owning a value is the normal state of a patched fixture, not a
   fault. */
.driven {
  font-family: Roboto-Medium, sans-serif;
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--accent-teal);
  white-space: nowrap;
}
</style>
