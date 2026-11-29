# Image prompts for Smaragdus

Prompts for an image generator (Numa, Orée, Coda). They are in English because the generators follow it better.
Common rules: no text, no letters, no watermark, no border, flat black or transparent background as said below.
The setting is the 31st millennium. Marks of corruption are rare, and when one appears it stays at the margin. Do not cover a subject in spikes, flesh, tentacles, chains, blood, ragged daemon-cloth, a biohazard trefoil, or an eight-pointed chaos star. Traitor colours are paint on Imperial hardware. A skull, an eye, or an eagle used as a legion badge is heraldry, not corruption.

## 1. Camp logos (priority)

Where they appear: next to each planet (20 px), on the big slider (38 px), in front of the scribes' chronicles (30 px),
on the player card (34 px). They must stay readable at 20 px: a bold silhouette, few details, no thin lines.
Colours in the page: gold `#e6c36a` for the Loyalists, red `#e0452f` for the Renegades. Ask for a single flat colour:
the page recolours the file.

### Loyalists: imperial eagle

```
Heraldic emblem of a double-headed imperial eagle, wings raised in a symmetrical V, two heads in profile looking
left and right, stylised feathers cut as bold angular blades, a small cross-shaped shield on the chest, tail
spread as a fan, talons down. Grimdark gothic military insignia, Warhammer 30,000 Horus Heresy Imperium of Man
style, solid flat silhouette in one single colour (gold #e6c36a), thick shapes, no thin lines, no gradient, no
shading, centred, perfectly symmetrical, transparent background, vector style, 1024x1024.
Negative: text, letters, border, frame, background scenery, shadow, 3D, realistic feathers, multiple colours.
```

Variant (simpler, if the first one is too detailed at 20 px):

```
Minimal pictogram of an imperial eagle with raised wings, one head in profile, solid single colour gold silhouette,
very bold geometric shapes, readable at 20 pixels, grimdark gothic style, transparent background, 1024x1024.
```

### Renegades: eye of Horus

```
Heraldic emblem of the Eye of Horus from the Horus Heresy: a stylised almond-shaped eye with a large round iris
and a small pupil, a vertical tear line falling below the eye and two short diagonal strokes beside it, thick
carved strokes like a brand or a seal. Grimdark rebel insignia, Warhammer 30,000 Sons of Horus and Luna Wolves
style, solid flat silhouette in one single colour (red #e0452f), thick shapes, no thin lines, no gradient, no
shading, centred, symmetrical, transparent background, vector style, 1024x1024.
Negative: text, letters, border, frame, background scenery, shadow, 3D, realistic eye, eyelashes, multiple colours.
```

Variant:

```
Minimal pictogram of an almond eye with a round iris and a falling tear stroke, solid single colour red silhouette,
very bold geometric shapes, readable at 20 pixels, grimdark gothic style, transparent background, 1024x1024.
```

What to send back: PNG with transparent background, or SVG if the tool can export it. Name them `public/img/deco/logo-loyalist.png`
and `public/img/deco/logo-renegade.png` (I will plug them in place of the drawn icons).

## 2. Planet portraits

Where they appear: as half a disc on the right of the pop-in of a planet (players and admin). File names: `public/img/planets/<id>.webp`.
Format: square 1024x1024, WebP, one round planet in close-up, centred, filling about 85% of the width, on a flat pure black
background (the page fades the edge). Light from the left, a thin bright atmosphere rim on the lit side.

Important: a player sees this picture before the nature of the world is revealed. So each prompt shows an atmosphere, never the
secret: no readable structure, no hint of the true nature.

Shared block to put at the end of every planet prompt:

```
Round planet in close-up, centred, on a flat pure black background, lit from the left with a thin bright atmospheric rim, painterly dark sci-fi illustration, Warhammer 30,000 Horus Heresy mood, high detail on the surface, no ships, no stations, no text, no border, 1024x1024.
Negative: text, letters, frame, space scenery, stars in the background, other planets, moons, spaceships, cartoon style.
```

