"""Construtores de documentos do dnd5e 6.x (Foundry v14) para o Souls Hollow Verse.

Tudo aqui parte de modelos extraídos dos próprios compêndios SRD 5.2 do sistema
(tools/lib/templates.json, gerado por tools/schema_snapshot.py e build).
Os ids são determinísticos: o mesmo conteúdo gera sempre o mesmo _id, então
links @UUID e concessões de itens não quebram entre builds.
"""
import copy
import hashlib
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
MODULE_ID = "souls-hollow-verse"
CORE_VERSION = "14.369"
SYSTEM_VERSION = "6.1.2"

with open(os.path.join(HERE, "templates.json"), encoding="utf-8") as fh:
    _TPL = json.load(fh)
with open(os.path.join(HERE, "spells24.json"), encoding="utf-8") as fh:
    SRD_SPELLS = {k.lower(): v for k, v in json.load(fh).items()}
with open(os.path.join(HERE, "magias_pt_en.json"), encoding="utf-8") as fh:
    PT_EN = json.load(fh)

B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def make_id(*parts):
    """Gera um id de 16 caracteres estável a partir de uma chave."""
    h = int(hashlib.sha1("|".join(str(p) for p in parts).encode("utf-8")).hexdigest(), 16)
    out = []
    for _ in range(16):
        h, r = divmod(h, 62)
        out.append(B62[r])
    return "".join(out)


def slug(text):
    import unicodedata
    t = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")


def stats():
    return {
        "duplicateSource": None, "coreVersion": CORE_VERSION, "systemId": "dnd5e",
        "systemVersion": SYSTEM_VERSION, "createdTime": 1796083200000,
        "modifiedTime": 1796083200000, "lastModifiedBy": "shvbuilder000000",
        "exportSource": None, "compendiumSource": None,
    }


def source(book="Souls Hollow Verse"):
    return {"custom": "", "rules": "2024", "book": book, "page": "", "license": "", "revision": 1}


# ---------------------------------------------------------------------------
# Texto
# ---------------------------------------------------------------------------

def md(text):
    """Converte o markdown simples do database (*itálico*, **negrito**) em HTML."""
    if text is None:
        return ""
    t = str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"\*(.+?)\*", r"<em>\1</em>", t)
    return t


def p(text):
    return f"<p>{md(text)}</p>" if text else ""


# ---------------------------------------------------------------------------
# Magias SRD
# ---------------------------------------------------------------------------

def srd_spell(pt_name):
    """Nome pt-BR -> (uuid, nome EN, nível) ou None se não existir no SRD 5.2."""
    key = pt_name.strip().lower().replace("*", "")
    en = PT_EN.get(key)
    if not en:
        return None
    info = SRD_SPELLS.get(en.lower())
    if not info:
        return None
    return f"Compendium.dnd5e.spells24.Item.{info[0]}", en, info[1]


# ---------------------------------------------------------------------------
# Efeitos
# ---------------------------------------------------------------------------

DUR_SECONDS = {"rodada": 6, "minuto": 60, "hora": 3600, "dia": 86400}


def effect(owner_key, name, changes=(), *, img=None, transfer=False, disabled=False,
           statuses=(), duration=None, description="", item_id=None, actor_id=None, kind="base"):
    """Efeito ativo v14. changes: lista de (chave, valor, tipo) ou dicts.

    duration: None | ("rodada"|"minuto"|"hora"|"dia", n) | ("turno", n)
    """
    eid = make_id("effect", owner_key, name)
    ch = []
    for i, c in enumerate(changes):
        if isinstance(c, dict):
            key, value, typ = c["key"], c["value"], c.get("type", "add")
        else:
            key, value, typ = (list(c) + ["add"])[:3]
        ch.append({
            "key": key, "value": value, "type": typ, "phase": "initial", "priority": None,
            "_id": make_id("change", eid, i), "conditions": "{}", "replacement": "",
        })
    dur = {"value": None, "units": "seconds", "expiry": None, "expired": False}
    if duration:
        unit, n = duration
        if unit == "turno":
            dur = {"value": n, "units": "turns", "expiry": "turnStart", "expired": False}
        elif unit == "rodada":
            dur = {"value": n, "units": "rounds", "expiry": "turnStart", "expired": False}
        else:
            dur = {"value": DUR_SECONDS[unit] * n, "units": "seconds", "expiry": "turnStart", "expired": False}
    doc = {
        "_id": eid, "name": name, "img": img or "icons/svg/aura.svg", "type": kind,
        "system": {
            "changes": ch, "rider": {"statuses": []},
            "origin": {"actor": None, "behavior": None, "effect": None, "item": None, "message": None},
            "conditions": "{}", "magical": kind == "enchantment",
        },
        "disabled": disabled, "transfer": transfer, "duration": dur, "description": description,
        "origin": None, "tint": "#ffffff", "statuses": list(statuses), "sort": 0,
        "flags": {}, "start": None, "showIcon": 1, "folder": None, "_stats": stats(),
    }
    if item_id:
        doc["_key"] = f"!items.effects!{item_id}.{eid}"
    if actor_id and item_id:
        doc["_key"] = f"!actors.items.effects!{actor_id}.{item_id}.{eid}"
    return doc


