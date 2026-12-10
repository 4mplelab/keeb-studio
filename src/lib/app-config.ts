import config from '../app.config.json';

/**
 * What a fork changes to make the app its own: the app name, its catchphrase and short description on the start screen
 * (catch, lead), where it is published (base) and the links on the start screen.
 * Colors are in src/styles/tokens.css, keyboards in src/keyboards/.
 */
export const app = config as {name: string; catch?: string; lead?: string; base?: string; links: {label: string; url: string}[]};
