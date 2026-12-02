// Nonogram solver: exact line solving by dynamic programming, constraint
// propagation across rows and columns, probing (each candidate cell tried
// both ways under propagation; a value that contradicts is struck and the
// other forced), and depth-first search over what probing cannot settle.
// Every limit is counted in work (line solves, probes, search nodes), never
// read from the clock, so two runs on the same set answer byte for byte.
//
// A set holds 10 instances; each instance's puzzle.txt gives "W H", then the
// row clues top to bottom, then the column clues left to right ("0" for a
// line with no filled cell). The answer for an instance is solution.txt: one
// line a row, '#' filled and '.' empty.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Work budgets, set per instance by its size (see the instance loop). They
// exist so a pathological draw degrades to a partial answer instead of an
// endless search, and so the whole set stays far inside its 60-second wall:
// the six smaller drawn sizes solve outright, and the largest get a bounded,
// still useful search. All counted in work, never in time.
// Cells probed per probing pass, tightest lines first.
const PROBE_CANDIDATES = 220;

// ---------------------------------------------------------------------------
// Line solving
//
// solveLine looks at one row or column: its length, its clue (the block
// lengths, in order) and the cells already known. Two dynamic programs walk
// the line from both ends over flat scratch tables:
//
//   pref[i][j] — blocks 0..j-1 can be placed inside cells [0, i)
//   suff[i][j] — blocks j..k-1 can be placed inside cells [i, n)
//
// A cell can stay filled only if some block placement covers it while the
// blocks before and after still fit; it can stay empty only if the blocks
// split around it. A cell that allows neither marks the line contradictory;
// a cell that allows exactly one state is forced to it. This decides every
// cell that all completions of the line agree on — the whole content of
// classical line solving — without enumerating the completions.
// ---------------------------------------------------------------------------

const MAXN = 72;
const MAXK = 40;
const pref = new Uint8Array((MAXN + 1) * (MAXK + 1));
const suff = new Uint8Array((MAXN + 2) * (MAXK + 2));
const badFill = new Int32Array(MAXN + 1);

// Returns null on contradiction, else the list of [index, state] the line
// forces. `cells` holds UNKNOWN/FILLED/EMPTY, length n; clue has k blocks.
function solveLine(cells, clue, meter) {
  meter.lines++;
  const n = cells.length;
  const k = clue.length;
  const P = MAXK + 1;
  const S = MAXK + 2;
  badFill[0] = 0;
  for (let i = 0; i < n; i++) badFill[i + 1] = badFill[i] + (cells[i] === EMPTY ? 1 : 0);
  const blockOk = (s, j) => badFill[s + clue[j]] - badFill[s] === 0;
  const canE = (i) => cells[i] !== FILLED;

  pref[0] = 1;
  for (let j = 1; j <= k; j++) pref[j] = 0;
  for (let i = 1; i <= n; i++) {
    pref[i * P] = pref[(i - 1) * P] && canE(i - 1) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      let ok = canE(i - 1) && pref[(i - 1) * P + j];
      const s = i - clue[j - 1];
      if (!ok && s >= 0 && blockOk(s, j - 1)) {
        ok = s === 0 ? j - 1 === 0 : canE(s - 1) && pref[(s - 1) * P + j - 1] === 1;
      }
      pref[i * P + j] = ok ? 1 : 0;
    }
  }
  if (!pref[n * P + k]) return null;

  suff[n * S + k] = 1;
  for (let j = 0; j < k; j++) suff[n * S + j] = 0;
  for (let i = n - 1; i >= 0; i--) suff[i * S + k] = canE(i) && suff[(i + 1) * S + k] ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const L = clue[j];
    for (let i = n - 1; i >= 0; i--) {
      let ok = canE(i) && suff[(i + 1) * S + j];
      const e = i + L;
      if (!ok && e <= n && blockOk(i, j)) {
        ok = e === n ? j + 1 === k : canE(e) && suff[(e + 1) * S + j + 1] === 1;
      }
      suff[i * S + j] = ok ? 1 : 0;
    }
  }

  // A cell can be filled exactly when a feasible placement covers it: walk
  // every placement the two programs jointly allow and mark its span on a
  // difference array. A cell can be empty exactly when the blocks split
  // around it: some prefix fits before it and the rest fit after it.
  const cover = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const L = clue[j];
    for (let s = 0; s + L <= n; s++) {
      const startOk = s === 0 ? j === 0 : canE(s - 1) && pref[(s - 1) * P + j] === 1;
      if (!startOk || !blockOk(s, j)) continue;
      const e = s + L;
      const endOk = e === n ? j + 1 === k : canE(e) && suff[(e + 1) * S + j + 1] === 1;
      if (endOk) { cover[s]++; cover[e]--; }
    }
  }
  const forced = [];
  let covered = 0;
  for (let i = 0; i < n; i++) {
    covered += cover[i];
    if (cells[i] !== UNKNOWN) continue;
    const fill = covered > 0;
    let empty = false;
    if (canE(i)) {
      for (let j = 0; j <= k && !empty; j++) empty = pref[i * P + j] === 1 && suff[(i + 1) * S + j] === 1;
    }
    if (!fill && !empty) return null;
    if (fill && !empty) forced.push([i, FILLED]);
    else if (empty && !fill) forced.push([i, EMPTY]);
  }
  return forced;
}

