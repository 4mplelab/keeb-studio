import {t} from './i18n.ts';

/*
 * How long a name may be, as the firmware reads it: bytes of UTF-8 (a Japanese character is 3), not characters.
 * The keyboard cannot read a request with a longer name. A settings module answers that with an error; the keymap
 * (a layer's name) does not answer at all, which ends as a timeout and a closed connection. So each is checked
 * here before it is sent. The numbers are the firmware's: its messages hold one byte more, for the terminator.
 */
export const nameBytes = (name: string) => new TextEncoder().encode(name).length;
/** A layer's name: one byte less than the length the keyboard reports (which counts the terminator). 0: not known. */
export const layerNameMaxBytes = (reported: number) => Math.max(0, reported - 1);
/** The name of a device on a Bluetooth profile (zmk-module-ble-management). */
export const PROFILE_NAME_MAX_BYTES = 31;
/** A combo's name (zmk-feature-runtime-combo); the screens keep it to 32 characters as well. */
export const COMBO_NAME_MAX_BYTES = 63, COMBO_NAME_MAX_CHARS = 32;
/** A tap dance's name: what the module's messages hold, one less than the limit the module reports. */
export const TAP_DANCE_NAME_MAX_BYTES = 23;
/**
 * How many actions one macro plays (zmk-feature-runtime-macro): a step is one, a 文字をまとめて入力 step one for each
 * character. The module turns a macro into a queue of that many (its CONFIG_ZMK_RUNTIME_MACRO_QUEUE_SIZE, 64 unless a
 * firmware sets another — it does not report it) and checks that on every write: one more is refused, in the words
 * of a full pool ("Macro pool full: delete or shrink another macro"), which is not what is wrong. So it is counted
 * here first. (The same number bounds the steps of a macro, and the keys one text step's message holds.)
 */
export const MACRO_MAX_ACTIONS = 64;

/** What to say when a name is longer than `bytes` (`chars`: where the screen has a limit of its own). */
export const tooLong = (bytes: number, chars = bytes) => t`名前が長すぎます（英数字で ${Math.min(chars, bytes)} 文字、日本語で ${Math.floor(bytes / 3)} 文字まで）`;