# ---------------------------------------------------------------------------
# Atividades
# ---------------------------------------------------------------------------

def _base_activity(kind):
    tpl = copy.deepcopy(_TPL["activities"][kind])
    # limpa campos que vêm preenchidos do exemplo
    tpl["name"] = ""
    tpl["img"] = None
    tpl["description"] = {"chatFlavor": ""}
    tpl["activation"] = {"type": "action", "value": None, "override": False, "condition": ""}
    tpl["consumption"] = {"scaling": {"allowed": False, "max": ""}, "spellSlot": True, "targets": []}
    tpl["duration"] = {"units": "inst", "concentration": False, "override": False, "value": "", "special": ""}
    tpl["effects"] = []
    tpl["range"] = {"override": False, "units": "self", "special": "", "value": ""}
    tpl["target"] = {
        "template": {"contiguous": False, "units": "ft", "type": "", "stationary": False, "size": "", "count": "", "width": "", "height": ""},
        "affects": {"choice": False, "count": "", "type": "", "special": ""},
        "override": False, "prompt": True,
    }
    tpl["uses"] = {"spent": 0, "recovery": [], "max": ""}
    tpl["visibility"] = {"identifier": "", "level": {"min": None, "max": None},
                         "requireAttunement": False, "requireIdentification": False, "requireMagic": False}
    tpl["flags"] = {}
    tpl["behaviors"] = []
    return tpl


ACTIVATION = {
    "acao": "action", "ação": "action", "bonus": "bonus", "bônus": "bonus", "reacao": "reaction",
    "reação": "reaction", "especial": "special", "minuto": "minute", "hora": "hour",
    "lendaria": "legendary", "nenhuma": "", "": "",
}

ABIL = {"for": "str", "des": "dex", "con": "con", "int": "int", "sab": "wis", "car": "cha",
        "str": "str", "dex": "dex", "wis": "wis", "cha": "cha"}

DAMAGE_PT = {
    "cortante": "slashing", "perfurante": "piercing", "concussão": "bludgeoning", "contundente": "bludgeoning",
    "fogo": "fire", "frio": "cold", "elétrico": "lightning", "relâmpago": "lightning", "raio": "lightning",
    "trovejante": "thunder", "trovão": "thunder", "ácido": "acid", "veneno": "poison", "venenoso": "poison",
    "necrótico": "necrotic", "radiante": "radiant", "psíquico": "psychic", "energia": "force", "força": "force",
    "sagrado": "radiant", "magia": "force", "mágico": "force",
}
DAMAGE_EN = set(DAMAGE_PT.values()) | {"healing", "temphp"}


