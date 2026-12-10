// The tests check the Japanese text (the source language). Pin it so a runner whose
// locale is English (GitHub's ubuntu) does not switch the app to English.
Object.defineProperty(globalThis, 'navigator', {value: {...globalThis.navigator, language: 'ja'}, configurable: true});
