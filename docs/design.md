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

## Showing the work
Everything the agents do is written to the journal, and one player draws it from there. The steps, rulings and blocked calls on screen really happened; only the phone calls are simulated.

| Where | What plays |
| --- | --- |
| The stage (`src/ui/live/stage.tsx`) | Takes the whole screen while a story step, a call, an approval or an email runs. "Skip" ends the show, never the work |
| "Watch it again" on a request | The same request, replayed |
| Agents page (`src/ui/agents`) | The newest ruled request on a loop, with a card for each agent |
| Landing page (`src/ui/site/live-run.tsx`) | A recorded run of the practice company, `src/ui/site/run.json` |

`src/ui/live/script.ts` decides which part of the map lights up, which scene shows and for how long. `map.tsx` is the picture of
the system, `scene.tsx` the picture for each kind of step, `call.tsx` a phone call. The words of a call are made from its
recorded outcome, always say "Simulated", and exist only in the practice company.

## Rules
- Agents have their own colors (`reader`, `investigator`, `planner`, `reporter`), used only for agents.
- Moving parts stand still for people who ask for less motion. Decide that in CSS, or after the first render: the server cannot
  know it, and markup that differs breaks the page.
- Dark by default. Light and "match system" are in the workspace menu. The landing page is always dark.
- All colors are tokens in `src/app/globals.css`. Four hues belong to the parties (mailbox, phone, portal, employee) and are
  never used for a status. Statuses have their own (ok, warn, bad, risk). Everything else is gray.
- `card` is a raised piece, `card-press` one you can press. `glass` is only for things that float over something.
- What needs a person gets a card with the next step. What is finished gets one quiet row.
- A request opens with its ruling. The rest is in tabs. When it waits for approval, the first tab is where the money goes.
- The landing page stays under 400 words, not counting the recorded run. Say it with a picture first.
- Every number on the landing page has a source, or says it is our own simulation. The benchmark numbers are read from
  `bench/results/latest.json`.
