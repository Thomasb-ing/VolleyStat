import { uniqueId } from '../core/events.js';
import { importStatus, restoreSession } from './archive.js';

const stores = ['matches', 'summaries', 'settings'];

/** @param {import('./archive.js').Archive} archive */
function summary(archive, revision) {
  const { matchId, createdAt, updatedAt, copyOf, match } = archive;
  const { set, teams, winner, setsWon } = match;
  return { matchId, createdAt, updatedAt, copyOf, revision, home: teams.home.name, away: teams.away.name,
    set: set.number, score: set.score, winner, setsWon, count: set.events.length };
}

/** A read/check/write operation runs in one transaction. Resolve only on commit. */
function transaction(db, mode, start) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const [matches, summaries, settings] = stores.map(name => tx.objectStore(name));
    let result;
    let failure;
    function run(callback) {
      try { callback(); }
      catch (error) { failure = error; tx.abort(); }
    }
    function read(request, callback) {
      request.onsuccess = () => run(() => callback(request.result));
    }
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Écriture locale interrompue.'));
    run(() => start({ matches, summaries, settings, read, done: value => { result = value; } }));
  });
}

function checkRevision(stored, expected) {
  if ((stored?.revision ?? null) !== expected) {
    throw new Error('Ce match a été modifié ou supprimé dans un autre onglet. Exportez votre saisie avant de recharger.');
  }
}

/** @param {IDBDatabase} db */
function repository(db) {
  const readOnly = start => transaction(db, 'readonly', start);
  const write = start => transaction(db, 'readwrite', start);
  return {
    close: () => db.close(),
    list: () => readOnly(({ summaries, read, done }) => read(summaries.getAll(), rows =>
      done(rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))))),
    preference: key => readOnly(({ settings, read, done }) => read(settings.get(key), done)),
    get: id => readOnly(({ matches, summaries, read, done }) =>
      read(summaries.get(id), info => read(matches.get(id), archive => done(archive && { info, archive })))),
    activate: (id, revision) => write(({ summaries, settings, read }) => {
      read(summaries.get(id), stored => {
        checkRevision(stored, revision);
        settings.put(id, 'active');
      });
    }),
    save(archive, expected, revision, custom) {
      return write(({ matches, summaries, settings, read, done }) => {
        read(summaries.get(archive.matchId), stored => {
          checkRevision(stored, expected);
          const info = summary(archive, revision);
          matches.put(archive, archive.matchId);
          summaries.put(info, archive.matchId);
          settings.put(archive.matchId, 'active');
          if (custom) settings.put(custom.book, custom.key);
          done(info);
        });
      });
    },
    insert(archive) {
      restoreSession(archive);
      return write(({ matches, summaries, read, done }) => {
        read(matches.get(archive.matchId), existing => {
          const status = importStatus(existing, archive);
          if (status === 'new') {
            matches.add(archive, archive.matchId);
            summaries.add(summary(archive, uniqueId()), archive.matchId);
          }
          done(status);
        });
      });
    },
    remove(id, revision) {
      return write(({ matches, summaries, settings, read }) => {
        read(summaries.get(id), stored => {
          checkRevision(stored, revision);
          matches.delete(id);
          summaries.delete(id);
          read(settings.get('active'), active => { if (active === id) settings.delete('active'); });
        });
      });
    },
    savePreference: (key, value) => write(({ settings }) => settings.put(value, key)),
  };
}

export function openDatabase(factory = globalThis.indexedDB, name = 'volley-stat') {
  return new Promise((resolve, reject) => {
    if (!factory) throw new Error('IndexedDB indisponible dans ce navigateur.');
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      for (const store of stores) if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Fermez les autres onglets VolleyStat et rechargez la page.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(repository(db));
    };
  });
}
