# Ambient effects for special map zones

Seven restrained overlays make the chart feel active without adding new game rules:

- **Smaragdus:** a soft green breathing halo and a slow corona around the star.
- **Solar interception:** a straight-line drop-pod route that intersects the star ends in a local burn-up flash; established ship orbits curve around the star and keep their clearance.
- **Asteroid/debris ring:** several dim dust glints travel slowly around the ring, like scattered debris catching the light. Passing ships can trigger a rare local burst, as in the minefield.
- **Gravitational anomaly:** faint elliptical waves breathe around the warning marker.
- **Minefield:** a subdued beacon blinks within the marked danger ellipse; a ship crossing it can trigger a rare local burst.
- **Warp anomaly and orbital stations:** a soft violet halo and two slow counter-rotating arcs sit over the rift; station markers around the entry keep a visible silhouette, rotating antenna arms and quiet beacon pulses.
- **Passing enemy forces:** opposing orbiters can exchange a brief, rare crossfire flash when they pass close. Ground squads make small local patrols and can trigger a tiny encounter flash when they meet on the same world. These are visual cues only; they do not remove units or affect campaign state.
- **Augur panel:** the moving waveform stays in the chart strip below the printed Adeptus Astra Telepathica headings.
- **Scale chart:** a quiet sweep crosses the lower-left signal graph and ruler to animate the referenced area without changing its labels or values.

The overlays are children of the map's fleet layer, so they stay aligned at every map size and zoom. They do not intercept clicks or change scores, unit counts or campaign outcomes. The existing map-effects toggle hides them; `prefers-reduced-motion` suppresses motion effects.
