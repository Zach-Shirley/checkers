# Checkers

**Status: Finished (v1.0, December 2026).** Playable on desktop and phones, installable, plays offline.

American checkers in a dark, glossy style: Ember against Frost. Forced captures, multi-jumps, kings, three bot levels, and hot-seat play on one screen.

**Play:** https://checkers-ember.vercel.app (see the repo's homepage link) · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Checkers on a phone](docs/screenshot.png)

## Rules

- 8×8 board, 12 pieces each, Ember moves first. Men step one square diagonally forward.
- **Captures are compulsory.** If a capture is available you must take it, and if the same piece can keep jumping it must. When more than one capture exists you choose.
- A man reaching the far row is crowned. Kings step and jump one square in all four diagonals. A man crowned in the middle of a jump stops there.
- You win when the opponent has no pieces or no legal move. 80 plies without a capture or a man move is a draw.

## Play modes

- **Easy:** mostly random, occasionally greedy.
- **Medium:** alpha-beta search, 4 plies with a little noise.
- **Hard:** iterative-deepening alpha-beta with capture extension, up to depth 14 within about 0.7 s per move.
- **Hot-seat:** two players, one screen.
- Choose Ember (first) or Frost (second); the board flips when you are Frost. **Undo**, **Hint** (the Hard bot's suggestion) and an option to hide the legal-move glow are in the game.

## Controls

- Touch or mouse: tap a glowing piece, then a dotted square. For a multi-jump, tap each landing square in turn.
- Keyboard: arrow keys move between squares, Enter or Space selects and moves, Esc cancels a selection.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5611
npm test
npm run build      # base "/"
BASE_PATH=/play/checkers/ npm run build   # or: npx vite build --base=/play/checkers/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`.

The build writes a service worker (`build/pwa-plugin.ts`) with relative URLs, so the same build works at `/` and under any sub-path such as `/play/checkers/` (how the Foundry Arcade hub hosts it). Music and sound effects are synthesised in the browser with Web Audio: no audio files.

## Tech

Vite + TypeScript, no runtime dependencies. The rules engine (`src/engine.ts`) is pure and tested, including a perft check against the published English draughts node counts (7, 49, 302, 1469, 7361, 36768), forced and multi-jump captures, promotion, draws, and bot strength.

## License

All rights reserved; source is public to read.
