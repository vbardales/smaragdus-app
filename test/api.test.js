// API tests (Node's built-in runner, no dependency): `npm test`.
// Each run starts the server on a random port with a throw-away state file, so nothing touches the real game state.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const ADMIN = 'test-admin-pw';
const roster = JSON.parse(fs.readFileSync(path.join(root, 'seed-players.json'), 'utf8'));
let proc, base;

before(async () => {
  const port = 41000 + Math.floor(Math.random() * 2000);
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'smaragdus-')), 'data.json');
  base = `http://localhost:${port}`;
  proc = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port), ADMIN_PASSWORD: ADMIN, DATA_FILE: dataFile, SMTP_USER: '', SMTP_PASS: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' } });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (code) => reject(new Error(`server exited with ${code}`)));
    setTimeout(() => reject(new Error('server did not start')), 8000);
  });
  // the seed roster carries the real current points: the tests start from zero
  for (const p of roster) await api(ADMIN, 'POST', '/api/admin/set-points', { playerId: p.id, points: 0 });
});
after(() => proc?.kill());

async function api(token, method, url, body) {
  const res = await fetch(base + url, { method, headers: { 'x-token': token ?? '', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const admin = (method, url, body) => api(ADMIN, method, url, body);
const byFaction = (id) => roster.filter((p) => p.factionId === id);
const give = (p, n) => admin('POST', '/api/admin/grant', { playerId: p.id, amount: n });
const invest = (p, target, amount) => api(p.code, 'POST', '/api/allocate', { targetId: target, amount });

// ---------- landing page / identification ----------
test('no code or a wrong code is refused (red message on the page)', async () => {
  assert.equal((await api('', 'GET', '/api/state')).status, 401);
  assert.equal((await api('mauvais', 'GET', '/api/state')).status, 401);
});

test('the admin password gives the admin role', async () => {
  const r = await admin('GET', '/api/state');
  assert.equal(r.status, 200);
  assert.equal(r.json.role, 'admin');
  assert.ok(Array.isArray(r.json.players) && r.json.config);
});

test('a player code gives the player role, whatever its case', async () => {
  const p = roster[0];
  for (const code of [p.code, p.code.toUpperCase()]) {
    const r = await api(code, 'GET', '/api/state');
    assert.equal(r.status, 200);
    assert.equal(r.json.role, 'player');
    assert.equal(r.json.me.id, p.id);
    assert.equal(r.json.players, undefined, 'a player never gets the player list');
    assert.equal(r.json.config, undefined, 'a player never gets the configuration');
  }
});

test('the player routes are closed to players', async () => {
  const p = roster[0];
  assert.equal((await api(p.code, 'POST', '/api/admin/grant', { playerId: p.id, amount: 5 })).status, 403);
  assert.equal((await api(p.code, 'PUT', '/api/admin/config', {})).status, 403);
});

// ---------- spectator ----------
test('spectator view: reachable without any code, read-only', async () => {
  const pub = await api('', 'GET', '/api/public');
  assert.equal(pub.status, 200);
  assert.equal(pub.json.planets.length, 7);
  assert.equal(pub.json.chronicle.length, 2, 'two chroniclers');
  assert.ok(!/\d/.test(pub.json.chronicle.map((c) => c.text).join(' ')), 'the chronicle has no figure');
  assert.equal((await api('', 'POST', '/api/allocate', { targetId: 'grus-loyalist', amount: 1 })).status, 401, 'a spectator cannot invest');
});

test('spectator view: only short excerpts of unlocked tiers, comments without figures', async () => {
  const pub = (await api('', 'GET', '/api/public')).json;
  for (const p of pub.planets) {
    assert.ok(Array.isArray(p.excerpts));
    for (const x of p.excerpts) assert.ok(x.text.length <= 241, 'an excerpt is short');
  }
  for (const b of pub.bubbles) assert.ok(!/d/.test(b.text), 'a bubble has no figure');
});

test('spectator view: no player data, no report text', async () => {
  const txt = JSON.stringify((await api('', 'GET', '/api/public')).json);
  for (const p of roster) {
    assert.ok(!txt.includes(p.code), 'a code leaks');
    assert.ok(!p.email || !txt.includes(p.email), 'an email leaks');
  }
  for (const word of ['fluff', 'prize', 'inbox', 'alloc', 'rules']) assert.ok(!txt.includes(word), `${word} leaks`);
});

// ---------- investments ----------
test('investments are bounded by the available points', async () => {
  const p = byFaction('loyalist')[0];
  await give(p, 5);
  const bad = async (amount) => (await invest(p, 'grus-loyalist', amount)).json.error;
  assert.match(await bad(6), /Réserve insuffisante/);
  assert.match(await bad(0), /Montant invalide/);
  assert.match(await bad(2.5), /Entier attendu|Montant invalide/);
  assert.match(await bad(-3), /Montant invalide/);
  const ok = await invest(p, 'grus-loyalist', 5);
  assert.equal(ok.json.ok, true);
  assert.equal((await api(p.code, 'GET', '/api/state')).json.me.points, 0);
  assert.match((await invest(p, 'grus-loyalist', 1)).json.error, /Réserve insuffisante/);
});

test('a player tied to a camp cannot invest in the other camp, nor on a planet directly', async () => {
  const p = byFaction('loyalist')[1];
  await give(p, 5);
  assert.match((await invest(p, 'grus-renegade', 1)).json.error, /Allégeance incompatible/);
  assert.match((await invest(p, 'grus', 1)).json.error, /Choisissez un camp/);
});

// ---------- tiers: who learns what ----------
const firstTier = (planetId) => JSON.parse(fs.readFileSync(path.join(root, 'seed-planets.json'), 'utf8')).find((p) => p.id === planetId).tiers.find((x) => !x.shared).threshold;
test('the camp that reaches a threshold first wins the tier, the other camp learns nothing', async () => {
  const [lo] = byFaction('loyalist').slice(2), re = byFaction('renegade')[0];
  const need = firstTier('leo') + 5;
  await give(lo, need); await give(re, 25);
  await invest(re, 'leo-renegade', 3);
  await invest(lo, 'leo-loyalist', need); // first contact (1) and the first tier
  const loy = (await api(lo.code, 'GET', '/api/state')).json, ren = (await api(re.code, 'GET', '/api/state')).json;
  const tiers = (s) => s.targets.find((t) => t.id === 'leo').tiers;
  assert.ok(tiers(loy).some((t) => t.winnerSide === 'loyalist'), 'the winners see the tier');
  assert.ok(loy.inbox.length > 0, 'the winners get their reports');
  assert.ok(!tiers(ren).some((t) => t.winnerSide === 'loyalist'), 'the other camp does not see the tier');
  assert.ok(!ren.log.some((l) => /PALIER/.test(l.text)), 'the other camp does not see the log line');
  assert.ok(!JSON.stringify(ren.front).includes('Une étape est franchie sur Leo'), 'the other camp does not get a public hint in the map history');
  const pub = (await api('', 'GET', '/api/public')).json;
  assert.ok(pub.planets.find((p) => p.id === 'leo').share > 0.6, 'the spectator sees the loyalist lead on Leo');
  assert.ok(!JSON.stringify(pub.planets.find((p) => p.id === 'leo').history).includes('Une étape est franchie'), 'visitors do not get the private tier event through the public history');
  assert.ok(!JSON.stringify(pub).includes('totals'), 'no totals');
});

test('player state exposes only the camp share, never raw planet or camp scores', async () => {
  const [lo] = byFaction('loyalist'), re = byFaction('renegade')[0];
  await give(lo, 17); await give(re, 8);
  await invest(lo, 'leo-loyalist', 17);
  await invest(re, 'leo-renegade', 8);
  const state = (await api(lo.code, 'GET', '/api/state')).json;
  const adminState = (await admin('GET', '/api/state')).json;
  const planet = state.targets.find((t) => t.id === 'leo');
  const gauges = state.targets.filter((t) => t.kind === 'gauge' && t.planetId === 'leo');
  const raw = adminState.targets.filter((t) => t.kind === 'gauge' && t.planetId === 'leo');
  const expectedShare = Math.round(raw.find((g) => g.side === 'loyalist').total / raw.reduce((n, g) => n + g.total, 0) * 100);
  assert.equal(Object.hasOwn(planet, 'total'), false, 'the raw total is omitted');
  assert.equal(gauges.find((g) => g.side === 'loyalist').total, expectedShare, 'the map receives a rounded relative share');
  assert.equal(gauges.find((g) => g.side === 'renegade').total, 100 - expectedShare, 'the map receives the complementary share');
});

test('the document of a won tier is for the whole camp (and free players), the bonus only for those who invested', async () => {
  const free = byFaction('alpha')[0], lo = byFaction('loyalist')[4];
  const need = firstTier('phoenix') + 5;
  await give(lo, need);
  await invest(lo, 'phoenix-loyalist', need); // a tier is won here, whatever the other tests did
  const s = (await api(free.code, 'GET', '/api/state')).json;
  assert.ok(s.inbox.some((m) => !m.teaser && m.fluff), 'the full document is delivered');
  assert.ok(s.inbox.every((m) => !m.teaser), 'no more teasers');
  assert.ok(s.inbox.every((m) => !m.hasPrize && !m.docs.some((d) => d.type === 'prize')), 'no lot without having invested (a bonus without lot is for the whole camp)');
});

test('unlocked tiers stay hidden from players: not even their number is sent', async () => {
  const p = byFaction('loyalist')[3];
  const s = (await api(p.code, 'GET', '/api/state')).json;
  assert.ok(s.targets.every((t) => !t.tiers.some((x) => x.hidden)));
});

// ---------- import (admin) ----------
test('importing planets keeps points and won tiers', async () => {
  const before = (await admin('GET', '/api/state')).json;
  const planets = before.config.targets.filter((t) => t.kind === 'planet').map(({ id, name, specialty, nature, fx, lbl, x, y, tiers }) => ({ id, name, specialty, nature, fx, lbl, x, y, tiers }));
  planets.find((p) => p.id === 'cancer').x = 12.5;
  const r = await admin('POST', '/api/admin/import-planets', { planets });
  assert.equal(r.json.updated, 7);
  const after = (await admin('GET', '/api/state')).json;
  assert.equal(after.config.targets.find((t) => t.id === 'cancer').x, 12.5);
  assert.equal(after.targets.find((t) => t.id === 'leo').tiers.filter((t) => t.unlocked).length, before.targets.find((t) => t.id === 'leo').tiers.filter((t) => t.unlocked).length);
  assert.match((await admin('POST', '/api/admin/import-planets', { planets: [{ id: 'grus-loyalist', name: 'x', tiers: [] }] })).json.error, /jauge/);
});

test('importing players keeps the fields the file does not mention', async () => {
  const p = roster[5];
  const r = await admin('POST', '/api/admin/import-players', { players: [{ id: p.id, name: p.name, code: p.code }] });
  assert.deepEqual(r.json, { ok: true, added: 0, updated: 1 });
  const after = (await admin('GET', '/api/state')).json.players.find((x) => x.id === p.id);
  assert.equal(after.email, p.email);
  assert.equal(after.army, p.army);
  assert.equal(after.fluffName, p.fluffName);
  assert.equal(after.factionId, p.factionId);
});

test('typed documents are kept, sanitized, and old flat fields are migrated into documents', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  const planet = cfg.targets.find((x) => x.kind === 'planet');
  const tier = planet.tiers[1];
  assert.ok(Array.isArray(tier.docs), 'the config exposes documents');
  tier.docs = [{ type: 'image', url: '/img/x.webp', caption: 'Légende', cssClass: 'Grus Sombre!' }, { type: 'bogus', text: 'x' }, { type: 'prize', text: 'Un lot' }];
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const back = (await admin('GET', '/api/state')).json.config.targets.find((x) => x.id === planet.id).tiers.find((x) => x.id === tier.id);
  assert.deepEqual(back.docs.map((d) => d.type), ['image', 'prize'], 'unknown types are dropped');
  assert.equal(back.docs[0].cssClass, 'grussombre', 'the world class is sanitized');
  const old = structuredClone(cfg); const o = old.targets.find((x) => x.id === planet.id).tiers.find((x) => x.id === tier.id);
  delete o.docs; o.fluff = 'Texte'; o.images = ['/img/y.webp']; o.nature = 'Monde mort';
  assert.equal((await admin('PUT', '/api/admin/config', old)).status, 200);
  const mig = (await admin('GET', '/api/state')).json.config.targets.find((x) => x.id === planet.id).tiers.find((x) => x.id === tier.id);
  assert.deepEqual(mig.docs.map((d) => d.type), ['fluff', 'image', 'reclass']);
});

test('a configuration cannot drop a faction that players still use', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  cfg.factions = cfg.factions.filter((f) => f.id !== 'loyalist');
  const r = await admin('PUT', '/api/admin/config', cfg);
  assert.equal(r.status, 400);
  assert.match(r.json.error, /encore utilisée/);
});

test('importing players keeps the Discord pseudo and shows it to the admin only', async () => {
  const p = roster[0];
  assert.equal((await admin('POST', '/api/admin/import-players', { players: [{ id: p.id, name: p.name, code: p.code, discord: 'Pseudo-Test' }] })).status, 200);
  assert.equal((await admin('GET', '/api/state')).json.players.find((q) => q.id === p.id).discord, 'Pseudo-Test');
  assert.ok(!JSON.stringify((await api(p.code, 'GET', '/api/state')).json).includes('Pseudo-Test'), 'not sent to players');
  assert.ok(!JSON.stringify((await api('', 'GET', '/api/public')).json).includes('Pseudo-Test'), 'not sent to visitors');
});

test('a player without an e-mail address gets no mail: the server refuses, nothing leaks', async () => {
  const p = roster.find((q) => !q.email);
  assert.ok(p, 'the roster has a player without e-mail (waiting for it)');
  const r = await admin('POST', '/api/admin/mail', { playerId: p.id, subject: 'x', body: 'y' });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /Pas d'adresse mail valide/);
});

test('importing players refuses duplicate codes before changing anything', async () => {
  const r = await admin('POST', '/api/admin/import-players', { players: [{ name: 'A', code: 'dupcode1' }, { name: 'B', code: 'dupcode1' }] });
  assert.match(r.json.error, /deux joueurs/);
  assert.equal((await api('dupcode1', 'GET', '/api/state')).status, 401);
});

test('importing players sets their points (new and existing), refuses negatives', async () => {
  const ok = await admin('POST', '/api/admin/import-players', { players: [{ name: 'Pointeur Test', code: 'ptstest1', points: 42 }] });
  assert.equal(ok.status, 200);
  const s1 = await admin('GET', '/api/state');
  const pl = () => Object.values(s1.json.players || {}).find((p) => p.code === 'ptstest1');
  assert.equal(pl().points, 42);
  assert.equal((await admin('POST', '/api/admin/import-players', { players: [{ name: 'Pointeur Test', code: 'ptstest1', points: 50 }] })).status, 200);
  assert.equal(Object.values((await admin('GET', '/api/state')).json.players).find((p) => p.code === 'ptstest1').points, 50);
  assert.equal((await admin('POST', '/api/admin/import-players', { players: [{ name: 'Pointeur Test', code: 'ptstest1', points: -1 }] })).status, 400);
});

test('importing players restores their assignment on the planets (alloc), checked as a whole', async () => {
  const st = (await admin('GET', '/api/state')).json;
  const g = st.targets.find((t) => t.kind === 'gauge' && t.side === 'renegade');
  const send = (alloc, points = 30) => admin('POST', '/api/admin/import-players', { players: [{ name: 'Alloc Test', code: 'alloctst1', factionId: 'renegade', points, alloc }] });
  assert.equal((await send({ [g.id]: 20 })).status, 200);
  const me = () => Object.values(admin_state.players).find((p) => p.code === 'alloctst1');
  let admin_state = (await admin('GET', '/api/state')).json;
  assert.equal(me().left, 10);
  assert.equal((await send({ [g.id]: 31 })).status, 400); // more than the points
  assert.equal((await send({ nope: 1 })).status, 400); // unknown target
  const loy = st.targets.find((t) => t.kind === 'gauge' && t.side === 'loyalist');
  assert.equal((await send({ [loy.id]: 1 })).status, 400); // camp closed to a renegade
  admin_state = (await admin('GET', '/api/state')).json;
  assert.equal(me().left, 10); // refused imports changed nothing
});

test('export then import rebuilds the whole game: assignments, end of campaign, tiers, register; a bad file changes nothing', async () => {
  const st = (await admin('GET', '/api/state')).json;
  const g = st.targets.find((t) => t.kind === 'gauge' && t.side === 'renegade');
  assert.equal((await admin('POST', '/api/admin/import-players', { players: [{ name: 'Backup Test', code: 'backuptst1', factionId: 'renegade', points: 500, alloc: { [g.id]: 400 }, abilityUsed: true }] })).status, 200);
  assert.equal((await admin('POST', '/api/admin/campaign-end', {})).status, 200);
  const dump = (await admin('GET', '/api/admin/export')).json;
  assert.ok(dump.game.ended && dump.game.log.length && Object.keys(dump.game.tiers).length);
  assert.equal((await admin('POST', '/api/admin/campaign-reopen', {})).status, 200);
  assert.equal((await admin('POST', '/api/admin/reset', {})).status, 200);
  assert.equal((await admin('POST', '/api/admin/import-game', { game: { tiers: { 'nope-1': {} } } })).status, 400);
  assert.equal((await admin('GET', '/api/state')).json.ended, false); // the refused file changed nothing
  assert.equal((await admin('POST', '/api/admin/import-players', { players: dump.players })).status, 200);
  assert.equal((await admin('POST', '/api/admin/import-game', { game: dump.game })).status, 200);
  const after = (await admin('GET', '/api/state')).json;
  assert.equal(after.ended, true);
  const me = Object.values(after.players).find((p) => p.code === 'backuptst1');
  assert.equal(me.left, 100);
  const again = (await admin('GET', '/api/admin/export')).json;
  assert.deepEqual(again.game.tiers, dump.game.tiers);
  assert.equal(again.players.find((p) => p.code === 'backuptst1').abilityUsed, true);
  assert.equal((await admin('POST', '/api/admin/campaign-reopen', {})).status, 200);
});

test('a player never sees the points needed for a tier, neither on the tier list nor in the register', async () => {
  assert.equal((await admin('POST', '/api/admin/import-players', { players: [{ name: 'Seuil Test', code: 'seuiltst1', factionId: 'renegade', points: 500, alloc: { 'grus-renegade': 400 } }] })).status, 200);
  const s = (await api('seuiltst1', 'GET', '/api/state')).json;
  const tiers = s.targets.flatMap((t) => t.tiers || []);
  assert.ok(tiers.some((t) => t.unlocked), 'some tier is won');
  assert.ok(tiers.every((t) => !('threshold' in t)), 'no threshold sent to a player');
  assert.ok(!s.log.some((l) => /^PALIER .*\(\d+\)/.test(l.text)), 'no figure in the register line of a tier');
  const adminLog = (await admin('GET', '/api/state')).json.log;
  assert.ok(adminLog.some((l) => /^PALIER /.test(l.text)));
});

test('tiers lock: points are given but no tier is won or delivered until the admin unlocks', async () => {
  const p = byFaction('loyalist')[6];
  const count = async () => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'leo').tiers.filter((x) => x.unlocked).length;
  assert.equal((await admin('POST', '/api/admin/tiers-lock', { locked: true })).status, 200);
  assert.equal((await admin('GET', '/api/state')).json.tiersLocked, true);
  const before = await count(), inbox0 = (await api(p.code, 'GET', '/api/state')).json.inbox.length;
  await give(p, 3000); await invest(p, 'leo-loyalist', 3000);
  assert.equal(await count(), before, 'nothing won while locked');
  assert.equal((await api(p.code, 'GET', '/api/state')).json.inbox.length, inbox0, 'nothing delivered');
  assert.equal((await api(p.code, 'GET', '/api/state')).json.tiersLocked, undefined, 'players are not told');
  await give(p, 5);
  const again = await api(p.code, 'POST', '/api/allocate', { targetId: 'leo-loyalist', amount: 1 });
  assert.match(again.json.notice, /^Erreur : signal perdu\. Pas de retour des équipes d’exploration\. Réparation par communion avec l’Omnimessie en cours\.$/, 'the error line at each entry while locked');
  assert.equal((await admin('POST', '/api/admin/tiers-lock', { locked: false })).status, 200);
  assert.equal((await api(p.code, 'POST', '/api/allocate', { targetId: 'leo-loyalist', amount: 1 })).json.notice, undefined, 'and nothing once released');
  const tiers = (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'leo').tiers;
  assert.ok(tiers.every((x) => x.unlocked), 'everything reached is settled at once on release');
});

test('inject: an investment applied as if it had been made at a given hour; refused outside the limits and for a player', async () => {
  const p = byFaction('loyalist')[7];
  await give(p, 20);
  const at = Date.now() - 3 * 3600_000;
  const r = await admin('POST', '/api/admin/inject', { playerId: p.id, targetId: 'grus-loyalist', amount: 5, at });
  assert.equal(r.status, 200);
  const line = (await admin('GET', '/api/state')).json.log.find((l) => l.scope === p.id && /→ .*: \+5/.test(l.text));
  assert.ok(line, 'the line is in the register');
  assert.equal(line.t, at, 'with the hour given');
  assert.equal((await admin('POST', '/api/admin/inject', { playerId: p.id, targetId: 'grus-loyalist', amount: 1, at: Date.now() - 30 * 864e5 })).status, 400);
  assert.equal((await admin('POST', '/api/admin/inject', { playerId: p.id, targetId: 'grus-loyalist', amount: 1, at: Date.now() + 3600_000 })).status, 400);
  assert.equal((await api(p.code, 'POST', '/api/admin/inject', { playerId: p.id, targetId: 'grus-loyalist', amount: 1 })).status, 403);
});

test('planet lock and planet reset: only that planet, points kept', async () => {
  const p = byFaction('renegade')[7];
  const planet = async (id) => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === id);
  const won = async (id) => (await planet(id)).tiers.filter((x) => x.unlocked).length;
  assert.equal((await admin('POST', '/api/admin/planet-lock', { planetId: 'draco', locked: true })).status, 200);
  assert.equal((await planet('draco')).tiersLocked, true);
  const d0 = await won('draco');
  await give(p, 2000);
  const r = await invest(p, 'draco-renegade', 1000);
  assert.equal(r.json.notice?.slice(0, 14), 'Erreur : signa', 'the error line on a locked planet');
  assert.equal(await won('draco'), d0, 'nothing won on the locked planet');
  await invest(p, 'unicornis-renegade', 1000);
  assert.ok(await won('unicornis') > 0, 'the other planets still work');
  assert.equal((await api(p.code, 'POST', '/api/allocate', { targetId: 'unicornis-renegade', amount: 1 })).json.notice, undefined);
  assert.equal((await admin('POST', '/api/admin/planet-lock', { planetId: 'draco', locked: false })).status, 200);
  assert.ok(await won('draco') > d0, 'released: settled at once');
  const before = (await admin('GET', '/api/state')).json.players.find((q) => q.id === p.id).alloc['draco-renegade'];
  assert.equal((await admin('POST', '/api/admin/planet-reset-tiers', { planetId: 'draco' })).status, 200);
  assert.equal(await won('draco'), 0, 'tiers of the planet back to zero');
  assert.ok(await won('unicornis') > 0, 'the other planet untouched');
  assert.equal((await admin('GET', '/api/state')).json.players.find((q) => q.id === p.id).alloc['draco-renegade'], before, 'points kept');
  assert.ok(!(await api(p.code, 'GET', '/api/state')).json.inbox.some((m) => m.targetId === 'draco'), 'transmissions of the planet erased');
  assert.equal((await admin('POST', '/api/admin/planet-lock', { planetId: 'nope', locked: true })).status, 400);
});

