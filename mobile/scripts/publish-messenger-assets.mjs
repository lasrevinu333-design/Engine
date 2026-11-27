import * as fs from 'node:fs/promises';
import { basename, join } from 'node:path';

// The fixed asset names are part of both release manifests. Stage and retain
// both originals on their own filesystem before replacing either one.
export async function publishMessengerAssets(directory, files, io = fs) {
  const names = ['chatscope-messenger.js', 'chatscope-messenger.css'];
  if (files.length !== names.length || !names.every(name => files.some(file =>
    file.path === join(directory, name) && file.contents?.byteLength > 0))) throw Error('Incomplete Messenger asset pair.');
  const stage = join(directory, '.chatscope-refresh');
  await io.mkdir(stage, { mode: 0o700 });
  let keepOriginals = false;
  const installed = [];
  const originals = new Set();
  try {
    for (const file of files) {
      const name = basename(file.path);
      await io.writeFile(join(stage, name), file.contents, { flag: 'wx' });
      try {
        if (!(await io.lstat(file.path)).isFile()) throw Error('Invalid prior Messenger asset.');
        await io.link(file.path, join(stage, name + '.original'));
        originals.add(name);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    for (const name of names) {
      await io.rename(join(stage, name), join(directory, name));
      installed.push(name);
    }
  } catch (error) {
    for (const name of installed.reverse()) {
      try {
        if (originals.has(name)) await io.rename(join(stage, name + '.original'), join(directory, name));
        else await io.unlink(join(directory, name));
      } catch (restoreError) {
        keepOriginals = true;
        throw new AggregateError([error, restoreError], 'Restore the retained Messenger assets in ' + stage);
      }
    }
    throw error;
  } finally {
    if (!keepOriginals) await io.rm(stage, { recursive: true, force: true });
  }
}
