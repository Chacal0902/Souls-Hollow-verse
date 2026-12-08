// Compila src/packs/<pack>/*.json em bancos LevelDB (packs/<pack>) com o CLI oficial do Foundry.
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import fs from "node:fs";
import path from "node:path";

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const src = path.join(root, "src", "packs");
const out = path.join(root, "packs");
fs.rmSync(out, { recursive: true, force: true });
for (const pack of fs.readdirSync(src)) {
  await compilePack(path.join(src, pack), path.join(out, pack), { log: false, recursive: false });
  console.log(`pack ${pack}: ok`);
}