test('importing points below what was invested drops the assignment instead of refusing (the file wins)', async () => {
  const p = byFaction('loyalist')[8];
  await give(p, 10); await invest(p, 'grus-loyalist', 7);
  const r = await admin('POST', '/api/admin/import-players', { players: [{ name: p.name, code: p.code, points: 0 }] });
  assert.equal(r.status, 200);
  const me = (await admin('GET', '/api/state')).json.players.find((q) => q.id === p.id);
  assert.equal(me.points, 0);
  assert.equal(me.left, 0);
  assert.deepEqual(me.alloc, {}, 'the assignment is gone');
});

test('admin corrections and grants accept an hour (pasted register lines)', async () => {
  const p = byFaction('alpha')[1], at = Date.now();
  assert.equal((await admin('POST', '/api/admin/set-points', { playerId: p.id, points: 9, at })).status, 200);
  assert.equal((await admin('POST', '/api/admin/grant', { playerId: p.id, amount: 2, at: at + 1000 })).status, 200);
  const log = (await admin('GET', '/api/state')).json.log;
  assert.equal(log.find((l) => /^Correction : points de .* fixés à 9/.test(l.text) && l.t === at)?.t, at);
  assert.ok(log.some((l) => /^\+2 points pour/.test(l.text) && l.t === at + 1000));
});

