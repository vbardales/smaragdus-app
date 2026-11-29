// Smaragdus: exploration points webapp. Zero dependencies (Node >= 18).
// Env: PORT (3000), ADMIN_PASSWORD (required), DATA_FILE (data.json)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { comment, provider, defaultSystem, lastSent } from './commentary.js';
import { renderMail } from './mailTheme.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
// Local convenience: a .env file next to the server (ignored by git) may hold KEY=VALUE lines, e.g. ANTHROPIC_API_KEY. A variable already set wins.
try {
  for (const line of fs.readFileSync(path.join(DIR, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {}
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(DIR, 'data.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) { console.error('ADMIN_PASSWORD is missing: set the environment variable.'); process.exit(1); }

// ---------- state ----------
// On each planet the loyalist and renegade camps race to the same tier thresholds: the first camp to reach a threshold
// wins that tier (winnerSide). Its contributors receive the report (title, fluff, images, rules); if `prize` is set,
// a lottery weighted by invested points picks one winner among them (winnerId).
// A "shared" tier is a first contact: no race, every contributor of either camp gets the report once the planet's total reaches the threshold.
// `nature` (optional) replaces the planet's displayed nature once the tier is won; the players of the served camps see it (`camps`: the winner
// of a race tier, the camps that invested for a shared one), not only the contributors.
// `teaser` (optional, first line = title) is a short notice sent to the members of the same camp who did not contribute on that planet;
// when they invest later, it is replaced by the full report.
const tier = (t) => ({ title: 'À définir', fluff: '', images: [], rules: '', prize: '', nature: '', teaser: '', camps: [], shared: false, ...t, unlocked: false, winnerSide: null, winnerId: null, winnerName: null });
// Planets, their tiers and report texts live in seed-planets.json (edit the texts there or in the admin panel).
const PLANETS = JSON.parse(fs.readFileSync(path.join(DIR, 'seed-planets.json'), 'utf8'));
// Legion table: [army, planet with a +25% bonus | null, wipe target | null]. Army names match the players' `army` field.
// wipe: once per player, destroys the other players' points on one camp's gauge of a planet ('opponent' = the camp opposed to the player's own).
const ARMIES = [
  ['Dark Angels', 'leo'], ['Emperor\'s Children', 'grus'], ['Iron Warriors', 'scorpius'], ['White Scars', 'unicornis'],
  ['Space Wolves', null, 'renegade'], ['Imperial Fists', 'scorpius'], ['Night Lords', 'grus'], ['Blood Angels', 'grus'],
  ['World Eaters', null, 'loyalist'], ['Ultramarines', 'phoenix'], ['Death Guard', 'phoenix'], ['Thousand Sons', 'draco'],
  ['Sons of Horus', 'leo'], ['Word Bearers', 'cancer'], ['Raven Guard', 'draco'], ['Alpha Legion'],
  ['Taghmata Omnissiah', 'unicornis'], ['Chevaliers Questoris', 'unicornis'], ['Militia Imperialis'], ['Solar Auxilia', 'cancer'],
  ['Collegia Titanica', null, 'opponent'],
];
const armyRow = ([name, planetId = null, wipe = null]) => ({ name, bonus: planetId ? { planetId, pct: 25 } : null, wipe });
const planetOf = (p) => ({ ...p, kind: 'planet', multiplier: 1, tiers: p.tiers.map(tier) });
// every planet owns one loyalist and one renegade gauge: the camp's total on the planet (no tiers of their own)
const gaugesOf = (p) => ['loyalist', 'renegade'].map((side) => ({
  id: `${p.id}-${side}`, kind: 'gauge', planetId: p.id, side, name: `${p.name} · ${side === 'loyalist' ? 'Loyaliste' : 'Renégat'}`, specialty: '', multiplier: 1,
  tiers: [],
}));
// Default roster (registered players), kept next to the code so a fresh state starts with them.
let seedPlayers = [];
try { seedPlayers = JSON.parse(fs.readFileSync(path.join(DIR, 'seed-players.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error(`Could not read seed-players.json: ${e.message}`); }
const seed = () => ({
  factions: [
    { id: 'alpha', name: 'Alpha Légion', gauge: 'choice' },
    { id: 'loyalist', name: 'Loyaliste', gauge: 'loyalist' },
    { id: 'renegade', name: 'Renégat', gauge: 'renegade' },
    { id: 'worldeaters', name: 'World Eaters', gauge: 'renegade' },
    { id: 'neutral', name: 'Sans faction', gauge: null },
  ],
  armies: ARMIES.map(armyRow),
  targets: PLANETS.map(planetOf).flatMap((p) => [p, ...gaugesOf(p)]),
  players: Object.fromEntries(seedPlayers.map((p) => [p.id, structuredClone(p)])), // id -> {id,name,factionId,code,points,alloc:{gaugeId:n}}
  log: [],
});

let S;
let loadedFromFile = false, loadFailed = false;
try { S = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); loadedFromFile = true; } catch (e) {
  console.log(`Could not load ${DATA_FILE}: ${e.code || e.message}`); // ENOENT = no file yet
  loadFailed = e.code !== 'ENOENT'; // unreadable or corrupt file: it may still hold the real state
  S = seed();
}
// With RESET_ON_DEPLOY=1, a new deployment (any change to the code or to the seed files) starts from a clean state. Set KEEP_STATE=1 to freeze the state, for instance once the game has started. The previous state file is kept as <file>.prev.
const BUILD = crypto.createHash('sha1');
for (const f of ['server.js', 'public/index.html', 'seed-players.json', 'seed-planets.json']) { try { BUILD.update(fs.readFileSync(path.join(DIR, f))); } catch {} }
const BUILD_ID = BUILD.digest('hex').slice(0, 12);
const RESET_ON_DEPLOY = process.env.RESET_ON_DEPLOY === '1' && process.env.KEEP_STATE !== '1';
if (loadedFromFile && RESET_ON_DEPLOY && S.build !== BUILD_ID) {
  console.log(`New deployment (${S.build || 'unknown'} -> ${BUILD_ID}): resetting the state, the old file is kept as ${DATA_FILE}.prev`);
  try { fs.copyFileSync(DATA_FILE, DATA_FILE + '.prev'); } catch (e) { console.error(`Could not keep a copy of the old state: ${e.message}`); }
  S = seed(); loadedFromFile = false;
}
// data saved by an older schema (no tiers, or global gauges without planetId): start fresh
if (!Array.isArray(S.targets) || !S.targets.every((t) => Array.isArray(t.tiers) && (t.kind !== 'gauge' || t.planetId))) { S = seed(); loadedFromFile = false; }
S.build = BUILD_ID;
// older saves: tiers had a reward and a mode, gauges had tiers of their own, players had no inbox
const migrateTier = ({ reward, mode, ...pa }) => ({ title: 'À définir', fluff: '', images: [], rules: '', prize: reward && reward !== 'Lot à définir' ? reward : '', nature: '', teaser: '', camps: [], shared: false, unlocked: !!pa.winnerId, winnerSide: null, ...pa });
for (const t of S.targets) t.tiers = t.kind === 'gauge' ? [] : t.tiers.map(migrateTier);
for (const p of Object.values(S.players)) p.inbox ??= [];
S.armies ??= seed().armies;
for (const f of S.factions) delete f.ability; // special powers now belong to the legion (S.armies)
console.log(`State: ${loadedFromFile ? 'loaded from' : 'fresh seed, nothing usable in'} ${DATA_FILE} (${Object.keys(S.players).length} players)`);
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(S));
      fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
      console.log(`State saved to ${DATA_FILE} (${Object.keys(S.players).length} players)`);
    } catch (e) {
      // a failed write must never take the game down; the in-memory state stays authoritative
      console.error(`Could not save state to ${DATA_FILE}: ${e.message}`);
    }
  }, 100);
}
// scope: 'public' = every player, 'camp:<side>' = that camp's players (and the players without a fixed camp), a player id = that player (and admin), undefined = admin only
const LOCK_NOTICE = 'Erreur : signal perdu. Pas de retour des équipes d’exploration. Réparation par communion avec l’Omnimessie en cours.'; // shown at each entry while the tiers are frozen
// the same admin line repeated within two minutes is one line with a counter (the register number stays): an autosaving editor would spam it
function logGrouped(text, scope) {
  const prev = S.log.find((l) => l.scope === scope && l.text.startsWith(text) && Date.now() - l.t < 120_000);
  const m = prev && /^ \(×(\d+)\)$/.exec(prev.text.slice(text.length));
  if (prev && (prev.text === text || m)) { prev.text = `${text} (×${(m ? Number(m[1]) : 1) + 1})`; prev.t = Date.now(); }
  else logEvt(text, scope);
}
let logClock = null; // set while the admin injects a line: the register then shows the hour he gave, as if it had passed
// an admin line may carry the hour it is injected at (7 days back at most, never in the future)
const atOf = (b) => (Number.isInteger(b?.at) && b.at <= Date.now() + 60_000 && b.at >= Date.now() - 7 * 864e5 ? b.at : null);
const logEvt = (text, scope, at) => { S.log.unshift({ n: S.logSeq = (S.logSeq || 0) + 1, t: at ?? logClock ?? Date.now(), text, scope }); if (at) S.log.sort((x, y) => y.t - x.t); S.log.length = Math.min(S.log.length, 100000); };
// the whole register is kept (100000 lines at most); the screens only show the newest lines, the filter searches all of it

// ---------- logic ----------
// Players invest on a planet's loyalist or renegade gauge (their camp). Neutral players and the Alpha Legion pick the camp
// at each investment; the other factions are tied to theirs.
const SIDE_NAME = { loyalist: 'Loyalistes', renegade: 'Renégats' };
const spent = (p) => S.targets.reduce((n, t) => n + (p.alloc[t.id] || 0) + (p.against?.[t.id] || 0), 0);
const planetOfGauge = (g) => S.targets.find((x) => x.id === g.planetId);
const gaugeOf = (planet, side) => S.targets.find((g) => g.kind === 'gauge' && g.planetId === planet.id && g.side === side);
const faction = (p) => S.factions.find((f) => f.id === p.factionId);
const army = (p) => S.armies.find((a) => a.name === p.army);
const planetBonus = (p, planet) => (army(p)?.bonus?.planetId === planet.id ? army(p).bonus.pct : 0); // % on the player's points on that planet
// A camp's score on a planet: the points of its players, each boosted by their legion bonus, times the planet multiplier.
// +pct % of points on the other planets, from a rule document of a tier that the camp won (Draco 1: +5 % to explore the other worlds)
function leaderOf(t, threshold) { // the camp with the most points (all worlds) among the camps that passed the tier on its world; null on a tie or when nobody passed
  // plain points (legion bonus only, no tier bonus): a bonus never depends on another bonus
  const plain = (planet, side) => { const g = gaugeOf(planet, side); return g ? Object.values(S.players).reduce((n, p) => n + ((p.alloc[g.id] || 0) - (p.against?.[g.id] || 0)) * (1 + planetBonus(p, planet) / 100), 0) : 0; };
  const eligible = ['loyalist', 'renegade'].filter((side) => plain(t, side) >= threshold); // a camp that did not pass the step cannot lead if the other did
  if (eligible.length < 2) return eligible[0] || null;
  const all = (side) => S.targets.filter((x) => x.kind === 'planet').reduce((n, x) => n + plain(x, side), 0);
  const ly = all('loyalist'), rn = all('renegade');
  return ly > rn ? 'loyalist' : rn > ly ? 'renegade' : null;
}
function tierBonuses(planet, side) {
  const out = [];
  for (const t of S.targets) {
    if (t.kind !== 'planet' || t.id === planet.id) continue;
    for (const pa of t.tiers) {
      if (!pa.unlocked) continue;
      for (const d of pa.docs || []) {
        if (d.type !== 'rule' || !(Number(d.pct) > 0)) continue;
        // "lead": the bonus goes to the camp with the most points on the world of the tier (nobody on a tie), whoever opened the tier first
        const mine = d.lead ? leaderOf(t, pa.threshold) === side : pa.winnerSide === side;
        if (mine) out.push({ pct: Number(d.pct), contrib: d.audience === 'contrib', gauge: gaugeOf(t, side)?.id });
      }
    }
  }
  return out;
}
const sideTotal = (planet, side) => {
  const g = gaugeOf(planet, side);
  if (!g) return 0;
  const bonuses = tierBonuses(planet, side);
  const bonus = (p) => bonuses.reduce((n, b) => n + (!b.contrib || p.alloc[b.gauge] > 0 ? b.pct : 0), 0);
  const sum = Object.values(S.players).reduce((n, p) => n + ((p.alloc[g.id] || 0) - (p.against?.[g.id] || 0)) * (1 + (planetBonus(p, planet) + bonus(p)) / 100), 0);
  return Math.max(0, Math.floor(sum * (planet.multiplier || 1) + (g.adjust || 0) + 1e-6)); // rounded down: a legion bonus (+25 %) must not show as a fraction; g.adjust: correction typed by the admin
};
const rawSide = (planet, side) => { const g = gaugeOf(planet, side), a = g?.adjust; if (g) g.adjust = 0; const n = sideTotal(planet, side); if (g) g.adjust = a; return n; };
const fixedSide = (p) => { const g = faction(p)?.gauge; return g === 'loyalist' || g === 'renegade' ? g : null; }; // null: picks the camp at each investment
const allowedGauges = (p) => (fixedSide(p) ? [fixedSide(p)] : ['loyalist', 'renegade']);
const wipeSide = (p) => { // the camp whose points the player's legion can destroy
  const w = army(p)?.wipe;
  if (w !== 'opponent') return w || null;
  const mine = fixedSide(p);
  return mine && (mine === 'loyalist' ? 'renegade' : 'loyalist');
};

function allocate(p, target, amount, against = false) {
  if (S.ended) throw new Error('La campagne est terminée : les investissements sont fermés');
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Montant invalide');
  if (target.kind !== 'gauge') throw new Error('Choisissez un camp (loyaliste ou renégat)');
  const avail = p.points - spent(p);
  if (amount > avail) throw new Error(`Réserve insuffisante (${avail} point${avail > 1 ? 's' : ''} disponible${avail > 1 ? 's' : ''})`);
  if (against) { // legion power: the points go against the other camp, only to reach tiers (the wheel ignores them)
    if (wipeSide(p) !== target.side) throw new Error('Votre légion ne peut pas détruire les points de ce camp');
    (p.against ??= {})[target.id] = (p.against[target.id] || 0) + amount;
    const planet = planetOfGauge(target);
    logEvt(`${p.name} → ${target.name} : −${amount} (détruits)`, p.id);
    logEvt(`${p.name} (${p.army}) retire ${amount} points des ${SIDE_NAME[target.side]} sur ${planet.name}`, 'admin');
    logEvt(`${armyLabel(p.army) ? 'Les ' + p.army : 'Des forces ' + (target.side === 'loyalist' ? 'renégates' : 'loyalistes')} s'attaquent aux ${SIDE_NAME[target.side]} sur ${planet.name}`, 'public'); // no name, no figure
    if (!(S.fx || []).some((x) => x.planetId === planet.id && Date.now() - x.t < 60_000)) (S.fx ??= []).push({ t: Date.now(), type: 'bomb', planetId: planet.id });
    S.fx.splice(0, Math.max(0, S.fx.length - 20));
    stimulate('power', { planet, side: fixedSide(p) });
    settle(planet);
    return;
  }
  if (!allowedGauges(p).includes(target.side)) throw new Error('Allégeance incompatible : ce camp vous est fermé');
  p.alloc[target.id] = (p.alloc[target.id] || 0) + amount;
  // the same player, planet and camp within a minute: one entry whose total grows (the register number stays)
  const head = `${p.name} → ${target.name} : +`, prev = S.log.find((l) => l.scope === p.id && l.text.startsWith(head) && Date.now() - l.t < 60_000);
  const m = prev && /^\+(\d+)(?: \(×(\d+)\))?$/.exec(prev.text.slice(head.length - 1));
  if (m) { prev.text = `${head}${Number(m[1]) + amount} (×${Number(m[2] || 1) + 1})`; prev.t = Date.now(); }
  else logEvt(`${head}${amount}`, p.id);
  const planet = planetOfGauge(target);
  settle(planet);
}

// Award every tier whose threshold a camp has reached (the first camp to reach it wins it for good), draw the prize of
// won tiers that have one, and deliver the report of every won tier to the contributors of the winning camp (a late
// contributor of that camp also gets the earlier ones). Idempotent, so it also runs after a config edit: changing a
// threshold or adding a prize on the day takes effect at once.
function settle(planet) {
  if (S.tiersLocked || planet.tiersLocked) return; // the admin froze the tiers (all of them, or this planet's): points are still given, nothing is won or delivered until he unlocks
  const camps = ['loyalist', 'renegade'].map((side) => ({ side, total: sideTotal(planet, side) }));
  for (const pa of planet.tiers) {
    if (pa.shared) { // first contact: unlocked by the planet's total, delivered to the contributors of both camps
      if (!pa.unlocked && camps[0].total + camps[1].total >= pa.threshold) {
        const first = !planet.tiers.some((x) => x.shared && x.unlocked); // one log line per planet, even with several first-contact archives
        pa.unlocked = true;
        if (first) logEvt(`Premier contact établi sur ${planet.name}`, campScope(camps.filter((c) => c.total > 0).map((c) => c.side))); }
      if (pa.unlocked) {
        for (const c of camps) if (c.total > 0 && !pa.camps.includes(c.side)) pa.camps.push(c.side);
        deliver(planet, pa, Object.values(S.players).filter((q) => servedBy(q, pa))); // the document is for the whole camp; the bonus only for the contributors (see view)
      }
      continue;
    }
    if (!pa.unlocked) {
      const reached = camps.filter((c) => c.total >= pa.threshold);
      if (!reached.length) continue;
      const best = Math.max(...reached.map((c) => c.total)), top = reached.filter((c) => c.total === best); // a tie only happens after a config edit
      pa.winnerSide = top[crypto.randomInt(top.length)].side;
      pa.unlocked = true;
      stimulate('tier', { planet, side: pa.winnerSide, force: true });
      logEvt(`PALIER ${planet.name} « ${pa.label} » franchi par les ${SIDE_NAME[pa.winnerSide]}`, campScope([pa.winnerSide]));
    }
    const g = pa.winnerSide && gaugeOf(planet, pa.winnerSide);
    if (!g) continue; // tier won before camps existed (old save): nothing to deliver
    deliver(planet, pa, Object.values(S.players).filter((q) => servedBy(q, pa))); // the whole camp reads the document; only the contributors get the bonus (rules, lot)
  }
}
// full report; it replaces a teaser the player already got
function deliver(planet, pa, players) {
  const got = [];
  for (const q of players) {
    const had = q.inbox.find((m) => m.tierId === pa.id);
    if (had && !had.teaser) continue;
    if (had) { delete had.teaser; had.t = Date.now(); } else q.inbox.push({ tierId: pa.id, targetId: planet.id, t: Date.now() });
    got.push(q.name);
  }
  // one register line for all of them (admin only: the players read their transmission in their inbox)
  if (got.length) logEvt(`Transmission reçue : ${planet.name} « ${pa.label} » : ${got.length} joueur${got.length > 1 ? 's' : ''} (${got.join(', ')})`);
}
// what the planet is taken to be: the nature of the highest unlocked tier that sets one, else its starting nature
// Who is told about a tier: the players tied to a camp it served (the winner of a race tier, the camps that invested for a shared one), and
// the players who pick their camp at each investment (Alpha Legion, neutrals), since both camps are open to them. The other camp learns nothing:
// not the tier, not its nature, not who won. The admin (viewer null) sees everything.
const hasPublicDoc = (pa) => docsOf(pa).some((d) => d.audience === 'all');
const servedBy = (viewer, pa) => {
  const side = fixedSide(viewer);
  return !side || hasPublicDoc(pa) || (pa.winnerSide ? [pa.winnerSide] : pa.camps).includes(side);
};
// log line scope for the camps involved: one camp = only its players (and free-choice players), several = everyone
const campScope = (sides) => (sides.length === 1 ? `camp:${sides[0]}` : 'public');
const revealedNature = (planet, viewer) => planet.tiers.filter((pa) => pa.unlocked && pa.nature && (!viewer || servedBy(viewer, pa))).sort((a, b) => b.threshold - a.threshold)[0]?.nature || '';
const natureOf = (planet, viewer) => revealedNature(planet, viewer) || planet.nature || '';

// Legion power (World Eaters, Space Wolves, Collegia Titanica): the player may put points against the camp his legion destroys (see allocate, `against`).
// Those points only weigh on the tier race (they lower that camp's total); they never count for the wheel of lots.

// ---------- the wheel of lots ----------
// A lot is a physical item for one player: every player who invested on the planet (either camp) is on the wheel, weighed by the points
// invested; the players of the camp that did not win the tier weigh the same, when that camp reached the tier too (LOSER_WEIGHT = 1). The admin launches the wheel; the server draws once
// and the result never changes (even if the wheel is shown again) until the admin unlocks the lot.
const LOSER_WEIGHT = 1; // no discount: the players of the other camp weigh as much, when that camp reached the tier too
const shortName = (p) => String(p.fluffName || p.name).split(',')[0].trim();
function wheelEntries(planet, pa) {
  const loseSide = pa.winnerSide === 'loyalist' ? 'renegade' : 'loyalist';
  const win = gaugeOf(planet, pa.winnerSide)?.id, lose = gaugeOf(planet, loseSide)?.id;
  // the other camp is on the wheel (discounted) only if it discovered the tier too; otherwise only the contributors of the camp that discovered it draw
  const loseWeight = sideTotal(planet, loseSide) >= pa.threshold ? LOSER_WEIGHT : 0;
  return Object.values(S.players).map((q) => ({ id: q.id, label: shortName(q), real: q.name, w: (q.alloc[win] || 0) + loseWeight * (q.alloc[lose] || 0) })).filter((e) => e.w > 0).sort((x, y) => x.label.localeCompare(y.label));
}
function drawLot(planet, pa) {
  if (!pa.prize) throw new Error('Ce palier n\'a pas de lot');
  if (!pa.unlocked || !pa.winnerSide) throw new Error('Palier pas encore débloqué');
  if (!pa.winnerId) {
    const entries = wheelEntries(planet, pa);
    if (!entries.length) throw new Error('Aucun participant sur la roue');
    const total = entries.reduce((n, e) => n + Math.round(e.w * 1000), 0);
    let r = crypto.randomInt(total);
    const winner = entries.findIndex((e) => (r -= Math.round(e.w * 1000)) < 0);
    pa.winnerId = entries[winner].id; pa.winnerName = entries[winner].label;
    pa.drawn = { entries: entries.map(({ label, real, w }) => ({ label, real, w })), winner };
    logEvt(`LOT ${planet.name} « ${pa.label} » → ${entries[winner].real} (roue)`, 'public');
  }
  const { entries, winner } = pa.drawn;
  S.wheel = { planetId: planet.id, planetName: planet.name, tierId: pa.id, entries, winner, startedAt: Date.now() };
}
// what a signed-in user may see of the wheel: names, shares of the wheel, the result. Never the points, never what the lot is.
function wheelView() {
  const w = S.wheel;
  if (!w) return null;
  const sum = w.entries.reduce((n, e) => n + e.w, 0) || 1;
  return { planetName: w.planetName, tierId: w.tierId, entries: w.entries.map((e) => ({ label: e.label, real: e.real, share: e.w / sum })), winner: w.winner, age: Math.floor((Date.now() - w.startedAt) / 1000), id: w.startedAt };
}

// ---------- views ----------
function view(role, me) {
  const isAdmin = role === 'admin';
  const playerGaugeTotal = (planet, side) => {
    const loyal = sideTotal(planet, 'loyalist'), renegade = sideTotal(planet, 'renegade');
    const sum = loyal + renegade;
    return sum ? Math.round((side === 'loyalist' ? loyal : renegade) / sum * 100) : 0;
  };
  const targets = S.targets.map((t) => ({
    ...(isAdmin && t.tiersLocked ? { tiersLocked: true } : {}), id: t.id, kind: t.kind, name: t.name, specialty: isAdmin ? t.specialty : undefined, nature: t.kind === 'planet' ? (isAdmin ? natureOf(t, null) : revealedNature(t, me)) : '' /* players never get the starting nature: only what a tier revealed */, natureKnown: t.kind === 'planet' && !!revealedNature(t, isAdmin ? null : me), multiplier: t.multiplier, x: t.x, y: t.y, lbl: t.lbl, planetId: t.planetId, side: t.side,
    // Players need only the relative split for the map bar. Never send raw camp scores or their sum.
    total: isAdmin ? (t.kind === 'planet' ? sideTotal(t, 'loyalist') + sideTotal(t, 'renegade') : sideTotal(planetOfGauge(t), t.side)) : (t.kind === 'gauge' ? playerGaugeTotal(planetOfGauge(t), t.side) : undefined),
    mine: me ? (t.kind === 'planet' ? ['loyalist', 'renegade'].reduce((n, side) => n + (me.alloc[gaugeOf(t, side)?.id] || 0), 0) : me.alloc[t.id] || 0) : 0,
    // players never learn the tiers nobody has unlocked yet, not even how many there are; unlocked ones show only the public label (never the threshold) and prize winner
    // (the report itself, rules and prize text go to the inbox of the contributors)
    tiers: t.tiers.filter((pa) => isAdmin || (pa.unlocked && servedBy(me, pa))).map((pa) => (isAdmin ? { id: pa.id, threshold: pa.threshold, label: pa.label, title: pa.title, prize: pa.prize, unlocked: pa.unlocked, winnerSide: pa.winnerSide, winnerId: pa.winnerId, winnerName: pa.winnerName, camps: pa.camps || [] }
      : pa.unlocked ? { id: pa.id, label: pa.label, unlocked: true, winnerSide: pa.winnerSide, hasPrize: !!pa.prize, winnerName: pa.winnerName }
      : null)),
  }));
  const campLog = (l) => me && l.scope?.startsWith('camp:') && (!fixedSide(me) || fixedSide(me) === l.scope.slice(5)); // a camp's own news
  const log = S.log.filter((l) => isAdmin || l.scope === 'public' || (me && l.scope === me.id) || campLog(l)).slice(0, isAdmin ? 200 : 40).map(({ n, t, text, scope }) => (isAdmin ? { n, t, text, scope } : { n, t, text })); // the admin also gets the kind of each line, to filter the log
  const out = { role, targets, log, factions: S.factions.map(({ id, name, gauge }) => ({ id, name, gauge })) };
  if (me) {
    out.me = { id: me.id, name: me.name, fluffName: me.fluffName || null, factionId: me.factionId, points: me.points - spent(me), gauges: allowedGauges(me), army: me.army || null, wipe: wipeSide(me) };
    // inbox: reports are read live from the config, so an edit on the day also fixes reports already delivered
    out.inbox = me.inbox.map((m) => {
      const t = S.targets.find((x) => x.id === m.targetId), pa = t?.tiers.find((x) => x.id === m.tierId);
      if (!pa) return null;
      if (m.teaser) { // only the short notice, never the report, the rules or the prize
        const [head, ...rest] = pa.teaser.split('\n');
        return { teaser: true, fx: t.fx || '', t: m.t, targetId: t.id, tierId: pa.id, targetName: t.name, label: pa.label, title: head.trim(), fluff: rest.join('\n').trim(), docs: [], hasPrize: false, won: false };
      }
      const won = pa.winnerId === me.id;
      // the document (title, text, images) is for the whole camp; the bonus (rules, lot) only for those who invested for the camp that won
      const contrib = pa.shared ? ['loyalist', 'renegade'].some((side) => me.alloc[gaugeOf(t, side)?.id] > 0) : me.alloc[gaugeOf(t, pa.winnerSide)?.id] > 0;
      const camp = !fixedSide(me) || (pa.winnerSide ? pa.winnerSide === fixedSide(me) : (pa.camps || []).includes(fixedSide(me))), level = contrib ? 3 : camp ? 2 : 1; // what the viewer is: contributor of the camp, member of the camp, anybody
      const docs = docsOf(pa).filter((d) => ({ contrib: 3, camp: 2, all: 1 })[d.audience] <= level);
      return { t: m.t, fx: t.fx || '', targetId: t.id, tierId: pa.id, targetName: t.name, side: pa.winnerSide, label: pa.label, title: pa.title, fluff: docs.find((d) => d.type === 'fluff')?.text ?? '', docs, hasPrize: contrib && !!pa.prize, won, winnerName: pa.winnerName };
    }).filter(Boolean).reverse();
  }
  if (me || isAdmin) out.wheel = wheelView();
  out.ended = !!S.ended;
  if (isAdmin) out.tiersLocked = !!S.tiersLocked;
  if (S.ended && (me || isAdmin)) out.lotsDone = S.targets.filter((t) => t.kind === 'planet').flatMap((t) => t.tiers.filter((pa) => pa.prize && pa.unlocked && pa.winnerSide).map((pa) => ({ planetName: t.name, tierId: pa.id, planetId: t.id, drawn: !!pa.winnerId, winner: pa.winnerName || null, real: pa.winnerId ? S.players[pa.winnerId]?.name || null : null })));
  { const { planets, share, idle, fx } = frontOf(); out.front = { planets: planets.map(({ id, x, y, share, ships, flags }) => ({ id, x, y, share, ships, flags })), share, idle, fx }; }
  if (isAdmin) {
    out.mailEnabled = mailEnabled;
    out.mailInfo = mailEnabled ? { user: MAIL.user, from: MAIL.from, host: MAIL.host, port: MAIL.port, passLength: MAIL.pass.length } : null; // to spot a wrong paste, never the password itself
    out.commentary = { provider: provider(), last: lastStatus };
    if (isAdmin) out.scribe = { prompts: S.scribePrompts || {}, defaults: { loyalist: defaultSystem('loyalist'), renegade: defaultSystem('renegade') }, last: lastSent };
    out.notes = S.notes || [];
    out.lots = S.targets.filter((t) => t.kind === 'planet').flatMap((t) => t.tiers.filter((pa) => pa.prize).map((pa) => ({ planetId: t.id, planetName: t.name, tierId: pa.id, threshold: pa.threshold, label: pa.label, title: pa.title, prize: pa.prize, unlocked: !!pa.unlocked && !!pa.winnerSide, drawn: !!pa.winnerId, winnerName: pa.winnerName || null, winnerReal: pa.winnerId ? S.players[pa.winnerId]?.name || null : null, participants: pa.unlocked && pa.winnerSide ? wheelEntries(t, pa).length : 0, entries: pa.unlocked && pa.winnerSide ? wheelEntries(t, pa).map((e) => ({ real: e.real, label: e.label, w: e.w })) : [] })));
    out.comments = (S.comments || []).slice(-12).map(({ t, camp, author, text, planetId, subject, at }) => ({ t, camp, author, text, planetId, at, subject, label: subjectFor(subject)?.label || null }));
    out.players = Object.values(S.players).map((p) => ({ ...p, inbox: p.inbox.length, left: p.points - spent(p) }));
    out.config = { factions: S.factions, armies: S.armies, targets: S.targets.map(({ id, kind, name, specialty, nature, fx, multiplier, x, y, lbl, planetId, side, tiers }) => ({ id, kind, name, specialty, nature, fx, multiplier, x, y, lbl, planetId, side, tiers: tiers.map((pa) => ({ id: pa.id, threshold: pa.threshold, label: pa.label, title: pa.title, docs: docsOf(pa), teaser: pa.teaser, shared: pa.shared })) })) };
  }
  return out;
}

// What a spectator may see, without any code: the planets and each camp's score and number of tiers won. Nothing about players, reports, rules or prizes.
// The visitor gets no figure at all: the share of each camp on a planet (for the balance bar) and a chronicle written by two scribes,
// one on each side, from what is already public (who leads where, who has won more tiers). Never the content of a tier.
const names = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
const SCRIBES = { loyalist: 'Frère Hesper, archiviste de l’Ordo Astronomica', renegade: 'Le Scribe de la Fosse' };
function chronicle(planets, tot) {
  const sum = tot.loyalist + tot.renegade, share = sum ? tot.loyalist / sum : 0.5;
  const held = (side) => names(planets.filter((p) => p.lead === side).map((p) => p.name));
  if (planets.every((p) => p.lead === 'none')) {
    return [{ camp: 'loyalist', author: SCRIBES.loyalist, text: 'Les vaisseaux d’éclairage ont quitté l’orbite, mais aucune bannière n’a encore été plantée dans le Système Smaragdus. L’Empereur attend, et l’Imperium avec lui.' },
      { camp: 'renegade', author: SCRIBES.renegade, text: 'Le silence règne sur la frontière. Les loups affûtent leurs lames : celui qui frappera le premier écrira l’histoire de ce système.' }];
  }
  const lw = held('loyalist'), rw = held('renegade');
  const tiers = Math.sign(tot.tiersLoyalist - tot.tiersRenegade);
  const mood = share > 0.62 ? 1 : share < 0.38 ? -1 : 0;
  const hesper = [
    mood > 0 ? 'Je consigne avec une fierté mesurée que les armées de l’Imperium tiennent l’initiative sur la frontière de Smaragdus.'
      : mood < 0 ? 'Je consigne, la plume lourde, que les Renégats gagnent du terrain sur la frontière de Smaragdus.'
      : 'Je consigne que la balance vacille sur la frontière de Smaragdus : nul ne peut encore dire qui l’emportera.',
    lw && `Nos bannières flottent plus haut sur ${lw}.`, rw && `L’ennemi s’accroche à ${rw}.`,
    tiers > 0 ? 'Nos équipes de reconnaissance arrachent les secrets de ces mondes avant l’adversaire.' : tiers < 0 ? 'Les secrets de ces mondes tombent plus souvent entre des mains renégates : il faut redoubler d’efforts.' : 'Les secrets de ces mondes se dévoilent à égalité entre les deux camps.',
  ].filter(Boolean).join(' ');
  const fosse = [
    mood < 0 ? 'La Fosse se réjouit : les loyalistes reculent, et leurs étendards pourrissent sur les mondes de Smaragdus.'
      : mood > 0 ? 'Les chiens de l’Empereur avancent, mais ils avancent dans une toile que nous tissons.'
      : 'Rien n’est joué, et c’est tant mieux : une guerre indécise nourrit les dieux.',
    rw && `Nous tenons ${rw}.`, lw && `Ils se vantent de ${lw}, pour combien de temps ?`,
    tiers < 0 ? 'Les vieux secrets nous reviennent, comme il se doit.' : tiers > 0 ? 'Ils déterrent des archives avant nous. Qu’ils les lisent : certaines vérités brûlent les yeux.' : '',
  ].filter(Boolean).join(' ');
  return [{ camp: 'loyalist', author: SCRIBES.loyalist, text: hesper }, { camp: 'renegade', author: SCRIBES.renegade, text: fosse }];
}
// What the map shows to everyone, without any score: the share of each camp, a fleet level (0..6) per camp and planet that grows with the points
// against the highest tier of the planet, the tiers won (flags), and how many players still hold points to invest (ships on the move).
// the legions that have points on a camp's gauge of a planet (names only, no figure): their colours tint the ships
const fleetsOf = (t) => Object.fromEntries(['loyalist', 'renegade'].map((side) => [side, [...new Set(Object.values(S.players).filter((p) => p.army && (p.alloc[gaugeOf(t, side)?.id] || 0) > 0).map((p) => p.army).filter((a) => armyCount(a) >= 2))].sort()]));
function frontOf() {
  const events = publicEvents();
  const lvl = (n, top) => (n > 0 ? Math.min(6, Math.max(1, Math.ceil((6 * n) / top))) : 0);
  const planets = S.targets.filter((t) => t.kind === 'planet').map((t) => {
    const won = (side) => t.tiers.filter((pa) => pa.unlocked && pa.winnerSide === side).length;
    const l = sideTotal(t, 'loyalist'), r = sideTotal(t, 'renegade'), sum = l + r, share = sum ? l / sum : null, top = Math.max(1, ...t.tiers.map((pa) => pa.threshold));
    return { id: t.id, name: t.name, x: t.x, y: t.y, lbl: t.lbl, share, lead: share === null ? 'none' : share > 0.6 ? 'loyalist' : share < 0.4 ? 'renegade' : 'even',
      ships: { loyalist: lvl(l, top), renegade: lvl(r, top) }, fleets: fleetsOf(t), flags: { loyalist: won('loyalist'), renegade: won('renegade') }, nature: revealedNature({ tiers: t.tiers.filter((pa) => pa.shared) }, null), excerpts: excerptsOf(t), opinions: opinionsOf(t.id), history: historyFor(events, (e) => e.planet === t.name), _l: l, _r: r, _tl: won('loyalist'), _tr: won('renegade') };
  });
  const sum = (k) => planets.reduce((n, p) => n + p[k], 0);
  const tot = { loyalist: sum('_l'), renegade: sum('_r'), tiersLoyalist: sum('_tl'), tiersRenegade: sum('_tr') };
  return { planets: planets.map(({ _l, _r, _tl, _tr, ...p }) => p), share: tot.loyalist + tot.renegade ? tot.loyalist / (tot.loyalist + tot.renegade) : null,
    idle: Object.values(S.players).filter((p) => p.points - spent(p) > 0).length, chronicle: chronicle(planets, tot), camps: campsOf(planets, events), legions: legionsOf(planets, events), ended: !!S.ended,
    fx: recentFx(), bubbles: recentBubbles() };
}
const publicView = frontOf;

// A part of the story for the visitor: the first lines of the document of each shared tier (first contact) a camp has unlocked. Those are known to both camps;
// the tiers won in a race stay secret from the other camp, so they never reach the public view. Never prizes or rules either.
function excerptsOf(t) {
  return t.tiers.filter((pa) => pa.unlocked && pa.shared).sort((a, b) => a.threshold - b.threshold).map((pa) => {
    const raw = docsOf(pa).find((d) => d.type === 'fluff')?.text || '';
    const clean = raw.split('\n').filter((l) => l.trim() && !/^CLASSIFICATION|^PIÈCE JOINTE|^\[\d\d:\d\d:\d\d\]|^\+\+/.test(l.trim())).join(' ').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    const cut = clean.length > 4000 ? clean.slice(0, 4000).replace(/\s+\S*$/, '') + '…' : clean; // the whole text: the page scrolls
    return { label: pa.label, text: cut };
  }).filter(Boolean);
}

// ---------- subjects of the visitor: camps and legions ----------
// A legion is a filter of the players: the visitor sees where it is present (a level, never a figure) and what the scribes think of it.
// Subject keys: 'planet:<id>', 'camp:<side>', 'legion:<slug>'.
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const opinionsOfSubject = (key) => ['loyalist', 'renegade'].map((camp) => (S.comments || []).filter((c) => c.subject === key && c.camp === camp).pop()).filter(Boolean).map((c) => ({ camp: c.camp, author: c.author, text: c.text, age: Math.floor((Date.now() - c.t) / 1000) }));
function legionsOf(planets, events = []) {
  return (S.armies || []).map((a) => {
    const players = Object.values(S.players).filter((p) => p.army === a.name);
    if (!players.length) return null;
    const sides = new Set(players.map(fixedSide).filter(Boolean));
    const present = S.targets.filter((t) => t.kind === 'planet').map((t) => {
      const top = Math.max(1, ...t.tiers.map((pa) => pa.threshold));
      const pts = players.reduce((n, p) => n + ['loyalist', 'renegade'].reduce((m, side) => m + (p.alloc[gaugeOf(t, side)?.id] || 0), 0), 0);
      return pts > 0 ? { id: t.id, name: t.name, level: Math.min(3, Math.max(1, Math.ceil((3 * pts) / top))) } : null;
    }).filter(Boolean);
    const pts = players.reduce((n, p) => n + p.points, 0); // all the points of its players, assigned or not; hidden for a one-player legion (it would be his own score)
    return { id: slug(a.name), name: a.name, side: sides.size === 1 ? [...sides][0] : null, points: players.length < 2 ? null : pts, planets: players.length < 2 ? [] : present, opinions: opinionsOfSubject('legion:' + slug(a.name)), history: historyFor(events, (e) => e.army === a.name) };
  }).filter(Boolean);
}
function campsOf(planets, events = []) {
  return ['loyalist', 'renegade'].map((side) => ({
    points: Object.values(S.players).filter((p) => fixedSide(p) === side || (side === 'loyalist' && !fixedSide(p))).reduce((n, p) => n + p.points, 0), // all the points of the camp's players, assigned or not; the players with no fixed camp (neutrals, Alpha Legion) count for the loyalists on this display
    id: side, name: SIDE_NAME[side], led: planets.filter((p) => p.lead === side).map((p) => p.name),
    tiers: planets.reduce((n, p) => n + p.flags[side], 0) ? (planets.reduce((n, p) => n + p.flags[side], 0) > 4 ? 'many' : 'some') : 'none',
    opinions: opinionsOfSubject('camp:' + side), history: historyFor(events, (e) => e.side === side),
  }));
}
// The campaign log as the visitor may read it: events turned into plain sentences (no player, no amount, no tier name), newest first,
// the same sentence repeated within two minutes counted once. Each event knows its planet, camp and legion, to filter the card of a subject.
// a legion with a single player would name him: it is only shown to visitors once at least two players belong to it
const armyCount = (a) => Object.values(S.players).filter((q) => q.army === a).length;
const armyLabel = (a) => (a && armyCount(a) >= 2 ? a : null);
function publicEvents() {
  const armyOf = new Map(Object.values(S.players).map((p) => [p.name, p.army]));
  const out = [];
  for (const l of S.log) {
    let m, e = null;
    // A raced tier is scoped to its winning camp. Never turn that private registry line into a public hint.
    if (l.scope === 'public' && (m = /^PALIER (.+?) « .* » franchi par les (Loyalistes|Renégats)/.exec(l.text))) e = { planet: m[1], side: m[2] === 'Loyalistes' ? 'loyalist' : 'renegade', text: `Une étape est franchie sur ${m[1]} par les ${m[2].toLowerCase()}` };
    else if ((m = /^Premier contact établi sur (.+)$/.exec(l.text))) e = { planet: m[1], text: `Premier contact établi sur ${m[1]}` };
    else if ((m = /^(.+?) → (.+?) · (Loyaliste|Renégat|Traître) : \+/.exec(l.text))) {
      const army = armyLabel(armyOf.get(m[1])), side = m[3] === 'Loyaliste' ? 'loyalist' : 'renegade';
      e = { planet: m[2], side, army, text: army ? `Les ${army} envoient des renforts sur ${m[2]}` : `Des renforts ${side === 'loyalist' ? 'loyalistes' : 'renégats'} arrivent sur ${m[2]}` };
    } else if ((m = /^(.+?) \((.+?)\) détruit (?:les|des) points des (Loyalistes|Renégats) sur (.+?) :/.exec(l.text))) {
      const army = armyLabel(m[2]), victims = m[3] === 'Loyalistes' ? 'loyalist' : 'renegade';
      e = { planet: m[4], side: victims, army, text: `${army ? 'Les ' + army : 'Des forces ' + (victims === 'loyalist' ? 'renégates' : 'loyalistes')} détruisent des points des ${m[3].toLowerCase()} sur ${m[4]}` };
    }
    if (!e) continue;
    if (out.some((o) => o.text === e.text && Math.abs(o.t - l.t) < 120_000)) continue;
    out.push({ ...e, t: l.t });
  }
  return out;
}
const historyFor = (events, pick) => events.filter(pick).slice(0, 8).map((e) => ({ age: Math.floor((Date.now() - e.t) / 1000), text: e.text }));

// the label of a subject and the scribe that should speak, from a key or from a name typed by the admin
function subjectFor(input) {
  const raw = String(input || '').replace(/^@/, '').trim(), key = raw.includes(':') ? raw : null, n = slug(raw);
  const planet = S.targets.find((t) => t.kind === 'planet' && (key === 'planet:' + t.id || slug(t.name) === n));
  if (planet) return { key: 'planet:' + planet.id, label: planet.name, planet };
  for (const side of ['loyalist', 'renegade']) if (key === 'camp:' + side || slug(SIDE_NAME[side]) === n) return { key: 'camp:' + side, label: SIDE_NAME[side], side };
  const army = (S.armies || []).find((a) => key === 'legion:' + slug(a.name) || slug(a.name) === n);
  if (army) { const sides = new Set(Object.values(S.players).filter((p) => p.army === army.name).map(fixedSide).filter(Boolean)); return { key: 'legion:' + slug(army.name), label: army.name, side: sides.size === 1 ? [...sides][0] : null }; }
  return null;
}
// the visitor may ask the scribes for an opinion on a subject: one per subject every 10 minutes, 20 per hour for the whole site, 6 per 10 minutes per address
const ASK_KEY = new Map(), ASK_IP = new Map();
let askHour = [];
function askScribes(key, ip) {
  const sub = subjectFor(key);
  if (!sub) throw Object.assign(new Error('Sujet inconnu'), { code: 404 });
  const now = Date.now();
  if (!hit(ASK_IP, ip, 6)) throw Object.assign(new Error('Trop de demandes : réessayez dans quelques minutes.'), { code: 429 });
  const last = ASK_KEY.get(sub.key);
  if (last && now - last < 10 * 60_000) return { ok: true, pending: false, fresh: true }; // an opinion was asked for recently
  askHour = askHour.filter((t) => now - t < 3600_000);
  if (askHour.length >= 20) return { ok: true, pending: false, busy: true };
  ASK_KEY.set(sub.key, now); askHour.push(now);
  const camps = sub.key.startsWith('camp:') ? ['loyalist', 'renegade'] : [sub.side || (Math.random() < 0.5 ? 'loyalist' : 'renegade')];
  for (const camp of camps) stimulate('focus', { planet: sub.planet || null, side: camp, force: true, focus: sub.label, subject: sub.key });
  return { ok: true, pending: true };
}

// ---------- effects and commentators ----------
// The visitor's card of a planet shows what each scribe last said about it (stored comments only: a click never calls the API).
const opinionsOf = (planetId) => ['loyalist', 'renegade'].map((camp) => (S.comments || []).filter((c) => c.planetId === planetId && c.camp === camp).pop()).filter(Boolean).map((c) => ({ camp: c.camp, author: c.author, text: c.text, age: Math.floor((Date.now() - c.t) / 1000) }));
// fx: short-lived visual events (a bomb where a legion power hit). comments: what the two scribes said, shown as bubbles on the visitor's map.
const FX_KEEP = 60_000, BUBBLE_KEEP = 30_000, COMMENT_GAP = 30_000;
const recentFx = () => (S.fx || []).filter((f) => Date.now() - f.t < FX_KEEP).map((f) => ({ id: f.t, type: f.type, planetId: f.planetId, age: Math.floor((Date.now() - f.t) / 1000) }));
const recentBubbles = () => (S.comments || []).filter((c) => Date.now() - c.t < BUBBLE_KEEP).slice(-2).map((c) => ({ id: c.t, camp: c.camp, author: c.author, text: c.text, planetId: c.planetId, age: Math.floor((Date.now() - c.t) / 1000) }));
// What the scribes may know of the log: the last events turned into anonymous sentences (no player, no amount, no tier name),
// from the lines of every scope. Reinforcements only say where and for which camp.
function recentEvents() {
  const out = [], seen = new Set();
  for (const l of S.log) { // newest first
    if (Date.now() - l.t > 20 * 60_000 || out.length >= 8) break;
    let m, e = null;
    if ((m = /^PALIER (.+?) « .* » franchi par les (Loyalistes|Renégats)/.exec(l.text))) e = `un palier a été franchi sur ${m[1]} par les ${m[2].toLowerCase()}`;
    else if ((m = /^Premier contact établi sur (.+)$/.exec(l.text))) e = `premier contact établi sur ${m[1]}`;
    else if ((m = /→ (.+?) · (Loyaliste|Renégat|Traître) : \+/.exec(l.text))) e = `des renforts ${m[2] === 'Traître' ? 'renégat' : m[2].toLowerCase()}s arrivent sur ${m[1]}`;
    else if ((m = /détruit (?:les|des) points des (Loyalistes|Renégats) sur (.+?) :/.exec(l.text))) e = `des points des ${m[1].toLowerCase()} ont été détruits sur ${m[2]}`;
    if (e && !seen.has(e)) { seen.add(e); out.push(e); }
  }
  return out;
}
let lastComment = 0, commenting = false, lastStatus = null; // lastStatus: what the last comment came from, for the admin
// A stimulus (points invested, points given, power used, or a timer) may make a scribe speak: at most one comment every 30 seconds,
// and only some stimuli trigger one (a power always does). The text only carries public facts.
// Notes of the organizer, typed in the admin page: real-time news about the battles. They only feed the prompt of the scribes (never shown as such,
// never in the public payload), and the oldest ones fade out: only the last six hours count.
const NOTE_KEEP = 6 * 3600_000;
const recentNotes = () => (S.notes || []).filter((n) => Date.now() - n.t < NOTE_KEEP).slice(-8).map((n) => ({ ...n, text: n.text.replace(/@/g, '') })).map((n) => (n.planetId ? `[${S.targets.find((t) => t.id === n.planetId)?.name || n.planetId}] ` : '') + n.text);
// What the scribes may know of each world (public facts only): its known nature, who holds it, how far the camps went, which legions are engaged,
// and what both camps read at the first contact. Never a player, a score or a secret report.
function worldsContext(f) {
  const legs = legionsOf(f.planets, []);
  const hold = { none: 'aucun camp ne le tient encore', loyalist: 'tenu par les loyalistes', renegade: 'tenu par les renégats', even: 'disputé, sans maître' };
  return f.planets.map((p) => {
    const here = legs.filter((l) => l.planets.some((x) => x.id === p.id)).map((l) => l.name);
    const won = p.flags.loyalist + p.flags.renegade;
    return `- ${p.name} : ${p.nature ? `monde de type « ${p.nature} »` : 'nature encore inconnue'} ; ${hold[p.lead] || hold.none} ; ${won ? 'des étapes de recherche y ont été franchies' : 'aucune étape de recherche franchie'} ; ${here.length ? 'légions engagées : ' + here.join(', ') : 'aucune légion engagée'}${p.excerpts?.[0] ? ` ; premier rapport connu des deux camps : « ${p.excerpts[0].text} »` : ''}`;
  }).join('\n');
}
// The documents already read by a camp (the winner of a race tier, the camps that took part in a shared one): title and a cut of the text, for that camp's scribe only.
// No rules, no lot. The scribes are told to allude to them, never to quote them (their comments are read by both camps).
function discoveriesOf(camp) {
  const out = [];
  for (const t of S.targets.filter((x) => x.kind === 'planet')) {
    for (const pa of [...t.tiers].sort((a, b) => a.threshold - b.threshold)) {
      if (!pa.unlocked || !(pa.shared ? (pa.camps || []).includes(camp) : pa.winnerSide === camp)) continue;
      const raw = docsOf(pa).find((d) => d.type === 'fluff')?.text || '';
      const clean = raw.split('\n').filter((l) => l.trim() && !/^CLASSIFICATION|^PIÈCE JOINTE|^\[\d\d:\d\d:\d\d\]|^\+\+/.test(l.trim())).join(' ').replace(/\s+/g, ' ').trim();
      if (clean) out.push(t.name + ' : « ' + pa.title + ' » : ' + (clean.length > 450 ? clean.slice(0, 450).replace(/\s+\S*$/, '') + '…' : clean));
    }
  }
  return out.slice(-10);
}
const lastComments = (camp) => (S.comments || []).filter((c) => c.camp === camp).slice(-3).map((c) => c.text);
// edits of the notes that follow each other are one news item: the scribes speak once per 25 seconds for them, not at each keystroke of the organizer
let noteTimer = null;
function stimulateNote(planet) {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => stimulate('note', { planet, force: true }), 25_000);
  noteTimer.unref?.();
}
let commentQueue = Promise.resolve();
function stimulate(kind, { planet = null, side = null, force = false, focus = '', subject = '' } = {}) {
  const now = Date.now();
  if (!force && (commenting || now - lastComment < COMMENT_GAP || Math.random() > 0.45)) return; // a power or a tier won always speaks, the rest is throttled
  lastComment = now;
  const f = frontOf(), lead = (s) => names(f.planets.filter((p) => p.lead === s).map((p) => p.name));
  const camp = side || (Math.random() < 0.5 ? 'loyalist' : 'renegade');
  const args = {
    prompts: S.scribePrompts || null, discoveries: discoveriesOf(camp), previous: lastComments(camp),
    kind, camp, planet: planet && { id: planet.id, name: planet.name }, events: recentEvents(), notes: recentNotes(), focus, worlds: worldsContext(f),
    situation: f.planets.every((p) => p.lead === 'none') ? 'aucun camp ne tient encore de monde'
      : `les loyalistes dominent ${lead('loyalist') || 'aucun monde'} ; les renégats dominent ${lead('renegade') || 'aucun monde'}`,
  };
  // one comment at a time: a forced one waits for the one in progress instead of being dropped
  commentQueue = commentQueue.then(async () => {
    commenting = true;
    try {
      const { source, error, ...c } = await comment(args);
      lastStatus = { at: Date.now(), source, error };
      (S.comments ??= []).push({ ...c, t: Date.now(), at: S.logSeq || 0, subject: subject || (c.planetId ? 'planet:' + c.planetId : '') }); S.comments.splice(0, Math.max(0, S.comments.length - 30));
      save(); broadcast();
    } catch (e) { console.error('Commentary failed:', e.message); } finally { commenting = false; }
  });
}
setInterval(() => { if (Object.values(S.players).some((p) => spent(p) > 0)) stimulate('idle'); }, 4 * 60_000).unref();


function auth(req) {
  const tok = String(req.headers['x-token'] || '');
  const a = Buffer.from(tok), b = Buffer.from(ADMIN_PASSWORD);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return { role: 'admin' };
  const p = Object.values(S.players).find((q) => q.code.toLowerCase() === tok.toLowerCase()); // codes are case-insensitive
  return p ? { role: 'player', me: p } : null;
}

// ---------- mail ----------
// Sends the players' links by SMTP (Infomaniak by default). Credentials only come from the environment, never from the repository.
// nodemailer is loaded on the first send, so the game runs without it when mail is not configured.
const MAIL = { host: process.env.SMTP_HOST || 'mail.infomaniak.com', port: Number(process.env.SMTP_PORT || 587), user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
MAIL.from = process.env.MAIL_FROM || MAIL.user;
const mailEnabled = !!(MAIL.user && MAIL.pass);
let transport = null;
async function sendMail(to, subject, text, html) {
  if (!mailEnabled) throw new Error('Envoi de mail non configuré (variables SMTP_USER et SMTP_PASS)');
  transport ??= (await import('nodemailer')).default.createTransport({ host: MAIL.host, port: MAIL.port, secure: MAIL.port === 465, requireTLS: MAIL.port === 587, auth: { user: MAIL.user, pass: MAIL.pass } });
  await transport.sendMail({ from: MAIL.from, to, subject, text, ...(html ? { html } : {}) });
}

// ---------- login throttling ----------
// Failed identifications are counted per address; past the limit the address gets 429 for a minute. The limit is high on purpose:
// the players of an event can share one public address.
const FAILS = new Map(), FAIL_LIMIT = 40, FAIL_WINDOW = 60_000;
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
const blocked = (ip) => { const f = FAILS.get(ip); if (f && Date.now() > f.until) FAILS.delete(ip); return (FAILS.get(ip)?.n ?? 0) >= FAIL_LIMIT; };
const noteFail = (ip) => { const f = FAILS.get(ip) ?? { n: 0, until: Date.now() + FAIL_WINDOW }; f.n++; FAILS.set(ip, f); };
setInterval(() => { for (const [ip, f] of FAILS) if (Date.now() > f.until) FAILS.delete(ip); }, FAIL_WINDOW).unref();

// ---------- HTTP ----------
const clients = new Set();
const broadcast = () => { for (const c of clients) c.write('data: tick\n\n'); };
// SSE comment every 25 s: proxies (Azure) cut idle connections after about 4 minutes
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000).unref();
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const MIME = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const newCode = () => crypto.randomBytes(4).toString('hex');
const int = (v) => { const n = Number(v); if (!Number.isInteger(n)) throw new Error('Entier attendu'); return n; };

function validateConfig(c) {
  if (!Array.isArray(c.factions) || !Array.isArray(c.targets)) throw new Error('factions[] et targets[] requis');
  const ids = new Set(), tierIds = new Set();
  for (const t of c.targets) {
    if (!t.id || ids.has(t.id)) throw new Error(`id cible manquant ou dupliqué: ${t.id}`);
    ids.add(t.id);
    if (!['planet', 'gauge'].includes(t.kind)) throw new Error(`kind invalide: ${t.id}`);
    if (t.kind === 'gauge' && (!['loyalist', 'renegade'].includes(t.side) || !c.targets.some((x) => x.id === t.planetId && x.kind === 'planet'))) throw new Error(`jauge invalide (side, planetId): ${t.id}`);
    if (!Array.isArray(t.tiers)) throw new Error(`tiers[] requis: ${t.id}`);
    for (const pa of t.tiers) {
      if (!pa.id || tierIds.has(pa.id) || !(Number(pa.threshold) > 0)) throw new Error(`palier invalide ou id dupliqué dans ${t.id}: ${pa.id}`);
      tierIds.add(pa.id);
      if (pa.images != null && !Array.isArray(pa.images)) throw new Error(`images[] attendu: ${pa.id}`);
      if (pa.docs != null && !Array.isArray(pa.docs)) throw new Error(`docs[] attendu: ${pa.id}`);
    }
  }
  if (c.armies != null && !Array.isArray(c.armies)) throw new Error('armies[] attendu');
  for (const a of c.armies || []) {
    if (!a?.name || (a.bonus?.planetId && (!c.targets.some((x) => x.id === a.bonus.planetId && x.kind === 'planet') || !Number.isFinite(Number(a.bonus.pct))))) throw new Error(`légion invalide (nom, bonus): ${a.name}`);
  }
  for (const t of c.targets) if (t.multiplier != null && !(Number(t.multiplier) >= 0)) throw new Error(`multiplicateur invalide: ${t.id}`);
  for (const f of c.factions) {
    if (!f.id || ![null, 'loyalist', 'renegade', 'choice'].includes(f.gauge)) throw new Error(`faction invalide: ${f.id}`);
  }
}

// Documents unlocked by a tier (0..N): fluff text, image, prize, reclassification of the planet, special rule. The flat fields
// (fluff, images, rules, prize, nature) are derived from them, so the rest of the server keeps working on them. A tier saved or imported
// without `docs` (old files, seed-planets.json) gets its documents from those flat fields.
const DOC_TYPES = ['fluff', 'image', 'prize', 'reclass', 'rule'];
const str = (v) => String(v ?? '');
// document templates: the transcript (vox) layout, or the look of a kind of document (audio log, technical plans, confidential memo, alert, parchment, survey)
const AUDIENCES = ['contrib', 'camp', 'all'];
// by default: the lot and the rules that go with a lot (the dotation) are for the contributors; a bonus (a rule on a tier without lot) and the texts are for the whole camp
const audienceOf = (v, type, hasPrize = false) => (AUDIENCES.includes(v) ? v : type === 'prize' || (type === 'rule' && hasPrize) ? 'contrib' : 'camp');
const TEMPLATES = ['standard', 'vox', 'audio', 'tech', 'memo', 'alert', 'parch', 'survey'];
const templateOf = (v) => (TEMPLATES.includes(v) ? v : 'standard');
const worldClass = (v) => str(v).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
function docsOf(pa) {
  const hasPrize = Array.isArray(pa.docs) ? pa.docs.some((d) => d?.type === 'prize' && str(d.text).trim()) : !!str(pa.prize).trim();
  const blank = { id: '', type: '', title: '', text: '', url: '', caption: '', template: 'standard', audience: '', cssClass: '', rule: '', pct: 0, lead: false };
  if (Array.isArray(pa.docs)) {
    return pa.docs.filter((d) => DOC_TYPES.includes(d?.type)).map((d, i) => ({ ...blank, id: str(d.id) || `${pa.id}-d${i}`, type: d.type, title: str(d.title).slice(0, 200), text: str(d.text), url: /^(\/|https?:\/\/)/.test(str(d.url).trim()) ? str(d.url).trim().slice(0, 500) : '', caption: str(d.caption).slice(0, 300), template: templateOf(d.template), audience: audienceOf(d.audience, d.type, hasPrize), pct: d.type === 'rule' ? Math.max(0, Math.min(100, Number(d.pct) || 0)) : 0, lead: d.type === 'rule' && !!d.lead, cssClass: worldClass(d.cssClass), rule: str(d.rule).slice(0, 200) }));
  }
  const out = [];
  if (str(pa.fluff).trim()) out.push({ ...blank, type: 'fluff', text: str(pa.fluff), template: templateOf(pa.template) });
  for (const u of pa.images || []) if (str(u).trim()) out.push({ ...blank, type: 'image', url: str(u) });
  if (str(pa.rules).trim()) out.push({ ...blank, type: 'rule', title: 'Bonus', text: str(pa.rules) });
  if (str(pa.prize).trim()) out.push({ ...blank, type: 'prize', text: str(pa.prize) });
  if (str(pa.nature).trim()) out.push({ ...blank, type: 'reclass', text: str(pa.nature) });
  return out.map((d, i) => ({ ...d, audience: audienceOf(d.audience, d.type, hasPrize), id: `${pa.id}-d${i}` }));
}
const firstDoc = (docs, type) => docs.find((d) => d.type === type);

// Applies a full configuration (planets, gauges, tiers, legions, factions). What the game recorded (unlocked tiers, winners, camps) is kept by tier id.
function applyConfig(b) {
  validateConfig(b);
  // a faction in use cannot disappear: its players would silently become free-choice players who can invest in either camp
  const lost = Object.values(S.players).find((p) => !b.factions.some((f) => f.id === p.factionId));
  if (lost) throw new Error(`faction « ${lost.factionId} » encore utilisée par ${lost.name}`);
  const old = new Map(S.targets.flatMap((t) => t.tiers.map((pa) => [pa.id, pa])));
  S.factions = b.factions;
  if (b.armies) S.armies = b.armies.map((a) => ({ name: String(a.name), bonus: a.bonus?.planetId ? { planetId: a.bonus.planetId, pct: Number(a.bonus.pct) } : null, wipe: ['loyalist', 'renegade', 'opponent'].includes(a.wipe) ? a.wipe : null }));
  const oldT = new Map(S.targets.map((x) => [x.id, x]));
  S.targets = b.targets.map((t) => ({ ...t, ...(t.kind === 'gauge' ? { adjust: oldT.get(t.id)?.adjust ?? 0 } : oldT.get(t.id)?.tiersLocked ? { tiersLocked: true } : {}), tiers: t.kind === 'gauge' ? [] : t.tiers.map((pa) => { // unlock state and prize winner are kept by tier id
    const o = old.get(pa.id), docs = docsOf(pa);
    return { id: pa.id, threshold: Number(pa.threshold), label: str(pa.label), title: str(pa.title), docs, fluff: firstDoc(docs, 'fluff')?.text ?? '', images: docs.filter((d) => d.type === 'image').map((d) => d.url).filter(Boolean), rules: firstDoc(docs, 'rule')?.text ?? '', prize: firstDoc(docs, 'prize')?.text ?? '', nature: firstDoc(docs, 'reclass')?.text ?? '', teaser: str(pa.teaser), shared: Number(pa.threshold) <= 1 || !!pa.shared, unlocked: o?.unlocked ?? false, camps: o?.camps ?? [], winnerSide: o?.winnerSide ?? null, winnerId: o?.winnerId ?? null, winnerName: o?.winnerName ?? null }; // the first tier of a planet (1 point) is the first contact: no race, it opens with the total of both camps
  }) }));
  for (const t of S.targets) if (t.kind === 'planet') settle(t); // new thresholds or prizes can unlock tiers right away
  logGrouped('Configuration mise à jour');
}

// Import of planets, in the format of seed-planets.json. Planets with a known id are updated, new ones are created with their two gauges,
// planets missing from the file are kept. Points, investments and tiers already won are kept.
const PLANET_FIELDS = ['name', 'specialty', 'nature', 'fx', 'lbl', 'x', 'y', 'multiplier'];
function importPlanets(list) {
  if (!Array.isArray(list) || !list.length || !list.every((p) => p && p.id && p.name && Array.isArray(p.tiers))) throw new Error('Format attendu : une liste de planètes avec id, name et tiers[]');
  for (const p of list) {
    if (S.targets.some((t) => t.id === p.id && t.kind !== 'planet')) throw new Error(`${p.id} : cet identifiant est celui d'une jauge`);
    for (const k of ['x', 'y']) if (k in p && !(Number(p[k]) >= 0 && Number(p[k]) <= 100)) throw new Error(`${p.id} : ${k} doit être un pourcentage entre 0 et 100`);
  }
  const targets = S.targets.map((t) => {
    const p = t.kind === 'planet' && list.find((x) => x.id === t.id);
    return p ? { ...t, ...Object.fromEntries(PLANET_FIELDS.filter((k) => k in p).map((k) => [k, p[k]])), tiers: p.tiers } : t;
  });
  const added = list.filter((p) => !S.targets.some((t) => t.id === p.id));
  for (const p of added) targets.push(planetOf(p), ...gaugesOf(p));
  applyConfig({ factions: S.factions, armies: S.armies, targets });
  return { updated: list.length - added.length, added: added.length };
}

// Import of players, in the format of seed-players.json (matched by id, then by code). Points and investments are kept; players missing from the file are kept.
const CODE_RE = /^[A-Za-z0-9_-]{4,32}$/;
function importPlayers(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Format attendu : une liste de joueurs');
  const prepared = list.map((x, i) => {
    const name = String(x?.name || '').trim().slice(0, 40), code = String(x?.code || '').trim().toLowerCase(), factionId = x?.factionId;
    if (!name) throw new Error(`Joueur n°${i + 1} : nom requis`);
    if (!CODE_RE.test(code)) throw new Error(`${name} : code invalide (4 à 32 caractères : lettres, chiffres, - ou _)`);
    if (code === ADMIN_PASSWORD.toLowerCase()) throw new Error(`${name} : ce code est réservé`);
    if (factionId && !S.factions.some((f) => f.id === factionId)) throw new Error(`${name} : faction inconnue (${factionId})`);
    const existing = S.players[x.id] || Object.values(S.players).find((p) => p.code.toLowerCase() === code);
    // only the fields present in the file are written: a file with just names and codes keeps the other data of existing players
    const fields = { name, code };
    if (factionId) fields.factionId = factionId;
    if (x.fluffName !== undefined) fields.fluffName = String(x.fluffName).trim().slice(0, 200);
    if (x.email !== undefined) fields.email = String(x.email).trim();
    if (x.discord !== undefined) fields.discord = String(x.discord).trim().slice(0, 60);
    if (x.army !== undefined) fields.army = String(x.army);
    if (x.abilityUsed !== undefined) fields.abilityUsed = !!x.abilityUsed;
    let dropAssign = false;
    if (x.points !== undefined) {
      const n = int(x.points);
      if (n < 0) throw new Error(`${name} : points négatifs impossibles`);
      // the file wins: points below what was invested and no assignment given means the assignment is dropped (otherwise the import would be refused and nothing would change)
      if (existing && n < spent(existing) && x.alloc === undefined && x.against === undefined) dropAssign = true;
      else if (existing && n < spent(existing) && x.alloc === undefined) throw new Error(`${name} : ${spent(existing)} points déjà investis, impossible de descendre à ${n}`);
      fields.points = n;
    }
    // "alloc": { "<gauge id>": points } replaces the player's whole assignment on the planets (checked against the camp and the points)
    let alloc, against;
    if (x.against !== undefined) { // points put against the camp the legion destroys: { "<gauge id>": points }
      if (!x.against || typeof x.against !== 'object' || Array.isArray(x.against)) throw new Error(`${name} : against doit être un objet { cible: points }`);
      const who = { ...(existing || { factionId: 'neutral', army: '' }), ...fields };
      against = {};
      for (const [tid, v] of Object.entries(x.against)) {
        const t = S.targets.find((g) => g.id === tid);
        if (!t || t.kind !== 'gauge' || wipeSide(who) !== t.side) throw new Error(`${name} : cible interdite pour against (${tid})`);
        const n = int(v);
        if (n < 0) throw new Error(`${name} : montant négatif sur ${tid}`);
        if (n) against[tid] = n;
      }
    }
    if (x.alloc !== undefined) {
      if (!x.alloc || typeof x.alloc !== 'object' || Array.isArray(x.alloc)) throw new Error(`${name} : alloc doit être un objet { cible: points }`);
      const who = { ...(existing || { factionId: 'neutral', army: '' }), ...fields };
      alloc = {};
      for (const [tid, v] of Object.entries(x.alloc)) {
        const t = S.targets.find((g) => g.id === tid);
        if (!t || t.kind !== 'gauge') throw new Error(`${name} : cible inconnue (${tid})`);
        if (!allowedGauges(who).includes(t.side)) throw new Error(`${name} : allégeance incompatible avec ${tid}`);
        const n = int(v);
        if (n < 0) throw new Error(`${name} : montant négatif sur ${tid}`);
        if (n) alloc[tid] = n;
      }
      const total = Object.values(alloc).reduce((a, n) => a + n, 0) + Object.values(against || existing?.against || {}).reduce((a, n) => a + n, 0), pts = fields.points ?? existing?.points ?? 0;
      if (total > pts) throw new Error(`${name} : ${total} points assignés pour ${pts} disponibles`);
    }
    return { x, code, existing, fields, alloc, against, dropAssign };
  });
  const finalCodes = new Map(Object.values(S.players).map((p) => [p.id, p.code.toLowerCase()])); // every code must stay unique once the import is applied
  prepared.forEach((p, i) => finalCodes.set(p.existing?.id ?? `new-${i}`, p.code));
  const seen = new Set();
  for (const code of finalCodes.values()) { if (seen.has(code)) throw new Error(`Le code « ${code} » serait utilisé par deux joueurs`); seen.add(code); }
  let added = 0, updated = 0;
  const planets = new Set();
  for (const { x, existing, fields, alloc, against, dropAssign } of prepared) {
    let p = existing;
    if (p) { Object.assign(p, fields); updated++; }
    else {
      const id = x.id && !S.players[x.id] ? String(x.id) : crypto.randomUUID();
      p = S.players[id] = { id, factionId: 'neutral', fluffName: '', email: '', army: '', points: 0, abilityUsed: false, ...fields, alloc: {}, inbox: [] };
      added++;
    }
    if (dropAssign) { for (const t of S.targets) if (p.alloc[t.id] || p.against?.[t.id]) planets.add(t.planetId); p.alloc = {}; p.against = {}; }
    if (against) { for (const t of S.targets) if (p.against?.[t.id]) planets.add(t.planetId); p.against = against; for (const tid of Object.keys(against)) planets.add(S.targets.find((g) => g.id === tid).planetId); }
    if (alloc) { // restored as such: no passive strike, no log line per investment; the tiers are settled once at the end
      for (const t of S.targets) if (p.alloc[t.id]) planets.add(t.planetId);
      p.alloc = alloc;
      for (const tid of Object.keys(alloc)) planets.add(S.targets.find((g) => g.id === tid).planetId);
    }
  }
  for (const pid of planets) { const pl = S.targets.find((t) => t.id === pid); if (pl) settle(pl); }
  logEvt(`Import de joueurs : ${added} ajouté${added > 1 ? 's' : ''}, ${updated} mis à jour`);
  return { added, updated };
}

// The state of the game itself, the other half of a full backup (the players, with points and assignments, come with import-players):
// end of campaign, wheel and lots drawn, tiers won, corrections of the admin, register, chronicles. Everything is checked before anything is written.
const plainList = (v, max, what) => { if (!Array.isArray(v) || v.length > max || v.some((x) => !x || typeof x !== 'object' || Array.isArray(x))) throw new Error(`game.${what} : liste d'objets attendue (${max} au plus)`); return structuredClone(v); };
function importGame(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) throw new Error('game : objet attendu');
  const tiers = new Map(S.targets.filter((t) => t.kind === 'planet').flatMap((t) => t.tiers.map((pa) => [pa.id, pa])));
  for (const [id, v] of Object.entries(g.gauges || {})) {
    if (!S.targets.some((t) => t.id === id && t.kind === 'gauge')) throw new Error(`game.gauges : jauge inconnue (${id})`);
    if (!Number.isFinite(Number(v))) throw new Error(`game.gauges.${id} : nombre attendu`);
  }
  for (const [id, st] of Object.entries(g.tiers || {})) {
    if (!tiers.has(id)) throw new Error(`game.tiers : palier inconnu (${id})`);
    if (st.winnerSide != null && !['loyalist', 'renegade'].includes(st.winnerSide)) throw new Error(`game.tiers.${id} : winnerSide invalide`);
    if (st.winnerId != null && !S.players[st.winnerId]) throw new Error(`game.tiers.${id} : gagnant inconnu (${st.winnerId})`);
    if (st.drawn != null && !(Array.isArray(st.drawn.entries) && Number.isInteger(st.drawn.winner) && st.drawn.entries[st.drawn.winner])) throw new Error(`game.tiers.${id} : tirage invalide`);
  }
  const log = g.log === undefined ? null : plainList(g.log, 100000, 'log').map((l) => ({ n: int(l.n), t: int(l.t), text: String(l.text), scope: String(l.scope || 'public') }));
  const comments = g.comments === undefined ? null : plainList(g.comments, 200, 'comments'), notes = g.notes === undefined ? null : plainList(g.notes, 30, 'notes');
  if (g.wheel != null && !(Array.isArray(g.wheel.entries) && Number.isInteger(g.wheel.winner) && g.wheel.entries[g.wheel.winner] && tiers.has(g.wheel.tierId))) throw new Error('game.wheel : roue invalide');
  // ---- checked: apply
  for (const [id, v] of Object.entries(g.gauges || {})) S.targets.find((t) => t.id === id).adjust = Number(v);
  for (const [id, st] of Object.entries(g.tiers || {})) {
    const pa = tiers.get(id);
    pa.unlocked = !!st.unlocked; pa.winnerSide = st.winnerSide ?? null; pa.camps = (st.camps || []).filter((c) => ['loyalist', 'renegade'].includes(c));
    pa.winnerId = st.winnerId ?? null; pa.winnerName = st.winnerName == null ? null : String(st.winnerName);
    if (st.drawn) pa.drawn = structuredClone(st.drawn); else delete pa.drawn;
  }
  if (g.tiersLocked !== undefined) S.tiersLocked = !!g.tiersLocked;
  if (g.planetLocks !== undefined) for (const t of S.targets) if (t.kind === 'planet') { if (g.planetLocks?.[t.id]) t.tiersLocked = true; else delete t.tiersLocked; }
  if (g.ended !== undefined) S.ended = g.ended ? { at: Number(g.ended.at) || Date.now() } : null;
  if (g.wheel !== undefined) S.wheel = g.wheel ? { ...structuredClone(g.wheel), startedAt: Date.now() } : null; // shown again to everyone who is connected
  if (log) { S.log = log; S.logSeq = Math.max(int(g.logSeq ?? 0), ...log.map((l) => l.n), 0); }
  if (comments) S.comments = comments;
  if (notes) S.notes = notes;
  for (const t of S.targets) if (t.kind === 'planet') settle(t); // fills what the file leaves out (reports delivered, camps)
}
// everything needed to rebuild a game with import-players then import-game (or the whole file in the raw config)
function exportGame() {
  const players = Object.values(S.players).map(({ id, name, code, factionId, fluffName, email, discord, army, points, alloc, against, abilityUsed }) => ({ id, name, code, factionId, fluffName, email, discord, army, points, alloc, against: against || {}, abilityUsed: !!abilityUsed }));
  const planets = S.targets.filter((t) => t.kind === 'planet');
  const tiers = Object.fromEntries(planets.flatMap((t) => t.tiers.map((pa) => [pa.id, { unlocked: pa.unlocked, winnerSide: pa.winnerSide, camps: pa.camps, winnerId: pa.winnerId, winnerName: pa.winnerName, ...(pa.drawn ? { drawn: pa.drawn } : {}) }])));
  const gauges = Object.fromEntries(S.targets.filter((t) => t.kind === 'gauge' && t.adjust).map((t) => [t.id, t.adjust]));
  return { players, game: { ended: S.ended, tiersLocked: !!S.tiersLocked, planetLocks: Object.fromEntries(S.targets.filter((t) => t.kind === 'planet' && t.tiersLocked).map((t) => [t.id, true])), wheel: S.wheel, log: S.log, logSeq: S.logSeq || 0, comments: S.comments || [], notes: S.notes || [], gauges, tiers } };
}

// ---------- lost code ----------
// A player who lost their code types their address on the login page. The answer is the same whether the address is known or not, and
// it comes at once (the mail is sent afterwards), so nobody can probe which addresses exist. Limits: 5 requests per address (IP) per
// 10 minutes, and one mail per player address per 10 minutes. The admin log only says whether the address was known, never the address.
const SITE_URL = process.env.PUBLIC_URL || 'https://smaragdus.antredudragon.fr';
const LOST_IP = new Map(), LOST_MAIL = new Map(), LOST_WINDOW = 10 * 60_000;
setInterval(() => { const now = Date.now(); for (const m of [LOST_IP, LOST_MAIL]) for (const [k, f] of m) if (now > f.until) m.delete(k); }, LOST_WINDOW).unref();
const hit = (map, key, max) => { const now = Date.now(), f = map.get(key); if (!f || now > f.until) { map.set(key, { n: 1, until: now + LOST_WINDOW }); return true; } return ++f.n <= max; };
const AMBIGUOUS = { 0: '0 est le chiffre zéro', o: 'o est la lettre O minuscule', 1: '1 est le chiffre un', l: 'l est la lettre L minuscule', i: 'i est la lettre I minuscule' };
function lostCodeMail(players) {
  const lines = players.map((p) => {
    const amb = [...new Set([...p.code].filter((c) => AMBIGUOUS[c]))].map((c) => AMBIGUOUS[c]);
    return `- ${p.fluffName || p.name} : ${p.code}${amb.length ? `\n  (attention : ${amb.join(' ; ')})` : ''}\n  ${SITE_URL}/?code=${p.code}`;
  });
  return `Salutations,\n\nLe cogitateur a reçu une demande de rappel de sigil pour cette adresse. ${players.length > 1 ? 'Voici les sigils associés' : 'Voici votre sigil'} :\n\n${lines.join('\n\n')}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.\n\nGloire à l'Empereur... ou à qui vous savez.`;
}
// the same mail in the colours of the site: one box per sigil, one button per link
function lostCodeHtml(players) {
  const text = `Salutations,\n\nLe cogitateur a reçu une demande de rappel de sigil pour cette adresse. ${players.length > 1 ? 'Voici les sigils associés' : 'Voici votre sigil'} :\n\n${players.map((p) => `${SITE_URL}/?code=${p.code}`).join('\n\n')}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.\n\nGloire à l'Empereur... ou à qui vous savez.`;
  const sigils = players.map((p) => {
    const amb = [...new Set([...p.code].filter((c) => AMBIGUOUS[c]))].map((c) => AMBIGUOUS[c]);
    return { label: p.fluffName || p.name, code: p.code, note: amb.length ? `Attention : ${amb.join(' ; ')}` : '' };
  });
  return renderMail({ title: 'Votre sigil d’accès', text, sigils, siteUrl: SITE_URL, camp: players.length === 1 ? fixedSide(players[0]) : null });
}
function lostCode(email, ip) {
  const known = Object.values(S.players).filter((p) => (p.email || '').trim().toLowerCase() === email);
  logEvt(`Code perdu demandé : adresse ${known.length ? 'connue' : 'inconnue'}`);
  if (!known.length || !mailEnabled || !hit(LOST_MAIL, email, 1)) return;
  sendMail(email, 'Système Smaragdus : votre sigil d\'accès', lostCodeMail(known), lostCodeHtml(known)).catch((e) => console.error('Lost-code mail failed:', e.message));
}

async function body(req) {
  let s = '';
  for await (const ch of req) { s += ch; if (s.length > 8e6) throw new Error('Corps trop gros'); }
  return s ? JSON.parse(s) : {};
}

S.comments ??= []; S.fx ??= []; S.notes ??= []; for (const l of S.log) if (l.scope === 'public' && /^RESET/.test(l.text)) l.scope = undefined; // a reset is for the admin only (older saves showed it to everybody)
// register numbers (#n): entries saved before they existed are numbered from the oldest
if (S.log.some((l) => !l.n)) { let n = 0; for (const l of S.log.slice().reverse()) l.n = ++n; S.logSeq = n; } else S.logSeq ??= Math.max(0, ...S.log.map((l) => l.n));
for (const t of S.targets) if (t.kind === 'gauge') t.name = t.name.replace(/Traître$/, 'Renégat'); // names saved before the rename
for (const f of S.factions) if (f.name === 'Traître') f.name = 'Renégat';
for (const t of S.targets) if (t.kind === 'planet') settle(t); // delivers reports missing after a migration
if (loadFailed) console.error(`Not writing ${DATA_FILE} at startup: it could not be read, fix or remove it first.`); else save(); // persist the seed or the migration
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      clients.add(res); req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/api/public') return send(res, 200, publicView());
    if (req.method === 'POST' && url.pathname === '/api/public/ask') {
      try { return send(res, 200, askScribes(String((await body(req)).key || ''), clientIp(req))); }
      catch (e) { if (e.code) return send(res, e.code, { error: e.message }); throw e; }
    }
    if (req.method === 'POST' && url.pathname === '/api/lost-code') {
      const email = String((await body(req)).email || '').trim().toLowerCase();
      if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Adresse mail invalide' });
      if (!hit(LOST_IP, clientIp(req), 5)) return send(res, 429, { error: 'Trop de demandes : réessayez dans quelques minutes.' });
      lostCode(email);
      return send(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) {
      const ip = clientIp(req);
      if (blocked(ip)) return send(res, 429, { error: 'Trop de tentatives : réessayez dans une minute.' });
      const a = auth(req);
      if (!a) { noteFail(ip); return send(res, 401, { error: 'Sigil refusé' }); }
      const route = `${req.method} ${url.pathname}`;
      if (route === 'GET /api/state') return send(res, 200, view(a.role, a.me));
      const b = await body(req);
      const reply = { ok: true };
      if (route === 'POST /api/allocate') {
        let p = a.me;
        if (a.role === 'admin') p = S.players[b.playerId];
        if (!p) throw new Error('Joueur inconnu');
        const t = S.targets.find((x) => x.id === b.targetId);
        if (!t) throw new Error('Cible inconnue');
        allocate(p, t, int(b.amount), !!b.against);
        if (S.tiersLocked || planetOfGauge(t)?.tiersLocked) reply.notice = LOCK_NOTICE;
        stimulate('invest', { planet: S.targets.find((x) => x.id === t.planetId) || t, side: t.side });
      } else if (a.role !== 'admin') {
        return send(res, 403, { error: 'Admin requis' });
      } else if (route === 'POST /api/admin/player') {
        const name = String(b.name || '').trim().slice(0, 40);
        if (!name) throw new Error('Nom requis');
        const code = String(b.code || '').trim().toLowerCase() || newCode(); // admin may choose the code; always stored lowercase
        if (!/^[A-Za-z0-9_-]{4,32}$/.test(code)) throw new Error('Code invalide (4 à 32 caractères : lettres, chiffres, - ou _)');
        // unique whatever the case, since login ignores case; also never equal to the admin password
        if (code.toLowerCase() === ADMIN_PASSWORD.toLowerCase() || Object.values(S.players).some((q) => q.code.toLowerCase() === code.toLowerCase())) throw new Error('Code déjà utilisé');
        const id = crypto.randomUUID();
        S.players[id] = { id, name, factionId: b.factionId || 'neutral', army: String(b.army || ''), fluffName: String(b.fluffName || '').trim().slice(0, 200), code, points: 0, alloc: {}, abilityUsed: false, inbox: [] };
        logEvt(`Joueur créé : ${name}`);
      } else if (route === 'POST /api/admin/grant') {
        const p = S.players[b.playerId];
        if (!p) throw new Error('Joueur inconnu');
        const n = int(b.amount);
        if (p.points + n < spent(p)) throw new Error('Retrait supérieur aux points disponibles');
        p.points += n;
        logEvt(`${n >= 0 ? '+' : ''}${n} points pour ${p.name}`, p.id, atOf(b));
        if (n > 0) stimulate('grant');
      } else if (route === 'POST /api/admin/campaign-end') { // the end of the campaign: investments close, the lots page opens
        if (!S.ended) {
          S.ended = { at: Date.now() };
          logEvt('La campagne est terminée : les investissements sont fermés', 'public');
          stimulate('end', { side: 'loyalist', force: true }); stimulate('end', { side: 'renegade', force: true });
        }
      } else if (route === 'POST /api/admin/inject') { // an investment applied as if it had been made at the given hour (register, tiers and the rest follow)
        const p = S.players[b.playerId], t = S.targets.find((x) => x.id === b.targetId);
        if (!p) throw new Error('Joueur inconnu');
        if (!t) throw new Error('Cible inconnue');
        const at = b.at === undefined || b.at === null ? null : int(b.at);
        if (at !== null && (at > Date.now() + 60_000 || at < Date.now() - 7 * 864e5)) throw new Error('Heure hors limites (7 jours dans le passé au plus)');
        logClock = at;
        try { allocate(p, t, int(b.amount), !!b.against); } finally { logClock = null; }
        if (S.tiersLocked || planetOfGauge(t)?.tiersLocked) reply.notice = LOCK_NOTICE;
        S.log.sort((x, y) => y.t - x.t); // the injected line takes its place in time
      } else if (route === 'POST /api/admin/scribe-prompts') { // the system prompt of each scribe; empty = the default one
        const clean = (v) => String(v ?? '').slice(0, 6000).trim();
        S.scribePrompts = { loyalist: clean(b.loyalist), renegade: clean(b.renegade) };
        logEvt('Prompts des chroniqueurs mis à jour');
      } else if (route === 'POST /api/admin/planet-lock') { // freeze or release the tiers of one planet
        const pl = S.targets.find((x) => x.id === b.planetId && x.kind === 'planet');
        if (!pl) throw new Error('Planète inconnue');
        const lock = !!b.locked;
        if (lock !== !!pl.tiersLocked) {
          if (lock) pl.tiersLocked = true; else delete pl.tiersLocked;
          logEvt(lock ? `Paliers de ${pl.name} bloqués` : `Paliers de ${pl.name} débloqués`);
          if (!lock) settle(pl);
        }
      } else if (route === 'POST /api/admin/planet-reset-tiers') { // the tiers of one planet go back to zero: nothing won, nothing delivered, lots and wheel of that planet forgotten
        const pl = S.targets.find((x) => x.id === b.planetId && x.kind === 'planet');
        if (!pl) throw new Error('Planète inconnue');
        const ids = new Set(pl.tiers.map((pa) => pa.id));
        for (const pa of pl.tiers) { pa.unlocked = false; pa.winnerSide = pa.winnerId = pa.winnerName = null; pa.camps = []; delete pa.drawn; }
        for (const q of Object.values(S.players)) q.inbox = q.inbox.filter((m) => !ids.has(m.tierId));
        if (S.wheel?.planetId === pl.id) S.wheel = null;
        logEvt(`Paliers de ${pl.name} remis à zéro`);
      } else if (route === 'POST /api/admin/tiers-lock') { // freeze or release the tier system; on release, everything reached meanwhile is settled at once
        const lock = !!b.locked;
        if (lock !== !!S.tiersLocked) {
          S.tiersLocked = lock;
          logEvt(lock ? 'Paliers bloqués : les points sont attribués, aucun palier franchi' : 'Paliers débloqués');
          if (!lock) for (const t of S.targets) if (t.kind === 'planet') settle(t);
        }
      } else if (route === 'POST /api/admin/campaign-reopen') {
        if (S.ended) { S.ended = null; logEvt('La campagne est rouverte', 'public'); }
      } else if (route === 'POST /api/admin/lot-spin') { // launch the wheel (draws once) or show it again with the same result
        const t = S.targets.find((x) => x.id === b.planetId && x.kind === 'planet'), pa = t?.tiers.find((x) => x.id === b.tierId);
        if (!pa) throw new Error('Lot inconnu');
        drawLot(t, pa);
      } else if (route === 'POST /api/admin/lot-reset') { // unlock a lot (a winner who was excluded, for instance): the next launch draws again
        const t = S.targets.find((x) => x.id === b.planetId && x.kind === 'planet'), pa = t?.tiers.find((x) => x.id === b.tierId);
        if (!pa || !pa.prize) throw new Error('Lot inconnu');
        if (pa.winnerId) logEvt(`Lot ${t.name} « ${pa.label} » déverrouillé par l'organisateur (tirage à refaire)`);
        pa.winnerId = pa.winnerName = null; delete pa.drawn;
        if (S.wheel?.tierId === pa.id) S.wheel = null;
      } else if (route === 'POST /api/admin/set-points') {
        // correction of a mistake: the total of a player is set to a value (never below what they already invested)
        const p = S.players[b.playerId];
        if (!p) throw new Error('Joueur inconnu');
        const n = int(b.points);
        if (n < 0) throw new Error('Valeur négative impossible');
        if (n < spent(p)) throw new Error(`Impossible : ${p.name} a déjà investi ${spent(p)} points`);
        logEvt(`Correction : points de ${p.name} fixés à ${n} (avant : ${p.points})`, undefined, atOf(b));
        p.points = n;
      } else if (route === 'POST /api/admin/set-gauge') {
        // correction of a camp's score on a planet: the gap to the points really invested is kept as an adjustment
        const g = S.targets.find((x) => x.id === b.targetId && x.kind === 'gauge');
        if (!g) throw new Error('Jauge inconnue');
        const value = Number(b.value);
        if (!Number.isFinite(value) || value < 0) throw new Error('Valeur invalide');
        const planet = planetOfGauge(g);
        g.adjust = Math.round((value - rawSide(planet, g.side)) * 1e4) / 1e4;
        logEvt(`Correction : score ${SIDE_NAME[g.side]} sur ${planet.name} fixé à ${value}`, undefined, atOf(b));
        settle(planet); // a higher score can win tiers; a lower one never takes a won tier back
      } else if (route === 'POST /api/admin/faction') {
        const p = S.players[b.playerId];
        if (!p || !S.factions.some((f) => f.id === b.factionId)) throw new Error('Joueur ou faction inconnu');
        p.factionId = b.factionId;
      } else if (route === 'POST /api/admin/mail') {
        // the recipient is always the address saved for the player, never one taken from the request
        const p = S.players[b.playerId];
        if (!p) throw new Error('Joueur inconnu');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email || '')) throw new Error(`Pas d'adresse mail valide pour ${p.name}`);
        const subject = String(b.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200), text = String(b.body || '').slice(0, 20000);
        if (!subject || !text.trim()) throw new Error('Objet et texte requis');
        try { await sendMail(p.email, subject, text, renderMail({ title: subject, text, siteUrl: SITE_URL, camp: fixedSide(p) })); } catch (e) { console.error(`Mail to ${p.email}:`, e.message); throw new Error(`Échec de l’envoi du mail : ${e.message}`); }
        p.mailedAt = Date.now();
        logEvt(`Mail envoyé à ${p.name} (${p.email})`);
      } else if (route === 'POST /api/admin/mail-preview') {
        const p = S.players[b.playerId];
        reply.html = renderMail({ title: String(b.subject || ''), text: String(b.body || '').slice(0, 20000), siteUrl: SITE_URL, camp: p ? fixedSide(p) : null });
      } else if (route === 'POST /api/admin/note') {
        const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
        if (!text) throw new Error('Texte requis');
        const planet = b.planetId ? S.targets.find((t) => t.id === b.planetId && t.kind === 'planet') : null;
        if (b.planetId && !planet) throw new Error('Planète inconnue');
        (S.notes ??= []).push({ id: crypto.randomUUID(), t: Date.now(), text, planetId: planet?.id || null });
        S.notes.splice(0, Math.max(0, S.notes.length - 30));
        logEvt(`Note aux chroniqueurs${planet ? ` (${planet.name})` : ''} : ${text}`);
        if (b.speak) stimulate('note', { planet, force: true });
      } else if (route === 'POST /api/admin/scribe-focus') {
        // asks one scribe or both to give an opinion on a player, a legion, a faction or a camp, right now
        const focus = String(b.focus || '').replace(/^@/, '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!focus) throw new Error('Sujet requis');
        const planet = b.planetId ? S.targets.find((t) => t.id === b.planetId && t.kind === 'planet') : null;
        if (b.planetId && !planet) throw new Error('Planète inconnue');
        const camps = b.camp === 'loyalist' || b.camp === 'renegade' ? [b.camp] : ['loyalist', 'renegade'];
        logEvt(`Focus des chroniqueurs : ${focus}${planet ? ` (${planet.name})` : ''}`);
        const sub = subjectFor(focus);
        for (const camp of camps) stimulate('focus', { planet: planet || sub?.planet || null, side: camp, force: true, focus, subject: sub?.key || '' });
      } else if (route === 'POST /api/admin/note-edit') {
        const n = (S.notes || []).find((x) => x.id === b.id);
        if (!n) throw new Error('Note inconnue');
        const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
        if (!text) throw new Error('Texte requis');
        const planet = b.planetId ? S.targets.find((t) => t.id === b.planetId && t.kind === 'planet') : null;
        if (b.planetId && !planet) throw new Error('Planète inconnue');
        n.text = text; n.planetId = planet?.id || null;
        stimulateNote(planet); // an edited note makes the scribes speak again (grouped)
      } else if (route === 'POST /api/admin/comment-delete') {
        S.comments = (S.comments || []).filter((c) => c.t !== Number(b.t));
      } else if (route === 'POST /api/admin/note-delete') {
        const gone = (S.notes || []).find((n) => n.id === b.id);
        S.notes = (S.notes || []).filter((n) => n.id !== b.id);
        if (gone) stimulateNote(S.targets.find((t) => t.id === gone.planetId) || null); // so does a removed one (grouped)
      } else if (route === 'POST /api/admin/mail-test') {
        const to = String(b.to || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('Adresse invalide');
        try { await sendMail(to, 'Système Smaragdus : test d\'envoi', 'Si vous lisez ce message, l\'envoi de mail du Système Smaragdus fonctionne.', renderMail({ title: 'Test d\'envoi', siteUrl: SITE_URL, text: 'Salutations,\n\nSi vous lisez ce message, l\'envoi de mail du Système Smaragdus fonctionne.\n\n' + SITE_URL + '\n\nGloire à l\'Empereur... ou à qui vous savez.' })); } catch (e) { console.error('Mail test:', e.message); throw new Error(`Échec de l’envoi du mail : ${e.message}`); }
        reply.sent = true;
      } else if (route === 'POST /api/admin/commentary-test') {
        // one comment on demand, not shown on the map: tells whether the API answers or the phrase banks are used
        const f = frontOf();
        const c = await comment({ prompts: S.scribePrompts || null, kind: 'idle', camp: Math.random() < 0.5 ? 'loyalist' : 'renegade', planet: null, situation: f.planets.every((p) => p.lead === 'none') ? 'aucun camp ne tient encore de monde' : 'la bataille fait rage', events: recentEvents(), notes: recentNotes() });
        lastStatus = { at: Date.now(), source: c.source, error: c.error };
        Object.assign(reply, { text: c.text, author: c.author, source: c.source, error: c.error });
      } else if (route === 'POST /api/admin/reset') {
        // Reset game: investments, winners, log. Config is kept.
        for (const t of S.targets) for (const pa of t.tiers) { pa.winnerId = pa.winnerName = pa.winnerSide = null; pa.unlocked = false; pa.camps = []; }
        if (b.deletePlayers) S.players = {};
        else for (const p of Object.values(S.players)) { p.alloc = {}; p.against = {}; p.abilityUsed = false; p.inbox = []; }
        if (b.points && !b.deletePlayers) for (const p of Object.values(S.players)) p.points = 0; // full reset: the scores of the players too (the next import gives them back)
        S.log = []; S.logSeq = 0; S.wheel = null; S.ended = null; S.fx = []; S.comments = []; S.notes = [];
        for (const t of S.targets) if (t.kind === 'gauge') t.adjust = 0; // score corrections of the admin go too
        logEvt(b.deletePlayers ? 'RESET complet (joueurs supprimés)' : 'RESET : investissements et gagnants effacés');
      } else if (route === 'POST /api/admin/delete-player') {
        delete S.players[b.playerId];
      } else if (route === 'POST /api/admin/import-planets') {
        Object.assign(reply, importPlanets(b.planets));
      } else if (route === 'POST /api/admin/import-players') {
        Object.assign(reply, importPlayers(b.players));
      } else if (route === 'PUT /api/admin/config') {
        // the raw JSON may also carry the players (as in seed-players.json): they are imported after the configuration, all or nothing
        const snap = structuredClone(S);
        try { applyConfig(b); if (Array.isArray(b.players) && b.players.length) importPlayers(b.players); if (b.game) importGame(b.game); } catch (e) { S = snap; throw e; }
      } else if (route === 'POST /api/admin/import-game') {
        const snap = structuredClone(S);
        try { importGame(b.game); } catch (e) { S = snap; throw e; }
      } else if (route === 'GET /api/admin/log') { // the whole register, filtered on the server (the page only carries the newest lines)
        const q = String(url.searchParams.get('q') || '').trim().toLowerCase(), sc = String(url.searchParams.get('scope') || '');
        const names = Object.fromEntries(Object.values(S.players).map((p) => [p.id, p.name]));
        const kind = (l) => (l.scope === undefined || l.scope === null ? 'admin' : l.scope === 'public' ? 'public' : String(l.scope).startsWith('camp:') ? 'camp' : 'player');
        const all = S.log.filter((l) => (!sc || kind(l) === sc) && (!q || (l.text + ' ' + (names[l.scope] || '')).toLowerCase().includes(q)));
        return send(res, 200, { total: all.length, lines: all.slice(0, 500).map(({ n, t, text, scope }) => ({ n, t, text, scope })) });
      } else if (route === 'GET /api/admin/help') { // the help of the Maître de Campagne: never part of the public page
        return send(res, 200, { html: fs.readFileSync(path.join(DIR, 'help-admin', 'maitre.html'), 'utf8') });
      } else if (req.method === 'GET' && /^\/api\/admin\/help-img\/[a-z0-9-]+\.jpg$/.test(url.pathname)) {
        const f = path.join(DIR, 'help-admin', path.basename(url.pathname));
        if (!fs.existsSync(f)) return send(res, 404, { error: 'Introuvable' });
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }); return res.end(fs.readFileSync(f));
      } else if (route === 'GET /api/admin/export') {
        return send(res, 200, exportGame());
      } else return send(res, 404, { error: 'Route inconnue' });
      save(); broadcast();
      return send(res, 200, reply);
    }
    // static files
    const file = url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^([/\\])+/, '');
    const full = path.join(DIR, 'public', file);
    const isFile = full.startsWith(path.join(DIR, 'public') + path.sep) && fs.statSync(full, { throwIfNoEntry: false })?.isFile(); // a directory would crash the stream
    if (!isFile) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(full).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    if (e instanceof SyntaxError) return send(res, 400, { error: 'Requête mal formée' }); // JSON that does not parse
    if (e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError) { // a bug, not a mistake of the player: log it, do not show internals
      console.error(`${req.method} ${req.url}:`, e.stack);
      return send(res, 500, { error: 'Anomalie interne du serveur : l’incident a été consigné.' });
    }
    send(res, 400, { error: e.message });
  }
}).listen(PORT, () => console.log(`Smaragdus listening on http://localhost:${PORT}`));
