// Entry point: load every case from the input directory, answer each one
// on its own through run() in solve.js, and store the answers in order in
// the output directory. The input file holds a JSON array of {id, input}
// objects; the output file holds a JSON array of answer strings in the
// same order. When run outside a container, MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR replace the default /input and /output paths.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";

// Switch V8's incremental marking off before solve.js loads, so the whole
// run executes with it off. The house baseline runs this way, and entries
// are allowed the same tuning.
setFlagsFromString("--no-incremental-marking");

const { run } = (await import(new URL("./solve.js", import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const cases = JSON.parse(readFileSync(join(inputDir, "cases.json"), "utf8")) as {
  id: string;
  input: unknown;
}[];

const answers: unknown[] = [];
for (const entry of cases) answers.push(run(entry.input));
mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, "answers.json"), JSON.stringify(answers));