def damage_part(spec):
    """'2d6+3 fire' | '@scale.fighter.dado fire' | dict -> damage part."""
    if isinstance(spec, dict):
        return spec
    toks = spec.split()
    scaling = {"number": 1, "mode": "", "formula": ""}
    for t in [t for t in toks if t.startswith("^")]:
        scaling = {"number": int(t[1:] or 1), "mode": "whole", "formula": ""}
    toks = [t for t in toks if not t.startswith("^")]
    # fórmula pode ter espaços ("2d10 + @classes.cleric.levels radiant"): o tipo é a última palavra conhecida
    types = []
    while toks and (toks[-1] in DAMAGE_EN or toks[-1] in DAMAGE_PT):
        types.insert(0, DAMAGE_PT.get(toks[-1], toks[-1]))
        toks.pop()
    formula = "".join(toks)
    m = re.fullmatch(r"(\d+)d(\d+)(?:\s*([+-].+))?", formula)
    if m:
        part = {"number": int(m.group(1)), "denomination": int(m.group(2)),
                "bonus": (m.group(3) or "").lstrip("+"), "custom": {"enabled": False, "formula": ""}}
    else:
        part = {"number": None, "denomination": None, "bonus": "",
                "custom": {"enabled": True, "formula": formula}}
    part.update({"types": types, "modifiers": [], "scaling": scaling})
    return part


