## Inspiration

Daily games are a ritual: one small puzzle, the same time every day, a result you can share in one
line. We wanted a daily game whose mechanic is not another word grid. The print shop idea came from
watching a screen printer pull translucent ink: the same five sheets give completely different
pictures depending on which one goes down first.

## What it does

Overprint gives you the client's proof and your press side by side, plus the five ink sheets in
whatever order the shop left them. You swap sheets — tap two, drag one onto another, or use the
arrow keys — and the press reprints instantly. Where two sheets overlap, the one printed later wins
the colour, so every swap repaints several patches. When the press matches the proof, you get the
result: swaps used against par, your streak, and an emoji copy of the print order.

"Show differences" is the teaching tool: it fades the press and paints only the patches that differ,
cyan for too little ink and red for too much. One hint per day tells you that a particular sheet is
on the wrong side of another.

## How we built it

Plain HTML, CSS and canvas — no framework, no build step, no backend.

* `js/puzzle.js` hashes the date, draws five shapes from a seeded generator (disc, square, triangle,
  star, blob, bar, leaf, arch) and prints candidate proofs.
* The generator then verifies the puzzle **in the browser**: it prints all 120 stacking orders at
  120×120 and compares them pixel by pixel against the intended proof, and it only serves a proof
  where exactly one order matches. If a seed produces an ambiguous or boring proof (not enough
  overlap), the next seed is tried.
* Par is the true minimum number of swaps (n − cycles of the permutation), so a perfect solve is
  measurable rather than guessed.
* Streaks and results live in localStorage; every previous issue can be regenerated from its date,
  which gives the archive for free.

## Challenges

* **Uniqueness.** With translucent ink, two different orders can produce nearly identical prints.
  Brute force at a small resolution was the fix: 120 prints take a few hundred milliseconds, which
  is cheap enough to run on the player's machine before the first render.
* **Readability.** Our first proofs were subtle — players could not see what was wrong. The
  difference view (pale scrim plus two flat patch colours) and the live "13% of the sheet is off"
  line made the feedback legible without turning the game into a pixel hunt.
* **Input.** Drag-and-drop alone would have excluded keyboard and switch users, so tapping to swap
  is the primary path and dragging is the shortcut.

## What we learned about AI

We used AI assistants for the ideation, for a second opinion on the puzzle rules and for editing
copy, but the thing that actually made the game work was a mechanical check: printing every possible
answer and refusing to ship a day that had more than one. An AI told us the idea was "original
enough" long before that; the verifier is what proved it was playable.

## What's next

* Six and seven sheet issues (5,040 orders is still quick at low resolution).
* A "press run" animation that prints the stack sheet by sheet.
* Weekly themes (duotone week, black-and-white week) and a friend-vs-friend score share.

## Built with

`javascript`, `html`, `css`, `canvas`, `github-pages`
