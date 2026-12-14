// Kip Break Arcade: Untangle Kip's Signal (circuit puzzle).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { GAME_CONFIGS, GAME_QUIPS, normalizeDifficulty } = inNode ? require('../catalog') : parts.catalog;
  const { registerGame } = inNode ? require('../registry') : parts.registry;
  const { buildMiniKipSvg } = inNode ? require('../kipSprites') : parts.kipSprites;
  const { ARCADE_ART } = inNode ? require('../art') : parts.art;

  // TUNING (pipe-puzzle curve). Every cleared board makes the next one harder in some way: a bigger
  // grid (`sizes`, indexed by boards cleared, last one repeats) or a longer live path to untangle.
  // The clock never exceeds its starting value, and the pay-back per board shrinks as the run goes on.
  const SIGNAL_TUNING = Object.freeze({
    easy: Object.freeze({ startSec: 50, pathStep: 0.5, sizes: Object.freeze([3, 3, 4, 4, 4, 5]), bonusSec: Object.freeze({ 3: 8, 4: 13, 5: 18 }) }),
    normal: Object.freeze({ startSec: 35, pathStep: 1, sizes: Object.freeze([3, 4, 5, 5, 5, 6]), bonusSec: Object.freeze({ 3: 5, 4: 8, 5: 12, 6: 16 }) }),
    hard: Object.freeze({ startSec: 30, pathStep: 1.5, sizes: Object.freeze([4, 5, 5, 6]), bonusSec: Object.freeze({ 4: 6, 5: 9, 6: 13 }) }),
  });

  function getSignalTimeBonus(size, difficulty = 'normal', boardsCleared = 0) {
    const table = SIGNAL_TUNING[normalizeDifficulty(difficulty)].bonusSec;
    const sizes = Object.keys(table).map(Number);
    const paid = table[size] || table[size < Math.min(...sizes) ? Math.min(...sizes) : Math.max(...sizes)];
    // one second less for every two boards, never below 60% of the starting rate
    return Math.max(Math.ceil(paid * 0.6), paid - Math.floor(Math.max(0, boardsCleared) / 2));
  }

  function getCircuitGridSizeForBoard(boardsCleared = 0, difficulty = 'normal') {
    const { sizes } = SIGNAL_TUNING[normalizeDifficulty(difficulty)];
    const dim = sizes[Math.min(sizes.length - 1, Math.max(0, Math.floor(Number(boardsCleared) || 0)))];
    return { rows: dim, cols: dim };
  }

  /** Fewest tiles the live path must visit on this board. */
  function getCircuitMinPath(boardsCleared = 0, difficulty = 'normal') {
    const diff = normalizeDifficulty(difficulty);
    const { rows, cols } = getCircuitGridSizeForBoard(boardsCleared, diff);
    const base = rows <= 3 ? cols + 1 : cols + 2;
    const grown = base + Math.floor(Math.max(0, boardsCleared) * SIGNAL_TUNING[diff].pathStep);
    return Math.min(grown, Math.floor(rows * cols * 0.55));
  }

  // =========================================================================
  // CIRCUIT PUZZLE LOGIC (Testable Pure Functions for Untangle Kip's Signal)
  // =========================================================================
  const TILE_BASE_PORTS = {
    straight: [1, 3],
    corner: [0, 1],
    tee: [3, 0, 1],
    cross: [0, 1, 2, 3],
  };

  function rotatePorts(ports, rot) {
    const r = ((rot % 4) + 4) % 4;
    return ports.map((p) => (p + r) % 4);
  }

  function getTilePorts(tile) {
    if (!tile) return [];
    const base = TILE_BASE_PORTS[tile.type] || TILE_BASE_PORTS.corner;
    return rotatePorts(base, tile.rot || 0);
  }

  function matchTileShape(dirsSet) {
    const dirs = Array.from(dirsSet).sort((a, b) => a - b);
    if (dirs.length >= 4) return { type: 'cross', rot: 0 };
    if (dirs.length === 3) {
      for (let r = 0; r < 4; r++) {
        const rp = rotatePorts(TILE_BASE_PORTS.tee, r).sort((a, b) => a - b);
        if (rp[0] === dirs[0] && rp[1] === dirs[1] && rp[2] === dirs[2]) {
          return { type: 'tee', rot: r };
        }
      }
    }
    if (dirs.length === 2) {
      if ((dirs[0] + 2) % 4 === dirs[1]) {
        return { type: 'straight', rot: dirs[0] === 0 ? 1 : 0 };
      }
      for (let r = 0; r < 4; r++) {
        const rp = rotatePorts(TILE_BASE_PORTS.corner, r).sort((a, b) => a - b);
        if (rp[0] === dirs[0] && rp[1] === dirs[1]) {
          return { type: 'corner', rot: r };
        }
      }
    }
    const only = dirs[0] ?? 1;
    return { type: 'straight', rot: only === 0 || only === 2 ? 1 : 0 };
  }

  function evaluateCircuitPower(grid) {
    const rows = grid.length;
    const cols = rows ? grid[0].length : 0;
    const startR = Math.floor(rows / 2);
    const startC = 0;
    const endR = Math.floor(rows / 2);
    const endC = cols - 1;
    const poweredCells = new Set();

    if (!rows || !cols) return { poweredCells, solved: false };
    const startPorts = getTilePorts(grid[startR][startC]);
    if (!startPorts.includes(3)) {
      return { poweredCells, solved: false };
    }

    const queue = [[startR, startC]];
    poweredCells.add(`${startR},${startC}`);
    const deltas = [
      [-1, 0, 2],
      [0, 1, 3],
      [1, 0, 0],
      [0, -1, 1],
    ];

    while (queue.length) {
      const [r, c] = queue.shift();
      const ports = getTilePorts(grid[r][c]);
      for (const p of ports) {
        const [dr, dc, opp] = deltas[p];
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const key = `${nr},${nc}`;
        if (poweredCells.has(key)) continue;
        const nPorts = getTilePorts(grid[nr][nc]);
        if (nPorts.includes(opp)) {
          poweredCells.add(key);
          queue.push([nr, nc]);
        }
      }
    }

    const endPorts = getTilePorts(grid[endR][endC]);
    const solved = poweredCells.has(`${endR},${endC}`) && endPorts.includes(1);
    return { poweredCells, solved };
  }

  function generateCircuitPuzzle(rows = 5, cols = 5, rng = Math.random, minPath = 0) {
    const midR = Math.floor(rows / 2);
    const floorLen = rows <= 3 ? cols + 1 : cols + 2;
    let path = null;
    for (let attempt = 0; attempt < 200 && !path; attempt++) {
      // a long target that keeps failing is relaxed, and each search is capped so it cannot stall
      const minLen = Math.max(floorLen, (minPath || floorLen) - Math.floor(attempt / 40));
      let budget = 1500;
      const visited = new Set([`${midR},0`]);
      const curPath = [[midR, 0]];
      const walk = (r, c) => {
        if (--budget < 0) return false;
        if (r === midR && c === cols - 1) return curPath.length >= minLen;
        const dirs = [
          [r, c + 1],
          [r - 1, c],
          [r + 1, c],
          [r, c - 1],
        ];
        for (let i = dirs.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = dirs[i];
          dirs[i] = dirs[j];
          dirs[j] = tmp;
        }
        for (const [nr, nc] of dirs) {
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const k = `${nr},${nc}`;
          if (visited.has(k)) continue;
          visited.add(k);
          curPath.push([nr, nc]);
          if (walk(nr, nc)) return true;
          curPath.pop();
          visited.delete(k);
        }
        return false;
      };
      if (walk(midR, 0)) path = curPath;
    }
    if (!path) {
      path = [];
      for (let c = 0; c < cols; c++) path.push([midR, c]);
    }

    const conns = Array.from({ length: rows }, () => Array.from({ length: cols }, () => new Set()));
    conns[midR][0].add(3);
    conns[midR][cols - 1].add(1);

    const dirBetween = (r1, c1, r2, c2) => {
      if (r2 === r1 - 1) return [0, 2];
      if (c2 === c1 + 1) return [1, 3];
      if (r2 === r1 + 1) return [2, 0];
      return [3, 1];
    };

    for (let i = 0; i < path.length - 1; i++) {
      const [r1, c1] = path[i];
      const [r2, c2] = path[i + 1];
      const [d1, d2] = dirBetween(r1, c1, r2, c2);
      conns[r1][c1].add(d1);
      conns[r2][c2].add(d2);
    }

    const pathSet = new Set(path.map(([r, c]) => `${r},${c}`));
    const fillerTypes = ['corner', 'straight', 'tee', 'corner'];

    const grid = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (__, c) => {
        if (pathSet.has(`${r},${c}`)) {
          const shape = matchTileShape(conns[r][c]);
          const offset = 1 + Math.floor(rng() * 3);
          return {
            type: shape.type,
            rot: (shape.rot + offset) % 4,
            solvedRot: shape.rot,
            onPath: true,
          };
        }
        const fType = fillerTypes[Math.floor(rng() * fillerTypes.length)];
        return {
          type: fType,
          rot: Math.floor(rng() * 4),
          solvedRot: 0,
          onPath: false,
        };
      })
    );

    if (evaluateCircuitPower(grid).solved) {
      grid[midR][0].rot = (grid[midR][0].rot + 1) % 4;
    }
    return grid;
  }

  // =========================================================================
  // GAME 3: UNTANGLE KIP'S SIGNAL (Growing grids and paths, shrinking time bonus)
  // =========================================================================
  function mountSignalUntangle({
    stageEl,
    prefs = {},
    onScore,
    onQuip,
    onFinish,
    audio,
    registerCleanup,
    registerPauseHandler,
  }) {
    const diff = normalizeDifficulty(prefs.difficulty);
    const liveGlow = (prefs.powerGlow || 'on') !== 'off';
    const isMint = (prefs.phosphorTheme || 'amber') === 'mint';
    const litColor = isMint ? '#6FE0A8' : '#FFBE55';
    const maxTime = SIGNAL_TUNING[diff].startSec;

    let boardsCleared = 0;
    let size = getCircuitGridSizeForBoard(boardsCleared, diff);
    let grid = generateCircuitPuzzle(size.rows, size.cols, Math.random, getCircuitMinPath(0, diff));
    let timeLeft = maxTime;
    let score = 0;
    let cursorR = Math.floor(size.rows / 2);
    let cursorC = 0;
    let finished = false;
    let paused = false;
    let transitioning = false;
    let timerId = null;

    // The board is built once per puzzle and then patched in place: rebuilding it on every clock tick
    // replaced the tile under the pointer mid-click, so some clicks did nothing.
    let builtGrid = null;
    let kipSolved = null;

    function tileView(tile, powered) {
      const col = Math.max(0, ['straight', 'corner', 'tee', 'cross'].indexOf(tile.type));
      const row = powered ? (isMint ? 2 : 1) : 0;
      return { viewBox: `${col * 48} ${row * 48} 48 48`, transform: `rotate(${(tile.spin ?? tile.rot) * 90}deg)` };
    }

    function buildBoard() {
      const tilePx = size.cols <= 3 ? 60 : size.cols === 4 ? 52 : size.cols === 5 ? 48 : 42;
      // Power enters and leaves on the middle row, which sits below centre on even grids.
      const rowShift = Math.floor(size.rows / 2) - (size.rows - 1) / 2;
      const tiles = grid.flatMap((row, r) =>
        row.map(
          (tile, c) => `<button type="button" class="arcade-circuit-tile" data-r="${r}" data-c="${c}" aria-label="Tile ${r + 1} ${c + 1}">
            <svg class="arcade-circuit-svg" aria-hidden="true"><image href="${ARCADE_ART.tiles.src}" width="192" height="144" /></svg>
          </button>`
        )
      );
      stageEl.innerHTML = `
        <div class="arcade-circuit-wrap">
          <div class="arcade-circuit-meta mono">
            <span class="pill" data-circuit-time></span>
            <span class="pill pill-neutral">GRID: ${size.rows}x${size.cols}</span>
            <span class="pill pill-neutral">BOARDS: ${boardsCleared}</span>
          </div>
          <div class="arcade-circuit-arena" style="--cols:${size.cols}; --rows:${size.rows}; --tile-base:${tilePx}px; --row-shift:${rowShift};">
            <div class="arcade-circuit-node is-source mono" style="color:${litColor};">PWR<br/>IN</div>
            <div class="arcade-circuit-board" role="grid" aria-label="Circuit grid">${tiles.join('')}</div>
            <div class="arcade-circuit-node is-kip"></div>
          </div>
        </div>
      `;
      builtGrid = grid;
      kipSolved = null;
      stageEl.querySelectorAll('.arcade-circuit-tile').forEach((btn) => {
        btn.addEventListener('click', () => {
          rotateCell(Number(btn.dataset.r), Number(btn.dataset.c));
        });
      });
    }

    function renderBoard() {
      if (builtGrid !== grid) buildBoard();
      const evalRes = evaluateCircuitPower(grid);
      const solved = evalRes.solved;
      const time = stageEl.querySelector('[data-circuit-time]');
      time.textContent = `TIME: ${timeLeft}s`;
      time.className = `pill ${timeLeft <= 12 ? 'pill-urgent' : 'pill-accent'}`;
      stageEl.querySelectorAll('.arcade-circuit-tile').forEach((btn) => {
        const r = Number(btn.dataset.r);
        const c = Number(btn.dataset.c);
        const isPowered = (liveGlow || solved) && evalRes.poweredCells.has(`${r},${c}`);
        btn.classList.toggle('is-powered', isPowered);
        btn.classList.toggle('is-cursor', r === cursorR && c === cursorC);
        const view = tileView(grid[r][c], isPowered);
        const svg = btn.firstElementChild;
        svg.setAttribute('viewBox', view.viewBox);
        svg.style.transform = view.transform;
      });
      if (kipSolved !== solved) {
        kipSolved = solved;
        const kip = stageEl.querySelector('.arcade-circuit-node.is-kip');
        kip.classList.toggle('is-solved', solved);
        kip.innerHTML = `${buildMiniKipSvg({ face: solved ? '^_^' : 'X_X', solved, size: 54, idPrefix: 'sigkip_' })}
          <div class="mono" style="font-size:9px; margin-top:2px;">KIP</div>`;
      }
    }

    function rotateCell(r, c) {
      if (finished || paused || transitioning) return;
      cursorR = r;
      cursorC = c;
      grid[r][c].spin = (grid[r][c].spin ?? grid[r][c].rot) + 1; // keeps the turn animating forwards
      grid[r][c].rot = (grid[r][c].rot + 1) % 4;
      audio.click();
      const res = evaluateCircuitPower(grid);
      renderBoard();
      if (res.solved) {
        transitioning = true;
        boardsCleared += 1;
        const pts = 90 + size.rows * 15 + timeLeft;
        score += pts;
        timeLeft = Math.min(maxTime, timeLeft + getSignalTimeBonus(size.cols, diff, boardsCleared - 1));
        onScore(score);
        audio.win();
        const pool = GAME_QUIPS.signal_untangle.milestone;
        onQuip(pool[Math.floor(Math.random() * pool.length)]);
        setTimeout(() => {
          if (finished) return;
          transitioning = false;
          size = getCircuitGridSizeForBoard(boardsCleared, diff);
          grid = generateCircuitPuzzle(size.rows, size.cols, Math.random, getCircuitMinPath(boardsCleared, diff));
          cursorR = Math.floor(size.rows / 2);
          cursorC = 0;
          renderBoard();
        }, 620);
      }
    }

    const onKeyDown = (e) => {
      if (finished || paused || transitioning) return;
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        cursorR = (cursorR - 1 + size.rows) % size.rows;
        renderBoard();
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        cursorR = (cursorR + 1) % size.rows;
        renderBoard();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        cursorC = (cursorC - 1 + size.cols) % size.cols;
        renderBoard();
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        cursorC = (cursorC + 1) % size.cols;
        renderBoard();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        rotateCell(cursorR, cursorC);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    renderBoard();

    timerId = setInterval(() => {
      if (finished || paused) return;
      timeLeft -= 1;
      if (timeLeft <= 0) {
        timeLeft = 0;
        finished = true;
        clearInterval(timerId);
        renderBoard();
        audio.coin();
        onFinish(score);
      } else {
        renderBoard();
      }
    }, 1000);

    registerPauseHandler?.((p) => {
      paused = Boolean(p);
    });

    registerCleanup(() => {
      finished = true;
      if (timerId) clearInterval(timerId);
      window.removeEventListener('keydown', onKeyDown);
    });
  }

  const api = {
    SIGNAL_TUNING,
    getSignalTimeBonus,
    getCircuitGridSizeForBoard,
    getCircuitMinPath,
    generateCircuitPuzzle,
    evaluateCircuitPower,
    mountSignalUntangle,
  };
  parts.signalUntangle = api;
  registerGame({ id: 'signal_untangle', config: GAME_CONFIGS.signal_untangle, create: (stageEl, opts) => mountSignalUntangle({ ...opts, stageEl }) });
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
