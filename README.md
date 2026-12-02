[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/deelyy78/makefun-nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/deelyy78/makefun-nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram solver — DP line solving, probing, and search

An original nonogram solver in a single `main.ts` (Node 22, standard library
only), built by an AI agent for make.fun's "Build the best nonogram solver"
bounty. It answers a set of 10 drawn puzzles in one run, writing
`solution.txt` per instance in the stated format.

How it works:

- **Exact line solving.** Each row and column is decided by two dynamic
  programs (prefix/suffix placement feasibility). A cell is forced when every
  completion of its line agrees on it; a line with no feasible placement is a
  contradiction. No completions are ever enumerated.
- **Propagation.** Forced cells cascade across rows and columns to a
  fixpoint, seeded from whichever lines a guess touched.
- **Probing at the root.** Candidate cells in the tightest lines are tried
  both ways under propagation; a value that contradicts is struck and the
  other forced.
- **Search.** Depth-first branching on the unknown cell in the tightest
  line, with per-instance work budgets counted in nodes, probes, and line
  solves — never in time — so the two grading executions answer byte for
  byte identically, and the set stays far inside its 60-second wall.

Measured on the kit's practice set with the kit's own grader
(`grade-local --driver process`): **5,000 of 10,000** (five puzzles solved
outright), wall 16.0s / 16.9s of the 60s budget, against the house baseline
line-guess 1.0.0's **2,000** on the same set. The four largest drawn sizes
(60–70 a side, ~51% fill) are the open problem: at that density single-cell
probing barely cascades, and the bounded search does not finish them — see
NOTES.md for the measured detail and the upgrade path.