| File | Prompt (then add the shared block) |
|---|---|
| `grus.webp` | A temperate imperial world seen from high orbit: wide continents with a few faint clusters of warm golden lights on the night side, large calm steel-grey oceans, thin high clouds. No visible roads or buildings, only the glow of distant cities. |
| `phoenix.webp` | A strikingly pristine world: deep green forests and coastal plains, white swirling cloud banks, turquoise shallow seas, a ring of faint asteroid dust reflected on the atmosphere. Serene, almost too perfect. |
| `leo.webp` | A scorched rocky world swept by solar storms: orange-brown crust, long dark fault lines, thin green aurora crackling around the atmosphere, hot glare on the lit side. Hostile and harsh. |
| `cancer.webp` | A heavy grey-brown world with a dusty polluted atmosphere, faint orange glows scattered across the night side, a violet ragged tear of light bleeding in from one edge of the sphere. Uneasy and unstable. |
| `unicornis.webp` | A windswept world of ochre and rust-coloured steppes and dark mountain ranges, thin brownish smoke columns rising in lines from the plains, copper tint under a warm sun. |
| `scorpius.webp` | A dead grey sphere, cratered and cracked like old ceramic, no atmosphere, a few small dull red flashes scattered on the surface far apart, cold hard shadows. |
| `draco.webp` | A small dark blue-black world with a faint pale green reflection on its surface, calm and mysterious, thin wisps of silver cloud, almost like a polished stone. |

## 3. Map ships

Where they appear: tiny sprites that orbit the planets and cross the map (7 to 14 px on screen; they are tiny, so the silhouette must
read instantly). The page can recolour a flat single-colour shape, so ask for single-colour silhouettes. Delivery: transparent PNG
128x128 or SVG, pointing to the right, i.e. the nose faces east. Names: `public/img/deco/ship-loyalist-1..3.png` and `ship-renegade-1..3.png`.

### Loyalist ships (gold)

```
Top-down silhouette of a small imperial warship, pointing right, long angular gothic hull with a pointed prow, a wider armoured midsection with two short side sponsons, a stepped stern with a single large engine block, symmetrical. Grimdark gothic Imperium of Man style, Warhammer 30,000 naval vessel. Solid flat single-colour silhouette (gold #e6c36a), bold shapes, no internal detail lines thinner than 3 pixels, no gradient, no shading, transparent background, 128x128.
Negative: text, markings, shadow, 3D render, multiple colours, background, star field.
```

Make 3 variants by changing the first words: "a small imperial frigate", "a small imperial cruiser with a long dorsal spine", "a small imperial escort with a swept-back wing profile".

### Renegade ships (red)

```
Top-down silhouette of a small renegade warship, pointing right, the same clean gothic hull as an Imperial ship, repainted, with a pointed ram prow and a stepped stern. 31st millennium, no spikes and no corruption. Solid flat single-colour silhouette (red #e0452f), bold shapes, no internal detail lines thinner than 3 pixels, no gradient, no shading, transparent background, 128x128.
Negative: text, markings, shadow, 3D render, multiple colours, background, star field.
```

Variants: "a small renegade frigate with a ram prow", "a small renegade cruiser with a long dorsal spine", "a small renegade battleship with a broad armoured prow".

The user-supplied fleet references include both clean Imperial/Mechanicum hulls and visibly corrupted Chaos ships. Keep the existing generic renegade sprite brief clean as written; for any future Chaos-specific set, use the supplied jagged, spined and asymmetrical profiles instead of applying only a red recolour. At the current tiny map size, keep these differences in the outer silhouette.

### Ships in transit (neutral, for the players who still hold points to invest)

```
Top-down silhouette of a tiny scout shuttle pointing right, slender pointed hull with small swept fins and a single engine, solid flat single colour (pale blue-white #cfe8ff), transparent background, 128x128.
```

## 4. Banners (flags planted on the planets)

Where they appear: tiny flags above a planet, one per tier won (13 px on screen). They must read as "a flag on a pole" and keep the
camp colour. Delivery: transparent PNG 128x128 or SVG, pole on the left, banner waving to the right.
Names: `public/img/deco/banner-loyalist.png` and `banner-renegade.png`.

### Loyalist banner

```
A small imperial war banner on a slim pole, planted upright, the cloth is a long vertical pennant with a swallow-tail bottom edge, slightly waving to the right, a tiny stylised eagle emblem on the cloth, a small finial at the top of the pole. Grimdark gothic Imperium of Man style, Warhammer 30,000. Solid flat single-colour silhouette (gold #e6c36a) with the eagle emblem cut out of the cloth, bold shapes, no gradient, no shading, transparent background, 128x128.
Negative: text, letters, shadow, 3D, multiple colours, background, ground.
```