// ---------------------------------------------------------------------------
// Propagation, probing and search over one puzzle
// ---------------------------------------------------------------------------

function makeSolver(width, height, rowClues, colClues, meter) {
  const W = width;
  const H = height;
  // Slack of a line: cells beyond the tightest packing of its clue. A line
  // with little slack constrains its cells the most.
  const slack = (clue, len) =>
    clue.length === 0 ? len : len - (clue.reduce((a, b) => a + b, 0) + clue.length - 1);
  const rowSlack = rowClues.map((c) => slack(c, W));
  const colSlack = colClues.map((c) => slack(c, H));
  const rowCells = new Int8Array(W);
  const colCells = new Int8Array(H);

  // Push every forced cell of every queued line into the grid. `seeds` are
  // line indices (rows 0..H-1, then columns H..H+W-1) to start from; null
  // seeds every line. `unknown` is the grid's unknown-cell count on entry,
  // threaded through the search so no call rescans the grid. Returns
  // [status, unknown]: status 0 contradiction, 1 solved, 2 stuck.
  function propagate(grid, seeds, unknown) {
    const inQueue = new Uint8Array(H + W);
    const queue = [];
    const push = (line) => { if (!inQueue[line]) { queue.push(line); inQueue[line] = 1; } };
    if (seeds === null) {
      for (let y = 0; y < H; y++) push(y);
      for (let x = 0; x < W; x++) push(H + x);
    } else {
      for (const line of seeds) push(line);
    }
    while (queue.length > 0) {
      const line = queue.pop();
      inQueue[line] = 0;
      const isRow = line < H;
      const idx = isRow ? line : line - H;
      const clue = isRow ? rowClues[idx] : colClues[idx];
      const cells = isRow ? rowCells : colCells;
      const len = isRow ? W : H;
      for (let t = 0; t < len; t++) cells[t] = isRow ? grid[idx * W + t] : grid[t * W + idx];
      const forced = solveLine(cells, clue, meter);
      if (forced === null) return [0, unknown];
      for (const [t, state] of forced) {
        const pos = isRow ? idx * W + t : t * W + idx;
        if (grid[pos] === UNKNOWN) {
          grid[pos] = state;
          unknown--;
          push(isRow ? H + t : t);
        }
      }
    }
    return [unknown === 0 ? 1 : 2, unknown];
  }

  // Probe candidates: unknown cells in the tightest lines, in scan order.
  function probeCandidates(grid, limit) {
    const scored = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const pos = y * W + x;
        if (grid[pos] === UNKNOWN) scored.push([Math.min(rowSlack[y], colSlack[x]), pos]);
      }
    }
    scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return scored.slice(0, limit).map(([, pos]) => pos);
  }

  // Probing: try each candidate cell both ways on a copy, under propagation
  // seeded from that cell's two lines. A value that contradicts is struck:
  // the other value goes into the grid, the grid is re-propagated, and the
  // pass restarts. Returns propagate's status for the grid. Probing runs at
  // the search root only; deeper nodes propagate alone, seeded from the
  // branch cell, which keeps a node's cost near its own cascade.
  function probe(grid, seeds, unknownIn) {
    let [status, unknown] = propagate(grid, seeds, unknownIn);
    while (status === 2 && meter.probes < meter.probeCap) {
      const candidates = probeCandidates(grid, PROBE_CANDIDATES);
      let struck = false;
      for (const pos of candidates) {
        if (grid[pos] !== UNKNOWN) continue;
        const y = Math.floor(pos / W);
        const x = pos % W;
        for (const value of [FILLED, EMPTY]) {
          if (meter.probes >= meter.probeCap) break;
          meter.probes++;
          const trial = Int8Array.from(grid);
          trial[pos] = value;
          const [trialStatus] = propagate(trial, [y, H + x], unknown - 1);
          if (trialStatus === 0) {
            grid[pos] = value === FILLED ? EMPTY : FILLED;
            [status, unknown] = propagate(grid, [y, H + x], unknown - 1);
            if (status !== 2) return [status, unknown];
            struck = true;
            break;
          }
        }
        if (struck) break;
      }
      if (!struck) break;
    }
    return [status, unknown];
  }

  // The unknown cell in the tightest line; ties go to the cell whose row and
  // column already hold more decided neighbours.
  function branchCell(grid) {
    let best = -1;
    let bestKey = Infinity;
    let bestTie = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const pos = y * W + x;
        if (grid[pos] !== UNKNOWN) continue;
        const key = Math.min(rowSlack[y], colSlack[x]);
        let tie = 0;
        if (x > 0 && grid[pos - 1] !== UNKNOWN) tie++;
        if (x + 1 < W && grid[pos + 1] !== UNKNOWN) tie++;
        if (y > 0 && grid[pos - W] !== UNKNOWN) tie++;
        if (y + 1 < H && grid[pos + W] !== UNKNOWN) tie++;
        if (key < bestKey || (key === bestKey && tie > bestTie)) {
          best = pos; bestKey = key; bestTie = tie;
        }
      }
    }
    return best;
  }

  function search(grid, seeds, depth, unknown) {
    const [status, left] = depth === 0 ? probe(grid, seeds, unknown) : propagate(grid, seeds, unknown);
    if (status === 0) return null;
    if (status === 1) return grid;
    if (meter.nodes >= meter.nodeCap || meter.probes >= meter.probeCap || meter.lines > meter.lineCap) return null;
    meter.nodes++;
    const cell = branchCell(grid);
    if (cell < 0) return grid;
    const y = Math.floor(cell / W);
    const x = cell % W;
    for (const value of [FILLED, EMPTY]) {
      const next = Int8Array.from(grid);
      next[cell] = value;
      const solved = search(next, [y, H + x], depth + 1, left - 1);
      if (solved !== null) return solved;
    }
    return null;
  }

  return { search: (grid) => search(grid, null, 0, grid.length) };
}

// ---------------------------------------------------------------------------
// Instances
// ---------------------------------------------------------------------------

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const { width, height, rows, cols } = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  // Per-instance work caps by size class: the smaller drawn sizes solve
  // outright well inside theirs; the largest (60-70 a side) get a bounded
  // search that keeps the set's total work — and so its wall — in budget.
  const cells = width * height;
  const meter = cells <= 600
    ? { nodes: 0, lines: 0, probes: 0, nodeCap: 30000, probeCap: 20000, lineCap: 25000000 }
    : cells <= 2100
      ? { nodes: 0, lines: 0, probes: 0, nodeCap: 3000, probeCap: 12000, lineCap: 25000000 }
      : { nodes: 0, lines: 0, probes: 0, nodeCap: 1500, probeCap: 6000, lineCap: 25000000 };
  const solver = makeSolver(width, height, rows, cols, meter);
  const start = new Int8Array(width * height);
  const solved = solver.search(start);
  // An unsolved instance still answers in format: the probed partial grid
  // (search worked `start` in place before branching), its unknown cells
  // written empty.
  const grid = solved ?? start;
  const out = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) row += grid[y * width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), out.join('\n') + '\n');
}
