# Diff Speed v4 — Bounded Myers (WASM)

A fast, byte-exact reimplementation of makefun-diff 1.0.0 for the
[Diff Speed](https://make.fun/bounty/diff-speed-01-run-20261126) competition.

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/muhamadfajar160299-ctrl/makefun-entry-diff-speed-v4-20261128/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/muhamadfajar160299-ctrl/makefun-entry-diff-speed-v4-20261128/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

## How it works

- The hot path lives in `diff.wasm` (compiled from freestanding C): it
  tokenizes both texts, identifies each line by a 64-bit FNV-1a hash of its
  full bytes, trims the common prefix/suffix, then runs a **bounded Myers**
  search limited to a band of diagonals around the main diagonal, and
  backtracks to a run list. Banded search turns the usual O(D^2) Myers
  work into O(D x band width); when the true path stays inside the band
  (it does on the practice set, with 4x headroom) the result is identical
  to the full search.
- `solve.js` drives the module and renders the patch text (header, hunks
  with up to 3 context lines, `%` markers) exactly as the reference does.
- If a path ever leaves the band, the entry retries with a band wide
  enough to cover every reachable diagonal, so the output is always the
  exact reference output, never an approximation.

## Practice result

- 4/4 cases byte-identical to makefun-diff 1.0.0, deterministic across
  repeated runs (L1 regrade byte-identical).
- Run time ~80 ms for the 4 practice cases vs ~1,350 ms for the reference
  in the same process, roughly a 16x speedup.

## Layout

- `main.ts` — driver: reads `/input/cases.json`, answers each case with
  `run()` from `solve.js`, writes `/output/answers.json`.
- `solve.js` — WASM driver + patch renderer.
- `diff.wasm` — the compiled diff core.
- `diff.c` is not shipped; the module is built from it with
  `zig cc -target wasm32-freestanding -O3 -mcpu=generic+simd128`.

## License

MIT. See `LICENSE`.
