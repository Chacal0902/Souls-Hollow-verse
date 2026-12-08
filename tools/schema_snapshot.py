#!/usr/bin/env python3
"""Tira um "retrato" da forma dos documentos do sistema dnd5e (versão oficial),
lendo os compêndios-fonte do repositório foundryvtt/dnd5e.

Uso: python3 tools/schema_snapshot.py /caminho/para/dnd5e

Gera tools/lib/shape.json: para cada tipo de documento (Item:feat, Item:spell,
Actor:npc, Activity:attack, Effect, Advancement:ItemGrant...) o conjunto de
caminhos de campo conhecidos e os tipos JSON vistos em cada um. O build usa esse
arquivo para recusar campos inventados ou com tipo errado.
Requer PyYAML só para rodar este script (o build não precisa).
"""
import sys, json, glob, pathlib
import yaml

DYN = {"activities", "advancement", "ranges", "speeds", "amount", "spells", "flags"}


def tname(v):
    if v is None: return "null"
    if isinstance(v, bool): return "bool"
    if isinstance(v, (int, float)): return "number"
    if isinstance(v, str): return "string"
    if isinstance(v, list): return "list"
    return "object"


def walk(obj, path, out, kind):
    out.setdefault(kind, {}).setdefault(path, set()).add(tname(obj))
    if isinstance(obj, dict):
        for k, v in obj.items():
            if path.endswith(".flags") or path == "flags":
                continue
            seg = "*" if path.split(".")[-1] in DYN else k
            walk(v, f"{path}.{seg}" if path else seg, out, kind)
    elif isinstance(obj, list):
        for v in obj:
            walk(v, f"{path}[]", out, kind)


def main(root):
    out = {}
    files = glob.glob(f"{root}/packs/_source/*24/**/*.yml", recursive=True) + \
        glob.glob(f"{root}/packs/_source/monsters/**/*.yml", recursive=True)
    for f in files:
        d = yaml.safe_load(open(f))
        if not isinstance(d, dict) or "type" not in d:
            continue
        coll = "Actor" if d.get("prototypeToken") else ("Item" if "system" in d and d.get("type") in
               ("feat", "spell", "weapon", "equipment", "consumable", "loot", "tool", "race", "background",
                "class", "subclass", "container") else None)
        if not coll:
            continue
        docs = [(coll, d)] + [("Item", i) for i in d.get("items", [])]
        for c, doc in docs:
            sysd = doc.get("system", {})
            walk(sysd, "", out, f"{c}:{doc['type']}")
            acts = sysd.get("activities") or {}
            for a in (acts.values() if isinstance(acts, dict) else acts):
                walk(a, "", out, f"Activity:{a['type']}")
            advs = sysd.get("advancement") or {}
            for adv in (advs.values() if isinstance(advs, dict) else advs):
                walk(adv, "", out, f"Advancement:{adv['type']}")
            for e in doc.get("effects", []):
                walk({k: v for k, v in e.items() if k not in ("_stats", "_key")}, "", out, "Effect")
    res = {k: {p: sorted(t) for p, t in v.items()} for k, v in out.items()}
    dest = pathlib.Path(__file__).parent / "lib" / "shape.json"
    dest.write_text(json.dumps(res, indent=0, sort_keys=True))
    print(f"{len(files)} arquivos lidos; {len(res)} tipos; salvo em {dest}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../../ext/dnd5e")
