# Planetary motion on the Smaragdus map

The map uses two independent motions:

- **Orbit around Smaragdus:** globe positions travel on flattened, nested lanes around the sun. Every planet advances in the same direction in the top-down map. This is the default shared-prograde model; Draco's Warp proximity does not by itself imply a retrograde orbit.
- **Axial spin on a planet card:** separate presentation motion, targeted at about 10 minutes per turn with a ±20% variation. It does not affect the map orbit.

## Orbital periods

The periods stay within the requested 1–3 hour range. The longer period on the outer lane keeps Draco slowest without reversing its direction.

| Planet | Orbit period |
| --- | ---: |
| Leo | 2 h |
| Grus | 2 h |
| Phoenix | 1 h 30 |
| Scorpius | 2 h 30 |
| Unicornis | 2 h 45 |
| Cancer | 2 h 30 |
| Draco | 3 h |

The orbital geometry is deterministic and bounded by the map frame. The clean map image removes the baked-in planet discs; globe layers move independently, with ships able to pass behind or in front of them. Planet names, nature, mine status and score gauges remain above the globes. Their combined blocks are repositioned among eight anchors to avoid each other, the planet discs and known map annotations, and are clamped inside the map.

When map animations are disabled, or reduced motion is requested, planets return to their configured map coordinates. When the campaign is ended, the last animated positions are held.

The period table and pure placement/orbit helpers live in `public/orbits.js`; the map integration lives in `public/index.html`. `test/orbits.test.js` covers period limits, bounded motion, home positions and label placement.
