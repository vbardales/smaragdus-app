// Shared, deterministic map-orbit geometry. Keeping this pure makes the
// slow-moving presentation easy to check without a browser.
(() => {
  const SUN_X = 38.4;
  const SUN_Y = 48.5;
  const FLATTENING = 0.68;
  const SUN_CLEARANCE = 0.067;
  const ORBIT_RADIUS_PERCENT = Object.freeze({
    leo: 8.5,
    grus: 12.5,
    phoenix: 17,
    scorpius: 22,
    unicornis: 26.5,
    cancer: 30.5,
    draco: 34.5,
  });
  const PERIOD_HOURS = Object.freeze({
    leo: 2,
    grus: 2,
    phoenix: 1.5,
    scorpius: 2.5,
    unicornis: 2.75,
    cancer: 2.5,
    draco: 3,
  });

  function positionAt(planet, timestampMs, width, height, margin = 0) {
    const cx = width * SUN_X / 100;
    const cy = height * SUN_Y / 100;
    const dx = (Number(planet.x) - SUN_X) * width / 100;
    const dy = (Number(planet.y) - SUN_Y) * height / 100;
    const requestedRx = Math.max(Math.hypot(dx, dy / FLATTENING), width * SUN_CLEARANCE / FLATTENING);
    const requestedRy = requestedRx * FLATTENING;
    const initial = Math.atan2(dy / requestedRy, dx / requestedRx);
    const maxRx = Math.max(0, Math.min(cx - margin, width - cx - margin));
    const maxRy = Math.max(0, Math.min(cy - margin, height - cy - margin));
    const laneRadius = width * (ORBIT_RADIUS_PERCENT[planet.id] || requestedRx / width * 100) / 100;
    const rx = Math.min(laneRadius, maxRx);
    const ry = Math.min(rx * FLATTENING, maxRy);
    const period = (PERIOD_HOURS[planet.id] || 2) * 60 * 60 * 1000;
    const angle = initial + ((Number(timestampMs) % period) / period) * Math.PI * 2;
    return {
      x: Math.max(margin, Math.min(width - margin, cx + rx * Math.cos(angle))),
      y: Math.max(margin, Math.min(height - margin, cy + ry * Math.sin(angle))),
      angle,
      front: Math.sin(angle) >= 0,
      rx,
      ry,
    };
  }

  function homePosition(planet, width, height, margin = 0) {
    return {
      x: Math.max(margin, Math.min(width - margin, Number(planet.x) * width / 100)),
      y: Math.max(margin, Math.min(height - margin, Number(planet.y) * height / 100)),
    };
  }

  const ANCHORS = [
    ['top', 0, -1], ['bottom', 0, 1], ['left', -1, 0], ['right', 1, 0],
    ['top-left', -1, -1], ['top-right', 1, -1], ['bottom-left', -1, 1], ['bottom-right', 1, 1],
  ];
  const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  function intersectionArea(a, b) {
    return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  }
  function outsideArea(r, width, height) {
    const inside = intersectionArea(r, { left: 0, top: 0, right: width, bottom: height });
    return area(r) - inside;
  }
  function clampRect(r, width, height) {
    const w = Math.min(width, r.right - r.left);
    const h = Math.min(height, r.bottom - r.top);
    const left = Math.max(0, Math.min(width - w, r.left));
    const top = Math.max(0, Math.min(height - h, r.top));
    return { left, top, right: left + w, bottom: top + h };
  }

  // Place each combined name/nature/gauge block around its globe. A small
  // preference for the previous anchor prevents labels flickering at ties.
  function placeLabels(items, width, height, previous = {}, obstacles = []) {
    const placed = [];
    const result = {};
    const ordered = [...items].sort((a, b) => (b.priority || 0) - (a.priority || 0) || String(a.id).localeCompare(String(b.id)));
    for (const item of ordered) {
      const w = Math.max(1, Number(item.width) || 1);
      const h = Math.max(1, Number(item.height) || 1);
      const d = Math.max(1, Number(item.diameter) || 1);
      const gap = 7;
      let best = null;
      for (const [anchor, sx, sy] of ANCHORS) {
        const offsetX = sx * (d / 2 + gap + w / 2);
        const offsetY = sy * (d / 2 + gap + h / 2);
        const rawRect = {
          left: item.x + offsetX - w / 2,
          top: item.y + offsetY - h / 2,
          right: item.x + offsetX + w / 2,
          bottom: item.y + offsetY + h / 2,
        };
        const rect = clampRect(rawRect, width, height);
        const clampedOffsetX = (rect.left + rect.right) / 2 - item.x;
        const clampedOffsetY = (rect.top + rect.bottom) / 2 - item.y;
        let score = outsideArea(rect, width, height) * 12;
        for (const other of placed) score += intersectionArea(rect, other.rect) * 30;
        for (const obstacle of obstacles) score += intersectionArea(rect, obstacle) * 30;
        for (const other of items) {
          if (other.id === item.id) continue;
          const radius = (Number(other.diameter) || 1) / 2;
          score += intersectionArea(rect, { left: other.x - radius, top: other.y - radius, right: other.x + radius, bottom: other.y + radius }) * 0.3;
        }
        if (anchor === item.preferred) score -= 2;
        if (anchor === previous[item.id]) score -= Math.max(8, w * h * 0.08);
        if (!best || score < best.score) best = { anchor, offsetX: clampedOffsetX, offsetY: clampedOffsetY, rect, score };
      }
      result[item.id] = { anchor: best.anchor, x: best.offsetX, y: best.offsetY };
      placed.push({ id: item.id, rect: best.rect });
    }
    return result;
  }

  globalThis.MapOrbits = Object.freeze({ PERIOD_HOURS, ORBIT_RADIUS_PERCENT, positionAt, homePosition, placeLabels });
})();
