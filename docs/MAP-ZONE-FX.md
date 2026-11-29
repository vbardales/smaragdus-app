# Ambient effects for special map zones

Four restrained overlays make the special regions feel active without adding new game rules:

- **Asteroid belt:** a very slow glint travels around the outer ring.
- **Gravitational anomaly:** faint elliptical waves breathe around the warning marker.
- **Minefield:** a subdued beacon blinks within the marked danger ellipse.
- **Warp anomaly:** a soft violet halo and two slow counter-rotating arcs sit over the rift.

The overlays are children of the map's fleet layer, so they stay aligned at every map size and zoom. They sit beneath ships, globes and planet labels, do not intercept clicks, and do not change scores or collision chances. The existing map-effects toggle hides them; `prefers-reduced-motion` freezes them in place.
