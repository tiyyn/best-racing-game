# best-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/tiyyn/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/tiyyn/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Ember Coast Grand Prix — an original top-down 2D canvas racing game: three laps around a coastal circuit against four AI rivals, with drift, lap timing, live standings and a photo finish.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — `↑`/`W` accelerate, `↓`/`S` brake, `←` `→`/`A` `D` steer, `Space` brake, `R` restart, `P` pause, `M` mute, `T` reset to the road. Mouse: click **START RACE**, or hold the left button on the road — the car steers toward the pointer and the hold is the throttle. The hand-in program is `main.ts` (`MAKEFUN_OUTPUT_DIR=out node main.ts`).

---

## The race

Three laps around a coastal circuit with a fast sweeper, a cliff straight, a hairpin that rewards braking early, and a set of Esses. Five cars on the grid: you (yellow #1) against four rivals, each with its own colour, number and temperament. Start lights, lap and best-lap times, live standings, a minimap, a speedometer, drift smoke and skid marks.

## Layout

- `game/index.html` — the page
- `game/style.css` — page chrome
- `game/src/track.js` — the circuit: spline, sampling, lap progress
- `game/src/car.js` — car physics: grip, drift, runoff, lap counting
- `game/src/rivals.js` — the four AI drivers and their racing line
- `game/src/render.js` — canvas drawing: track, cars, HUD, minimap
- `game/src/input.js` — keyboard and mouse, merged into one driving input
- `game/src/audio.js` — WebAudio engine, skid and fanfare, all synthesized
- `game/src/main.js` — game states, the loop and screenshot scenes
- `main.ts` — hands the entry in: copies `game/` + `screenshots/`, writes `dossier.json`
- `serve.ts` — static server for local play

## Screenshots

`?shot=title|race|corner|finish&seed=11` freezes a deterministic scene for screenshots — see `shots.json`.

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=pt730fvh&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