### Renegade banner

```
A small renegade war banner on a slim plain pole, planted upright, the cloth is an intact vertical pennant with a swallow-tail bottom edge, waving to the right, a tiny stylised eye emblem on the cloth, a small finial at the top of the pole. 31st millennium, no spikes and no tears. Solid flat single-colour silhouette (red #e0452f) with the eye emblem cut out of the cloth, bold shapes, no gradient, no shading, transparent background, 128x128.
Negative: text, letters, shadow, 3D, multiple colours, background, ground.
```

## 5. Optional extras

- **Smoke clouds** (over the fighting): `Soft grey smoke cloud, billowing, top-down view, semi-transparent, black background removed, 256x256` (3 variants).
- **Bomb flash**: `Bright orange and white explosion flash seen from above, circular blast, transparent background, 256x256`.
- **Scorch mark**: `Black scorched crater with a faint orange glow at the edge, seen from above, soft edges, transparent background, 256x256`.

## 6. Faction symbols (18 armies in play)

Where they appear: observer legion buttons (22 px), legion card title (30 px), player card (22 px). Files go in
`public/img/armies/<slug>.webp` (transparent background, square, 256x256 is enough). The page shows them as soon as the file exists;
until then nothing is displayed. Colour: keep each army's own colours, but bold shapes, readable at 22 px.

Common prompt (replace `<MOTIF>`):

```
Heraldic shoulder-pad insignia of <MOTIF>, Warhammer 30,000 Horus Heresy Space Marine legion style, bold simple shapes,
thick outlines, flat colours with a slight worn metal texture, centred, symmetrical, readable at 22 pixels,
transparent background, 1024x1024. Negative: text, letters, border, frame, scenery, 3D render, thin lines.
```

| File (slug) | Motif |
|---|---|
| `dark-angels.webp` | a downward-pointing sword with outstretched feathered wings, bone white on dark green |
| `imperial-fists.webp` | a black clenched gauntlet fist, on a yellow field |
| `blood-angels.webp` | a blood-red winged droplet with angelic wings, on black |
| `ultramarines.webp` | a gold capital letter Omega inside a laurel wreath, on ultramarine blue |
| `white-scars.webp` | a red lightning bolt crossing a white field, with a small horse-tail motif |
| `death-guard.webp` | one plain forward-facing skull, off-white bone on olive drab, no decay and no biohazard |
| `thousand-sons.webp` | a stylised eye of Horus-like Egyptian eye inside a sun disc, azure and gold |
| `sons-of-horus.webp` | a bold almond eye with a tear stroke, on a sea-green field |
| `world-eaters.webp` | a snarling hound head, white and blue on a deep red field, no axe and no blood |
| `word-bearers.webp` | an open book with plain pages, dark red and black, no star |
| `night-lords.webp` | a winged skull with lightning, blue-black with bone white |
| `iron-warriors.webp` | an iron cog with a skull-face, steel grey with yellow-black hazard stripe |
| `alpha-legion.webp` | a twin-headed hydra serpent coiled, teal and silver scales |
| `taghmata-omnissiah.webp` | a skull-cog (Mechanicus cog with half-skull) in red and white |
| `chevaliers-questoris.webp` | a knight helm over a heraldic shield with a cog crest, house colours red and black |
| `collegia-titanica.webp` | a titan head silhouette with a cog and a skull, bronze and red |
| `solar-auxilia.webp` | a sunburst with a stylised imperial eagle's wing, gold on dark red |
| `militia-imperialis.webp` | a simple imperial eagle head over two crossed blocky lasguns, khaki and brown |

Send them back in a folder, any format (PNG/WEBP). I will resize and convert.

## 7. 30K units (replace the plain silhouettes of sections 3 and 4)

The map now uses real Horus Heresy units when the files exist in `public/img/units/` (transparent webp or png, square, 256x256, full colour,
no recolouring). A missing file keeps the old plain shape, so they can arrive one by one. Livery: Loyalists in gold/ivory with imperial
purple-blue accents, Renegades in blood red/black/bronze on clean Imperial hardware. Shown at 16 to 26 px: bold silhouette, strong
contrast, no tiny detail.

