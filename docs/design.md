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

## The dashboard and the guide
The app is a tool and looks like one: mostly gray, one accent, and color only for a status. Nothing moves unless something
is happening.

| Where | What it shows |
| --- | --- |
| Dashboard (`src/ui/requests/dashboard.tsx`) | Four totals, what needs a person, money paid by week, and the newest journal entries |
| The guide (`src/ui/shell/guide.tsx`, `stops.ts`) | A bar at the bottom with 14 stops. Each opens the real page, frames one part and explains it. Some stops have an action to run |
| Status line (`WorkBar` in `src/ui/live/work.tsx`) | One line while the agents work, read from the journal. It never covers the page |
| Agents page (`src/ui/agents`) | The newest ruled request, step by step. Click a step to see which part did it |
| Landing page (`src/ui/site/live-run.tsx`) | A recorded run of the practice company, `src/ui/site/run.json`, played with motion and color |

Opening the demo from the public page always starts a new company at step 1. "Continue where you left off" goes back to the
old one, and reloading a page inside the app keeps it.

The guide never moves by itself, can be closed with one click, and stays closed until "Guide" in the sidebar is pressed. A
story step leaves the company in a safe state: the step that switches the two-party rule off also switches it back on.

`src/ui/live/script.ts` decides which part of the map lights up. `map.tsx` is the picture of the system (`quiet` in the app),
`call.tsx` a phone call. The words of a call are made from its recorded outcome, always say "Simulated", and exist only in
the practice company.

## Rules
- Agents and parties have their own colors only on the public page (`data-site` in `globals.css`). In the app the same tokens
  are gray or the accent, and an icon and a name tell them apart.
- Moving parts stand still for people who ask for less motion. Decide that in CSS, or after the first render: the server cannot
  know it, and markup that differs breaks the page.
- Dark by default. Light and "match system" are in the workspace menu. The landing page is always dark.
- All colors are tokens in `src/app/globals.css`. Statuses have their own (ok, warn, bad). Everything else is gray.
- `card` is a raised piece, `card-press` one you can press. `glass` is only for things that float over something.
- Every request is one row with its next step. What needs a person comes first.
- A request opens with its ruling. The rest is in tabs. When it waits for approval, the first tab is where the money goes.
- The landing page stays under 400 words, not counting the recorded run. Say it with a picture first.
- Every number on the landing page has a source, or says it is our own simulation. The benchmark numbers are read from
  `bench/results/latest.json`.
