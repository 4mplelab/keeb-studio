/**
 * After a firmware update: the halves' versions, over a Studio connection of its own to the port the connected half
 * came back on (the app's connection ended when it restarted). Closed again at once: the app connects as before.
 * Apart from lism-fw.ts: this needs the browser's transport.
 */
import {settingsClient} from '@4mplelab/keebline-zmk';
import {openBrowserSession} from '@4mplelab/keebline-zmk/browser';
import {fwSettings, fwUpdateIndex, readKeyboard, type Side} from './lism-fw';

export async function readVersionsOverUsb(port: SerialPort): Promise<Partial<Record<Side, string>>> {
  const session = await openBrowserSession({kind: 'usb', port});
  try {
    const client = settingsClient(session, 'customSettings'), index = fwUpdateIndex(session);
    if (!client || index === undefined) throw Error('no zmk-feature-web-firmware-updater');
    const kb = await readKeyboard(fwSettings(client, index));
    return Object.fromEntries(kb.halves.map(h => [h.side, h.version]));
  } finally {
    await session.close();
  }
}
