/* Overprint — daily puzzle generator.
 *
 * Everything here runs in the browser. A proof is generated from the date seed,
 * then every one of the 120 possible stacking orders is printed and compared:
 * only a proof with exactly one matching order is served.
 */
(function (global) {
  'use strict';

  const INKS = [
    { name: 'vermilion', hex: '#d1332e' },
    { name: 'saffron',   hex: '#e3a72f' },
    { name: 'cobalt',    hex: '#2456a6' },
    { name: 'violet',    hex: '#6b4396' },
    { name: 'viridian',  hex: '#1f7a5c' },
    { name: 'rose',      hex: '#c4547f' },
    { name: 'ochre',     hex: '#b4692a' }
  ];

  const SHEETS = 5;
  const INK_ALPHA = 0.52;
  const PROOF_SIZE = 120;          // resolution used for checking
  const MATCH_TOLERANCE = 0.0035;  // share of pixels allowed to differ
  const PIXEL_FUZZ = 8;            // channel difference that counts as a mismatch
  const START_ISSUE = '2026-12-10'; // Issue 1 — the first day of Meltdown Hacks

  /* ---------- deterministic randomness ---------- */

  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /* ---------- shape vocabulary ---------- */

  function polygonPoints(kind, rng) {
    const pts = [];
    const push = (x, y) => pts.push([x, y]);
    if (kind === 'disc') {
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        push(Math.cos(a) * 0.5, Math.sin(a) * 0.5);
      }
    } else if (kind === 'square') {
      [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(p => push(p[0], p[1]));
    } else if (kind === 'triangle') {
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i / 3) * Math.PI * 2;
        push(Math.cos(a) * 0.58, Math.sin(a) * 0.58);
      }
    } else if (kind === 'star') {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = i % 2 === 0 ? 0.58 : 0.25;
        push(Math.cos(a) * r, Math.sin(a) * r);
      }
    } else if (kind === 'blob') {
      const k1 = 2 + Math.floor(rng() * 3);
      const k2 = 3 + Math.floor(rng() * 3);
      const p1 = rng() * Math.PI * 2;
      const p2 = rng() * Math.PI * 2;
      const n = 64;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 0.46 + 0.09 * Math.sin(k1 * a + p1) + 0.05 * Math.sin(k2 * a + p2);
        push(Math.cos(a) * r, Math.sin(a) * r);
      }
    } else if (kind === 'bar') {
      [[-0.5, -0.16], [0.5, -0.16], [0.5, 0.16], [-0.5, 0.16]].forEach(p => push(p[0], p[1]));
    } else if (kind === 'leaf') {
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        push(-0.5 + t, -0.34 * Math.sin(Math.PI * t));
      }
      for (let i = 32; i >= 0; i--) {
        const t = i / 32;
        push(-0.5 + t, 0.34 * Math.sin(Math.PI * t));
      }
    } else if (kind === 'arch') {
      // a filled half-disc
      for (let i = 0; i <= 40; i++) {
        const a = Math.PI + (i / 40) * Math.PI;
        push(Math.cos(a) * 0.5, Math.sin(a) * 0.5);
      }
    }
    return pts;
  }

  function makeShape(kind, cx, cy, scale, rot, rng) {
    const local = polygonPoints(kind, rng);
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const pts = local.map(([x, y]) => {
      const sx = x * scale, sy = y * scale;
      return [cx + sx * cos - sy * sin, cy + sx * sin + sy * cos];
    });
    return { kind, pts };
  }

  function tracePath(ctx, shape, size) {
    ctx.beginPath();
    const p = shape.pts;
    ctx.moveTo(p[0][0] * size, p[0][1] * size);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0] * size, p[i][1] * size);
    ctx.closePath();
  }

  const SHAPE_KINDS = ['disc', 'square', 'triangle', 'star', 'blob', 'bar', 'leaf', 'arch'];

  /* ---------- printing ---------- */

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    return c;
  }

  const proofCanvas = makeCanvas(PROOF_SIZE);

  function printProof(sheets, order, ctx, size, paper) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, size, size);
    if (paper) {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.globalAlpha = INK_ALPHA;
    for (const idx of order) {
      const sheet = sheets[idx];
      ctx.fillStyle = sheet.ink.hex;
      tracePath(ctx, sheet.shape, size);
      ctx.fill();
    }
    ctx.restore();
  }

  function pixelBuffer(sheets, order) {
    const ctx = proofCanvas.getContext('2d', { willReadFrequently: true });
    printProof(sheets, order, ctx, PROOF_SIZE, '#ffffff');
    return ctx.getImageData(0, 0, PROOF_SIZE, PROOF_SIZE).data;
  }

  function buffersMatch(a, b) {
    let bad = 0;
    const total = a.length / 4;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) > PIXEL_FUZZ ||
          Math.abs(a[i + 1] - b[i + 1]) > PIXEL_FUZZ ||
          Math.abs(a[i + 2] - b[i + 2]) > PIXEL_FUZZ) bad++;
    }
    return bad / total <= MATCH_TOLERANCE;
  }

  function permutations(n) {
    const out = [];
    const walk = (prefix, rest) => {
      if (!rest.length) { out.push(prefix); return; }
      for (let i = 0; i < rest.length; i++) {
        walk(prefix.concat(rest[i]), rest.slice(0, i).concat(rest.slice(i + 1)));
      }
    };
    walk([], [...Array(n).keys()]);
    return out;
  }

  const ALL_ORDERS = permutations(SHEETS);

  /* minimum number of swaps between two orders */
  function swapDistance(from, to) {
    const pos = new Array(from.length);
    to.forEach((sheet, i) => { pos[sheet] = i; });
    const seen = new Array(from.length).fill(false);
    let cycles = 0;
    for (let i = 0; i < from.length; i++) {
      if (seen[i]) continue;
      cycles++;
      let j = i;
      while (!seen[j]) { seen[j] = true; j = pos[from[j]]; }
    }
    return from.length - cycles;
  }

  /* ---------- generation ---------- */

  function coverage(sheets) {
    // how much of every sheet is covered by at least two others
    const ctx = proofCanvas.getContext('2d', { willReadFrequently: true });
    const masks = sheets.map((sheet) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, PROOF_SIZE, PROOF_SIZE);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      tracePath(ctx, sheet.shape, PROOF_SIZE);
      ctx.fill();
      ctx.restore();
      return ctx.getImageData(0, 0, PROOF_SIZE, PROOF_SIZE).data;
    });
    let minOverlap = 1;
    let shapesWithOverlap = 0;
    for (let i = 0; i < sheets.length; i++) {
      let overlaps = 0;
      for (let j = 0; j < sheets.length; j++) {
        if (i === j) continue;
        let inter = 0, area = 0;
        for (let p = 0; p < masks[i].length; p += 4) {
          if (masks[i][p + 3] > 128) {
            area++;
            if (masks[j][p + 3] > 128) inter++;
          }
        }
        const frac = area ? inter / area : 0;
        if (frac > 0.22) overlaps++;
        if (i < j) minOverlap = Math.min(minOverlap, frac);
      }
      if (overlaps >= SHEETS - 2) shapesWithOverlap++;
    }
    return { minOverlap, shapesWithOverlap };
  }

  function buildCandidate(seedNumber) {
    const rng = mulberry32(seedNumber);
    const kinds = shuffle(SHAPE_KINDS, rng).slice(0, SHEETS);
    const inkPool = shuffle(INKS, rng).slice(0, SHEETS);
    const sheets = kinds.map((kind, i) => {
      const cx = 0.40 + rng() * 0.20;
      const cy = 0.40 + rng() * 0.20;
      const scale = 0.38 + rng() * 0.18;
      const rot = rng() * Math.PI * 2;
      return { id: i, ink: inkPool[i], shape: makeShape(kind, cx, cy, scale, rot, rng) };
    });
    const dupe = new Set(sheets.map(s => s.shape.kind));
    if (dupe.size < SHEETS) return null;
    return sheets;
  }

  function verify(sheets) {
    const targetOrder = shuffle([...Array(SHEETS).keys()], mulberry32(hashString(sheets.map(s => s.shape.pts[0].join(',')).join('|'))));
    const target = pixelBuffer(sheets, targetOrder);
    const matches = [];
    for (const order of ALL_ORDERS) {
      if (buffersMatch(pixelBuffer(sheets, order), target)) matches.push(order);
    }
    return { targetOrder, matches };
  }

  function buildPuzzle(key) {
    const base = hashString('overprint:' + key);
    let fallback = null;
    for (let attempt = 0; attempt < 400; attempt++) {
      const sheets = buildCandidate(base + attempt * 7919);
      if (!sheets) continue;
      const { minOverlap, shapesWithOverlap } = coverage(sheets);
      if (shapesWithOverlap < SHEETS) continue;
      if (minOverlap < 0.03) continue;
      const { targetOrder, matches } = verify(sheets);
      if (matches.length !== 1) continue;
      const solution = matches[0];
      // start order: a scrambled stack, at least two swaps away
      let startOrder = null;
      for (let t = 0; t < 60; t++) {
        const cand = shuffle([...Array(SHEETS).keys()], mulberry32(base + attempt * 104729 + t));
        const d = swapDistance(cand, solution);
        if (d >= 2 && d <= 4) { startOrder = cand; break; }
      }
      if (!startOrder) continue;
      const puzzle = {
        key, seed: base + attempt * 7919,
        sheets, solution, startOrder,
        par: swapDistance(startOrder, solution),
        candidates: matches.length
      };
      if (!fallback) fallback = puzzle;
      return puzzle;
    }
    return fallback;
  }

  const cache = new Map();
  function getPuzzle(key) {
    if (!cache.has(key)) {
      let puzzle = buildPuzzle(key);
      // A seed that cannot produce an unambiguous proof is rare, but it must not
      // leave the page empty: try salted seeds, then fall back to a recent day.
      for (let salt = 1; !puzzle && salt <= 6; salt++) {
        puzzle = buildPuzzle(key + '#' + salt);
      }
      if (!puzzle) {
        const start = Date.parse(START_ISSUE + 'T00:00:00Z');
        const day = Date.parse(key + 'T00:00:00Z');
        for (let back = 1; !puzzle && back <= 30; back++) {
          const d = new Date(day - back * 86400000);
          const alt = d.toISOString().slice(0, 10);
          if (Date.parse(alt) < start) continue;
          puzzle = buildPuzzle(alt);
        }
      }
      if (puzzle) puzzle.fallbackKey = puzzle.key === key ? null : puzzle.key;
      cache.set(key, puzzle);
    }
    return cache.get(key);
  }

  function issueFor(dateKey) {
    const start = Date.parse(START_ISSUE + 'T00:00:00Z');
    const day = Date.parse(dateKey + 'T00:00:00Z');
    return Math.round((day - start) / 86400000) + 1;
  }

  function keyForOffset(offset) {
    const now = new Date();
    const local = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    local.setDate(local.getDate() + offset);
    const y = local.getFullYear();
    const m = String(local.getMonth() + 1).padStart(2, '0');
    const d = String(local.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  global.Overprint = {
    getPuzzle, printProof, issueFor, keyForOffset, swapDistance,
    pixelBuffer, buffersMatch, INKS, INK_ALPHA, PROOF_SIZE, START_ISSUE, SHEETS
  };
})(window);
