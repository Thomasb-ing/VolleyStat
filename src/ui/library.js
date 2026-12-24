import { uniqueId } from '../core/events.js';
import { matchIdentity, snapshot, duplicateMatch, restoreSession, parseMatch, serializeMatch, retainPlans } from '../storage/archive.js';
import { openDatabase } from '../storage/database.js';
import { exportCsv } from '../storage/csv.js';
import { download, zipCsv } from '../storage/download.js';
import { readDefense, readTactics } from '../storage/tactics.js';
import { body, button, control, modal, node, openPanel } from './dialog.js';
import { openJournal } from './recording.js';

function saveFile(archive, csv = false) {
  const file = 'volley-' + archive.createdAt.slice(0, 10) + '-' + archive.matchId.slice(0, 8);
  if (csv) download(file + '.zip', zipCsv(exportCsv(archive)));
  else download(file + '.json', new Blob([serializeMatch(archive)], { type: 'application/json' }));
}

function describe(info) {
  return info.home + ' – ' + info.away;
}

function progress(info) {
  const date = new Date(info.updatedAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
  return 'Set ' + info.set + ' · ' + info.score.home + ' – ' + info.score.away + ' · ' + date;
}

/** Coordinate snapshots and match navigation. IndexedDB serializes overlapping write transactions. */
export function createLibrary({ capture, restore, create, reset, notify }) {
  const status = control('save-status');
  const message = control('library-message');
  const page = control('matches-page');
  const recovery = control('rescue');
  let db;
  let active;
  let latest;
  let ready = false;
  let pending = Promise.resolve();
  let failed = false;

  function report(error) {
    message.textContent = error.message;
    notify(error.message);
  }

  function showStatus(text, state) {
    status.textContent = text;
    status.dataset.state = state;
    failed = state === 'error';
    recovery.hidden = !failed || !latest;
  }

  function errorStatus(error) {
    showStatus('Non enregistré', 'error');
    report(new Error('Sauvegarde locale impossible. ' + error.message + ' Utilisez l’export JSON dans Matchs.'));
  }

  function save({ start = false, custom = null, viewOnly = false } = {}) {
    if (!ready || (viewOnly && !active)) return Promise.resolve(false);
    if (custom && !active) {
      if (!db) return Promise.resolve(false);
      return db.savePreference(custom.key, custom.book).then(() => true).catch(error => {
        errorStatus(error);
        return false;
      });
    }
    if (start || !active) {
      active = { ...matchIdentity(), revision: null, confirmed: null };
      latest = null;
    }
    const { session, reception, defense, view } = capture();
    let revisions = latest?.tactics.revisions ?? [];
    if (latest && (latest.tactics.reception !== reception || latest.tactics.defense !== defense)) {
      revisions = retainPlans(latest.tactics, latest.history);
    }
    latest = snapshot(active, session, { reception, defense, revisions }, view);
    if (!db) {
      showStatus('Non enregistré', 'error');
      return Promise.resolve(false);
    }
    const target = active;
    const expected = target.revision;
    const revision = uniqueId();
    target.revision = revision;
    showStatus('Enregistrement…', 'pending');
    pending = db.save(latest, expected, revision, custom).then(() => {
      target.confirmed = revision;
      if (target === active && target.revision === revision) showStatus('Enregistré', 'saved');
      return true;
    }).catch(error => {
      if (target === active && target.revision === revision) {
        target.revision = target.confirmed;
        errorStatus(error);
      }
      return false;
    });
    return pending;
  }

  async function getRecord(id) {
    const record = await db.get(id);
    if (!record) throw new Error('Ce match n’est plus disponible.');
    return record;
  }

  async function resume(id) {
    const { archive, info } = await getRecord(id);
    const session = restoreSession(archive);
    await db.activate(id, info.revision);
    latest = archive;
    active = { ...info, confirmed: info.revision };
    restore(session, archive.tactics, archive.view);
    showStatus('Enregistré', 'saved');
    location.hash = '#match';
  }

  function offerResume(info) {
    openPanel('Reprendre le match ?', '', null);
    body.append(node('h3', describe(info)), node('p', progress(info)),
      node('p', info.count ? 'Échange en cours · ' + info.count + ' action(s) enregistrée(s).' : 'La dernière saisie a été enregistrée.'));
    const resumeButton = button('Reprendre', async () => {
      resumeButton.disabled = true;
      try { await resume(info.matchId); modal.close(); }
      catch (error) { control('form-error').textContent = error.message; resumeButton.disabled = false; }
    });
    resumeButton.className = 'primary';
    resumeButton.id = 'resume-last';
    body.append(resumeButton, button('Voir mes matchs', () => { modal.close(); location.hash = '#matchs'; }));
  }

  function card(info) {
    const article = node('article', '', 'panel match-card');
    const heading = node('div', '', 'match-heading');
    const state = info.winner ? 'Terminé' : info.count ? 'Échange en cours' : 'En cours';
    heading.append(node('h2', describe(info)), node('span', state, info.winner ? 'finished' : 'live'));
    const facts = node('p', progress(info) + ' · Sets ' + info.setsWon.home + ' – ' + info.setsWon.away +
      (info.copyOf ? ' · Copie' : '') + ' · ' + info.matchId.slice(0, 8));
    const actions = node('div', '', 'library-actions');
    function add(label, action, className = '') {
      const item = button(label, async () => {
        item.disabled = true;
        try { await action(); }
        catch (error) { report(error); }
        finally { item.disabled = false; }
      });
      item.className = className;
      actions.append(item);
    }
    const read = async () => (await getRecord(info.matchId)).archive;
    add('Reprendre', () => resume(info.matchId), 'primary');
    add('Consulter', async () => openJournal(restoreSession(await read())));
    add('Dupliquer', async () => {
      await db.insert(duplicateMatch(await read()));
      await renderList('Copie indépendante créée.');
    });
    add('JSON', async () => saveFile(await read()));
    add('CSV · ZIP', async () => saveFile(await read(), true));
    add('Supprimer', () => {
      openPanel('Supprimer ce match ?', 'Supprimer définitivement', () => {
        db.remove(info.matchId, info.revision).then(async () => {
          if (info.matchId === active?.matchId) {
            active = latest = null;
            reset();
            showStatus('Prêt', 'idle');
          }
          await renderList('Match supprimé.');
        }).catch(report);
      });
      body.append(node('h3', describe(info)), node('p', progress(info)),
        node('p', 'Son historique sera supprimé de ce navigateur. Les autres matchs seront conservés.'));
    }, 'danger');
    article.append(heading, facts, actions);
    return article;
  }

  async function renderList(text = '') {
    await pending;
    const list = control('match-list');
    list.replaceChildren();
    message.textContent = text;
    if (!db) {
      message.textContent = 'IndexedDB indisponible. Les saisies de cet onglet sont temporaires.';
      return;
    }
    const rows = await db.list();
    if (!rows.length) list.append(node('p', 'Aucun match enregistré sur ce navigateur.', 'empty-library'));
    for (const info of rows) list.append(card(info));
  }

  function route() {
    page.hidden = location.hash !== '#matchs';
    if (!page.hidden) renderList().catch(report);
  }

  async function init() {
    const books = {};
    let candidate;
    try {
      db = await openDatabase();
      for (const [key, legacy] of [['reception', readTactics], ['defense', readDefense]]) {
        books[key] = await db.preference(key);
        if (!books[key]) {
          try {
            books[key] = legacy();
            if (books[key]) await db.savePreference(key, books[key]);
          } catch { notify('Ancien plan inaccessible. Vérifiez vos sauvegardes tactiques.'); }
        }
      }
      const last = await db.preference('active');
      if (last) candidate = (await db.get(last))?.info;
      showStatus('Prêt', 'idle');
    } catch (error) { errorStatus(error); }
    ready = true;
    if (candidate && !candidate.winner && location.hash !== '#matchs') offerResume(candidate);
    return books;
  }

  control('new-match').onclick = () => create();
  recovery.onclick = () => saveFile(latest);
  control('import-match').onclick = () => control('match-file').click();
  control('match-file').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const archive = parseMatch(await file.text());
      if (!db) throw new Error('Import impossible sans IndexedDB.');
      const result = await db.insert(archive);
      const messages = { new: 'Match importé. Sélectionnez Reprendre pour l’ouvrir.',
        identical: 'Ce match est déjà enregistré. Aucun doublon créé.',
        conflict: 'Une autre version de ce match est déjà enregistrée. La version locale a été conservée.' };
      await renderList(messages[result]);
      if (result === 'conflict') {
        openPanel('Deux versions du même match', 'Importer comme copie', () => {
          db.insert(duplicateMatch(archive)).then(() => renderList('Sauvegarde importée comme copie indépendante.')).catch(report);
        });
        body.append(node('p', 'La sauvegarde diffère du match local. Vous pouvez conserver les deux versions en créant une copie avec un nouvel identifiant. Fermez pour annuler.'));
      }
    } catch (error) { report(error); }
    finally { event.target.value = ''; }
  };
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', event => {
    if (latest && (failed || active.revision !== active.confirmed)) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  // Device settings are shared by matches, independent of the active match revision.
  async function preferences(key, settings) {
    if (!settings) return db?.preference(key);
    if (!db) throw new Error('IndexedDB indisponible.');
    return db.savePreference(key, settings);
  }
  return { init, route, save, keyboardPreferences: value => preferences('keyboard', value),
    presetPreferences: value => preferences('presets', value) };
}