test('scribe prompts: admin only, saved, empty means the default; reset with points zeroes the scores', async () => {
  assert.equal((await api(roster[0].code, 'POST', '/api/admin/scribe-prompts', { loyalist: 'x' })).status, 403);
  assert.equal((await admin('POST', '/api/admin/scribe-prompts', { loyalist: 'Tu es {auteur}. Sois bref.', renegade: '' })).status, 200);
  const sc = (await admin('GET', '/api/state')).json.scribe;
  assert.equal(sc.prompts.loyalist, 'Tu es {auteur}. Sois bref.');
  assert.ok(sc.defaults.renegade.includes('{ton}'), 'the default is given to the box');
  assert.equal((await admin('POST', '/api/admin/scribe-prompts', { loyalist: '', renegade: '' })).status, 200);
  const p = byFaction('loyalist')[9];
  await give(p, 5);
  assert.equal((await admin('POST', '/api/admin/reset', { points: true })).status, 200);
  const players = (await admin('GET', '/api/state')).json.players;
  assert.ok(players.every((q) => q.points === 0 && q.left === 0), 'every score is back to zero');
  for (const q of roster) await give(q, 0);
});

test('planet totals are rounded down: a +25 % bonus never shows as a fraction', async () => {
  const da = roster.find((q) => q.army === 'Dark Angels' && q.factionId === 'loyalist');
  await give(da, 5); await invest(da, 'leo-loyalist', 5);
  const st = (await admin('GET', '/api/state')).json;
  assert.ok(st.targets.filter((x) => x.kind === 'gauge').every((g) => Number.isInteger(g.total)), 'every camp total is a whole number');
});

