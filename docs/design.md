# Design

## The idea
Old contracts were cut in two along a wavy line, and only the true halves fit together. Our rule works the same way: money
moves when two separate parties back a request. So the product has one picture, **the seal**, a coin cut in two halves.

| Where | What it shows |
| --- | --- |
| Landing page (`src/ui/site/glass-seal.tsx`) | A glass coin, engraved like a banknote. The halves join, stay apart or turn red as you play |
| Top of a request (`Seal` in `src/ui/kit/seal.tsx`) | One half per party that backs it, in that party's color |
| Lists (`SealMark`) | Whole is proven, dashed is not proven, split is contradicted |
| Logo (`Wordmark`) | The two halves joined by a check |

The glass coin is one WebGL2 fragment shader and no 3D library. It draws at up to twice the screen size, uses fewer pixels when
frames get slow, stops when it is off screen, and draws one still frame for people who ask for less motion. Without WebGL2 the
flat seal is shown.

## Rules
- Dark by default. Light and "match system" are in the workspace menu. The landing page is always dark.
- All colors are tokens in `src/app/globals.css`. Four hues belong to the parties (mailbox, phone, portal, employee) and are
  never used for a status. Statuses have their own (ok, warn, bad, risk). Everything else is gray.
- `card` is a raised piece, `card-press` one you can press. `glass` is only for things that float over something.
- What needs a person gets a card with the next step. What is finished gets one quiet row.
- A request opens with its ruling. The rest is in tabs. When it waits for approval, the first tab is where the money goes.
- The landing page stays under 400 words. Say it with a picture first.
- Every number on the landing page has a source, or says it is our own simulation. The benchmark numbers are read from
  `bench/results/latest.json`.