| File | What | View |
|---|---|---|
| `ship-ly-1/2/3.webp`, `ship-rn-1/2/3.webp` | Loyalist / Renegade warships orbiting a planet: 1 frigate, 2 cruiser with a dorsal spine, 3 battleship | top-down, nose pointing right |
| `pod-ly.webp`, `pod-rn.webp` | Dreadclaw / Space Marine drop pod falling to the surface | side view, nose pointing down |
| `banner-ly.webp`, `banner-rn.webp` | 1st tier won: planted legion banner | front view |
| `tank-ly.webp`, `tank-rn.webp` | 2nd tier won: Land Raider or Predator | 3/4 front view |
| `flyer-ly.webp`, `flyer-rn.webp` | 3rd tier won: Storm Eagle / Thunderhawk gunship (or Fire Raptor) | 3/4 front view, in flight |
| `titan-ly.webp`, `titan-rn.webp` | 4th tier won and beyond: Warhound / Warlord Titan | front view, tall |

Template (replace `<SUBJECT>` and `<LIVERY>`):

```
<SUBJECT>, Warhammer 30,000 Horus Heresy, grimdark gothic military design, <LIVERY>, bold readable silhouette,
thick shapes, strong contrast, slightly worn metal, centred, single object, transparent background, 1024x1024.
Negative: text, letters, logo, border, frame, scenery, star field, multiple objects, thin lines, blurry.
```

Subjects:
- Ships (top-down, nose right): `an Imperial Navy gothic frigate` / `an Imperial Navy cruiser with a long dorsal spine` / `an Imperial Navy battleship with a huge armoured prow`; renegade: the same three hulls, repainted, clean metal, no spikes.
- Pods: `a Space Marine drop pod, five-sided, falling nose down, with a thin trail of fire` (loyalist livery) / `a Dreadclaw assault pod with smooth metal petals and a thin trail of fire` (renegade livery, no spikes).
- Banners: `a tall planted Space Marine legion banner, long gold-fringed pennant with an eagle` / `an intact planted renegade banner with a clean eye emblem and a plain pole`.
- Tanks: `a Land Raider` / `a Land Raider Proteus in renegade colours, clean armour, no spikes and no skull`.
- Flyers: `a Storm Eagle gunship in flight` / `a Thunderhawk gunship in flight, renegade colours, clean metal, no spikes and no skulls`.
- Titans: `an Imperial Warhound Titan, bipedal, front view` / `a Warlord Titan in renegade colours, front view, clean armour, no spikes`.

## 8. Micro-units for the campaign map

Eight small transparent map sprites live in `public/img/units/micro-map/`. They are cropped from one generated sheet and exported as 128×128 WebP, intended to render at roughly 8–12 px so they read as tiny activity markers among the planets.

| File | Subject |
|---|---|
| `squad.webp` | three Space Marines on patrol |
| `tank.webp` | compact tracked tank, cannon right |
| `gunship.webp` | swept-wing gunship, nose right |
| `artillery.webp` | heavy artillery emplacement, barrel right |
| `bunker.webp` | compact fortified bunker, top-down |
| `drop-pod.webp` | five-sided drop pod, top-down |
| `titan.webp` | bipedal Titan, high three-quarter view |
| `relay.webp` | fortified command and communications relay |

Generation brief: eight separate objects in a 4×2 transparent grid; consistent grimdark Horus Heresy miniature style, muted ivory steel and aged brass, bold silhouettes, no scenery, labels, grid lines or borders. They are assets only; stable placement and map rendering remain to be wired and reviewed.

## Visual references supplied by Virginie

Use the supplied *Epic*, *Adeptus Titanicus* and *Aeronautica Imperialis* model images as silhouette and proportion references when creating or revising map units.