def activity(owner_key, kind, spec):
    """Cria uma atividade a partir de um dicionário compacto (ver automacao/LEIAME.md)."""
    a = _base_activity(kind)
    name = spec.get("nome", "")
    a["_id"] = make_id("activity", owner_key, kind, name, spec.get("chave", ""))
    a["name"] = name
    a["sort"] = spec.get("ordem", 0)
    if spec.get("img"):
        a["img"] = spec["img"]
    act = spec.get("ativacao", "acao")
    if isinstance(act, dict):
        a["activation"]["type"] = ACTIVATION.get(act.get("tipo", "acao"), act.get("tipo"))
        a["activation"]["value"] = act.get("valor")
        a["activation"]["condition"] = act.get("condicao", "")
    else:
        a["activation"]["type"] = ACTIVATION.get(act, act)
    if spec.get("condicao"):
        a["activation"]["condition"] = spec["condicao"]
    if spec.get("visibilidade"):
        a["visibility"]["level"]["min"] = int(spec["visibilidade"])
        a["visibility"]["identifier"] = spec.get("_classe", "")
    if spec.get("flavor"):
        a["description"]["chatFlavor"] = spec["flavor"]

    # consumo
    targets = []
    links = []
    cons = spec.get("consome")
    if cons is not None:
        for c in (cons if isinstance(cons, list) else [cons]):
            if isinstance(c, int) or (isinstance(c, str) and not c.startswith("@")):
                targets.append({"type": "itemUses", "value": str(c), "target": "", "scaling": {}})
            elif isinstance(c, str):  # "@seda" ou "@seda=2": usos de outro item, pelo identificador
                tgt, _, val = c.lstrip("@").partition("=")
                links.append({"index": len(targets), "identifier": tgt})
                targets.append({"type": "itemUses", "value": val or "1", "target": "", "scaling": {}})
            elif isinstance(c, dict):
                t = {"type": c.get("tipo", "itemUses"), "value": str(c.get("valor", 1)),
                     "target": c.get("alvo", ""), "scaling": {}}
                if c.get("escala"):
                    t["scaling"] = {"mode": "amount", "formula": ""}
                targets.append(t)
    a["consumption"]["targets"] = targets
    if links:
        a["_links"] = links
    if spec.get("escalonavel"):
        a["consumption"]["scaling"] = {"allowed": True, "max": str(spec["escalonavel"])}
    if kind == "cast" or spec.get("sem_espaco"):
        a["consumption"]["spellSlot"] = False

    # usos próprios da atividade
    if spec.get("usos"):
        a["uses"] = uses(spec["usos"])

    # duração
    d = spec.get("duracao")
    if d:
        if isinstance(d, str):
            d = {"unidade": d}
        a["duration"].update({
            "units": {"inst": "inst", "rodada": "round", "turno": "turn", "minuto": "minute", "hora": "hour",
                      "dia": "day", "perm": "perm", "especial": "spec"}.get(d.get("unidade"), d.get("unidade")),
            "value": str(d.get("valor", "")) if d.get("valor") is not None else "",
            "concentration": bool(d.get("concentracao")),
            "special": d.get("especial", ""),
        })
    # alcance
    r = spec.get("alcance")
    if r is not None:
        if isinstance(r, (int, float)):
            a["range"].update({"units": "ft", "value": str(r)})
        elif r in ("self", "pessoal"):
            a["range"]["units"] = "self"
        elif r in ("toque", "touch"):
            a["range"]["units"] = "touch"
        elif r in ("qualquer", "any"):
            a["range"]["units"] = "any"
        else:
            a["range"].update({"units": "spec", "special": str(r)})
    # área / alvo
    area = spec.get("area")
    if area:
        (shape, size), = area.items()
        a["target"]["template"].update({
            "type": {"esfera": "sphere", "raio": "radius", "cone": "cone", "linha": "line",
                     "cubo": "cube", "cilindro": "cylinder", "emanacao": "radius"}.get(shape, shape),
            "size": str(size), "count": "1",
        })
        if shape == "linha":
            a["target"]["template"]["width"] = "5"
    alvo = spec.get("alvo")
    if alvo:
        if isinstance(alvo, str):
            alvo = {"tipo": alvo}
        a["target"]["affects"].update({
            "type": {"criatura": "creature", "aliado": "ally", "inimigo": "enemy", "self": "self",
                     "objeto": "object", "espaco": "space"}.get(alvo.get("tipo"), alvo.get("tipo")),
            "count": str(alvo.get("qtd", "")) if alvo.get("qtd") else "",
            "choice": bool(alvo.get("escolha")),
            "special": alvo.get("especial", ""),
        })
    elif a["range"]["units"] == "self" and not area:
        a["target"]["affects"]["type"] = "self"

    # efeitos ligados
    if kind == "enchant":
        a["effects"] = [{"_id": eid, "level": {"min": None, "max": None},
                         "riders": {"activity": [], "effect": [], "item": []}}
                        for eid, on in spec.get("_effects", [])]
    else:
        a["effects"] = [({"_id": eid, "onSave": bool(on)} if kind == "save" else {"_id": eid})
                        for eid, on in spec.get("_effects", [])]

    # específicos
    if kind == "attack":
        at = spec.get("ataque", {})
        a["attack"] = {
            "ability": ABIL.get(at.get("atr", ""), at.get("atr", "")), "bonus": str(at.get("bonus", "")),
            "critical": {"threshold": at.get("critico")}, "flat": bool(at.get("fixo")),
            "type": {"value": at.get("tipo", "melee"), "classification": at.get("classe", "weapon")},
        }
        a["damage"] = {"critical": {"bonus": ""}, "includeBase": bool(at.get("base", False)),
                       "parts": [damage_part(x) for x in spec.get("dano", [])]}
    elif kind == "save":
        sv = spec.get("save", {})
        atrs = sv.get("atr", "con")
        atrs = atrs if isinstance(atrs, list) else [atrs]
        cd = sv.get("cd", "spellcasting")
        if cd in ("spellcasting", "magia", ""):
            dc = {"calculation": "spellcasting", "formula": ""}
        elif cd in ABIL:
            dc = {"calculation": ABIL[cd], "formula": ""}
        else:
            dc = {"calculation": "", "formula": str(cd)}
        a["save"] = {"ability": [ABIL.get(x, x) for x in atrs], "dc": dc, "bonus": "", "visible": True}
        a["damage"] = {"onSave": {"metade": "half", "nada": "none", "total": "full"}.get(sv.get("sucesso", "metade"), "half"),
                       "parts": [damage_part(x) for x in spec.get("dano", [])]}
    elif kind == "damage":
        a["damage"] = {"critical": {"allow": bool(spec.get("critico", False)), "bonus": ""},
                       "parts": [damage_part(x) for x in spec.get("dano", [])]}
    elif kind == "heal":
        h = spec.get("cura", "1d8")
        tipo = "temphp" if spec.get("temporario") else "healing"
        part = damage_part(f"{h} {tipo}")
        a["healing"] = part
    elif kind == "utility":
        rl = spec.get("rolagem")
        a["roll"] = {"prompt": False, "visible": bool(rl), "name": (rl or {}).get("nome", ""),
                     "formula": (rl or {}).get("formula", "")}
    elif kind == "check":
        ck = spec.get("teste", {})
        a["check"] = {"associated": ck.get("pericias", []), "ability": ABIL.get(ck.get("atr", ""), ""),
                      "dc": {"calculation": "", "formula": str(ck.get("cd", ""))}}
    elif kind == "cast":
        sp = spec.get("magia", {})
        a["spell"] = {"uuid": sp["uuid"], "challenge": {"override": False, "attack": None, "save": None},
                      "properties": ["vocal", "somatic", "material"] if not sp.get("sem_componentes") else [],
                      "spellbook": True, "ability": ABIL.get(sp.get("atr", ""), ""),
                      "level": sp.get("nivel")}
    elif kind == "enchant":
        en = spec.get("encantar", {})
        a["enchant"] = {"self": bool(en.get("proprio", False)), "identifier": ""}
        a["restrictions"] = {"allowMagical": True, "categories": en.get("categorias", []),
                             "properties": [], "type": en.get("tipo", "weapon")}
    elif kind == "teleport":
        a["teleport"] = {"value": str(spec.get("distancia", 30)), "units": "ft", "override": False}
    elif kind == "summon":
        # spec["perfis"]: [{"uuid", "nome", "quantidade"}] (uuid resolvido pelo build a partir do id do bestiário)
        a["bonuses"] = {"ac": "", "hd": "", "hp": "", "attackDamage": "", "saveDamage": "", "healing": ""}
        a["creatureSizes"], a["creatureTypes"] = [], []
        a["match"] = {"attacks": False, "proficiency": False, "saves": False, "disposition": True, "ability": ""}
        a["profiles"] = [{"_id": make_id("profile", a["_id"], i), "count": str(pf.get("quantidade", 1)),
                          "name": pf.get("nome", ""), "uuid": pf["uuid"], "level": {"min": None, "max": None},
                          "types": []} for i, pf in enumerate(spec.get("perfis", []))]
        a["summon"] = {"identifier": "", "mode": "", "prompt": True}
        a["tempHP"] = ""
        a["range"].update({"units": "ft", "value": str(spec.get("alcance", 30))})
        a["target"]["affects"].update({"type": "space", "count": "1"})
        a["target"]["prompt"] = False
    return a


