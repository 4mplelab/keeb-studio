import type {Key} from '@4mplelab/keebline';

export interface Slot {
  id: string; half: 'left' | 'right'; label: string;
  position: number; positions: number[]; orientation: number;
  zeroshift: {slot: number};
  /** Index of the module's encoder in the firmware (runtime-sensor-rotate), when it can have one. */
  sensor?: number;
  /**
   * runtime-input-processor labels of the module's pointer: `processor` moves the pointer, `scroll` turns it into scrolling.
   * `scrollDivisor`: the scroll processor's scale divisor shipped in the firmware (100% scroll speed).
   */
  pointer?: {processor: string; scroll?: string; scrollDivisor?: number};
  /** Keys a ball of that size (mm) covers, so they are hidden too: {"19": 32}. */
  ballRemoves?: Record<string, number>;
  /** Key numbers each module type uses in this socket, with what they do (押す、上…). The others are hidden. */
  uses: Record<string, Record<string, string>>;
  /** Firmware defaults of the socket keys by layer id (scripts/socket-defaults.mjs), written back when a key comes into use again. */
  defaults?: Record<string, Record<string, {alias: string; param1: number; param2: number}>>;
}
/**
 * A module that fits the sockets. `type` picks how the app draws and explains it:
 * none, switch, encoder-v, encoder-h, stick4, trackball. `zeroshiftMode` is the firmware's mode id.
 */
export interface ModuleType {type: string; name: string; zeroshiftMode: number; ballSizes?: number[]; defaultBallSize?: number}
/** `key`: a shorter name for the key itself (`label` is used where there is room: the buttons, the editor's title). */
export interface CustomBehavior {name?: string; group?: string;
  /** A note under its buttons in the key editor (そのほかの動作). */ note?: string; values: {value: number; label: string; key?: string; constant?: string;
  /** Its picture in the key editor (an icon the editor draws: battery, power, …), and letters on it (AL). */ icon?: string; mark?: string}[]}
export interface KeyboardDefinition {
  schemaVersion: 1; id: string; name: string;
  /** The keyboard's part of the URL (/lism/keymap). Its id when not set. */
  path?: string;
  /**
   * Start screen card: a catchphrase (`catch`), a short description (`note`) and a picture (file in the keyboard's folder). Without a picture the
   * keyboard is drawn from its layout; `labels` names keys the drawing cannot tell ({"0": "Q"} for a tap dance).
   */
  card?: {catch?: string; note?: string; image?: string; labels?: Record<string, string>};
  match: {studioDeviceName: string[]};
  halves: {id: string; role: 'central' | 'peripheral'; label: string}[];
  /**
   * Studio unlock as the firmware's keymap has it: keys to hold (to reach the layer), then the key to press.
   * Shown on the start screen, before the keymap can be read (Bluetooth lists the keyboard only when unlocked).
   */
  unlock?: {hold: number[]; press: number};
  layout?: Key[]; slots: Slot[]; modules?: ModuleType[];
  /**
   * Links about this keyboard (all optional): `product` the shop page, `guide` how to use it (shown in the menu
   * as 使い方), `moduleSwap` how to change a module (shown on the module page).
   */
  links: {product?: string; guide?: string; moduleSwap?: string; [name: string]: string | undefined};
  /**
   * Firmware releases for the update notice: GitHub `repo`, a part of the tag to pick (`tag`), and how to
   * write it (`steps`, shown in order; the bootloader drive name, file names…).
   */
  /**
   * Where new firmware is released. `tags`: a regular expression the release tag must match (the newest match is
   * the latest), e.g. to leave out another branch's releases; `tag` (older): text the tag must contain.
   */
  firmware?: {repo: string; tags?: string; tag?: string; steps?: string[];
    /** GitHub Pages of the firmware (firmware.json and the .uf2 of the newest release, see the config repository's
     * release.yml): the app updates the halves over USB from there. Release files themselves have no CORS. */
    pages?: string;
    /** Where the application area ends: the start of the settings storage (e.g. "0xe4000"). The app refuses a
     * firmware image longer than that, which the bootloader would let overwrite the settings. */
    appEnd?: string};
  /**
   * The keyboard's own behaviors (not ZMK's): by keymap alias, the name the firmware reports (`name`, matched when
   * Studio gives no alias), the そのほかの動作 group they are shown in, and each value's label (and its keymap
   * constant, for the demo). E.g. LisM Pro's &bat_type.
   */
  behaviors?: Record<string, CustomBehavior>;
  /**
   * Keyboards (ids) whose backups can be restored here, the same key numbers carried over (LisM Pro: ["lism"]).
   * Keys only this keyboard has stay as they are.
   */
  migrateFrom?: string[];
  /** Key positions drawn outside the case (side touch electrodes and the like). */
  outside?: number[];
  /**
   * Trackpads: where to draw them (same units as the layout) and the settings UI to open when one is clicked,
   * a page of this app (public/<ui>) that runs on the keyboard's connection (see TrackpadPanel).
   */
  trackpads?: {ui: string; areas: {id: string; half: 'left' | 'right'; x: number; y: number; width: number; height: number}[]};
  /** Shop colour names for the drawing (外見): [name, #hex]. */
  colors?: {case?: [string, string][]; caps?: [string, string][]};
  /** Filled in here: the card picture's URL and the bundled keymap-drawer config.yaml. */
  imageUrl?: string; drawer?: string;
  /** The demo's keymap (demo.json, from the keyboard's ZMK keymap by scripts/demo-keymap.mjs). */
  demo?: {maxLayers?: number; scroll?: number; layers: {name: string; bindings: string[]}[]};
}

/*
 * Every keyboard is a folder in src/keyboards/ (see docs/customize.md):
 *   keyboard.json  the definition (required)
 *   drawer.yaml    keymap-drawer config.yaml for the key labels (optional)
 *   card.svg ...   the start screen picture named in keyboard.json (optional)
 *   demo.json      the demo's keymap, from the ZMK keymap by scripts/demo-keymap.mjs (optional)
 * Folders are picked up at build time; their order on the start screen is the folder name order.
 */
const files = import.meta.glob<KeyboardDefinition>('../keyboards/*/keyboard.json', {eager: true, import: 'default'});
const drawers = import.meta.glob<string>('../keyboards/*/drawer.yaml', {eager: true, query: '?raw', import: 'default'});
const demos = import.meta.glob<KeyboardDefinition['demo']>('../keyboards/*/demo.json', {eager: true, import: 'default'});
const images = import.meta.glob<string>('../keyboards/*/*.{svg,png,jpg,webp}', {eager: true, query: '?url', import: 'default'});

const folderOf = (path: string) => path.split('/').at(-2) ?? '';
export const definitions: KeyboardDefinition[] = Object.keys(files).sort((a, b) => folderOf(a).localeCompare(folderOf(b))).map(path => {
  const folder = path.slice(0, -'keyboard.json'.length), d = files[path];
  return {...d, drawer: drawers[`${folder}drawer.yaml`], demo: demos[`${folder}demo.json`], imageUrl: d.card?.image ? images[folder + d.card.image] : undefined};
});

/** The definition whose Studio device name (ZMK_KEYBOARD_NAME) matches, if any. */
export function matchDefinition(deviceName: string): KeyboardDefinition | undefined {
  return definitions.find(d => d.match.studioDeviceName.includes(deviceName));
}
