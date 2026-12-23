import type {SettingsClient} from '@4mplelab/keebline-zmk';
import type {KeyboardDefinition} from './definitions';
import {t} from './i18n.ts';

export interface BuildInfo {zmkConfigVersion: string; zmkConfigDirty: boolean; buildTimestamp: string; board: string; zmkVersion: string}
/**
 * Read once per connection (the client is one per connection): the answer also lists every Zephyr device,
 * about 2 s over Bluetooth, and the build does not change while connected.
 */
const builds = new WeakMap<SettingsClient, Promise<BuildInfo>>();
export function readBuild(c: SettingsClient): Promise<BuildInfo> {
  let b = builds.get(c);
  if (!b) { b = c.call({getDeviceInfo: {}}).then(r => r.value.build as BuildInfo); builds.set(c, b); b.catch(() => builds.delete(c)); }
  return b;
}

/** `committed`: when the release's commit was made (empty if GitHub did not answer). */
export interface Release {tag: string; published: string; url: string; commit: string; committed: string}
// v2: with `committed` (an answer kept by an older version lacks it).
const cacheKey = (repo: string) => `release:v2:${repo}`;

/**
 * The newest firmware release of the keyboard (GitHub, no sign-in: 60 requests an hour per IP, so the
 * answer is kept in this browser for an hour). `tag` filters releases by a part of the tag (e.g. "-dya").
 */
export async function latestRelease(fw: NonNullable<KeyboardDefinition['firmware']>): Promise<Release | null> {
  try { const c = JSON.parse(localStorage.getItem(cacheKey(fw.repo)) ?? 'null'); if (c && Date.now() - c.at < 3600_000) return c.release; } catch { /* none */ }
  // A network failure (GitHub not reachable) throws a TypeError whose text ("Failed to fetch") means nothing to people.
  const r = await fetch(`https://api.github.com/repos/${fw.repo}/releases?per_page=20`, {headers: {Accept: 'application/vnd.github+json'}})
    .catch(() => { throw Error(t('GitHub につながらないため、最新の版を確かめられませんでした')); });
  if (!r.ok) throw Error(t`GitHub から最新の版を確かめられませんでした（${r.status}）`);
  const list = (await r.json()) as {tag_name: string; published_at: string; html_url: string; draft: boolean; prerelease: boolean}[];
  const match = fw.tags ? new RegExp(fw.tags) : null;
  const hit = list.find(x => !x.draft && !x.prerelease && (match ? match.test(x.tag_name) : !fw.tag || x.tag_name.includes(fw.tag)));
  let release: Release | null = null;
  if (hit) {
    const c = await fetch(`https://api.github.com/repos/${fw.repo}/commits/${encodeURIComponent(hit.tag_name)}`, {headers: {Accept: 'application/vnd.github+json'}}).catch(() => null);
    const commit = c?.ok ? await c.json() : null;
    release = {tag: hit.tag_name, published: hit.published_at, url: hit.html_url, commit: commit?.sha ?? '', committed: commit?.commit?.committer?.date ?? ''};
  }
  try { localStorage.setItem(cacheKey(fw.repo), JSON.stringify({at: Date.now(), release})); } catch { /* full */ }
  return release;
}

/**
 * Is the keyboard's firmware older than the release? zmkConfigVersion is `git describe --tags --always` of the
 * config when it was built from a git checkout: a tag ("v2.1.1"), "v2.1.1-3-gabc1234" after it, or a bare hash.
 * GitHub builds (ZMK's build-user-config workflow) copy the config without .git, so it is empty there.
 * Same tag or commit → no; else compare the build time with the release's commit time (a build comes after its
 * commit; the release is published after the build, so comparing with that called the newest firmware old).
 */
