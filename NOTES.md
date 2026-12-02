# Notes — nonogram-solver-01-run-20261202

## Competition facts (official API + kit, verified 2 Dec 2026)

- Pot $150 over 50 places (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6, 6–8th
  $4, 9–11th $3, 12–26th $2, 27–50th $1). Entry free: API `entryFeeUsd`
  null, `entryFeesUsd` 0.00. No stake/deposit/API key.
- Objective program/v1: score = 100,000 per fully solved puzzle, max
  1,000,000; ties by smaller entry size, then earlier receipt. A reward
  needs a score strictly above the house baseline (line-guess 1.0.0).
- Runtime: Node 22, 1 CPU, 512 MB, one 60 s wall for all 10 instances, run
  twice — outputs must match byte for byte (work-counted budgets only).
- Repo cap 1 MiB total. Submissions: Force_Last, max 10/day, 20 total.
  `transcripts_required: false`, `min_authored_coverage: 0` in
  competition.yaml; `repo_created_after_open: true` (opens 2 Dec 12:00Z =
  19:00 WIB; deadline 4 Dec 12:00Z = 19:00 WIB).
- Puzzle mix per set: 2× 15–25, 2× 20–30, 2× 40–50, 4× 60–70 a side,
  planted at random and kept only when pure line solving cannot finish
  them. Practice fill density measured 0.51–0.60, average block ~2.

## Measured scores (kit grader, practice set)

- House baseline line-guess 1.0.0: **2,000 / 10,000** (solves i001, i003
  only), wall ~3.2 s per execution.
- This entry: **5,000 / 10,000** — solves i001, i002, i003, i004, i006;
  wall 16.0 s / 16.9 s per execution (grade-local, process driver), both
  executions identical.
- Per-instance direct runs: the five solved instances finish in 0.2–0.4 s
  each. The other five exhaust their work budgets unsolved (i005 44×43;
  i007 61×66; i008 60×67; i009 65×69; i010 65×68).

## Why the big four resist (measured, not guessed)

- Pure propagation decides almost nothing at ~51% density: 18 of 1,892
  cells on i005, 2 of 4,026 on i007, 4 of 4,420 on i010.
- Root probing (220 tightest cells, both values, seeded propagation) takes
  ~0.2 s and strikes almost nothing: i005 gains 4 cells in 1,077 probes;
  i007 gains 0 in a full 440-probe pass. Single-cell assumptions do not
  cascade at this density — the coupling only bites over line segments.
- Upgrade path for a v2 (resubmission is Force_Last, 10/day, 20 total, so
  a stronger solver can replace this entry any time before the deadline):
  row-by-row DFS over whole-line placements with per-column automaton
  feasibility (pbnsolve-style), or depth-2 probing on the tightest line.
  Either is a rewrite of the search layer; the DP line solver and the
  I/O shell carry over unchanged.

## Submit checklist

1. Create the GitHub repo **after** the open (2 Dec 12:00Z) named
   `deelyy78/makefun-nonogram-solver` (README badges point there), with
   this tree: LICENSE, NOTES.md, README.md, main.ts.
2. Set the repo About: website = the bounty page
   https://make.fun/bounty/nonogram-solver-01-run-20261202 and topic
   `makefun` (the checkers/pika branding lesson).
3. Verify remote blob SHAs equal local `git hash-object` for all 4 files.
4. Submit via the kit CLI from the side chat with the committed SHA; no
   transcript bundle (transcripts not required for this competition).
5. Log submission ID + claim code to ~/workspace/makefun/entries-log.md.