test('register: transmissions are one line for all players, repeated configuration saves one counter line', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  for (let i = 0; i < 3; i++) assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const log = (await admin('GET', '/api/state')).json.log;
  const lines = log.filter((l) => /^Configuration mise à jour/.test(l.text));
  assert.ok(lines.some((l) => /\(×[3-9]\)$/.test(l.text)), 'saves grouped with a counter');
  assert.ok(!log.some((l) => l.scope && l.scope !== 'public' && !String(l.scope).startsWith('camp:') && /^Transmission reçue/.test(l.text)), 'no per-player transmission line');
  assert.ok(!log.some((l) => /^Extrait intercepté/.test(l.text)), 'no more teaser lines');
});

test('register: the whole history is kept and searchable on the server, the page only carries the newest lines', async () => {
  const st = (await admin('GET', '/api/state')).json;
  assert.ok(st.log.length <= 200, 'the page carries 200 lines at most');
  const r = await admin('GET', '/api/admin/log?q=transmission');
  assert.equal(r.status, 200);
  assert.ok(r.json.total >= 0 && Array.isArray(r.json.lines) && r.json.lines.length <= 500);
  assert.ok(r.json.lines.every((l) => /transmission/i.test(l.text)));
  assert.equal((await api(roster[0].code, 'GET', '/api/admin/log')).status, 403, 'admin only');
});

test('visitors see the points of each camp and legion (assigned or not), never of a one-player legion', async () => {
  const pub = (await api('', 'GET', '/api/public')).json;
  const st = (await admin('GET', '/api/state')).json;
  for (const side of ['loyalist', 'renegade']) {
    const camp = pub.camps.find((x) => x.id === side);
    const fixed = st.players.filter((p) => { const g = st.factions.find((f) => f.id === p.factionId)?.gauge; return g === side || (side === 'loyalist' && g !== 'loyalist' && g !== 'renegade'); });
    assert.equal(camp.points, fixed.reduce((n, p) => n + p.points, 0), 'camp total of ' + side);
  }
  for (const l of pub.legions) {
    const mine = st.players.filter((p) => p.army === l.name);
    if (mine.length < 2) assert.equal(l.points, null, l.name + ' hidden');
    else assert.equal(l.points, mine.reduce((n, p) => n + p.points, 0), l.name);
  }
});

test('document templates: chosen per document, an unknown template falls back to standard', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = () => cfg.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2');
  const fluff = () => tier().docs.find((d) => d.type === 'fluff');
  fluff().template = 'nope';
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  let back = (await admin('GET', '/api/state')).json.config.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2');
  assert.equal(back.docs.find((d) => d.type === 'fluff').template, 'standard');
  fluff().template = 'memo';
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  back = (await admin('GET', '/api/state')).json.config.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2');
  assert.equal(back.docs.find((d) => d.type === 'fluff').template, 'memo');
});

test('document audience: defaults by type, unknown values fall back, saved as chosen', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = cfg.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2'); // a tier without lot
  const blank = { title: '', text: 'x', url: '', caption: '', template: 'standard', cssClass: '', rule: '' };
  tier.docs.push({ ...blank, id: 'aud-rule', type: 'rule' }, { ...blank, id: 'aud-bad', type: 'rule', audience: 'bizarre' }, { ...blank, id: 'aud-all', type: 'image', audience: 'all' });
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const back = (await admin('GET', '/api/state')).json.config.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2');
  const aud = (id) => back.docs.find((d) => d.id === id).audience;
  assert.equal(aud('aud-rule'), 'camp', 'a bonus is for the whole camp by default');
  assert.equal(aud('aud-bad'), 'camp', 'unknown: back to the default');
  assert.equal(aud('aud-all'), 'all', 'saved as chosen');
  back.docs.push({ ...blank, id: 'aud-prize', type: 'prize' }); // a lot is for the contributors by default
  const withLot = (await admin('GET', '/api/state')).json.config;
  withLot.targets = withLot.targets.map((x) => (x.id === 'draco' ? { ...x, tiers: x.tiers.map((y) => (y.id === 'draco-2' ? back : y)) } : x));
  assert.equal((await admin('PUT', '/api/admin/config', withLot)).status, 200);
  const lot = (await admin('GET', '/api/state')).json.config.targets.flatMap((x) => x.tiers || []).find((x) => x.id === 'draco-2');
  assert.equal(lot.docs.find((d) => d.id === 'aud-prize').audience, 'contrib');
  back.docs = lot.docs.filter((d) => !d.id.startsWith('aud-'));
  const again = (await admin('GET', '/api/state')).json.config;
  again.targets = again.targets.map((x) => (x.id === 'draco' ? { ...x, tiers: x.tiers.map((y) => (y.id === 'draco-2' ? back : y)) } : x));
  assert.equal((await admin('PUT', '/api/admin/config', again)).status, 200);
});