- **Orbital fleets:** the ship references cover Imperial Navy gothic hulls (Apocalypse, Retribution, Emperor, Mars, Lunar, Falchion and Sword classes, among others), Space Marine vessels (Battle Barge, Strike Cruiser, Gladius and Nova frigates), Mechanicum ships, Chaos warships and support craft such as transports, carriers and a star fort. Preserve the different hull profiles and faction character; do not reduce every fleet to one hull with a recolour.
- **Mechanicum and engines of war:** Skitarii Battle-Pilgrym and Marshal, Vultarax, Myrmidon Destructors and Secutors, Ursarax, Thallax Cohort, Servo-Automata, Scyllax Guardian, Triaros, Karacnos, Krios and Krios Venator, Macrocarid Explorer, plus Tennebrax Archer, Errax Butcher, Scintillax Cyclops, Serperos Overlord, Harpax, Castellax, Thanatar, Domitar and Vorax robots, Warhound and Dire Wolf Titans, and the Styrix, Magaera, Asterius and Atropos Knights. The *Epic* catalogue adds the Imperator and Warmonger, Warlord/Reaver/Warhound Titan designs, Ordinatus Armageddon, Golgotha and Mars, and Knight Paladins; it also shows Knight Crusaders, Errants, Lancers and Wardens. The newer references add Ordinatus Ulator, Sagittar and Aktaeus. Use the Epic miniatures to compare silhouettes and variants; their tabletop size is a separate scale reference and should not be treated as the approximate 1/50 estimate for the larger miniatures.
- **Titan scale:** the references distinguish Warhound, Reaver, Warlord, Psi-Titan, Warmaster, Iconoclast, Warbringer Nemesis and Dire Wolf Heavy Scout silhouettes. Keep Knights (Lancer, Crusader, Errant, Warden, Questoris, Cerastus, Acheron, Castigator, Porphyrion, Magaera, Styrix, Asterius, Moirax, Helverin and Warglaive) visibly smaller than battle Titans; Armigers are smaller than full Knights.
- **Imperial and Solar Auxilia forces:** Leman Russ variants, Basilisk, Malcador and Baneblade family vehicles, Arvus Lighter, Hydra batteries, sentries, missile silos, bunkers and infantry.
- **Legiones Astartes:** Xiphon, Storm Eagle, Fire Raptor, Thunderhawk, Ares Gunship, dreadnoughts, legionaries, Terminators, drop pods, Land Raider, Rhino, Kratos, Spartan and Sicaran vehicles.
- **Horus Heresy Astartes:** the supplied miniatures show standard Legion Marines and equipment, including Mk II–VII armour, Cataphractii/Saturnine Terminators, Breachers, Assault and Despoiler squads, Praetors, Apothecaries, Contemptor/Leviathan/Deredeo Dreadnoughts and Legion armour. Treat these as 30K Legion references, not as Chaos-corrupted Marine designs. If a Chaos-specific Marine is requested, use a separate explicit reference and keep its corruption level appropriate to the chosen era and Legion.
- The green aircraft examples are useful for Sons of Horus livery: dark green armour with restrained red panels.
- **Battlefield terrain:** use the *Civitas Warzone* boards, *Manufactorum* / Forge World pieces, Imperial battlefield features and *Civitas Imperialis* Administratum buildings as references for dense industrial plates, modular machinery, gothic city blocks and varied building heights. Other supplied sets include Kill Team environments (Bheta-Decima, Volkus, Gallowdark, Shadowvaults, Gallowfall, Soulschackle, Octarius), bunkers, stockades, landing pads, auspex/vox installations, barricades, ruins, woods, Tyranid terrain and Chaos battlefields. Keep terrain separate from unit sprites and omit display-board edges unless the scene specifically calls for a board.

**Visibility by view:** decide separately for each terrain piece or feature whether it belongs on the system map, the planet zoom, or only a ground-level scene. Record that scope with the asset. Do not assume a tabletop-sized building is visible from orbit; consider its real-world scale, the planet's atmosphere, lighting and the map's zoom before showing it.

**Miniature-to-map scale:** use tabletop photographs to learn silhouettes, weapons and faction livery, not as literal pixel sizes. Virginie's initial estimate applies to Mechanicum and other miniature-derived units alike: begin by checking an object at roughly 1/50 of its tabletop presentation, then calibrate separately at system-map, planet-zoom and ground-scene views so key silhouettes remain legible.

Translate each miniature's recognizable outline and equipment into the requested map view (top-down for orbital ships and small ground markers, readable three-quarter/front view for planet-card rewards). Leave out flight stands, display bases, catalog labels and photo backgrounds. At micro-map scale (about 8–12 px), prioritize the aircraft or vehicle silhouette over fine surface detail; use larger zoomed views when the unit's distinguishing weapons or limbs need to read.
