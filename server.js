import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const host = '0.0.0.0';
const port = 8080;

/** @type {Map<string, string>} Public paths and their MIME types. */
const assets = new Map([
  ['/index.html', 'text/html'],
  ['/src/ui/styles.css', 'text/css'],
  ['/src/tactics/defense.js', 'text/javascript'],
  ['/src/tactics/geometry.js', 'text/javascript'],
  ['/src/ui/defense.js', 'text/javascript'],
  ['/data/tactics/5-1/defense.json', 'application/json'],
  ['/src/tactics/serve-receive.js', 'text/javascript'],
  ['/src/storage/tactics.js', 'text/javascript'],
  ['/src/ui/tactics-editor.js', 'text/javascript'],
  ['/src/ui/tactics.css', 'text/css'],
  ['/data/tactics/5-1/serve-receive.json', 'application/json'],
  ['/src/ui/dialog.js', 'text/javascript'],
  ['/src/ui/recording.js', 'text/javascript'],
  ['/src/ui/recording.css', 'text/css'],
  ['/src/tactics/revision.js', 'text/javascript'],
  ['/src/ui/library.js', 'text/javascript'],
  ['/src/ui/library.css', 'text/css'],
  ['/src/storage/database.js', 'text/javascript'],
  ['/src/storage/archive.js', 'text/javascript'],
  ['/src/stats/observations.js', 'text/javascript'],
  ['/src/storage/csv.js', 'text/javascript'],
  ['/src/storage/download.js', 'text/javascript'],
  ['/src/ui/console.js', 'text/javascript'],
  ['/src/core/quick-edit.js', 'text/javascript'],
  ['/src/core/results.js', 'text/javascript'],
  ['/src/core/continuity.js', 'text/javascript'],
  ['/src/core/presets.js', 'text/javascript'],
  ['/src/core/field-sources.js', 'text/javascript'],
  ['/src/core/assistance.js', 'text/javascript'],
  ['/src/core/shortcuts.js', 'text/javascript'],
  ['/src/ui/presets.js', 'text/javascript'],
  ['/src/ui/presets.css', 'text/css'],
  ['/src/ui/keyboard.js', 'text/javascript'],
  ['/src/ui/keyboard.css', 'text/css'],
  ['/src/core/spatial.js', 'text/javascript'],
  ['/src/ui/court-input.js', 'text/javascript'],
  ['/src/core/action-draft.js', 'text/javascript'],
  ['/data/action-definitions.js', 'text/javascript'],
  ['/data/techniques.js', 'text/javascript'],
  ['/src/ui/main.js', 'text/javascript'],
  ['/src/ui/court.js', 'text/javascript'],
  ['/src/ui/coordinates.js', 'text/javascript'],
  ['/src/ui/icons.js', 'text/javascript'],
  ['/src/ui/match-controls.js', 'text/javascript'],
  ['/src/core/rotation.js', 'text/javascript'],
  ['/data/notation.js', 'text/javascript'],
  ['/src/core/events.js', 'text/javascript'],
  ['/src/core/match.js', 'text/javascript'],
  ['/src/core/rally.js', 'text/javascript'],
  ['/data/demo.js', 'text/javascript'],
]);

/**
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 */
export async function serveStatic(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end();
    return;
  }

  const [path] = request.url.split('?');
  const asset = path === '/' ? '/index.html' : path;
  const type = assets.get(asset);
  if (!type) {
    response.writeHead(404);
    response.end();
    return;
  }

  try {
    const content = await readFile(new URL(`.${asset}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': `${type}; charset=utf-8`,
      'Content-Length': content.length,
      'Cache-Control': 'no-store',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    console.error(error);
    response.writeHead(500);
    response.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createServer(serveStatic);
  server.on('error', (error) => {
    console.error(`Impossible de démarrer le serveur local sur ${host}:${port} (${error.code}).`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`Serveur local sur http://${host}:${port}/ — Ctrl+C pour arrêter.`);
  });
}