def uses(spec):
    """{'max': '@prof', 'rec': 'lr'|'sr'|['sr','lr'] | 'dawn'} -> uses."""
    if not spec:
        return {"spent": 0, "recovery": [], "max": ""}
    rec = spec.get("rec", "lr")
    rec = rec if isinstance(rec, list) else [rec]
    recovery = []
    for r in rec:
        if isinstance(r, str):
            per, _, typ = r.partition(":")
            if typ and typ not in ("recoverAll", "loseAll"):
                recovery.append({"period": per, "type": "formula", "formula": typ})
            else:
                recovery.append({"period": per, "type": typ or "recoverAll"})
        elif isinstance(r, dict):
            recovery.append({"period": r["periodo"], "type": "formula", "formula": r["formula"]})
    return {"spent": 0, "recovery": recovery, "max": str(spec.get("max", ""))}


# ---------------------------------------------------------------------------
# Avanços
# ---------------------------------------------------------------------------

def adv_item_grant(owner_key, level, uuids, title="", hint="", spell=None, optional=False):
    aid = make_id("adv", owner_key, "grant", level, title)
    cfg_spell = None
    if spell:
        cfg_spell = {"ability": spell.get("ability", []), "uses": {"max": "", "per": "", "requireSlot": False},
                     "prepared": spell.get("prepared", 2), "method": spell.get("method", "spell")}
    return {
        "_id": aid, "type": "ItemGrant",
        "configuration": {"items": [{"uuid": u, "optional": False, "sort": i} for i, u in enumerate(uuids)],
                          "optional": optional, "spell": cfg_spell, "sorting": "m"},
        "value": {}, "level": level, "title": title, "hint": hint, "flags": {},
    }


