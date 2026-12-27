// Vite plugin: writes dist/sw.js from a template, precaching every built and public file except the optional music.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Most players never turn the music on, so the worker keeps it only once it has been played. */
const ON_DEMAND = /^assets\/music-[^/]+\.mp3$/;

/** Files under `dir` as '/'-separated relative paths, dotfiles left out. */
function listFiles(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    const relative = prefix + entry.name;
    return entry.isDirectory() ? listFiles(join(dir, entry.name), `${relative}/`) : [relative];
  });
}

export function serviceWorker({ template, publicDir }) {
  return {
    name: 'amj-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const source = readFileSync(template, 'utf8');
      const hash = createHash('sha256').update(source);
      // './' is the page itself; asking for index.html by name redirects on some hosts.
      const files = ['./'];
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (name.endsWith('.map')) continue;
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
        if (name !== 'index.html' && !ON_DEMAND.test(name)) files.push(`./${name}`);
      }
      for (const name of listFiles(publicDir).sort()) {
        hash.update(name).update(readFileSync(join(publicDir, name)));
        files.push(`./${name}`);
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source
          .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
          .replace('__PRECACHE__', JSON.stringify(files)),
      });
    },
  };
}