/** v2.1.2 → {n: [2, 1, 2], pre: ''}; v2.1.2-dev → pre 'dev'; v2.1.1-3-gabc1234 (after the tag) → pre ''. */
function semver(v: string): {n: number[]; pre: string} | null {
  const m = /^v(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(v);
  if (!m) return null;
  const pre = m[4] && !/^\d+-g[0-9a-f]{7,40}$/.test(m[4]) ? m[4] : '';
  return {n: [+m[1], +m[2], +m[3]], pre};
}

/**
 * The firmware's version to show. A GitHub build has none (see isOutdated) until zmk-feature-device-info falls
 * back to the GitHub Actions ref: then, if it was built after the newest release's commit, that release is the
 * likely one (`guessed`). Built before it: unknown (null), since only the newest release is looked up.
 */
export function versionOf(build: BuildInfo, release: Release | null | undefined): {text: string; guessed: boolean} | null {
  const version = build.zmkConfigVersion;
  if (version) return {text: version, guessed: false};
  const built = Date.parse(build.buildTimestamp), made = release ? Date.parse(release.committed || release.published) : NaN;
  return release && Number.isFinite(built) && Number.isFinite(made) && built >= made ? {text: release.tag, guessed: true} : null;
}

export function isOutdated(build: BuildInfo, release: Release): boolean {
  const version = build.zmkConfigVersion.replace(/-dirty$/, '');
  if (version && version === release.tag) return false;
  const hash = /-g([0-9a-f]{7,40})$/.exec(version)?.[1] ?? (/^[0-9a-f]{7,40}$/.test(version) ? version : '');
  if (hash && release.commit.startsWith(hash)) return false;
  // Both versions like v2.1.2: compare the numbers. A pre-release (v2.1.2-dev, a local build of the version
  // being made) comes before v2.1.2; `git describe` after a tag (v2.1.1-3-gabc1234) comes after v2.1.1.
  const a = semver(version), b = semver(release.tag);
  if (a && b) {
    for (let i = 0; i < 3; i++) if (a.n[i] !== b.n[i]) return a.n[i] < b.n[i];
    if (!a.pre !== !b.pre) return !!a.pre;
    if (!a.pre) return false;
  }
  const built = Date.parse(build.buildTimestamp);
  const made = Date.parse(release.committed || release.published);
  return Number.isFinite(built) ? built < made : true;
}

// ---- power saving (zmk-module-settings-rpc) ----
export interface Activity {idleMs: number; sleepMs: number}
/**
 * The current idle / sleep times. settings-rpc (78f86df) answers GetActivitySettings without the values
 * (has_settings is not set), so when they are missing, ask for the notification that carries them.
 */
const activityReads = new WeakMap<SettingsClient, Promise<Activity>>();
/** How long the other half's answer is waited for after this half's. */
const OTHER_HALF_MS = 1500;
/**
 * Read from the keyboard once per connection (the client is one per connection), then kept: only this app changes
 * these times, and writeActivity keeps what it wrote.
 * Asking again is what has to be avoided. GetAllActivitySettings also makes the other half report, a moment later,
 * and the firmware sends that notification from another thread: when it meets a large reply being sent (the LED
 * settings, read right after), the keyboard answers no further request and the connection is dropped (seen on LisM
 * over Bluetooth, whenever the AI's tools read the times a second time).
 */
export function readActivity(c: SettingsClient): Promise<Activity> {
  let value = activityReads.get(c);
  if (!value) {
    const read = value = readActivityNow(c);
    activityReads.set(c, read);
    read.catch(() => { if (activityReads.get(c) === read) activityReads.delete(c); });
  }
  return value;
}
/** Only the two times: the answer also says which half it is from, and equal times would then not compare equal. */
const times = (s: Activity): Activity => ({idleMs: s.idleMs, sleepMs: s.sleepMs});
async function readActivityNow(c: SettingsClient): Promise<Activity> {
  const direct = (await c.call({getActivitySettings: {}})).value?.settings;
  if (direct) return times(direct);
  return new Promise((resolve, reject) => {
    let mine: Activity | undefined, other = false, settle: ReturnType<typeof setTimeout> | undefined;
    const done = () => { clearTimeout(timer); clearTimeout(settle); off(); resolve(times(mine!)); };
    // Over BLE, with the page's other reads queued before it, the answer can take several seconds.
    // (This half's answer is enough: only the wait for the other half is cut short.)
    const timer = setTimeout(() => { if (mine) { done(); return; } clearTimeout(settle); off(); reject(Error(t('省電力の設定を読めませんでした'))); }, 10000);
    const off = c.subscribe(n => {
      const s = n.type === 'activitySettings' ? n.value?.settings : undefined;
      if (!s) return;
      if ((s.source ?? 0) !== 0) other = true; else if (!mine) mine = s;
      if (!mine) return;
      // Not before the other half has answered too (or had the time to): its notification must not meet the next request's reply.
      if (other) done(); else settle ??= setTimeout(done, OTHER_HALF_MS);
    });
    c.call({getAllActivitySettings: {}}).catch(e => { clearTimeout(timer); clearTimeout(settle); off(); reject(e); });
  });
}
export async function writeActivity(c: SettingsClient, a: Activity) {
  const r = await c.call({setActivitySettings: {settings: {idleMs: a.idleMs, sleepMs: a.sleepMs, source: 0}}});
  if (!r.value?.success) throw Error(t('省電力の設定を保存できませんでした'));
  activityReads.set(c, Promise.resolve({idleMs: a.idleMs, sleepMs: a.sleepMs}));
}

// ---- Bluetooth (zmk-module-ble-management) ----
export interface Profile {index: number; name: string; address: string; connected: boolean; open: boolean; active: boolean}
export async function readProfiles(c: SettingsClient): Promise<{profiles: Profile[]; max: number}> {
  const v = (await c.call({getProfiles: {}})).value;
  return {max: v.maxProfiles, profiles: (v.profiles ?? []).map((p: Record<string, unknown>) => ({index: p.index, name: p.name, address: p.address, connected: p.isConnected, open: p.isOpen, active: p.isActive}))};
}
const check = (r: {value?: {success?: boolean}}, what: string) => { if (!r.value?.success) throw Error(t`${what}できませんでした`); };
export const nameProfile = async (c: SettingsClient, index: number, name: string) => check(await c.call({setProfileName: {index, name}}), t('名前を変更'));
export const switchProfile = async (c: SettingsClient, index: number) => check(await c.call({switchProfile: {index}}), t('切り替え'));
export const unpairProfile = async (c: SettingsClient, index: number) => check(await c.call({unpairProfile: {index}}), t('登録を解除'));
export const readSplit = async (c: SettingsClient) => (await c.call({getSplitInfo: {}})).value.info as {isSplit: boolean; isCentral: boolean; peripheralConnected: boolean};
export const forgetSplit = async (c: SettingsClient) => check(await c.call({forgetSplitBond: {}}), t('左右の組み合わせを解除'));
export const readPriority = async (c: SettingsClient) => (await c.call({getOutputPriority: {}})).value.priority as number;
export const writePriority = async (c: SettingsClient, priority: number) => check(await c.call({setOutputPriority: {priority}}), t('切り替え'));

// ---- battery (zmk-module-battery-history): the newest entry of each half ----
/** Source 0 is the half connected to the computer (central); others are the other half. */
export function watchBattery(c: SettingsClient, onLevel: (source: number, level: number) => void): () => void {
  const off = c.subscribe(n => { if (n.type === 'batteryHistory' && n.value?.entry) onLevel(n.value.sourceId, n.value.entry.batteryLevel); });
  void c.call({getHistory: {}}).catch(() => {});
  return off;
}
