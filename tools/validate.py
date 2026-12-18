#!/usr/bin/env python3
"""Confere os documentos gerados em src/packs contra a forma real dos documentos do
dnd5e (tools/lib/shape.json): campos inventados e tipos JSON errados viram erro.
Também confere se todo @UUID e todo uuid de concessão aponta para algo que existe."""
import glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from schema_snapshot import walk

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHAPE = json.load(open(os.path.join(ROOT, "tools", "lib", "shape.json")))
SRD = {v[0] for v in json.load(open(os.path.join(ROOT, "tools", "lib", "spells24.json"))).values()}
# caminhos que o dnd5e aceita mas que os exemplos do SRD não usam
EXTRA_OK = {"Activity:*": {"consumption.scaling.max", "target.template.size", "target.template.count",
            "target.template.width", "target.template.height", "duration.special", "duration.value",
            "img", "spell.level", "healing.scaling.mode", "healing.scaling.formula",
            "damage.parts[].scaling.mode", "visibility.level.min", "damage.parts[].scaling.formula", "enchant.identifier"}}


MIDI_ACT_OK = {"useConditionText", "effectConditionText", "midiProperties", "triggeredActivityId",
               "triggeredActivityTargets", "triggeredActivityConditionText", "triggeredActivityConsume",
               "triggeredActivityConfigure", "chooseEffects", "magicEffect", "magicDamage", "ignoreTraits"}
# chaves de efeito do MidiQOL usadas pelo módulo (conferidas no FLAGS.md do MidiQOL 14)
MIDI_FLAGS = [
    r"optional\.\w+\.(label|count|countAlt|activation|force|acOnHit|acOnAttack|criticalDamage)",
    r"optional\.\w+\.(damage|attack|save|check|skill)\.(all|mwak|rwak|msak|rsak|str|dex|con|int|wis|cha)",
    r"optional\.\w+\.(save|check|skill|attack)\.fail\.(all|str|dex|con|int|wis|cha)",
    r"(advantage|disadvantage)\.(attack|save|check|skill)\.(all|mwak|rwak|msak|rsak|str|dex|con|int|wis|cha)",
    r"(advantage|disadvantage)\.concentration",
    r"grants\.(advantage|disadvantage)\.attack\.(all|mwak|rwak|msak|rsak)",
    r"(semiSuperSaver|superSaver|magicResistance)\.(all|str|dex|con|int|wis|cha)",
    r"uncanny-dodge", r"actions\.reactionsMax", r"range\.(mwak|rwak|msak|rsak)",
]


BASE_ACT = {"activation", "consumption", "description", "duration", "effects", "range", "target", "uses",
            "visibility", "name", "img", "sort", "flags", "_id", "type", "behaviors"}


def check(kind, obj, errs, where):
    out = {}
    walk(obj, "", out, kind)
    shape = SHAPE.get(kind)
    if shape is None:
        errs.append(f"{where}: tipo desconhecido {kind}")
        return
    extra = EXTRA_OK.get(kind.split(":")[0] + ":*", set())
    for path, types in out.get(kind, {}).items():
        if path in extra:
            continue
        # campos do MidiQOL nas atividades (o dnd5e descarta quando o MidiQOL não está ativo)
        if kind.startswith("Activity:") and (path in ("useConditionText", "effectConditionText") or
                                             path.split(".")[0] == "midiProperties"):
            if path.split(".")[-1].rstrip("[]") in MIDI_ACT_OK:
                continue
        # escalas de dado em qualquer nível
        if re.fullmatch(r"configuration\.scale\.\d+\.(number|faces|modifiers|value)", path) and kind == "Advancement:ScaleValue":
            continue
        if path not in shape and kind.startswith("Activity:") and path.split(".")[0].split("[")[0] in BASE_ACT and \
                any(path in SHAPE[k] for k in SHAPE if k.startswith("Activity:")):
            continue
        if path not in shape and kind.startswith("Item:") and path.startswith("uses.") and path in SHAPE["Item:feat"]:
            continue
        if path not in shape:
            # aceita filhos de caminhos que no SRD são só null/objeto vazio
            parent = path.rsplit(".", 1)[0] if "." in path else ""
            if parent in shape and set(shape[parent]) & {"null", "object"} and parent.split(".")[-1] in (
                    "flags", "value", "scale"):
                continue
            errs.append(f"{where}: campo desconhecido {kind} '{path}'")
            continue
        bad = set(types) - set(shape[path]) - {"null"}
        if bad and not (bad == {"number"} and "string" in shape[path]):
            errs.append(f"{where}: {kind} '{path}' com tipo {sorted(bad)} (esperado {shape[path]})")


def fases_de(d):
    return ((d.get("flags") or {}).get("souls-hollow-verse") or {}).get("fases", {}).get("lista", [])


def check_fases(docs, errs):
    """Fases de chefe: remover só nomes que existem, gatilhos válidos."""
    for f, d in docs:
        nomes = {i["name"] for i in d.get("items", [])}
        criados = set()
        for fase in fases_de(d):
            g = fase.get("gatilho", {})
            if g.get("tipo") not in ("pv", "zero", "manual") or (g["tipo"] == "pv" and not 0 < g.get("pct", 0) < 100):
                errs.append(f"{os.path.relpath(f, ROOT)}: gatilho inválido na fase {fase['nome']}")
            for n in fase.get("remover", []):
                if n not in nomes | criados:
                    errs.append(f"{os.path.relpath(f, ROOT)}: fase {fase['nome']} remove '{n}', que não existe")
            criados |= {i["name"] for i in fase.get("criar", [])}


