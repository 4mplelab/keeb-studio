import {t} from './i18n';
import {definitionAt, go, readRoute} from './route';

/*
 * What each keyboard's firmware versions brought to this app, newest first (変更点 → FW の版と使える機能), and from it
 * the version each feature needs: one table for the screens (the version chip where a feature is missing), the help,
 * the release notes and that page. A keyboard not listed (LisM Pro, not out yet) shows no version: its missing
 * features keep their plain note.
 */
export type FwFeature =
  | 'radio' | 'encoder-sensitivity' | 'ball-direction' | 'ball-ratio' | 'ball-straighten' | 'self-update' | 'fw-update' | 'scroll-layers' | 'layout-shift'
  | 'combo' | 'macro' | 'tapdance' | 'hold-tap' | 'connection' | 'encoder' | 'trackball' | 'led' | 'power' | 'watchdog' | 'device-info';
export interface FwRelease {version: string; /** Released on (none: the next version, not out yet). */ date?: string; items: string[]; features: FwFeature[]}

export const fwReleases: Record<string, {name: string; releases: FwRelease[]}> = {
  lism: {name: 'LisM', releases: [
    {version: 'v2.4.0', date: '2026-12-27', items: [t('縦の動きをまっすぐにする（トラックボール）')], features: ['ball-straighten']},
    {version: 'v2.3.0', date: '2026-12-20', items: [t('電波（届き具合・送信出力・Bluetooth の名前）'), t('エンコーダーの回したときの感度'), t('動く向きの調整（トラックボール）'), t('縦と横の速さ（トラックボール）')],
      features: ['radio', 'encoder-sensitivity', 'ball-direction', 'ball-ratio']},
    {version: 'v2.2.2', date: '2026-12-18', items: [t('FW の自己更新（ケーブルを差し替えずに、左手 → 右手の順に更新）')], features: ['self-update']},
    {version: 'v2.2.0', date: '2026-12-18', items: [t('「本体」から FW を最新にする（USB）'), t('スクロールにするレイヤーが、そのレイヤーの間だけ効く')], features: ['fw-update', 'scroll-layers']},
    {version: 'v2.1.0', date: '2026-12-13', items: [t('JIS 設定の PC への対応（接続先ごとの US/JIS と Ctrl の入れ替え）')], features: ['layout-shift']},
    {version: 'v2.0.0', date: '2026-12-11', items: [
      t('コンボ・マクロ・タップダンス'), t('判定時間（長押し・コンボ・タップダンス）'), t('接続先の設定（名前・レイヤー・OS）'),
      t('モジュールの設定（エンコーダー・トラックボール）'), t('LED'), t('省電力'), t('不具合の記録'), t('FW の版の確認'),
    ], features: ['combo', 'macro', 'tapdance', 'hold-tap', 'connection', 'encoder', 'trackball', 'led', 'power', 'watchdog', 'device-info']},
    {version: 'v1.x', date: '2026-09-09', items: [t('キーマップの変更だけ（ZMK Studio でできる範囲）')], features: []},
  ]},
};

/** The version a feature needs on this keyboard (the one in the URL, or the one named), if known. */
export const fwSince = (feature: FwFeature, keyboard = readRoute().keyboard): string | undefined =>
  keyboard ? fwReleases[keyboard]?.releases.find(r => r.features.includes(feature))?.version : undefined;
/** That version is not out yet (次の版): there is nothing to update to. */
export const fwNotOut = (feature: FwFeature, keyboard = readRoute().keyboard) =>
  !!keyboard && !!fwReleases[keyboard]?.releases.some(r => r.features.includes(feature) && !r.date);
/** The keyboard's name for the chip's note (LisM). */
export const keyboardName = () => definitionAt(readRoute().keyboard)?.name ?? '';

/** Opens 本体 (where the firmware is updated), as the menu does. */
export function openFirmware() {
  go({...readRoute(), page: 'device'});
  dispatchEvent(new PopStateEvent('popstate'));
}
