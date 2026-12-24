import { observationStats } from '../stats/observations.js';
import { detailKeys } from '../../data/action-definitions.js';
import { onCourt, rotationName } from '../core/rotation.js';
import { sides } from '../core/match.js';
import { currentFormations } from './archive.js';

const contextFields = 'matchId setId setNumber rallyId rallyIndex status serving homeRotation awayRotation homeLineupId awayLineupId homeBefore awayBefore homeAfter awayAfter rallyWinner endCause';
const columns = {
  players: 'matchId teamId teamName playerId number name tacticalRole',
  matches: 'matchId schemaVersion createdAt updatedAt copyOf homeTeamId homeName awayTeamId awayName homeSets awaySets winner currentSetId rules',
  sets: 'matchId setId setNumber target firstServing serving homeScore awayScore winner homeTurn awayTurn',
  rallies: contextFields + ' timestamp endedAt tacticalVersion',
  events: contextFields + ' eventId sequenceIndex timestamp teamId playerId actionType rotationalPosition tacticalRole tacticalFormationId tacticalVersion originZone originX originY targetZone targetX targetY targetOut landingSide landingX landingY observedZone observedSide observedX observedY quality outcome technique recipientId blockerIds teamFault originSide targetSide attackType landingZone touchedBy contactEventId qualityScore blockersComplete blockerCount blockTouchId countsAsFault fieldSources ' + detailKeys.join(' '),
  lineups: 'matchId setId rallyId lineupId snapshotKind teamId turn rotation rotationalPosition row starterId regularId playerId tacticalRole libero',
  tactical_formations: 'matchId tacticalFormationId tacticalVersion phase rotation attackType variant active preferred plan',
};

function cell(value) {
  if (value == null) return '';
  if (typeof value !== 'string') return String(value);
  // Prevent a user-supplied name from being interpreted as a spreadsheet formula.
  const text = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

/** UTF-8 BOM, comma delimiter, decimal point, CRLF. Missing values stay empty. */
export function csvText(fields, rows) {
  const keys = fields.split(' ');
  return '\uFEFF' + [keys.join(','), ...rows.map(row => keys.map(k => cell(row[k])).join(','))].join('\r\n') + '\r\n';
}

/** @param {import('./archive.js').Archive} archive */
export function matchTables(archive) {
  const { matchId, match, createdAt, updatedAt, schemaVersion, copyOf, tactics } = archive;
  const { teams, setsWon, winner, rules } = match;
  const tables = Object.fromEntries(Object.keys(columns).map(key => [key, []]));
  const setKey = set => matchId + ':set:' + set.number;
  tables.matches.push({ matchId, schemaVersion, createdAt, updatedAt, copyOf, homeTeamId: 'home', awayTeamId: 'away',
    homeName: teams.home.name, awayName: teams.away.name, homeSets: setsWon.home, awaySets: setsWon.away, winner,
    currentSetId: setKey(match.set), rules: JSON.stringify(rules) });
  for (const teamId of sides) {
    for (const p of teams[teamId].players) {
      tables.players.push({ matchId, teamId, teamName: teams[teamId].name, playerId: p.id, number: p.number, name: p.name, tacticalRole: p.role });
    }
  }
  for (const set of [...match.completed, match.set]) {
    const setId = setKey(set);
    tables.sets.push({ matchId, setId, setNumber: set.number, target: set.target, firstServing: set.firstServing,
      serving: set.serving, homeScore: set.score.home, awayScore: set.score.away, winner: set.winner,
      homeTurn: set.rotations.home.turn, awayTurn: set.rotations.away.turn });
    function lineups(rotations, snapshotKind, rallyId = null) {
      const ids = {};
      for (const teamId of sides) {
        const rotation = rotations[teamId];
        const lineupId = setId + ':' + (rallyId ?? snapshotKind) + ':' + teamId;
        ids[teamId] = lineupId;
        const name = rotationName(teams[teamId], rotation);
        for (const { post, row, player, regular } of onCourt(teams[teamId], rotation)) {
          tables.lineups.push({ matchId, setId, rallyId, lineupId, snapshotKind, teamId, turn: rotation.turn,
            rotation: name, rotationalPosition: post, row, starterId: rotation.lineup.starters[(post - 1 + rotation.turn) % 6],
            regularId: regular.id, playerId: player.id, tacticalRole: player.role, libero: player.role === 'LIBERO' });
        }
      }
      return ids;
    }
    const starters = {};
    for (const side of sides) {
      const initial = set.rotations[side].lineup.starters;
      starters[side] = { turn: 0, libero: null, lineup: { slots: initial, starters: initial } };
    }
    lineups(starters, 'initial');
    lineups(set.rotations, set.winner ? 'final' : 'current');
    const rallies = [...set.rallies];
    if (!set.winner && (set.events.length || set.endCause)) {
      rallies.push({ rallyId: set.rallyId, events: set.events, scoreBefore: set.score, serving: set.serving,
        rotationsBefore: set.rotations, endCause: set.endCause, timestamp: set.events[0]?.timestamp,
        tacticalVersion: set.events.find(item => item.tacticalVersion)?.tacticalVersion });
    }
    for (const [rallyIndex, rally] of rallies.entries()) {
      const { rallyId, scoreBefore, scoreAfter, rotationsBefore, serving, endCause, timestamp, endedAt, tacticalVersion } = rally;
      const ids = lineups(rotationsBefore, 'rally', rallyId);
      const context = { matchId, setId, setNumber: set.number, rallyId, rallyIndex, status: scoreAfter ? 'completed' : 'in_progress',
        serving, homeRotation: rotationName(teams.home, rotationsBefore.home), awayRotation: rotationName(teams.away, rotationsBefore.away),
        homeLineupId: ids.home, awayLineupId: ids.away, homeBefore: scoreBefore.home, awayBefore: scoreBefore.away,
        homeAfter: scoreAfter?.home, awayAfter: scoreAfter?.away, rallyWinner: rally.winner, endCause };
      tables.rallies.push({ ...context, timestamp, endedAt, tacticalVersion });
      for (const event of rally.events) {
        tables.events.push({ ...context, ...event, ...observationStats(event, rally.events[event.sequenceIndex - 1]), blockerIds: event.blockerIds?.join('|'),
          fieldSources: JSON.stringify(event.fieldSources),
          originX: event.originPosition?.x, originY: event.originPosition?.y,
          targetX: event.targetPosition?.x, targetY: event.targetPosition?.y,
          landingX: event.landingPosition?.x, landingY: event.landingPosition?.y,
          observedX: event.observedPosition?.x, observedY: event.observedPosition?.y });
      }
    }
  }
  const seen = new Set();
  const current = currentFormations(tactics);
  for (const { tacticalFormationId, tacticalVersion, plan } of [...current, ...tactics.revisions]) {
    const id = tacticalFormationId + '@' + tacticalVersion;
    if (seen.has(id)) continue;
    const active = seen.size < current.length;
    seen.add(id);
    const [, phase, rotation, attackType, variant] = tacticalFormationId.split('/');
    const preferred = active && (!variant || tactics.defense.rotations[rotation][attackType].variant === variant);
    tables.tactical_formations.push({ matchId, tacticalFormationId, tacticalVersion, phase, rotation, attackType,
      variant, active, preferred, plan: JSON.stringify(plan) });
  }
  return tables;
}

export function exportCsv(archive) {
  const tables = matchTables(archive);
  return Object.fromEntries(Object.entries(columns).map(([name, fields]) => [name + '.csv', csvText(fields, tables[name])]));
}
