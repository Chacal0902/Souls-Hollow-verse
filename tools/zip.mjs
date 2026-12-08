// Monta dist/souls-hollow-verse.zip com module.json na raiz (formato que o Foundry instala).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
const zip = path.join(dist, "souls-hollow-verse.zip");
fs.rmSync(zip, { force: true });
const itens = ["module.json", "README.md", "CHANGELOG.md", "LICENSE", "scripts", "styles", "lang", "packs"];
execFileSync("zip", ["-r", "-q", zip, ...itens, "-x", "packs/*/LOCK", "packs/*/LOG*"], { cwd: root, stdio: "inherit" });
fs.copyFileSync(path.join(root, "module.json"), path.join(dist, "module.json"));
console.log(`zip: ${zip}`);
