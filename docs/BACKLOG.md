# Smaragdus backlog

Tick each line once checked on the live site. `[x]` done and pushed, `[ ]` to do, `[?]` waiting for a decision.
Last update: 2026-11-29.

## Decisions waiting

- [x] Admin planet card: the camp follows the chosen player and is locked, free for neutrals and the Alpha Legion.
- [?] End of campaign: button to close it, final lottery (at the end, or at each tier unlock), narrative epilogue per planet. Rules to check by the owner.
- [x] Fluff names of the 5 new files given by the owner (Numa) and set in the seed.
- [x] 4 players added to the seed with provisional codes: Thibault Bardales (furiusdodo), Noé Peri (corbeauninja, no e-mail yet), Nicolas Strek, two separate files with the same e-mail: "(samedi)" renegade 65 pts (sangtrahi) and "(dimanche)" loyalist 0 pt (sangfidele), Frédéric Brisson (vardekgoth). Codes can be changed in the admin.
- [x] Noé Peri has no e-mail: no mail button for him until he gives it (button hidden, bulk mail skips him, server refuses; tested). Remember to give him his code another way.
- [?] Still to add (no e-mail yet or unclear): Mickaël Hamelet (Death Guard renegade, Sunday), Julien Marchina / Julien Plat (Collegia Titanica loyalist, same person?). Forfeits: Guillaume Le Flahec (not added), Jean-Sébastien Caillet (kept at 0). Trillet: army by day (Taghmata sat / Chevaliers Questoris sun), kept Chevaliers Questoris. Ceccacci: 0 points (played Saturday, none in the paste).
- [x] Current points (22 players, `docs/points-actuels.csv`) set in `seed-players.json`; players who did not play Saturday start at 0, Saturday-only players still get the mail and invest online (owner's rule).
- [ ] Load the points on the live site: `ADMIN_PASSWORD=... node scripts/load-points.mjs https://smaragdus.antredudragon.fr` (dry run), then add `--apply`. Create the 4 new players on the live site first (Import of `seed-players.json`).

## Observer page (UX/UI pass)

- [x] Planet / camp / legion cards with scribes' opinion, throbber, sanitized campaign register.
- [x] Throbber on the "Demander l'avis des chroniqueurs" button (two emblems pulsing, sheen, disabled while the scribes write).
- [ ] Legions list: 18 buttons wrap on several lines; group by camp (Loyalistes / Renégats / Non alignés) or make a scrollable row.
- [ ] Card `#pzoom` on a small screen: check height and scroll with the opinion, button and register.
- [ ] Empty states: no opinion yet, no register, campaign not started.
- [ ] Throbber ends by itself after 45 s (today it waits for the next refresh): re-render at the end of the delay.
- [ ] Check keyboard focus order and `aria-busy` on the ask button, contrast of the busy state.
- [x] Mobile pass of the observer page: no horizontal scroll; on small screens the world card goes under the map (readable) and the end banner shrinks. Admin and player mobile views not checked again.
- [x] Planet zones no longer jump on click (`button:active` transform overrode the centring translate).
- [x] Planet zones offset at rest: fixed (`scale` property shrank the centring translate; label scale was also measured while hidden). Zones now sit exactly on the seed coordinates.
- [x] Semi-opaque veil behind the texts over the planet portrait (card, dialog, reader).

## Admin journal and chroniclers

- [x] Register entries carry a number (#n, stable, newest first); old entries are numbered from the oldest at startup.
- [x] "Derniers commentaires des chroniqueurs": each comment shows its subject (planet, camp, legion or Général) and the register number it was generated after (#n).
- [x] Investments by the same player, same planet, same camp within a minute are grouped in one entry ("+6 (×3)"), number unchanged.

## Special powers (tests)

- [x] NEW RULE of the destroy power (owner): once per player, whatever the number of points, the player chooses an amount of points that become negative points on the enemy gauge of a planet; they remove as many invested points, taken at random (never more than the enemy invested there). Spent for good; victims keep their available points. Done: server `strike()`, prompt on the planet card, tests, `lore.txt`.

- [x] Wipe power refused to a legion without it; once per player; victims keep their available points; victim is told; public log line; bomb shown on the visitor map; visitor never learns who was hit (World Eaters).
- [x] Collegia Titanica hits the camp opposed to the player.
- [x] Unknown planet refused.
- [x] Legion bonus +25 % only on the legion's planet (Dark Angels on Leo).
- [x] Alpha Legion: nothing to code (owner): he invests on one camp or the other and benefits from the camp he chose for each tier; on the wheel his weight is 100 % / 80 %.
- [ ] Space Wolves wipe (Traîtres): no player in the roster, not tested end to end.
- [ ] Admin firing a power on behalf of a player, and the power button on the player page (UI): to test by hand on the live site.
- [ ] (power rule changed, see above) Collegia Titanica wording in the xlsx changed ("détruire des points" without "adverses/négatifs"): confirm the rule.

## Art and animations

- [x] Faction symbol slot: `public/img/armies/<slug>.webp` (legion buttons, legion card, player card). Prompts: `docs/PROMPTS-ASSETS.md` section 6.
- [ ] Generate and drop the 18 faction symbols. 2026-11-28: 21 transparent 256 px webp are in `public/img/armies/` (the 18, plus Emperor's Children, Space Wolves and Raven Guard, which are in `data.json`). Not committed. World Eaters is a fanged skull split by an axe, not a hound skull.
- [x] 30K unit sprites on the map (ships orbiting, drop pods falling, banner / tank / flyer / titan per tier won), old shapes kept until files exist. Prompts: section 7.
- [ ] Generate and drop `public/img/units/*.webp` (ship-ly/rn-1..3, pod, banner, tank, flyer, titan, both camps). 2026-11-28: the 16 files are in the folder, transparent, 256 px, nose right for the ships. Not committed.
- [ ] Check ship sizes and speeds with real sprites on a wide screen; tune `--u` scale and orbit durations.
- [ ] Smoke and bomb art (current ones are CSS only).
- [x] Ambiance sounds: dropped by the owner (not wired, the 7 `.wav` files stay untracked).
- [ ] 30K version of the footer seal (prompts already given).
- [ ] Which animations are still missing? (owner to list)

## UX / motion pass

- [ ] Establish shared motion tokens and guidelines; see `docs/UX-MOTION.md`.
- [ ] Add short, clear transitions to map zoom, planet cards, dialogs and message reader.
- [ ] Add satisfying action feedback: investment accepted, score changed, tier unlocked, message arrived.
- [ ] Add a few rare narrative surprises tied to the campaign, not random page-wide effects.
- [?] Easter egg proposal from Mousse: reveal a cryptic "Signal mystérieux" after 10 completed explorations (narrative only, no mechanical bonus). Prefer an in-world QG transmission over a hidden metadata code; decide whether the counter is global, per player or per camp before implementation.
- [ ] Give placed micro-map sprites a few restrained, low-amplitude idle motions.
- [ ] Check every new effect with reduced motion, the existing map-effects toggle, keyboard use and mobile layouts.

## Fleet on the map (owner feedback)

- [x] Ships use 15 px sprites; remove triangle-shaped ship markers and fallbacks. Idle ships use blue-tinted sprites; missing assets stay invisible until loaded. Implemented locally in `public/index.html`; verify on the live map.
- [x] Ships in the colours of the legions present on the planet (livery table in the page; the camp colour if no legion is known). Sprites, when supplied, keep the camp colours.
- [x] Ships follow the full elliptical orbital lane around Smaragdus for their planet; they stay outside the sun and orient to their actual direction of travel.
- [x] Planet discs occlude far-side ships and near-side ships pass in front; orbit tracks no longer use straight patrol routes that can cut across the sun.
- [x] Planet names and clickable labels are stacked above the fleet layer, including ships passing in front of a globe.
- [x] La rotation axiale des globes sur les fiches dure environ 10 min par tour, avec une variation de ±20 % selon le monde ; elle reste distincte de la révolution orbitale autour de Smaragdus.
- [x] Much slower: one orbit takes 50 to 140 s (was 5 to 10 s); idle ships take 70 s and more to cross the map.
- [x] The lonely oversized banner: flags are now planted on the planet (9 px, sprites 13 px) instead of floating 38 px above it.
- [x] Ambient orbital speed remains slow (210 to 510 s per turn); idle ships use the same safe orbital lanes. Pods fall in 9 to 14 s and leave every 7 to 16 s.
- [x] Keep ship orbit phase stable when live data redraws the fleet; move orbit sprites with compositor translations instead of resetting their CSS position each frame. Implemented locally; verify perceived smoothness on the live map.
- [ ] Check the speed and size by eye on the live site, tune `--t` and sizes if needed.
- [x] Drop pods much smaller (2.4 px plain shape, 5 px sprite, short fall, small flash) to match the ship scale.
- [x] Drop pods now leave an orbiting ship (script-driven, every 2.5-7 s, at most 4 at once) and fall on the planet with a flash; none under reduced motion or when animations are hidden.
- [x] Legion livery applied to every sprite (ships, pods, banners, tanks, flyers, titans): a colour veil blended with "color" inside the sprite outline, so the details stay.
- [x] Sprites of `public/img/units/` (10 files) and faction symbols of `public/img/armies/` (21 files) committed so they ship on deploy.
- [x] Tier markers (banner / tank / flyer / titan) shown on the planet portrait of the cards; the veil behind the texts now hugs the text (fit-content).
- [x] Eight micro-map unit sprites generated at `public/img/units/micro-map/` (squad, tank, gunship, artillery, bunker, drop pod, titan, relay).
- [ ] Printed chart telemetry: animated augur waveform now stays in the chart strip below the Adeptus Astra Telepathica headings; binary readouts, lower-right radar sweep and station beacons remain subtle overlays. Check alignment on live desktop/mobile.
- [ ] Zoomed planet view: show only the agreed large forms (buildings, tanks, Titans and large aircraft); the Titan silhouette cross-fades to its detailed sprite between zoom 3.5 and 4.5. Implemented locally in `public/index.html`; check scale, overlap and tint on the live map.
- [ ] Heraldic legion marks: existing symbols in `public/img/armies/` fade onto orbital ships and large ground sprites as the map zooms. Implemented locally in `public/index.html`; check insignia size and readability on the live map.
- [ ] Place micro-map sprites at 8–12 px in stable, sparse positions; review clutter and legibility on the live map.
- [ ] Calibrate miniature-derived unit sizing for each map zoom; start by checking an approximately 1/50 reduction from tabletop presentation, then tune for silhouette readability.
- [ ] Before adding terrain art to the system map, classify each feature as orbital-visible, planet-zoom-only or ground-scene-only, based on scale, world, atmosphere, lighting and view.
- [x] Planet bodies orbit around Smaragdus (orbital motion, not axial spin), with the agreed 1–3 h periods and one shared direction. Draco is outermost and slowest (3 h), not retrograde by default. A clean map background and separate globe layers keep the moving planets, hit targets, labels, gauges and ground markers aligned. Labels avoid collisions, stay over planet discs and inside the map; disabling motion restores configured home coordinates. See `docs/PLANET-ORBITS.md`.
- [x] Orbit reflow: resizing the observer map rescales globe layers in place instead of rebuilding them at their home coordinates; returning to a visible tab re-synchronizes positions.

## Special zones on the map

- [x] Asteroid belt and minefields: each ship has a 5% visual chance of exploding once per crossing; after an explosion, a new ship appears beside Cancer's Warp anomaly. Campaign scores are untouched.
- [x] The gravitational anomaly gently bends passing trajectories and adds a muted glow. The sun has an inner clearance, the Warp anomaly is the arrival point, and planet discs handle front/back occlusion.
- [x] Special-zone events follow the map-effects toggle and reduced-motion preference; planet labels remain above the fleet.
- [x] Ambient map effects for the special zones: slow dust glint around the asteroid belt, lensing waves at the gravity anomaly, a quiet beacon at the minefield, and a faint rotating pulse at the Warp rift. Decorative only; hidden by the map-effects toggle and frozen under reduced motion. Details in `docs/MAP-ZONE-FX.md`.
- [x] Observer stacking: isolate the map's animated layers so planets and zone effects cannot paint over the chronicle messages.

## Mini-jeu arcade de pilotage (proposition)

- [?] Depuis la carte zoomée, cliquer un vaisseau ou une installation de son camp ouvre un mini-jeu temps réel : pilotage au clavier (flèches + Espace) ou, sur mobile, joystick semi-transparent et bouton de tir. Un appareil en vol combat les cibles aériennes ; une unité au sol défend la planète contre vaisseaux, capsules et unités de surface. Les ennemis détruits rapportent des points de mini-jeu, les alliés détruits en retirent ; la partie s'arrête à zéro vie. Joueur identifié : utiliser son nom existant ; visiteur : demander un nom et le classer « Piétaille », sans grade. Hall of Fame limité aux X meilleurs scores. Par défaut, score arcade séparé des points de campagne. Taille du Hall of Fame, barème, vies et visibilité des noms restent à décider. Détail : `docs/MINI-JEU-ARCADE.md`.

## Lots (prize draws, one winner each; a wheel page is planned)

- [x] Known lots: Leo 45 = Blueprint armure Mk VI, Leo 105 = Blueprint armure Mk VII, Unicornis 80 = Razorback, Unicornis 330 = Land Raider Redeemer. In `seed-planets.json` (`prize`).
- [x] Vocabulary (owner): every cell of the rewards table is a "dotation" (what the camp gains at the tier); a "lot" is a physical item for one player of the winning camp, drawn on the wheel.
- [x] Lots (owner): Mk VI and Mk VII blueprints, Repulsor, Razorback, Redeemer, Tempest, Stormraven, Vortex grenades. A lot is for ONE player: he may play these models in the rest of the campaign. In `seed-planets.json`.
- [x] Wheel of lots built: participants = everyone who invested on the planet (either camp), weight = points invested, half weight for the camp that did not win the tier (constant `LOSER_WEIGHT`); admin button "🎡 Lots" lists the lots, launches the wheel (server draws once, same result every time), shows it again, unlocks a lot to redraw; every signed-in screen sees the spin live; result = fluff name in big, real name in small, never what the lot is; the draw is no longer automatic. Tested.
- [x] Wheel discount for the players of the camp that did not win the tier: 0.8 (owner). Alpha Legion: same formula, 100 % on the winning camp points and 80 % on the other camp.
- [x] Destroy power is now PASSIVE and permanent (owner): for every 2 points invested on a planet, 1 enemy point is destroyed at random on that planet (odd point carried over). No button, no once-only. Server `passiveStrike()`, tests, UI texts, `lore.txt`.

## Tier content update (owner's new table and research texts)

- [x] Tiers of Scorpius IV, Cancer, Unicornis and Draco rebuilt in `seed-planets.json` to the new table (ids and thresholds unchanged). Leo, Grus, Phoenix already matched. Legion bonus table checked: identical to the code.
- [x] Scorpius 40 = cache of prohibited weapons (Grenade Vortex), the "polygon" reveal kept in its report. Scorpius 50 (Bunker de Télémétrie) kept as a story tier (table cell empty): confirm, it may be the naval beam weapon (`Arme à Rayon Navale.pdf`).
- [x] Cancer 20 Bonus Legions Imperialis, 30 Tempest blueprint (hangar), 40 warp explosion (nature Faille Warp moved to 40), 50 Stormraven. The old "Cimetière des Cales Sèches" report was dropped.
- [x] Unicornis 30 Razorback (nature "Monde féodal" now revealed at 30), 40 Anachronisme (Kane, Vethorel), 50 Land Raider Redeemer.
- [x] Draco 30 Chœur Astropathique (set in the Illumination chambers, the old chamber report is folded into it), 40 Archives stay as a story tier.
- [x] Tier reports replaced by the texts proposed by Numa (35 reports, each with a "PIÈCE JOINTE" header line), incorporating the owner's corrections (full poem, feudal clans at Unicornis 30, Bunker at Scorpius 50, Cancer 40 title kept). Titles, rules, natures, images, thresholds and prizes unchanged.
- [x] The 34 non-empty tier teasers rewritten in Numa's field-report voice; Leo's second first-contact teaser remains intentionally empty. The existing first-line title/body format is preserved, and the copy stays short of the full report.
- [x] Unicornis 30 Razorback: the reward is the right to field a Razorback in Heresy games from now on. The spec sheets (Razorback, Redeemer) are NOT published: they are handed over in person to the winner of each lot (owner's rule).
- [x] Prize draws on Unicornis Razorback (30) and Redeemer (50): the lot is the model itself, for one player of the winning camp (weighted draw by points invested). Confirmed by the owner for both.
- [x] Redeemer (Unicornis 50): same as the Razorback, playable in later games (rules text updated).
- [?] Same wording ("jouable dans l'Hérésie lors des parties suivantes") for the other unit rewards (Repulsor, Tempest, Stormraven, Redeemer) and their spec sheets?
- [?] Research texts of the owner not mapped one by one (Scorpius text 2, Cancer notes, Draco none): keep the current reports or replace them with the owner's wording?
- [ ] Apply on the live site: admin Import of `seed-planets.json` (no tier won yet, so safe before the game starts).

## Players data (second export: e-mails and Discord pseudos)

- [x] Discord pseudos of 23 players added to `seed-players.json`; the player import now keeps the `discord` field (admin only, tested). Existing e-mails all match.
- [x] Sylvain Ceccacci is a forfeit: removed from the seed. Players without an e-mail get no mail.
- [?] New in this export: Frédéric Brisson (Death Guard loyalist, fbrisson92@gmail.com, Vardek), Nicolas Strek (nicstrek@gmail.com, Valladar), Thibault Bardales (thibault_bardales@yahoo.fr, Sgt Furius), Julien Plat (julien.plat170@gmail.com; same person as Julien Marchina of the Collegia Titanica line?). Not in this export: Noé Peri, Mickaël Hamelet, Guillaume Le Flahec, Julien Marchina (no e-mail yet).
- [ ] Apply the discord pseudos on the live site (admin Import of `seed-players.json`).

## Rules and editor

- [x] "Finalisation du calcul des points": the owner does not know what it was: dropped.

- [ ] Per-tier points interval in the planet editor.
- [x] New thresholds validated by the owner and applied in `seed-planets.json` (target total about 2800 effective points, 5 worlds out of 7 reach tier 5): Leo 45/105/235/430, Phoenix 40/95/210/380, Grus and Unicornis 35/80/180/330, Scorpius 70/155/280, Cancer 30/70/155/280, Draco 25/60/135/250. To recalibrate after tomorrow (titans, real total): scale all thresholds with one factor.
- [ ] Load the new thresholds on the live site (admin Import of `seed-planets.json`).
- [ ] Apply the `Répartition CdH21` xlsx changes (tiers, legion bonuses, Collegia Titanica power) if they are newer than `seed-planets.json`.
- [ ] Hide legion presence for legions with fewer than 2 players (privacy).

## Scribes (LLM)

- [x] Scribe prompt: sentences of 18 words at most, no chained subordinate clauses.
- [x] Rapid note edits and deletions are grouped: the scribes speak once, 25 seconds after the last one.

## Deploy and ops (Azure)

- [x] No KEEP_STATE (owner): updates only by JSON import.
- [ ] Admin Import of `seed-planets.json` to apply Phoenix `lbl: up` on the live site.
- [ ] (last, owner) Cleanup: unused GitHub secrets `AZURE_CLIENT_ID`, `AZURE_SUBSCRIPTION_ID` and the Entra app `smaragdus-github`; nothing that risks stability.
- [ ] Check the themed mails in Gmail and Outlook.
- [ ] Check the admin Chroniques panel on mobile.
- [x] BUG fixed: in the player view the journal was moved with an insertBefore on a node that was no longer in the column (config panel moved under the map): an error toast at each refresh and a journal that never moved to the right column.
- [x] Visual charters of the reports, one per world (accent, border, glow, backdrop; Leo keeps its solar effect), with the "PIÈCE JOINTE" caption styled as the header of the attached document. Numa's images will come with the reports: they will slot into the existing `images` of each tier.
- [x] Admin: configuration panel folded at every load (no memory of the open state).

## Cleanup

- [ ] Untracked source images at the repo root (planet captures, `horus2`, `horusEye`, aquila files, `players.csv` which is unrelated code): confirm, then delete or move out.

## Incident 2026-11-28 (night)

- [x] The commit b6b3d1a (passive destroy power) removed by mistake the wheel code from the page (`checkWheel`, `lotsDialog`... undefined): the whole signed-in page failed to render until the fix. Restored, and a test now checks that the page script parses and defines the functions it relies on.
- [x] End of campaign: admin button "🏁 Fin de campagne" (and "↺ Rouvrir la campagne"): investments closed for everyone (server refuses), banner "Campagne terminée" on the map for all, ships and orbits frozen, no more pods, scribes speak a last time, the lots page opens for the players (winners by fluff name, never what the lot is). Tested.
- [x] Phoenix: the new Fabius Bile visual (Numa) attached to the Apothecary tier with its caption; the secret master note (`docs/FLUFF-PALIERS.md`) is git-ignored and never published.
- [x] Player sheet (right column): list of the unlocked tiers per world (first contact, number of tiers won, flags), a click opens the world.
- [x] Passive effects on the world cards (observer card, player/admin dialog): the portrait turns very slowly, and a quiet layer behind the text per world (heat shimmer at Leo, rising jade motes at Grus, spores at Phoenix, falling ash at Scorpius, warp swirl at Cancer, wind streaks at Unicornis, aurora at Draco); none under reduced motion. More ideas to place: banner shimmer, pulse on a tier just won, planets slightly breathing on the map.
- [x] Report style by kind of document found (from the caption): audio log (monospace green), technical plans (blueprint grid), memo (CONFIDENTIEL stamp), alert (red), parchment (poem), plain survey; on top of the per-world charter. Wheel: winner slice glows, confetti burst at the stop.
- [x] Easter eggs (idea of Mousse via the hub): three clicks on the seal of the footer reveal a ciphered message of the Tech-Priests (resolves in 4 s); from time to time the page 'corrupts' for a blink (every 2 to 5 minutes, never with a dialog open, never under reduced motion). Battle effects on the map (flashes and smoke around contested worlds) and on the world cards.
- [x] Registry filtering hardened: visitors and players never see a player name or a figure for a power used (public line without name/figure, detail for the organizer only); a legion with a single player is never named to visitors (history sentences, presence on a world, colour of the ships).
- [x] Online help: static page `/aide.html` (observer, player, admin, FAQ) with 7 screenshots taken on a demo instance with fictitious players (`public/img/help/`), no secret of the campaign (a test checks it); 'Aide' button in the header of every view and on the login page. To redo the screenshots if the UI changes: run a copy of the app with fake players, as done for this help.
- [x] Observer: ground forces (squads, tanks, artillery, bunkers, relays; Numa's micro-map sprites, tinted by legion) around each world, invisible at the normal scale and readable once the map is zoomed (opacity follows the zoom).
- [x] Hardening (made by another contributor, reviewed and tested): players no longer receive raw planet or camp scores or their sum, only the relative share of each camp for the map bar (server `view()`, test added); help page wording aligned.
- [x] Planet names are now "Leo" and "Scorpius" (no more "I" / "IV") in the seed, the lore for the scribes and the texts; applied to the local game with the new players and their points (script `--zero-others` puts the players absent from the points file at 0). Remember to do the same Imports on the live site (planets then players, then the points script).
