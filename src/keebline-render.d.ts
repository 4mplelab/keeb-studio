// keebline-render has no type definitions yet. Only what this app uses.
declare module '@4mplelab/keebline-render/key-svg' {
  import type {Key, Legend} from '@4mplelab/keebline';
  export interface KeyNode {group: SVGGElement; rect: SVGRectElement; shape: Key}
  export interface RoleStyle {position: 'center' | 'top' | 'bottom' | 'left' | 'right'; size: number; color: string; opacity: number}
  export interface KeyStyle {
    padding: number; radius: number; colorByFunction: boolean; categoryColors: Record<string, string>;
    keyFill: string; keyOpacity: number; keyStroke: string; strokeWidth: number;
    tap: RoleStyle; hold: RoleStyle; shifted: RoleStyle;
    inheritedColor: string; inheritedOpacity: number; font: 'system' | 'mono' | 'serif';
    compositeMode: 'actions' | 'name'; pressedFill: string; pressedStroke: string;
    background: string; backgroundOpacity: number;
  }
  export function createKey(shape: Key): KeyNode;
  export function paintKey(node: KeyNode, legend: Legend, style: KeyStyle): void;
}
declare module '@4mplelab/keebline-zmk/browser' {
  import type {StudioSession} from '@4mplelab/keebline-zmk';
  export type Target = {kind: 'usb'; port: SerialPort} | {kind: 'ble'; device: BluetoothDevice};
  export function selectTarget(kind: 'usb' | 'ble'): Promise<Target>;
  export function openBrowserSession(target: Target, options?: {diagnostics?: (event: Record<string, unknown>) => void}): Promise<StudioSession>;
}
declare module '@4mplelab/keebline-render/display-model' {
  import type {Legend} from '@4mplelab/keebline';
  export interface DisplayRule {key: string; input?: string; tap?: string; hold?: string; shifted?: string}
  export function applyDisplayRules(legend: Legend, rules?: DisplayRule[]): {legend: Legend; whole?: DisplayRule};
}
declare module '@4mplelab/keebline-zmk/drawer-config' {
  import type {DisplayRule} from '@4mplelab/keebline-render/display-model';
  export function importDrawerConfig(source: string, options?: {allowEmpty?: boolean}): {rules: DisplayRule[]; warnings: string[]};
}
declare module '@4mplelab/keebline-render/glyphs' {
  export const glyphs: Record<string, string>;
  export function glyphPath(text: string): string | undefined;
}
