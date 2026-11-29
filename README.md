# Smaragdus

Real-time exploration points webapp (Node >= 20; `nodemailer` is the only dependency, used to send mails). State is stored in `data.json`.

## Run

    ADMIN_PASSWORD=... PORT=3000 node server.js

Dev mode (auto-restart on `server.js` changes; static files in `public/` are read per request, so a browser refresh is enough):

    ADMIN_PASSWORD=... npm run dev

`ADMIN_PASSWORD` is required: the server refuses to start without it.
Admin: enter that password on the login page. Players: the admin creates them and sends the `?code=...` link.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | none (required) | admin login |
| `PORT` | `3000` | HTTP port |
| `DATA_FILE` | `./data.json` | persisted state (keep it on a persistent disk) |
| `RESET_ON_DEPLOY` | off | `1` resets the state on every new deployment (see below) |
| `KEEP_STATE` | unset | `1` freezes the state: no reset on deployment |
| `SMTP_USER`, `SMTP_PASS` | unset | mailbox used to send the players' links (enables the "Envoyer par mail" buttons) |
| `.env` file | absent | for a local run: `KEY=VALUE` lines (for example `ANTHROPIC_API_KEY`, `ANTHROPIC_WORKSPACE_ID`), read at startup, ignored by git |
| `PUBLIC_URL` | `https://smaragdus.antredudragon.fr` | base of the links in the "lost code" mail |
| `ANTHROPIC_WORKSPACE_ID` | unset | workspace id (`wrkspc_…`), only for an API key that is not scoped to a workspace |
| `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, `COMMENT_MODEL` | unset | LLM for the two scribes' bubbles on the visitor's map (without a key, phrase banks are used) |
| `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` | `mail.infomaniak.com`, `587`, `SMTP_USER` | SMTP server and sender address |

The `seed-*.json` files only give the initial content, used when there is no state file. To change planets, tiers or players on a
running game, use **Import / export** in the admin configuration panel: it imports a planets file (same format as `seed-planets.json`),
a players file (`seed-players.json`) or a full configuration, and keeps points, investments and tiers already won.
A player entry may also carry `points`, `alloc` (`{ "<gauge id>": points }`, replaces the whole assignment), `abilityUsed` and `carry`. A `game` key (route `POST /api/admin/import-game`, or inside the full configuration) restores the rest: `ended`, `wheel`, `tiers` (won, winner, lot drawn), `gauges` (admin corrections), `log`, `comments`, `notes`. `GET /api/admin/export` returns the players and the `game` of the running game, ready to be imported back (all checked before anything is written).
With `RESET_ON_DEPLOY=1`, a new deployment (any change to `server.js`, `public/index.html` or the seed files) starts from a clean state
and the old file is kept once as `<DATA_FILE>.prev`; `KEEP_STATE=1` freezes the state.

Single instance only: state lives in memory and is written to `DATA_FILE`.

## Rules implemented

- The admin grants points to each player; players spend them on a planet's loyalist or renegade gauge (final). Loyalist factions invest for the loyalists, renegade ones (and World Eaters) for the renegades; neutral players and the Alpha Legion pick the camp at each investment.
- On each planet the two camps race to the same tier thresholds: the first camp to reach a threshold wins that tier. Tiers stay hidden from players until won.
- Who is told: a won tier, its nature and the log lines about it only go to the camp that won it (for the first contact, the camps that invested); the other camp learns nothing. Players without a fixed camp (Alpha Legion, neutrals) get the notice of every tier.
- A won tier sends a report (title, fluff, images, rules) to the inbox (`Messagerie`) of the winning camp's contributors. If the tier has a `prize` (a lot, for one player), the admin launches the wheel (button **🎡 Lots**): everyone who invested on the planet, in either camp, is on it, weighed by the points invested (half weight for the camp that did not win the tier). The server draws once; the result never changes until the admin unlocks the lot. Everyone signed in sees the wheel live: the winner's fluff name (real name in small), never what the lot is.
- Thresholds and report content are edited live in the admin panel (or in the JSON). Lowering a threshold under a camp's score, or adding a prize to a won tier, takes effect when saved. Images go in `public/img/` and are referenced as `/img/name.webp`.
- Planets, tiers and report texts come from `seed-planets.json` (used when no state file exists). A tier with `shared` is a first contact: no race, both camps get the report at the first points. A tier `nature` changes the planet's displayed nature once won.
- Planet: free-text `specialty` plus a `multiplier` applied to points counted toward tiers. Default roster: `seed-players.json` (used when no state file exists).
- Legions (`armies` in the config): a +25% bonus on one planet, or a passive `wipe` power (World Eaters, Space Wolves, Collegia Titanica): for every 2 points the player invests on a planet, 1 enemy point is destroyed at random on the same planet's enemy gauge, every time, without any action.
- The admin can invest on behalf of a player. Existing winners are kept by tier id when the config is saved.

## Deployment

Any Node host with HTTPS in front works. Current setup: Azure App Service (Linux, Node 22, B1) with `DATA_FILE=/home/data.json`
and a CNAME + `asuid` TXT record for the custom domain.
