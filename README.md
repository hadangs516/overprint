# Overprint

**A daily print-shop puzzle.** Five translucent ink sheets are stacked in the press. Only one
printing order reproduces the client's proof — rearrange the stack until your press matches.

Play: https://hadangs516.github.io/overprint/ · Built for **Meltdown Hacks 2026** (daily game track).

## The idea

Every day the shop "mixes up" its ink order. You get two pictures: the client's proof and your
press. Swapping any two sheets changes every overlap where the two inks meet, because ink is
translucent: the sheet printed later wins the colour. The goal is to find the one order that
reproduces the proof.

- One puzzle per day, generated from the date — no account, no server, no network after load.
- Par is the true minimum number of swaps, so a clean solve is provable.
- "Show differences" fades the press and paints only the patches that do not match: cyan means
  too little ink, red means too much.
- One hint per day names a single sheet that is on the wrong side of another.
- Keyboard: Enter picks a sheet, arrow keys move it, Escape closes the result.
- Streak, local result history, shareable emoji result, and the previous 14 issues playable.

## How a proof is made (and why only one order works)

1. A date is hashed into a seed; shapes, positions, scales, rotations and inks come from that seed.
2. Cheap geometry filters first: every sheet must overlap most of the others.
3. The browser prints **all 120 permutations** of the five sheets at 120×120 and compares their
   pixels with the intended proof.
4. Only a proof with **exactly one matching order** is served (the verifier records the count, and
   the page exposes it as `window.__op_puzzle.candidates`).
5. The starting stack is then shuffled to a distance of 2–4 swaps from the solution.

That check runs on the player's machine in well under a second, which is why the puzzle needs no
backend and works offline.

## Accessibility and pacing

- Every sheet is a real button with a name ("Sheet 2 of 5, violet square ink"), keyboard operable.
- Drag-and-drop is an alternative, never the only way.
- The status line is an `aria-live` region; the result dialog moves focus and restores it on close.
- `prefers-reduced-motion` disables all transitions.
- Mobile layout keeps 68 px thumbnails and 44 px+ tap targets.

## Run it

    python3 -m http.server 8080     # then open http://localhost:8080

No build step, no dependencies. `js/puzzle.js` is the generator and verifier, `js/app.js` the UI.

## Tests

    LD_LIBRARY_PATH=/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu \
      python3 tests/smoke.py

The smoke test drives the real game in Chromium: it checks that today's proof has exactly one
solution, that par is 2–4, that solving through the UI opens the result dialog and counts the
swaps, that a wrong order is rejected, that the keyboard path works, that the archive loads
another issue and that the mobile layout renders.

## Credits

- Design, code and puzzle generator: 한지유 (Jiyu Han), 2026.
- Built with AI assistance (Claude and GPT) for ideation, code review and copy editing. The
  puzzle mechanics, the uniqueness verifier and the interface were reviewed line by line and
  tested with the suite above.
- Typefaces: system serif and system mono, no webfonts.
