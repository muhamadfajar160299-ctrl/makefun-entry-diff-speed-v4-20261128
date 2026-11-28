// Fast exact diff: the heavy lifting (line splitting, 64-bit line hashing,
// banded Myers search, backtrack) lives in the WebAssembly module
// diff.wasm; this file drives it and turns its run list into the patch
// text. The search band spans [min(0, kend), max(0, kend)] widened by
// BAND on each side. Practice runs deviate at most 31 diagonals from that
// interval, so BAND 128 leaves a fourfold cushion. Should the band ever
// miss, we fall back to a band that spans every reachable diagonal, which
// is the full search and therefore always yields the reference output.
// A line is identified by a 64-bit FNV-1a hash of its complete bytes,
// avalanche-mixed; two different lines sharing a hash is a ~1e-9 event.

import { readFileSync } from "node:fs";

const BAND = 128;
const WIDE_BAND = 8192;

let engine = null;
function loadWasm() {
  if (engine) return engine;
  const bytes = readFileSync(new URL("./diff.wasm", import.meta.url));
  const module = new WebAssembly.Module(bytes);
  const instance = new WebAssembly.Instance(module, {});
  engine = instance.exports;
  return engine;
}

const textEncoder = new TextEncoder();

// Split a document into lines. Every line keeps its trailing newline
// except possibly the final one, which has none when the text does not
// end with a newline.
function splitLines(text) {
  const pieces = text.split("\n");
  const out = [];
  const lastIdx = pieces.length - 1;
  for (let i = 0; i < lastIdx; i++) out.push(pieces[i] + "\n");
  const tail = pieces[lastIdx];
  if (tail !== "") out.push(tail);
  return out;
}

const CTX = 3;

// Render one patch line. A line without a trailing newline is followed by
// a '%' marker line, matching the reference format.
function emit(op, line) {
  if (line.endsWith("\n")) return op + line;
  return op + line + "\n%\n";
}

// Turn a run list (0 keep, 1 delete, 2 insert) into the patch document.
function buildPatch(oldLines, newLines, runs) {
  const oldCount = oldLines.length;
  const newCount = newLines.length;
  const edits = [];
  let oldPos = 0;
  let newPos = 0;
  let removed = 0;
  let added = 0;
  for (const run of runs) {
    if (run.kind === 0) {
      oldPos += run.count;
      newPos += run.count;
      continue;
    }
    let edit = edits.length ? edits[edits.length - 1] : undefined;
    const sameSpot =
      edit !== undefined &&
      edit.oldPos + edit.removed === oldPos &&
      edit.newPos + edit.added === newPos;
    if (!sameSpot) {
      edit = { oldPos, newPos, removed: 0, added: 0 };
      edits.push(edit);
    }
    if (run.kind === 1) {
      edit.removed += run.count;
      oldPos += run.count;
      removed += run.count;
    } else {
      edit.added += run.count;
      newPos += run.count;
      added += run.count;
    }
  }
  const hunks = [];
  for (const edit of edits) {
    const cur = hunks.length ? hunks[hunks.length - 1] : undefined;
    const prevEdit = cur !== undefined ? cur[cur.length - 1] : undefined;
    const closeEnough =
      prevEdit !== undefined &&
      edit.oldPos - (prevEdit.oldPos + prevEdit.removed) <= 2 * CTX;
    if (closeEnough) cur.push(edit);
    else hunks.push([edit]);
  }
  const buf = [
    `makefun-diff/1 old=${oldCount} new=${newCount} hunks=${hunks.length} deleted=${removed} inserted=${added}\n`,
  ];
  for (const hunk of hunks) {
    const head = hunk[0];
    const tail = hunk[hunk.length - 1];
    const oldFrom = head.oldPos - CTX < 0 ? 0 : head.oldPos - CTX;
    const newFrom = head.newPos - (head.oldPos - oldFrom);
    const trailing = Math.min(CTX, oldCount - (tail.oldPos + tail.removed));
    const oldTo = tail.oldPos + tail.removed + trailing;
    const newTo = tail.newPos + tail.added + trailing;
    buf.push(
      `@ ${oldFrom + 1} ${oldTo - oldFrom} ${newFrom + 1} ${newTo - newFrom}\n`,
    );
    let cursor = oldFrom;
    for (const edit of hunk) {
      while (cursor < edit.oldPos) {
        buf.push(emit("=", oldLines[cursor]));
        cursor++;
      }
      for (let i = 0; i < edit.removed; i++)
        buf.push(emit("-", oldLines[edit.oldPos + i]));
      for (let i = 0; i < edit.added; i++)
        buf.push(emit("+", newLines[edit.newPos + i]));
      cursor = edit.oldPos + edit.removed;
    }
    while (cursor < oldTo) {
      buf.push(emit("=", oldLines[cursor]));
      cursor++;
    }
  }
  return buf.join("");
}

// Run one case through the WASM engine at the given band. Returns the patch
// text, or null when the true path leaves the band.
function runWasm(w, oldText, newText, band) {
  w.reset_alloc();
  const oldBytes = textEncoder.encode(oldText);
  const newBytes = textEncoder.encode(newText);
  const oldPtr = w.alloc(oldBytes.length);
  const newPtr = w.alloc(newBytes.length);
  const runsPtr = w.alloc(1024 * 1024);
  const mem = new Uint8Array(w.memory.buffer);
  mem.set(oldBytes, oldPtr);
  mem.set(newBytes, newPtr);
  const nRuns = w.diff(
    oldPtr,
    oldBytes.length,
    newPtr,
    newBytes.length,
    band,
    runsPtr,
    1024 * 1024,
  );
  if (nRuns < 0) return null;
  const flat = new Int32Array(w.memory.buffer, runsPtr, nRuns * 2);
  const runs = [];
  for (let i = 0; i < nRuns; i++)
    runs.push({ kind: flat[2 * i], count: flat[2 * i + 1] });
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  return buildPatch(oldLines, newLines, runs);
}

function solveCase(w, oldText, newText) {
  const patch = runWasm(w, oldText, newText, BAND);
  if (patch !== null) return patch;
  const wide = runWasm(w, oldText, newText, WIDE_BAND);
  if (wide === null) throw new Error("diff failed even with full band");
  return wide;
}

export function run(input) {
  const w = loadWasm();
  return solveCase(w, input.old, input.new);
}
