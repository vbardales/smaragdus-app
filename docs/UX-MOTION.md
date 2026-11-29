# Smaragdus UX and motion

## Intent

Make the campaign feel inhabited and rewarding. Motion should help explain state changes, give important events a little ceremony, and add quiet atmosphere to the map. It must not make scores, controls or reports harder to read.

## What is already in the interface

- Slow fleets tracing the planetary orbital lanes around Smaragdus, with occasional drop pods.
- Fleet orbit phases are deterministic and survive live-data redraws; orbit sprites move via compositor translations to avoid visible resets and reduce layout work.
- Ships follow their direction of travel; planets cover ships on the far side and let near-side ships pass in front. Planet names and interface labels stay above every ship.
- Smoke and impact effects, plus planet-specific animated textures.
- Small hover and press feedback on buttons, a busy state for the chroniclers, and a reveal effect for the lottery result.
- A map-effects toggle and a broad `prefers-reduced-motion` treatment.

## Motion principles

- **Ambient life:** slow, low-contrast loops (orbits, weather, distant signals). Keep them sparse and never place them over essential text.
- **Interaction feedback:** short transitions for hover, focus, selection, zoom and opening or closing a surface. Actions should feel immediate.
- **Campaign events:** reserve stronger animation for meaningful changes such as an investment, a newly reached tier, a message arrival or a lottery result.
- **Story surprises:** use rare, diegetic effects tied to a report or planet. Avoid random glitches and constant spectacle.
- **Accessibility:** every effect remains understandable with reduced motion enabled and with the map-effects toggle off. Motion never carries information by itself or delays an action.

## Starting timing scale

These are design starting points, not a mandate to animate every component:

- Micro feedback: 100–160 ms.
- UI transitions: 180–280 ms.
- Event/reveal beats: 350–700 ms.
- Ambient loops: tens of seconds or longer, with restrained distance and contrast.

Prefer opacity and transform for UI transitions. Use easing that settles rather than bounces by default; reserve a small, controlled overshoot for celebratory moments.

## Suggested implementation order

1. Give map zoom, planet surfaces and message/report dialogs a consistent enter/exit transition.
2. Make state changes legible: smooth the camp-share bar and briefly mark the affected planet after an investment or tier unlock.
3. Place the eight micro-map unit sprites sparsely and deterministically; vary their small idle motions without making the map busy.
4. Add a few campaign-specific narrative beats to reports and important milestones.
5. Review mobile, keyboard focus, performance, the existing effects toggle and reduced-motion behavior after each slice.

The orbital-lane and planet-occlusion behavior is implemented in `public/index.html`; its size and speed still need an in-browser visual review on the live map.
