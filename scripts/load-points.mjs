// Loads the players' current points (docs/points-actuels.csv) into a running game with the admin route set-points.
// Dry run by default. Usage:
//   ADMIN_PASSWORD=... node scripts/load-points.mjs https://smaragdus.antredudragon.fr          (shows what would change)
//   ADMIN_PASSWORD=... node scripts/load-points.mjs https://smaragdus.antredudragon.fr --apply  (does it)
//   add --zero-others to put at 0 the players that are not in the file
import fs from 'node:fs';
const base = process.argv[2], flags = process.argv.slice(3), apply = flags.includes('--apply'), zeroOthers = flags.includes('--zero-others'); // --zero-others: the players of the file's absentees start at 0
const pw = process.env.ADMIN_PASSWORD;
if (!base || !pw) { console.error('Usage: ADMIN_PASSWORD=... node scripts/load-points.mjs <site url> [--apply]'); process.exit(1); }
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const call = async (method, url, body) => {
  const r = await fetch(base.replace(/\/$/, '') + url, { method, headers: { 'x-token': pw, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${j.error || r.status}`);
  return j;
};
const rows = fs.readFileSync(new URL('../docs/points-actuels.csv', import.meta.url), 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(';'));
const players = (await call('GET', '/api/state')).players;
let todo = 0;
for (const [pasted, name, pts] of rows) {
  const p = players.find((q) => norm(q.name) === norm(name.replace(/ \(new\)$/, '')));
  if (!p) { console.log(`MISSING  ${pasted} (${name}): create the player first`); continue; }
  const n = Number(pts);
  if (p.points === n) { console.log(`same     ${p.name}: ${n}`); continue; }
  todo++;
  if (!apply) { console.log(`would set ${p.name}: ${p.points} -> ${n}`); continue; }
  try { await call('POST', '/api/admin/set-points', { playerId: p.id, points: n }); console.log(`set      ${p.name}: ${p.points} -> ${n}`); } catch (e) { console.log(`REFUSED  ${p.name}: ${e.message}`); }
}
if (zeroOthers) {
  const listed = new Set(rows.map(([, name]) => norm(name.replace(/ (new)$/, ''))));
  for (const p of players.filter((q) => !listed.has(norm(q.name)) && q.points !== 0)) {
    todo++;
    if (!apply) { console.log(`would set ${p.name}: ${p.points} -> 0`); continue; }
    try { await call('POST', '/api/admin/set-points', { playerId: p.id, points: 0 }); console.log(`set      ${p.name}: ${p.points} -> 0`); } catch (e) { console.log(`REFUSED  ${p.name}: ${e.message}`); }
  }
}
console.log(apply ? 'Done.' : `Dry run: ${todo} change(s). Add --apply to do it.`);