def adv_scale(owner_key, identifier, title, kind, values, hint=""):
    """kind: number | dice | distance; values: {nivel: valor}."""
    scale = {}
    for lvl, v in sorted(values.items(), key=lambda x: int(x[0])):
        if kind == "dice":
            m = re.fullmatch(r"(\d*)d(\d+)", str(v))
            scale[str(lvl)] = {"number": int(m.group(1)) if m.group(1) else 1, "faces": int(m.group(2)), "modifiers": []}
        else:
            scale[str(lvl)] = {"value": v}
    return {
        "_id": make_id("adv", owner_key, "scale", identifier), "type": "ScaleValue",
        "configuration": {"identifier": identifier, "type": kind, "distance": {"units": "ft" if kind == "distance" else ""},
                          "scale": scale},
        "value": {}, "title": title, "hint": hint, "flags": {},
    }


def adv_trait(owner_key, level, grants=(), choices=(), title="", hint="", mode="default"):
    return {
        "_id": make_id("adv", owner_key, "trait", level, title, ",".join(grants)), "type": "Trait",
        "configuration": {"mode": mode, "allowReplacements": False, "grants": list(grants),
                          "choices": [{"count": c, "pool": list(pool)} for c, pool in choices]},
        "value": {"chosen": []}, "level": level, "title": title, "hint": hint, "flags": {},
    }


def adv_size(owner_key, sizes, hint=""):
    return {"_id": make_id("adv", owner_key, "size"), "type": "Size",
            "configuration": {"sizes": list(sizes)}, "value": {}, "level": 0, "title": "", "hint": hint, "flags": {}}


def adv_asi_background(owner_key, abilities, hint=""):
    allabil = ["str", "dex", "con", "int", "wis", "cha"]
    return {
        "_id": make_id("adv", owner_key, "asi"), "type": "AbilityScoreImprovement",
        "configuration": {"cap": 2, "fixed": {a: 0 for a in allabil},
                          "locked": [a for a in allabil if a not in abilities], "points": 3},
        "value": {}, "level": 0, "title": "Aumento de Atributo do Antecedente", "hint": hint, "flags": {},
    }


def adv_asi_race(owner_key, fixed, points=0, hint=""):
    allabil = ["str", "dex", "con", "int", "wis", "cha"]
    return {
        "_id": make_id("adv", owner_key, "asi"), "type": "AbilityScoreImprovement",
        "configuration": {"cap": 2, "fixed": {a: int(fixed.get(a, 0)) for a in allabil},
                          "locked": [], "points": points},
        "value": {}, "level": 0, "title": "Aumento de Atributo (regra de 2014)", "hint": hint, "flags": {},
    }


# ---------------------------------------------------------------------------
# Itens
# ---------------------------------------------------------------------------

def item(key, name, kind, system, *, img=None, effects=(), folder=None, flags=None, sort=0):
    iid = make_id("item", key)
    doc = {
        "_id": iid, "name": name, "type": kind, "img": img or "icons/svg/item-bag.svg",
        "system": system, "effects": [], "folder": folder, "sort": sort,
        "ownership": {"default": 0},
        "flags": {MODULE_ID: {"dbId": key, **(flags or {})}},
        "_stats": stats(), "_key": f"!items!{iid}",
    }
    for e in effects:
        e = copy.deepcopy(e)
        e["_key"] = f"!items.effects!{iid}.{e['_id']}"
        e["origin"] = None
        doc["effects"].append(e)
    return doc


def feat_system(identifier, desc_html, *, ftype="feat", subtype="", requirements="",
                uses_spec=None, activities=(), prereq_level=None, advancement=(), chat=""):
    return {
        "description": {"value": desc_html, "chat": chat},
        "source": source(),
        "uses": uses(uses_spec),
        "type": {"value": ftype, "subtype": subtype},
        "prerequisites": {"level": prereq_level, "items": [], "repeatable": False},
        "properties": [], "requirements": requirements, "identifier": identifier,
        "activities": {a["_id"]: a for a in activities},
        "advancement": {a["_id"]: a for a in advancement},
        "enchant": {},
    }


def folder(key, name, kind="Item", parent=None, color=None, sort=0):
    fid = make_id("folder", key)
    return {"_id": fid, "name": name, "type": kind, "folder": parent, "description": "",
            "sorting": "a", "sort": sort, "color": color, "flags": {}, "_stats": stats(),
            "_key": f"!folders!{fid}"}


def uuid(pack, doc_id, kind="Item"):
    return f"Compendium.{MODULE_ID}.{pack}.{kind}.{doc_id}"