test('the tier overview page: a static shell, the data only comes from the admin state', async () => {
  const res = await fetch(base + '/bilan.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Bilan des paliers/);
  assert.ok(!/posteterra|ADMIN_PASSWORD|Karazantor|Malcador/.test(html), 'no data and no secret in the page itself');
  const st = (await admin('GET', '/api/state')).json;
  assert.ok(st.targets.filter((x) => x.kind === 'planet').every((x) => x.tiers.every((y) => Array.isArray(y.camps))), 'the admin state tells which camps opened a tier');
  assert.equal((await api(roster[0].code, 'GET', '/api/state')).json.role === 'admin', false, 'a player does not get the admin state');
});

test('a rule with a percentage gives the camp that won the tier +pct % on the points spent on the other planets', async () => {
  const blank = { title: 'Bonus', text: '', url: '', caption: '', template: 'standard', cssClass: '', rule: '+5%', pct: 5, audience: 'camp' };
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = cfg.targets.find((x) => x.id === 'draco').tiers.find((x) => x.id === 'draco-1');
  tier.docs = tier.docs.filter((d) => d.type !== 'rule');
  tier.docs.push({ ...blank, id: 'draco-1-pct', type: 'rule' });
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  let st = (await admin('GET', '/api/state')).json;
  let won = st.targets.find((x) => x.id === 'draco').tiers.find((x) => x.id === 'draco-1');
  if (!won.unlocked) { const lo = byFaction('loyalist')[0]; await give(lo, 300); await invest(lo, 'draco-loyalist', 300); st = (await admin('GET', '/api/state')).json; won = st.targets.find((x) => x.id === 'draco').tiers.find((x) => x.id === 'draco-1'); }
  assert.ok(won.unlocked && won.winnerSide, 'the tier is won by a camp');
  const side = won.winnerSide, armies = st.config.armies;
  const planets = ['grus', 'phoenix', 'scorpius', 'cancer', 'unicornis', 'leo'];
  const player = roster.find((q) => st.factions.find((f) => f.id === q.factionId)?.gauge === side && !armies.find((a) => a.name === q.army)?.wipe);
  const bonusPlanet = armies.find((a) => a.name === player.army)?.bonus?.planetId;
  const planet = planets.find((x) => x !== bonusPlanet);
  const total = async () => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === planet + '-' + side).total;
  await give(player, 100);
  const before = await total();
  await invest(player, planet + '-' + side, 100);
  const gain = (await total()) - before;
  assert.ok(gain >= 104 && gain <= 105, 'a hundred points count about 105: ' + gain);
  // on the planet of the tier itself: no bonus
  await give(player, 100);
  const dBefore = (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'draco-' + side).total;
  await invest(player, 'draco-' + side, 100);
  const dGain = (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'draco-' + side).total - dBefore;
  const dBonus = armies.find((a) => a.name === player.army)?.bonus?.planetId === 'draco' ? 125 : 100;
  assert.ok(Math.abs(dGain - dBonus) <= 1, 'no tier bonus on Draco itself: ' + dGain);
});

test('a bonus with "lead" goes to the camp with the most points on the world of the tier, not to the one that opened it', async () => {
  const blank = { title: 'Bonus', text: '', url: '', caption: '', template: 'standard', cssClass: '', rule: '+5%', pct: 5, audience: 'camp', lead: true };
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = cfg.targets.find((x) => x.id === 'draco').tiers.find((x) => x.id === 'draco-1');
  tier.docs = tier.docs.filter((d) => d.type !== 'rule'); tier.docs.push({ ...blank, id: 'draco-1-lead', type: 'rule' });
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const emm = roster.find((q) => q.army === 'Militia Imperialis'), elia = roster.find((q) => q.army === 'World Eaters');
  // make loyalists clearly lead on Draco, whoever opened the tier
  await give(emm, 5000); await invest(emm, 'draco-loyalist', 5000);
  const gain = async (p, planet, side) => { await give(p, 100); const get = async () => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === planet + '-' + side).total; const b = await get(); await invest(p, planet + '-' + side, 100); return (await get()) - b; };
  const gl = await gain(emm, 'grus', 'loyalist'), gr = await gain(elia, 'grus', 'renegade');
  assert.ok(gl >= 104 && gl <= 105, 'the leading camp gets the bonus: ' + gl);
  assert.ok(gr >= 99 && gr <= 100, 'the other camp does not: ' + gr);
});

test('a camp that did not pass the tier cannot take the lead of a "lead" bonus when the other camp did', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = cfg.targets.find((x) => x.id === 'draco').tiers.find((x) => x.id === 'draco-1');
  const old = tier.threshold;
  assert.ok(tier.docs.some((d) => d.type === 'rule' && d.lead && d.pct > 0), 'the previous test left a lead bonus on this tier');
  const st = (await admin('GET', '/api/state')).json;
  const dracoRn = st.targets.find((x) => x.id === 'draco-renegade').total, dracoLy = st.targets.find((x) => x.id === 'draco-loyalist').total;
  tier.threshold = Math.floor((dracoRn + dracoLy) / 2) + 1; // above the renegades, below the loyalists
  assert.ok(dracoLy >= tier.threshold && dracoRn < tier.threshold);
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const elia = roster.find((q) => q.army === 'World Eaters'), emm = roster.find((q) => q.army === 'Militia Imperialis');
  await give(elia, 50000); await invest(elia, 'grus-renegade', 50000); // the renegades lead overall by far
  const gain = async (p, side) => { await give(p, 100); const get = async () => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'phoenix-' + side).total; const b = await get(); await invest(p, 'phoenix-' + side, 100); return (await get()) - b; };
  const gl = await gain(emm, 'loyalist'), gr = await gain(elia, 'renegade');
  assert.ok(gl >= 104 && gl <= 105, 'the camp that passed the tier leads: ' + gl);
  assert.ok(gr >= 99 && gr <= 100, 'the camp that did not pass it does not, even with more points overall: ' + gr);
  tier.threshold = old;
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
});

