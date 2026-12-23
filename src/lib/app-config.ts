import config from '../app.config.json';

/**
 * What a fork changes to make the app its own: the app name, its catchphrase and short description on the start screen
 * (catch, lead), where it is published (base), the links on the start screen and where to donate (sponsor).
 * Colors are in src/styles/tokens.css, keyboards in src/keyboards/.
 */
export const app = config as {name: string; catch?: string; lead?: string; base?: string; links: {label: string; url: string}[];
  /** Icon links (the source on GitHub, X), as on the 4mple Lab site. */
  social?: {kind: 'github' | 'x'; url: string}[];
  /** Where to donate (GitHub Sponsors…), shown with the icon links as 「寄付」. None: not shown. */
  sponsor?: string;
  /** The AI relay on Cloudflare (mcp/cloudflare, https://…workers.dev). None: AI とつなぐ offers only this computer. */
  mcpRelay?: string};
