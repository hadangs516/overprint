/* Overprint — the interface. */
(function () {
  'use strict';

  const P = window.Overprint;
  const $ = (sel) => document.querySelector(sel);

  const STORE = 'overprint.results.v1';
  const PAPER = '#f7f3ea';

  const state = {
    puzzle: null,
    dateKey: null,
    order: null,
    picked: null,
    moves: 0,
    solved: false,
    hintUsed: false,
    showDiff: false,
    viewingOffset: 0
  };

  const targetCanvas = $('#targetCanvas');
  const pressCanvas = $('#pressCanvas');
  const diffCanvas = $('#diffCanvas');

  function results() {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}'); }
    catch (e) { return {}; }
  }
  function saveResult(dateKey, data) {
    const all = results();
    all[dateKey] = data;
    localStorage.setItem(STORE, JSON.stringify(all));
  }

  function drawSheetPreview(canvas, sheet) {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = P.INK_ALPHA;
    ctx.fillStyle = sheet.ink.hex;
    ctx.beginPath();
    const pts = sheet.shape.pts;
    ctx.moveTo(pts[0][0] * size, pts[0][1] * size);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * size, pts[i][1] * size);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function renderStack(focusIndex) {
    const list = $('#sheetList');
    list.innerHTML = '';
    state.order.forEach((sheetId, i) => {
      const sheet = state.puzzle.sheets[sheetId];
      const li = document.createElement('li');
      li.className = 'sheet-row';
      if (state.picked === i) li.classList.add('picked');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sheet';
      btn.draggable = true;
      btn.dataset.index = String(i);
      btn.setAttribute('aria-pressed', state.picked === i ? 'true' : 'false');
      btn.setAttribute('aria-label',
        `Sheet ${i + 1} of 5, ${sheet.ink.name} ink, ${sheet.shape.kind}. ` +
        (state.picked === i ? 'Picked. Choose another sheet to swap with it.' : 'Press Enter to pick this sheet.'));

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1);

      const canvas = document.createElement('canvas');
      canvas.width = 88; canvas.height = 88;
      canvas.className = 'thumb';
      drawSheetPreview(canvas, sheet);

      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = `${sheet.ink.name} · ${sheet.shape.kind}`;

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = sheet.ink.hex;

      btn.append(num, canvas, label, swatch);
      btn.addEventListener('click', () => pick(i));
      btn.addEventListener('keydown', (ev) => onSheetKey(ev, i));
      btn.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('text/plain', String(i));
        ev.dataTransfer.effectAllowed = 'move';
        li.classList.add('dragging');
      });
      btn.addEventListener('dragend', () => li.classList.remove('dragging'));
      li.addEventListener('dragover', (ev) => { ev.preventDefault(); li.classList.add('over'); });
      li.addEventListener('dragleave', () => li.classList.remove('over'));
      li.addEventListener('drop', (ev) => {
        ev.preventDefault();
        li.classList.remove('over');
        const from = Number(ev.dataTransfer.getData('text/plain'));
        if (Number.isFinite(from) && from !== i) swap(from, i);
      });

      li.append(btn);
      list.append(li);
    });
    if (typeof focusIndex === 'number') {
      const target = list.querySelector(`.sheet[data-index="${focusIndex}"]`);
      if (target) target.focus();
    }
  }

  function onSheetKey(ev, i) {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      pick(i);
    } else if (ev.key === 'ArrowUp' && i > 0) {
      ev.preventDefault();
      swap(i, i - 1);
      focusSheet(i - 1);
    } else if (ev.key === 'ArrowDown' && i < state.order.length - 1) {
      ev.preventDefault();
      swap(i, i + 1);
      focusSheet(i + 1);
    }
  }

  function focusSheet(i) {
    const btn = document.querySelector(`.sheet[data-index="${i}"]`);
    if (btn) btn.focus();
  }

  function pick(i) {
    if (state.solved) return;
    if (state.picked === null) {
      state.picked = i;
      setStatus(`Sheet ${i + 1} picked. Choose the sheet to swap it with.`);
      renderStack(i);
      return;
    }
    if (state.picked === i) {
      state.picked = null;
      setStatus('Pick cancelled.');
      renderStack(i);
      return;
    }
    swap(state.picked, i);
  }

  function swap(a, b) {
    if (state.solved) return;
    const order = state.order.slice();
    [order[a], order[b]] = [order[b], order[a]];
    state.order = order;
    window.__op_order = order;
    state.picked = null;
    state.moves += 1;
    $('#moves').textContent = String(state.moves);
    renderStack(b);
    updatePress();
  }

  function mismatchShare(mine, target) {
    let bad = 0;
    for (let i = 0; i < mine.length; i += 4) {
      const d = Math.abs(mine[i] - target[i]) + Math.abs(mine[i + 1] - target[i + 1]) +
                Math.abs(mine[i + 2] - target[i + 2]);
      if (d > 16) bad++;
    }
    return bad / (mine.length / 4);
  }

  function updatePress() {
    const ctx = pressCanvas.getContext('2d');
    P.printProof(state.puzzle.sheets, state.order, ctx, pressCanvas.width, PAPER);

    const target = P.pixelBuffer(state.puzzle.sheets, state.puzzle.solution);
    const mine = P.pixelBuffer(state.puzzle.sheets, state.order);
    const matched = P.buffersMatch(mine, target);

    if (state.showDiff) drawDiff();

    if (matched && !state.solved) {
      win();
      return;
    }
    if (!matched && !state.solved) {
      if (state.moves === 0) {
        $('#pressNote').textContent = '· not printed yet';
      } else {
        const share = Math.round(mismatchShare(mine, target) * 100);
        $('#pressNote').textContent = share <= 1
          ? '· almost there'
          : `· ${share}% of the sheet is off`;
      }
    }
  }

  function drawDiff() {
    const size = diffCanvas.width;
    const ctxA = document.createElement('canvas');
    ctxA.width = ctxA.height = size;
    const a = ctxA.getContext('2d', { willReadFrequently: true });
    P.printProof(state.puzzle.sheets, state.order, a, size, '#ffffff');
    const mine = a.getImageData(0, 0, size, size).data;
    P.printProof(state.puzzle.sheets, state.puzzle.solution, a, size, '#ffffff');
    const target = a.getImageData(0, 0, size, size).data;

    const ctx = diffCanvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 247; img.data[i + 1] = 243; img.data[i + 2] = 234; img.data[i + 3] = 190;
    }
    for (let i = 0; i < mine.length; i += 4) {
      const d = Math.abs(mine[i] - target[i]) + Math.abs(mine[i + 1] - target[i + 1]) +
                Math.abs(mine[i + 2] - target[i + 2]);
      if (d > 12) {
        const px = (i / 4) % size;
        const py = Math.floor((i / 4) / size);
        const tooMuchInk = mine[i] + mine[i + 1] + mine[i + 2] < target[i] + target[i + 1] + target[i + 2];
        // two cues, not one: a filled patch for "too little ink" and a diagonal
        // hatch for "too much ink", so the difference survives colour-blindness
        const hatched = ((px + py) % 9) < 4;
        if (tooMuchInk) {
          img.data[i] = 0; img.data[i + 1] = 120; img.data[i + 2] = 140;
          img.data[i + 3] = hatched ? 235 : 90;
        } else {
          img.data[i] = 200; img.data[i + 1] = 40; img.data[i + 2] = 60;
          img.data[i + 3] = 232;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function setStatus(text) {
    $('#status').textContent = text;
  }

  function win() {
    state.solved = true;
    saveResult(state.dateKey, { moves: state.moves, par: state.puzzle.par, solvedAt: Date.now() });
    updateStreak();
    $('#winText').textContent =
      `Matched in ${state.moves} swap${state.moves === 1 ? '' : 's'} (par ${state.puzzle.par}). ` +
      `${state.hintUsed ? 'One hint used.' : 'No hints.'}`;
    const dialog = $('#winDialog');
    dialog.hidden = false;
    $('#winShare').hidden = false;
    $('#shareBtn').hidden = false;
    $('#winShare').focus();
    setStatus(`Solved in ${state.moves} swaps.`);
    $('#pressNote').textContent = '· proof matched';
  }

  function shareText() {
    const issue = P.issueFor(state.dateKey);
    const keys = { vermilion: '🟥', saffron: '🟨', cobalt: '🟦', violet: '🟪', viridian: '🟩', rose: '🩷', ochre: '🟧' };
    const grid = state.puzzle.solution.map(id => keys[state.puzzle.sheets[id].ink.name] || '⬛').join('');
    return `Overprint #${issue}: ${state.moves} swaps (par ${state.puzzle.par})\n${grid}`;
  }

  async function copyShare() {
    const text = shareText();
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Result copied to the clipboard.');
    } catch (e) {
      setStatus('Copy failed — select the text: ' + text);
    }
  }

  function updateStreak() {
    const all = results();
    let streak = 0;
    for (let i = 0; ; i++) {
      const key = P.keyForOffset(-i);
      if (all[key] && all[key].solvedAt) streak++;
      else break;
    }
    const parts = [];
    parts.push(streak > 0 ? `${streak}-day streak` : 'No streak yet');
    const today = results()[state.dateKey];
    if (today) parts.push(`today solved in ${today.moves}`);
    $('#streak').textContent = parts.join(' · ');
  }

  function renderArchive() {
    const list = $('#archiveList');
    list.innerHTML = '';
    const all = results();
    let shown = 0;
    for (let i = 1; i <= 30 && shown < 14; i++) {
      const key = P.keyForOffset(state.viewingOffset - i);
      if (P.issueFor(key) < 1) continue;
      shown++;
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'archive-item';
      const issue = P.issueFor(key);
      const done = all[key] && all[key].solvedAt;
      btn.innerHTML = `<span class="issue">#${issue}</span><span class="date">${key}</span>` +
        `<span class="mark" aria-hidden="true">${done ? '✓' : ''}</span>`;
      btn.setAttribute('aria-label',
        `Issue ${issue}, ${key}${done ? ', solved in ' + all[key].moves + ' swaps' : ', not solved'}`);
      btn.addEventListener('click', () => load(key, i));
      li.append(btn);
      list.append(li);
    }
  }

  function load(dateKey, offset) {
    state.viewingOffset = 0;
    state.dateKey = dateKey;
    state.puzzle = P.getPuzzle(dateKey);
    state.order = state.puzzle.startOrder.slice();
    state.picked = null;
    state.moves = 0;
    state.solved = false;
    state.hintUsed = false;
    state.showDiff = false;
    $('#issueNo').textContent = String(P.issueFor(dateKey));
    $('#issueDate').textContent = dateKey;
    $('#moves').textContent = '0';
    $('#par').textContent = String(state.puzzle.par);
    $('#hintBtn').textContent = 'Hint (1)';
    $('#hintBtn').disabled = false;
    $('#diffBtn').setAttribute('aria-pressed', 'false');
    $('#diffKey').hidden = true;
    diffCanvas.style.opacity = '0';
    $('#shareBtn').hidden = true;
    $('#winDialog').hidden = true;
    $('#pressNote').textContent = '';
    setStatus('');

    // exposed for the test harness and for anyone who wants to inspect today's proof
    window.__op_puzzle = state.puzzle;
    window.__op_order = state.order;

    const ctx = targetCanvas.getContext('2d');
    P.printProof(state.puzzle.sheets, state.puzzle.solution, ctx, targetCanvas.width, PAPER);
    renderStack();
    updatePress();
    updateStreak();
    renderArchive();
    if (state.puzzle.candidates > 1) {
      setStatus('Note: this proof has more than one matching order. Any match counts.');
    }
  }

  function hint() {
    if (state.solved || state.hintUsed) return;
    const sol = state.puzzle.solution;
    const cur = state.order;
    // find a sheet that sits in the wrong place relative to another
    let msg = '';
    for (let a = 0; a < sol.length && !msg; a++) {
      for (let b = a + 1; b < sol.length && !msg; b++) {
        const above = sol[a], below = sol[b];
        const ia = cur.indexOf(above), ib = cur.indexOf(below);
        if (ia > ib) {
          msg = `Sheet ${ia + 1} (${state.puzzle.sheets[above].ink.name}) is printed above ` +
                `sheet ${ib + 1} (${state.puzzle.sheets[below].ink.name}), not below it.`;
        }
      }
    }
    state.hintUsed = true;
    $('#hintBtn').disabled = true;
    $('#hintBtn').textContent = 'Hint used';
    setStatus(msg || 'The stack order is already right — press Print.');
  }

  function init() {
    const today = P.keyForOffset(0);
    load(today, 0);

    $('#printBtn').addEventListener('click', updatePress);
    $('#diffBtn').addEventListener('click', () => {
      state.showDiff = !state.showDiff;
      $('#diffBtn').setAttribute('aria-pressed', state.showDiff ? 'true' : 'false');
      $('#diffKey').hidden = !state.showDiff;
      diffCanvas.style.opacity = state.showDiff ? '1' : '0';
      if (state.showDiff) updatePress();
    });
    $('#hintBtn').addEventListener('click', hint);
    $('#shareBtn').addEventListener('click', copyShare);
    $('#winShare').addEventListener('click', copyShare);
    $('#winClose').addEventListener('click', () => {
      $('#winDialog').hidden = true;
      $('#printBtn').focus();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !$('#winDialog').hidden) {
        $('#winDialog').hidden = true;
        $('#printBtn').focus();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
