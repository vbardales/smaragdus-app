import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/orbits.js';

const { PERIOD_HOURS, ORBIT_RADIUS_PERCENT, positionAt, homePosition, placeLabels } = globalThis.MapOrbits;

test('planet orbital periods follow the requested one-to-three-hour range', () => {
  assert.deepEqual(Object.keys(PERIOD_HOURS).sort(), ['cancer', 'draco', 'grus', 'leo', 'phoenix', 'scorpius', 'unicornis']);
  assert.ok(Object.values(PERIOD_HOURS).every((hours) => hours >= 1 && hours <= 3));
  const lanes = ['leo', 'grus', 'phoenix', 'scorpius', 'unicornis', 'cancer', 'draco'].map((id) => ORBIT_RADIUS_PERCENT[id]);
  assert.ok(lanes.every((radius, i) => i === 0 || radius > lanes[i - 1]), 'orbit lanes are distinct and ordered');
});

test('each orbit repeats after one period and keeps the globe inside the map', () => {
  const size = { width: 1448, height: 1086 };
  const planets = [
    { id: 'leo', x: 30, y: 52.6, d: 32 }, { id: 'grus', x: 39, y: 57.6, d: 34 },
    { id: 'phoenix', x: 51.7, y: 56, d: 43 }, { id: 'scorpius', x: 66.6, y: 47.1, d: 58 },
    { id: 'unicornis', x: 74, y: 42.5, d: 52 }, { id: 'cancer', x: 80.8, y: 31.3, d: 54 },
    { id: 'draco', x: 70, y: 74.7, d: 72 },
  ];
  for (const planet of planets) {
    const margin = planet.d / 2 + 4;
    const periodMs = PERIOD_HOURS[planet.id] * 60 * 60 * 1000;
    const start = positionAt(planet, 0, size.width, size.height, margin);
    const fullTurn = positionAt(planet, periodMs, size.width, size.height, margin);
    assert.ok(Math.abs(fullTurn.x - start.x) < 1e-8, `${planet.id} repeats its x coordinate`);
    assert.ok(Math.abs(fullTurn.y - start.y) < 1e-8, `${planet.id} repeats its y coordinate`);
    for (let elapsed = 0; elapsed <= periodMs; elapsed += 60_000) {
      const point = positionAt(planet, elapsed, size.width, size.height, margin);
      assert.ok(point.x >= margin && point.x <= size.width - margin, `${planet.id} globe stays within map width`);
      assert.ok(point.y >= margin && point.y <= size.height - margin, `${planet.id} globe stays within map height`);
    }
  }
});

test('disabling motion restores each planet to its configured home coordinate', () => {
  const planet = { id: 'draco', x: 70, y: 74.7 };
  const home = homePosition(planet, 1448, 1086, 40);
  assert.ok(Math.abs(home.x - 1448 * 0.7) < 1e-9);
  assert.ok(Math.abs(home.y - 1086 * 0.747) < 1e-9);
});

test('labels around nearby planets are assigned distinct non-overlapping anchors', () => {
  const items = [
    { id: 'leo', x: 180, y: 180, diameter: 32, width: 72, height: 26, preferred: 'top' },
    { id: 'grus', x: 200, y: 180, diameter: 34, width: 72, height: 26, preferred: 'top' },
  ];
  const anchors = placeLabels(items, 400, 300);
  assert.notEqual(anchors.leo.anchor, anchors.grus.anchor);
  assert.ok(['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(anchors.leo.anchor));
  const boxes = items.map((item) => {
    const place = anchors[item.id];
    const left = item.x + place.x - item.width / 2, top = item.y + place.y - item.height / 2;
    return { left, top, right: left + item.width, bottom: top + item.height };
  });
  assert.ok(boxes[0].right <= boxes[1].left || boxes[1].right <= boxes[0].left || boxes[0].bottom <= boxes[1].top || boxes[1].bottom <= boxes[0].top,
    'the label blocks do not overlap');
});

test('label placement keeps its previous anchor when it remains a good fit', () => {
  const item = { id: 'leo', x: 180, y: 180, diameter: 32, width: 72, height: 26, preferred: 'top' };
  const first = placeLabels([item], 400, 300);
  const next = placeLabels([item], 400, 300, { leo: first.leo.anchor });
  assert.equal(next.leo.anchor, first.leo.anchor);
});

test('label placement clamps the full label block inside the map', () => {
  const item = { id: 'cancer', x: 395, y: 12, diameter: 54, width: 120, height: 48, preferred: 'top' };
  const place = placeLabels([item], 400, 300).cancer;
  const left = item.x + place.x - item.width / 2;
  const top = item.y + place.y - item.height / 2;
  assert.ok(left >= 0 && left + item.width <= 400);
  assert.ok(top >= 0 && top + item.height <= 300);
});
