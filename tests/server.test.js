import assert from 'node:assert/strict';
import test from 'node:test';
import { serveStatic } from '../server.js';

/**
 * Capture the response without binding a network port.
 * @param {string} url
 * @param {string} [method]
 * @returns {Promise<{status: number, headers: object, body: string}>}
 */
async function request(url, method = 'GET') {
  const result = { status: 0, headers: {}, body: '' };
  await serveStatic({ method, url }, {
    writeHead(status, headers = {}) {
      result.status = status;
      result.headers = headers;
    },
    end(content) {
      result.body = content?.toString('utf8') ?? '';
    },
  });
  return result;
}

test('la racine sert la page française avec son module et sa feuille de style', async () => {
  const { status, headers, body } = await request('/');
  assert.equal(status, 200);
  assert.equal(headers['Content-Type'], 'text/html; charset=utf-8');
  assert.match(body, /<html lang="fr">/);
  assert.match(body, /type="module" src="\.\/src\/ui\/main\.js"/);
  assert.match(body, /href="\.\/src\/ui\/styles\.css"/);
  assert.equal((await request('/index.html')).body, body);
});

test('les ressources locales ont les types MIME attendus', async () => {
  for (const [url, type] of [
    ['/src/ui/main.js?v=1', 'text/javascript'],
    ['/src/ui/styles.css', 'text/css'],
  ]) {
    const { status, headers, body } = await request(url);
    assert.equal(status, 200);
    assert.equal(headers['Content-Type'], `${type}; charset=utf-8`);
    assert.ok(body.length > 0);
  }
});

test('HEAD renvoie les mêmes en-têtes que GET sans contenu', async () => {
  const head = await request('/', 'HEAD');
  assert.equal(head.status, 200);
  assert.deepEqual(head.headers, (await request('/')).headers);
  assert.equal(head.body, '');
});

test('les fichiers internes et les chemins inconnus restent inaccessibles', async () => {
  for (const url of ['/server.js', '/data/', '/../package.json', '/unknown']) {
    assert.equal((await request(url)).status, 404);
  }
});

test('le serveur refuse les écritures', async () => {
  const { status, headers } = await request('/', 'POST');
  assert.equal(status, 405);
  assert.equal(headers.Allow, 'GET, HEAD');
});

test('tous les imports ES de l’interface sont servis localement en JavaScript', async () => {
  const origin = 'http://127.0.0.1:8080';
  const paths = new Set(['/src/ui/main.js']);
  for (const path of paths) {
    const { status, headers, body } = await request(path);
    assert.equal(status, 200, path);
    assert.equal(headers['Content-Type'], 'text/javascript; charset=utf-8', path);
    for (const [, source] of body.matchAll(/^import .*?from ['"]([^'"]+)['"]/gm)) {
      const url = new URL(source, origin + path);
      assert.equal(url.origin, origin);
      paths.add(url.pathname);
    }
  }
  assert.ok(paths.has('/src/ui/court.js'));
});

test('les exemples 5-1 et la feuille de style tactique sont accessibles localement', async () => {
  const tactics = await request('/data/tactics/5-1/serve-receive.json');
  assert.equal(tactics.status, 200);
  assert.equal(tactics.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.equal(Object.keys(JSON.parse(tactics.body).rotations).length, 6);
  assert.equal((await request('/src/ui/tactics.css')).status, 200);
});

test('les 24 configurations défensives sont servies en JSON', async () => {
  const response = await request('/data/tactics/5-1/defense.json');
  assert.equal(response.status, 200);
  assert.equal(response.headers['Content-Type'], 'application/json; charset=utf-8');
  const { rotations } = JSON.parse(response.body);
  assert.equal(Object.values(rotations).flatMap(group => Object.keys(group)).length, 24);
});

test('la console sans listes déroulantes charge ses commandes, ses styles et sa notation hors ligne', async () => {
  const page = await request('/');
  const main = page.body.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.doesNotMatch(main, /<select|<dialog/);
  for (const id of ['console', 'cancel-draft', 'record', 'attack-origins', 'extra-event', 'end-cause', 'skip', 'reopen']) {
    assert.ok(page.body.includes('id="' + id + '"'));
  }
  for (const path of ['data/action-definitions.js', 'src/stats/observations.js', 'src/ui/console.js', 'src/core/action-draft.js', 'data/techniques.js', 'src/core/events.js', 'data/notation.js', 'src/ui/recording.js', 'src/tactics/revision.js',
    'src/ui/dialog.js', 'src/ui/recording.css']) {
    const resource = await request('/' + path);
    assert.equal(resource.status, 200);
    assert.equal(resource.headers['Content-Type'], 'text/' + (path.endsWith('.css') ? 'css' : 'javascript') + '; charset=utf-8');
  }
});

test('la gestion des matchs et les exports sont accessibles hors ligne', async () => {
  const { body } = await request('/');
  for (const id of ['open-matches', 'save-status', 'matches-page', 'new-match', 'import-match', 'match-file']) {
    assert.ok(body.includes('id="' + id + '"'));
  }
  assert.equal((await request('/src/ui/library.css')).headers['Content-Type'], 'text/css; charset=utf-8');
  for (const resource of ['archive', 'database', 'csv', 'download']) {
    assert.equal((await request('/src/storage/' + resource + '.js')).status, 200);
  }
  assert.equal((await request('/matches.json')).status, 404);
});
