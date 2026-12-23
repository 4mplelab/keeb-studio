import {registerHooks} from 'node:module';

// The app's hooks import 'react' and name some files without ".ts" (the bundler finds them): here, the test's hooks
// (test/react.ts) and the file itself.
// The page tells its other parts of a change with a window event: nobody listens here.
(globalThis as {dispatchEvent?: unknown}).dispatchEvent ??= () => true;
// After a module is saved the page reads the sockets every few seconds, while its tab is shown, until the half has
// restarted: not here (a test says when the keyboard is read), and its timer does not keep the test run waiting.
(globalThis as {document?: unknown}).document ??= {visibilityState: 'hidden'};
const every = globalThis.setInterval;
globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => { const timer = every(...args); timer.unref(); return timer; }) as typeof setInterval;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react') return next(new URL('./react.ts', import.meta.url).href, context);
    try { return next(specifier, context); }
    catch (e) { if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier)) return next(`${specifier}.ts`, context); throw e; }
  },
});
