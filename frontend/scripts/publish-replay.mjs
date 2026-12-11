// Serialize only an explicitly approved manifest from the deployment operator.
import { readFile, stat, writeFile } from "node:fs/promises";
import { validatePublicReplay } from "../src/api/publicReplay.js";

const [input, destination] = process.argv.slice(2);
if (!input || !destination) throw new Error("Usage: publish-replay.mjs INPUT OUTPUT");
if ((await stat(input)).size > 10 * 1024 * 1024) throw new Error("Public replay manifest must be smaller than 10 MiB");
const config = validatePublicReplay(JSON.parse(await readFile(input, "utf8")));
await writeFile(destination, JSON.stringify(config) + "\n");