test('the players ranking page: a static shell, no data in it', async () => {
  const res = await fetch(base + '/scores.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Classement des joueurs/);
  assert.ok(!/posteterra|ADMIN_PASSWORD|Karazantor/.test(html), 'no data and no secret in the page itself');
});

// ---------- unknown errors ----------
test('a malformed request answers 400 in French, a server bug answers 500 without internals', async () => {
  const bad = await fetch(base + '/api/admin/config', { method: 'PUT', headers: { 'x-token': ADMIN, 'Content-Type': 'application/json' }, body: '{pas du json' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'Requête mal formée');
  const bug = await admin('PUT', '/api/admin/config', { factions: [], targets: [null] }); // makes the server code throw a TypeError
  assert.equal(bug.status, 500);
  assert.match(bug.json.error, /Anomalie interne/);
  assert.ok(!/undefined|null|TypeError/.test(bug.json.error), 'no internals');
  assert.equal((await api('', 'GET', '/api/public')).status, 200, 'the server is still alive');
});

// ---------- static files ----------
test('static files: a folder or a data file is never served', async () => {
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/map.webp')).status, 200);
  assert.equal((await fetch(base + '/img')).status, 404, 'a directory must not crash the server');
  assert.equal((await fetch(base + '/seed-players.json')).status, 404);
  assert.equal((await fetch(base + '/../server.js')).status, 404);
  assert.equal((await fetch(base + '/')).status, 200, 'the server is still alive');
});

// ---------- services ----------
test('admin services: mail test refuses without SMTP, commentary test answers with its source', async () => {
  assert.equal((await api('x', 'POST', '/api/admin/commentary-test', {})).status, 401);
  const mail = await admin('POST', '/api/admin/mail-test', { to: 'quelquun@example.org' });
  assert.equal(mail.status, 400, 'no SMTP in the tests');
  assert.match(mail.json.error, /Échec|non configuré/i);
  assert.equal((await admin('POST', '/api/admin/mail-test', { to: 'pas-une-adresse' })).status, 400);
  const c = await admin('POST', '/api/admin/commentary-test', {});
  assert.equal(c.status, 200);
  assert.equal(c.json.source, 'banks', 'no API key in the tests');
  assert.ok(c.json.text.length > 10 && !/[0-9]/.test(c.json.text));
  const st = (await admin('GET', '/api/state')).json;
  assert.equal(st.commentary.provider, null);
  assert.equal(st.commentary.last.source, 'banks');
  assert.equal((await api(roster[0].code, 'GET', '/api/state')).json.commentary, undefined, 'a player does not see the services');
});

// ---------- corrections ----------
test('admin corrections: player total and planet score can be set, never below what was invested', async () => {
  assert.equal((await admin('POST', '/api/admin/player', { name: 'Correction', code: 'correction-test', factionId: 'loyalist' })).status, 200);
  const p = { id: (await admin('GET', '/api/state')).json.players.find((x) => x.code === 'correction-test').id, code: 'correction-test' };
  await give(p, 10);
  await invest(p, 'scorpius-loyalist', 4);
  const st = async () => (await admin('GET', '/api/state')).json;
  assert.equal((await admin('POST', '/api/admin/set-points', { playerId: p.id, points: 2 })).status, 400, 'below the invested points');
  assert.equal((await admin('POST', '/api/admin/set-points', { playerId: p.id, points: 7 })).status, 200);
  assert.equal((await st()).players.find((x) => x.id === p.id).points, 7);
  assert.equal((await api(p.code, 'POST', '/api/admin/set-points', { playerId: p.id, points: 99 })).status, 403, 'a player cannot');
  assert.equal((await admin('POST', '/api/admin/set-gauge', { targetId: 'scorpius-loyalist', value: 12 })).status, 200);
  const g = (await st()).targets.find((x) => x.id === 'scorpius-loyalist');
  assert.equal(g.total, 12, 'the score is the one typed');
  assert.equal((await admin('POST', '/api/admin/set-gauge', { targetId: 'scorpius-loyalist', value: -1 })).status, 400);
  assert.equal((await admin('POST', '/api/admin/set-gauge', { targetId: 'scorpius', value: 3 })).status, 400, 'a planet is not a gauge');
  await admin('POST', '/api/admin/set-gauge', { targetId: 'scorpius-loyalist', value: 12 });
  assert.equal((await admin('POST', '/api/admin/reset', {})).status, 200);
  const after = (await st()).targets.find((x) => x.id === 'scorpius-loyalist');
  assert.equal(after.total, 0, 'a reset also drops the score corrections');
});

test('the visitor view carries the scribes\' opinion of each planet, without figures', async () => {
  const pub = (await api('', 'GET', '/api/public')).json;
  for (const p of pub.planets) {
    assert.ok(Array.isArray(p.opinions));
    for (const o of p.opinions) assert.ok(!/[0-9]/.test(o.text), 'an opinion has no figure');
  }
});

test('the visitor view only shows the excerpts of shared tiers, and image links are limited to http(s) or site paths', async () => {
  const pub = (await api('', 'GET', '/api/public')).json;
  assert.ok(pub.planets.every((p) => Array.isArray(p.excerpts)));
  const cfg = (await admin('GET', '/api/state')).json.config;
  const tier = cfg.targets.find((x) => x.kind === 'planet').tiers[1];
  tier.docs = [{ type: 'image', url: 'javascript:alert(1)' }];
  assert.equal((await admin('PUT', '/api/admin/config', cfg)).status, 200);
  const back = (await admin('GET', '/api/state')).json.config.targets.find((x) => x.kind === 'planet').tiers[1];
  assert.equal(back.docs[0].url, '', 'a javascript: link is dropped');
});

test('the configuration JSON may carry players: imported with the configuration, all or nothing', async () => {
  const cfg = (await admin('GET', '/api/state')).json.config;
  const bad = await admin('PUT', '/api/admin/config', { ...cfg, players: [{ name: 'Sans code', code: 'x' }] });
  assert.equal(bad.status, 400, 'an invalid player refuses the whole file');
  const ok = await admin('PUT', '/api/admin/config', { ...cfg, players: [{ name: 'Joueur JSON', code: 'json-player-1', factionId: 'neutral' }] });
  assert.equal(ok.status, 200);
  assert.ok((await admin('GET', '/api/state')).json.players.some((p) => p.code === 'json-player-1'));
});

// ---------- notes for the scribes ----------
test('notes of the organizer: admin only, shown to the admin, never in the public payload', async () => {
  const secret = 'Rumeur secrète sur le terrain de la table trois';
  assert.equal((await api(roster[0].code, 'POST', '/api/admin/note', { text: secret })).status, 403);
  assert.equal((await admin('POST', '/api/admin/note', { text: '' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/note', { text: secret, planetId: 'nulle-part' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/note', { text: secret, planetId: 'grus' })).status, 200);
  const notes = (await admin('GET', '/api/state')).json.notes;
  assert.ok(notes.some((n) => n.text === secret && n.planetId === 'grus'));
  assert.ok(!JSON.stringify((await api('', 'GET', '/api/public')).json).includes('secrète'), 'a note never reaches the public view');
  assert.ok(!JSON.stringify((await api(roster[0].code, 'GET', '/api/state')).json).includes('secrète'), 'nor a player');
  const id = notes.find((n) => n.text === secret).id;
  assert.equal((await admin('POST', '/api/admin/note-delete', { id })).status, 200);
  assert.ok(!(await admin('GET', '/api/state')).json.notes.some((n) => n.id === id));
});

test('notes can be edited, and a comment of the scribes can be deleted', async () => {
  await admin('POST', '/api/admin/note', { text: 'avant' });
  const id = (await admin('GET', '/api/state')).json.notes.find((n) => n.text === 'avant').id;
  assert.equal((await api(roster[0].code, 'POST', '/api/admin/note-edit', { id, text: 'x' })).status, 403);
  assert.equal((await admin('POST', '/api/admin/note-edit', { id, text: '' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/note-edit', { id: 'inconnue', text: 'x' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/note-edit', { id, text: 'après', planetId: 'leo' })).status, 200);
  const n = (await admin('GET', '/api/state')).json.notes.find((x) => x.id === id);
  assert.equal(n.text, 'après'); assert.equal(n.planetId, 'leo');
  await admin('POST', '/api/admin/note-delete', { id });
  assert.equal((await admin('POST', '/api/admin/comment-delete', { t: 1 })).status, 200);
});

test('register entries are numbered (#n), newest first and unique', async () => {
  const log = (await admin('GET', '/api/state')).json.log;
  assert.ok(log.length > 1 && log.every((l) => Number.isInteger(l.n)));
  for (let i = 1; i < log.length; i++) assert.ok(log[i - 1].n > log[i].n, 'numbers decrease down the list');
});

test('investments by one player on one gauge within a minute are one register entry', async () => {
  const p = byFaction('loyalist')[6];
  await give(p, 6);
  for (let i = 0; i < 3; i++) await invest(p, 'cancer-loyalist', 1 + i);
  const log = (await admin('GET', '/api/state')).json.log.filter((l) => l.text.startsWith(`${p.name} → Cancer · Loyaliste : +`));
  assert.equal(log.length, 1, 'a single entry');
  assert.match(log[0].text, /: \+6 \(×3\)$/);
});

// ---------- legion powers (points put against the other camp: they only weigh on the tiers) ----------
test('legion power (World Eaters): points can be put against the loyalists, they lower that camp and never count for the wheel', async () => {
  const we = roster.find((q) => q.army === 'World Eaters'), v1 = byFaction('loyalist')[3];
  await give(v1, 10); await give(we, 40);
  await invest(v1, 'draco-loyalist', 10);
  const total = async () => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === 'draco-loyalist').total;
  const t0 = await total(), left0 = (await api(we.code, 'GET', '/api/state')).json.me.points;
  assert.equal((await api(we.code, 'GET', '/api/state')).json.me.wipe, 'loyalist', 'the player is told which camp his legion hurts');
  const hit = await api(we.code, 'POST', '/api/allocate', { targetId: 'draco-loyalist', amount: 6, against: true });
  assert.equal(hit.status, 200);
  assert.ok((await total()) < t0, 'the loyalist total goes down');
  assert.equal((await api(we.code, 'GET', '/api/state')).json.me.points, left0 - 6, 'the points are spent');
  const mine = (await admin('GET', '/api/state')).json.players.find((q) => q.id === we.id);
  assert.equal(mine.alloc['draco-loyalist'] || 0, 0, 'nothing counts for the wheel (alloc untouched)');
  assert.equal(mine.against['draco-loyalist'], 6);
  assert.equal((await api(we.code, 'POST', '/api/allocate', { targetId: 'draco-renegade', amount: 1, against: true })).status, 400, 'never against his own camp');
  const pub = (await api('', 'GET', '/api/public')).json;
  assert.ok((pub.fx || []).length > 0, 'a bomb is shown on the visitor map');
  assert.ok(!JSON.stringify(pub).includes(v1.name) && !JSON.stringify(pub).includes(we.name), 'visitors learn no name');
});

test('registry filtering: a power used shows no name nor figure to players, and a one-player legion is not named to visitors', async () => {
  const v1 = byFaction('loyalist')[3], we = roster.find((q) => q.army === 'World Eaters');
  const seen = (await api(v1.code, 'GET', '/api/state')).json.log.map((l) => l.text);
  const line = seen.find((x) => /s'attaquent aux Loyalistes sur Draco/.test(x));
  assert.ok(line, 'players can read that a power was used');
  assert.ok(!line.includes(we.name) && !/[0-9]/.test(line) && !/World Eaters/.test(line), 'no name, no figure, no one-player legion: ' + line);
  const pub = (await api('', 'GET', '/api/public')).json;
  assert.ok(!JSON.stringify(pub).includes('World Eaters') || pub.legions.find((l) => l.name === 'World Eaters')?.planets.length === 0, 'a legion with one player shows no presence to visitors');
  assert.ok(!JSON.stringify(pub.planets.map((p) => p.history)).includes('World Eaters'), 'nor in the history of a world');
  assert.ok(!JSON.stringify(pub.planets.map((p) => p.fleets)).includes('World Eaters'), 'nor in the colours of the fleets');
});

test('legion power (Collegia Titanica): only against the camp opposed to the player', async () => {
  const col = roster.find((q) => q.army === 'Collegia Titanica');
  await give(col, 10);
  assert.equal((await api(col.code, 'GET', '/api/state')).json.me.wipe, 'loyalist');
  assert.equal((await api(col.code, 'POST', '/api/allocate', { targetId: 'phoenix-loyalist', amount: 4, against: true })).status, 200);
  assert.equal((await api(col.code, 'POST', '/api/allocate', { targetId: 'phoenix-renegade', amount: 1, against: true })).status, 400);
});

test('a legion without the power cannot put points against a camp', async () => {
  const um = roster.find((q) => q.army === 'Ultramarines');
  await give(um, 10);
  assert.equal((await api(um.code, 'GET', '/api/state')).json.me.wipe, null);
  assert.equal((await api(um.code, 'POST', '/api/allocate', { targetId: 'scorpius-renegade', amount: 2, against: true })).status, 400);
});

test('legion bonus: +25 % on the planet of the legion, nothing elsewhere', async () => {
  const da = roster.find((q) => q.army === 'Dark Angels' && q.factionId === 'loyalist');
  const total = async (id) => (await admin('GET', '/api/state')).json.targets.find((x) => x.id === id).total;
  await give(da, 16);
  const [l0, g0] = [await total('leo-loyalist'), await total('grus-loyalist')];
  await invest(da, 'leo-loyalist', 8); await invest(da, 'grus-loyalist', 8);
  assert.equal(await total('leo-loyalist') - l0, 10, '8 points on Leo count 10');
  assert.equal(await total('grus-loyalist') - g0, 8, 'no bonus on Grus');
});

test('wheel: no automatic draw; both camps are on the wheel; the result never changes until the admin unlocks the lot', async () => {
  const [lo, re] = [byFaction('loyalist')[7], byFaction('renegade')[3]];
  const leoNeed = firstTier('leo') + 5;
  await give(lo, leoNeed); await give(re, leoNeed);
  await invest(re, 'leo-renegade', leoNeed); await invest(lo, 'leo-loyalist', leoNeed); // both camps discover the tier
  const lots = (await admin('GET', '/api/state')).json.lots;
  const lot = lots.find((x) => x.planetId === 'leo' && x.unlocked);
  assert.ok(lot, 'the unlocked lot is listed for the admin');
  assert.equal(lot.drawn, false, 'nothing is drawn by itself');
  assert.ok(lot.participants >= 2, 'both camps are on the wheel');
  assert.equal(lot.entries.length, lot.participants, 'the admin sees who is on the wheel before it turns');
  const weight = (p) => lot.entries.find((e) => e.real === p.name)?.w;
  assert.equal(weight(lo), leoNeed, 'no discount for the camp that did not open the tier');
  assert.equal(weight(re), leoNeed, 'both camps weigh their points as they are');
  assert.ok(lot.entries.every((e) => e.real && e.label && e.w > 0));
  assert.equal((await api(lo.code, 'POST', '/api/admin/lot-spin', { planetId: 'leo', tierId: lot.tierId })).status, 403, 'players cannot launch');
  assert.equal((await admin('POST', '/api/admin/lot-spin', { planetId: 'leo', tierId: lot.tierId })).status, 200);
  const first = (await admin('GET', '/api/state')).json.wheel;
  assert.ok(first && first.entries.length >= 2);
  const winner = first.entries[first.winner].label;
  for (let i = 0; i < 4; i++) {
    await admin('POST', '/api/admin/lot-spin', { planetId: 'leo', tierId: lot.tierId });
    const w = (await admin('GET', '/api/state')).json.wheel;
    assert.equal(w.entries[w.winner].label, winner, 'the same winner every time');
  }
  // what the players see: names and shares, never the points nor what the lot is
  const seen = JSON.stringify((await api(lo.code, 'GET', '/api/state')).json.wheel);
  assert.ok(seen.includes(winner));
  assert.ok(!/Mk|armure|blueprint|Razorback|Redeemer/i.test(seen), 'the lot is never described');
  assert.ok(first.entries.every((e) => typeof e.share === 'number' && e.share > 0 && e.share <= 1 && !('w' in e)), 'shares, not points');
  assert.ok(!('wheel' in (await api('', 'GET', '/api/public')).json), 'visitors never see the wheel');
  assert.ok(!('lots' in (await api(lo.code, 'GET', '/api/state')).json), 'the list of lots is for the admin');
  // unlocking allows a new draw
  assert.equal((await admin('POST', '/api/admin/lot-reset', { planetId: 'leo', tierId: lot.tierId })).status, 200);
  assert.equal((await admin('GET', '/api/state')).json.lots.find((x) => x.tierId === lot.tierId).drawn, false);
  assert.equal((await admin('POST', '/api/admin/lot-spin', { planetId: 'leo', tierId: lot.tierId })).status, 200);
  assert.equal((await admin('GET', '/api/state')).json.lots.find((x) => x.tierId === lot.tierId).drawn, true);
});

test('wheel: a tier discovered by one camp only is drawn among the contributors of that camp', async () => {
  const [lo, re] = [byFaction('loyalist')[10], byFaction('renegade')[8]];
  const cfg = (await admin('GET', '/api/state')).json.config;
  const prizeTier = cfg.targets.find((x) => x.id === 'unicornis').tiers.find((x) => x.prize || x.docs?.some((d) => d.type === 'prize'));
  await give(lo, prizeTier.threshold + 5); await give(re, 5);
  await invest(lo, 'unicornis-loyalist', prizeTier.threshold + 5);
  await invest(re, 'unicornis-renegade', 5); // far below the threshold: this camp did not discover the tier
  const lot = (await admin('GET', '/api/state')).json.lots.find((x) => x.tierId === prizeTier.id);
  assert.ok(lot && lot.unlocked);
  assert.equal((await admin('POST', '/api/admin/lot-spin', { planetId: 'unicornis', tierId: prizeTier.id })).status, 200);
  const w = (await admin('GET', '/api/state')).json.wheel;
  const real = w.entries.map((e) => e.real);
  assert.ok(real.includes(lo.name), 'the contributor of the winning camp is on the wheel');
  assert.ok(!real.includes(re.name), 'the camp that did not discover the tier is not');
});

test('wheel: a lock tier or a tier without lot cannot be drawn', async () => {
  assert.match((await admin('POST', '/api/admin/lot-spin', { planetId: 'draco', tierId: 'draco-1' })).json.error, /pas de lot/);
  assert.match((await admin('POST', '/api/admin/lot-spin', { planetId: 'nope', tierId: 'x' })).json.error, /Lot inconnu/);
});

// ---------- end of the campaign ----------
test('end of the campaign: investments close for everyone, the lots page opens, the admin can reopen', async () => {
  const p = byFaction('loyalist')[8];
  await give(p, 10);
  assert.equal((await api('', 'GET', '/api/public')).json.ended, false);
  assert.equal((await api(p.code, 'POST', '/api/admin/campaign-end')).status, 403, 'players cannot end the campaign');
  assert.ok(!('lotsDone' in (await api(p.code, 'GET', '/api/state')).json), 'no lots page while it runs');
  assert.equal((await admin('POST', '/api/admin/campaign-end')).status, 200);
  assert.equal((await api('', 'GET', '/api/public')).json.ended, true, 'visitors are told');
  const s = (await api(p.code, 'GET', '/api/state')).json;
  assert.equal(s.ended, true);
  assert.ok(Array.isArray(s.lotsDone), 'the lots page is open for the players');
  assert.ok(s.lotsDone.every((l) => !('prize' in l) && !('tierId' in l && /Mk|armure|Razorback/.test(JSON.stringify(l)))), 'never what the lot is');
  assert.match((await invest(p, 'grus-loyalist', 1)).json.error, /terminée/);
  assert.match((await admin('POST', '/api/allocate', { playerId: p.id, targetId: 'grus-loyalist', amount: 1 })).json.error, /terminée/);
  assert.equal((await admin('POST', '/api/admin/campaign-reopen')).status, 200);
  assert.equal((await api('', 'GET', '/api/public')).json.ended, false);
  assert.equal((await invest(p, 'grus-loyalist', 1)).json.ok, true, 'investing works again once reopened');
});

// a cheap safety net for the single-file front: it must parse, and every function the page calls by name must exist
test('the page script parses and defines the functions it relies on', async () => {
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  assert.doesNotThrow(() => new Function(script), 'the page script has a syntax error');
  for (const name of ['render', 'refresh', 'checkWheel', 'showWheel', 'drawWheel', 'lotsDialog', 'lotsPlayerDialog', 'applyEnded', 'fluffNodes', 'flagNodes', 'planetBg', 'launchPod', 'drawFleet', 'investRow', 'openMail', 'fillSpecPlanet']) {
    assert.ok(script.includes('function ' + name + '(') || script.includes('const ' + name + ' ='), 'missing: ' + name);
  }
});

test('the online help is served and spoils nothing of the campaign', async () => {
  const res = await fetch(base + '/aide.html');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Observateur/);
  assert.ok(!/Razorback|Redeemer|Stormraven|Repulsor|Tempest|Malcador|Tzeentch|Mk ?VI|Vortex|Fabius|Karazantor|Sintarius|Magnificat/i.test(html), 'a secret of the campaign is in the help');
  assert.ok(!/ADMIN_PASSWORD|api[_-]?key|token/i.test(html.replace(/<script>[\s\S]*<\/script>/, '')), 'a credential word is in the help');
  assert.ok(!/Zone dangereuse|Import \/ export|Paliers bloqués|mot de passe d’administration|Montrer la roue/.test(html), 'the Maître de Campagne part is not in the public page');
  const img = await fetch(base + '/img/help/obs-accueil.jpg');
  assert.equal(img.status, 200);
});

test('the help of the Maître de Campagne is for a signed-in admin only', async () => {
  assert.equal((await api('', 'GET', '/api/admin/help')).status, 401);
  assert.equal((await api(roster[0].code, 'GET', '/api/admin/help')).status, 403, 'a player is refused');
  const ok = await admin('GET', '/api/admin/help');
  assert.equal(ok.status, 200);
  assert.match(ok.json.html, /Maître de Campagne/);
  assert.equal((await fetch(base + '/img/help/admin-accueil.jpg')).status, 404, 'the admin screenshots are not public');
  assert.equal((await fetch(base + '/api/admin/help-img/admin-accueil.jpg')).status, 401);
  const im = await fetch(base + '/api/admin/help-img/admin-accueil.jpg', { headers: { 'x-token': ADMIN } });
  assert.equal(im.status, 200);
});

test('the visitor history of a subject: plain sentences, no player, no figure', async () => {
  const p = byFaction('renegade')[3];
  await give(p, 5);
  await invest(p, 'draco-renegade', 2);
  const pub = (await api('', 'GET', '/api/public')).json;
  const all = [...pub.planets, ...pub.camps, ...pub.legions].flatMap((x) => x.history || []);
  assert.ok(all.length > 0, 'an investment makes an event');
  assert.ok(pub.planets.find((x) => x.id === 'draco').history.some((e) => /Draco/.test(e.text)), 'the history of the planet');
  for (const h of all) assert.ok(!/[0-9]/.test(h.text), 'no figure: ' + h.text);
  const txt = JSON.stringify(all);
  for (const p of roster) assert.ok(!txt.includes(p.name), 'a player name leaks: ' + p.name);
});

test('visitor subjects: camps and legions without any figure or player, and a limited ask for an opinion', async () => {
  const pub = (await api('', 'GET', '/api/public')).json;
  assert.equal(pub.camps.length, 2);
  assert.ok(pub.legions.length > 5, 'the legions of the roster');
  const txt = JSON.stringify([pub.camps, pub.legions]);
  for (const p of roster) { assert.ok(!txt.includes(p.code), 'a code leaks'); assert.ok(!p.email || !txt.includes(p.email), 'an email leaks'); }
  for (const l of pub.legions) for (const pl of l.planets) assert.ok(pl.level >= 1 && pl.level <= 3);
  const ask = (key) => fetch(base + '/api/public/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
  assert.equal((await ask('legion:nulle-part')).status, 404);
  const first = await ask('camp:loyalist');
  assert.equal(first.status, 200);
  assert.equal((await first.json()).pending, true);
  assert.equal((await (await ask('camp:loyalist')).json()).fresh, true, 'a second ask within 10 minutes only reads');
});

test('scribe focus: admin only, a subject is required', async () => {
  assert.equal((await api(roster[0].code, 'POST', '/api/admin/scribe-focus', { focus: 'Blood Angels' })).status, 403);
  assert.equal((await admin('POST', '/api/admin/scribe-focus', { focus: '' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/scribe-focus', { focus: '@Blood Angels', camp: 'renegade' })).status, 200);
});

// ---------- themed mail ----------
test('the mail preview is a themed HTML page with a button for the link and the emblem of the camp', async () => {
  const p = byFaction('renegade')[0];
  const r = await admin('POST', '/api/admin/mail-preview', { playerId: p.id, subject: 'Sujet <test>', body: 'Salutations,\n\nVoici un point :\n- un\n- deux\n\nhttps://smaragdus.example/?code=abcd1234\n\nGloire.' });
  assert.equal(r.status, 200);
  assert.match(r.json.html, /<a href="https:\/\/smaragdus.example\/\?code=abcd1234"/, 'the link is a button');
  assert.match(r.json.html, /mail-renegade\.png/, 'the emblem of the camp');
  assert.match(r.json.html, /<li/, 'the list');
  assert.ok(!r.json.html.includes('<test>'), 'the subject is escaped');
  assert.equal((await api(roster[0].code, 'POST', '/api/admin/mail-preview', {})).status, 403);
});

// ---------- lost code ----------
test('lost code: the same answer for a known and an unknown address, a bad format is refused, requests are limited', async () => {
  const post = (email) => fetch(base + '/api/lost-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  const known = await post(roster.find((p) => p.email).email), unknown = await post('personne@inconnu.example');
  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.deepEqual(await known.json(), await unknown.json());
  assert.equal((await post('pas-une-adresse')).status, 400);
  let last;
  for (let i = 0; i < 6 && last !== 429; i++) last = (await post('x' + i + '@inconnu.example')).status;
  assert.equal(last, 429, 'the requests of one address are limited');
});

// ---------- login throttling (last: it locks the address of the tests for a minute) ----------
test('too many failed identifications are answered with 429', async () => {
  let last;
  for (let i = 0; i < 60 && last !== 429; i++) last = (await api('devine' + i, 'GET', '/api/state')).status;
  assert.equal(last, 429);
  assert.equal((await api(ADMIN, 'GET', '/api/state')).status, 429, 'the address stays blocked, even with a good code');
  assert.equal((await api('', 'GET', '/api/public')).status, 200, 'the spectator view is not throttled');
});
