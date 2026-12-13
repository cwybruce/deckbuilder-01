# deckbuilder-01

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/cwybruce/deckbuilder-01/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/cwybruce/deckbuilder-01/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**Emberbound Atlas** — an original roguelike deckbuilder, entered in make.fun's
"best roguelike deckbuilder game" bounty ($100 prize pool shared by the top 50).

You are the Lantern Cartographer, charting a sea of ash one island at a time.
Climb an 8-floor branching map of fights, elites, rests, shops, events and
treasure; draft 1 of 3 cards after every victory; upgrade, remove and buy
cards; collect relics; and face the Drowned Admiral who keeps the last page
of the map. Combat is honest and readable: 3 Energy, a hand of cards, draw
and discard piles, and every enemy telegraphs its intent (attack / block /
buff / debuff) before you commit. Statuses — Exposed (+50% damage taken),
Doused (−25% damage dealt), Stoke (+damage) — reward building a real engine
out of 25 original cards. Every run is seeded (same seed = same map, enemies
and rewards), art is hand-drawn inline SVG, sound is WebAudio, and the whole
game is static files with zero network requests.

Play: click a glowing island, click cards (then click a target), or use keys
1–9 to play and E to end the turn.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

Hand in / verify the dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=d5a50dzy&utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