def main():
    errs = []
    ids = set()
    docs = []
    for f in glob.glob(os.path.join(ROOT, "src", "packs", "*", "*.json")):
        d = json.load(open(f))
        docs.append((f, d))
        ids.add(d["_id"])
        for it in d.get("items", []):
            ids.add(it["_id"])
    for f, d in docs:
        where = os.path.relpath(f, ROOT)
        if d["_key"].startswith("!folders") or d["_key"].startswith("!journal"):
            continue
        coll = "Actor" if d["_key"].startswith("!actors") else "Item"
        subs = [(coll, d)] + [("Item", i) for i in d.get("items", [])]
        for fase in fases_de(d):
            subs += [("Item", i) for i in fase.get("criar", [])]
            subs += [("_efeito", {"effects": fase.get("efeitos", [])})]
        for c, doc in subs:
            if c == "_efeito":
                for e in doc["effects"]:
                    check("Effect", {k: v for k, v in e.items() if k not in ("_stats", "_key")}, errs,
                          f"{where} [efeito de fase {e['name']}]")
                continue
            sysd = doc.get("system", {})
            check(f"{c}:{doc['type']}", {k: v for k, v in sysd.items() if k not in ("activities", "advancement")},
                  errs, where)
            for a in (sysd.get("activities") or {}).values():
                check(f"Activity:{a['type']}", a, errs, f"{where} [{a.get('name')}]")
            for adv in (sysd.get("advancement") or {}).values():
                check(f"Advancement:{adv['type']}", adv, errs, where)
            for e in doc.get("effects", []):
                check("Effect", {k: v for k, v in e.items() if k not in ("_stats", "_key")}, errs,
                      f"{where} [efeito {e['name']}]")
    check_fases(docs, errs)
    # chaves de efeitos
    ek = set(json.load(open(os.path.join(ROOT, "tools", "lib", "effect_keys.json"))))
    ek |= {"system.rolls.attack.X.bonus", "system.rolls.ability.save.bonus", "system.rolls.ability.check.bonus",
           "system.abilities.X.check.roll.bonus", "system.abilities.X.save.roll.bonus", "system.abilities.X.save.roll.mode",
           "system.abilities.X.check.roll.mode", "system.skills.X.roll.mode", "system.skills.X.value",
           "system.skills.X.roll.bonus", "system.attributes.init.roll.mode", "system.attributes.init.roll.bonus",
           "system.attributes.ac.bonus", "name", "system.damage.parts", "system.damage.base.bonus",
           "activities[attack].attack.bonus", "system.attributes.hp.bonuses.level", "system.attributes.hp.bonuses.overall",
           "system.attributes.hp.tempmax", "system.traits.di.bypasses", "system.attributes.ac.calc", "system.attributes.ac.formula"}
    def norm(k):
        k = re.sub(r"abilities\.(str|dex|con|int|wis|cha)\.", "abilities.X.", k)
        k = re.sub(r"skills\.[a-z]{3}\.", "skills.X.", k)
        k = re.sub(r"(movement|movement\.speeds|senses|senses\.ranges)\.(walk|fly|swim|climb|burrow|darkvision|blindsight|tremorsense|truesight)$", r"\1.X", k)
        k = re.sub(r"rolls\.(attack|damage)\.(mwak|rwak|msak|rsak)\.", r"rolls.\1.X.", k)
        return k
    def effs_of(d):
        out = list(d.get("effects", []))
        for it in d.get("items", []):
            out += it.get("effects", [])
        for fase in fases_de(d):
            out += fase.get("efeitos", [])
            for it in fase.get("criar", []):
                out += it.get("effects", [])
        return out
    for f, d in docs:
        for e in effs_of(d):
            for c in e["system"]["changes"]:
                if c["key"].startswith("flags.souls-hollow-verse."):
                    continue
                if c["key"].startswith("flags.midi-qol.") and any(
                        re.fullmatch(rx, c["key"][len("flags.midi-qol."):]) for rx in MIDI_FLAGS):
                    continue
                if re.fullmatch(r"system\.traits\.dm\.amount\.(acid|bludgeoning|cold|fire|force|lightning|necrotic|"
                                r"piercing|poison|psychic|radiant|slashing|thunder)", c["key"]):
                    continue
                if norm(c["key"]) not in ek:
                    errs.append(f"{os.path.relpath(f, ROOT)}: chave de efeito desconhecida {c['key']} ({e['name']})")
    # ícones
    icons = set(open(os.path.join(ROOT, "tools", "lib", "icones.txt")).read().split())
    core_svg = {"icons/svg/book.svg", "icons/svg/aura.svg", "icons/svg/item-bag.svg", "icons/svg/mystery-man.svg",
                "icons/svg/skull.svg", "icons/svg/sun.svg", "icons/svg/fire.svg", "icons/svg/blood.svg"}
    for f, d in docs:
        for m in re.finditer(r'"img": "(icons/[^"]+)"', json.dumps(d, ensure_ascii=False)):
            if m.group(1) not in icons and m.group(1) not in core_svg:
                errs.append(f"{os.path.relpath(f, ROOT)}: ícone inexistente {m.group(1)}")
    # referências
    text_all = ""
    for f, d in docs:
        s = json.dumps(d, ensure_ascii=False)
        for m in re.finditer(r"Compendium\.([\w-]+)\.([\w-]+)\.(?:Item|Actor|JournalEntry)\.(\w{16})", s):
            mod, pack, did = m.groups()
            if mod == "souls-hollow-verse" and did not in ids:
                errs.append(f"{os.path.relpath(f, ROOT)}: referência quebrada {m.group(0)}")
            if mod == "dnd5e" and pack == "spells24" and did not in SRD:
                errs.append(f"{os.path.relpath(f, ROOT)}: magia SRD inexistente {m.group(0)}")
    for e in errs[:200]:
        print("ERRO", e)
    print(f"{len(docs)} documentos verificados, {len(errs)} erros")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
