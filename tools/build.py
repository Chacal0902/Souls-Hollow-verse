#!/usr/bin/env python3
"""Gera as fontes dos compêndios (src/packs/<pack>/*.json) a partir de data/ + automacao/.

Uso:  python3 tools/build.py            (gera tudo e valida)
Depois: npm run pack                     (compila os LevelDB em packs/)
"""
import glob
import json
import re
import os
import shutil
import sys

import yaml

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import core  # noqa: E402
from core import make_id, item, folder, uuid, effect, activity, p, md, slug  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
AUTO = os.path.join(ROOT, "automacao")
OUT = os.path.join(ROOT, "src", "packs")

UNIVERSOS = {
    "elden-ring": ("Elden Ring", "#a8842c"),
    "dark-souls": ("Dark Souls", "#b5482a"),
    "bloodborne": ("Bloodborne", "#7a1f2b"),
    "hollow-knight": ("Hollow Knight & Silksong", "#4a6c8c"),
    "comum": ("Regras Comuns", "#555555"),
}
PREFIXO = {"er": "elden-ring", "ds": "dark-souls", "bb": "bloodborne", "hk": "hollow-knight", "cm": "comum"}

CLASSES = {
    "fighter": "Guerreiro", "rogue": "Ladino", "warlock": "Bruxo", "wizard": "Mago", "paladin": "Paladino",
    "cleric": "Clérigo", "barbarian": "Bárbaro", "sorcerer": "Feiticeiro", "monk": "Monge",
    "ranger": "Patrulheiro", "artificer": "Artífice", "bard": "Bardo", "druid": "Druida",
}
# Itens de recurso das classes do SRD 5.2 (identificadores do dnd5e)
CLASS_RES = {
    "@cd-clerigo": "@channel-divinity-cleric", "@cd-paladino": "@channel-divinity-paladin",
    "@furia": "@rage", "@foco": "@monks-focus", "@feiticaria": "@font-of-magic",
}

WARN = []
STEPS = []


def step(fn):
    STEPS.append(fn)
    return fn

PACKS = {}          # nome do pack -> lista de documentos
INDEX = {}          # dbId -> (pack, _id, tipo do documento)


def load(universo, categoria):
    path = os.path.join(DATA, universo, f"{categoria}.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)["entradas"]


def load_yaml(path):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return yaml.safe_load(fh) or {}


def add(pack, doc, db_id=None, kind="Item"):
    PACKS.setdefault(pack, []).append(doc)
    if db_id:
        INDEX[db_id] = (pack, doc["_id"], kind)


def uni_of(db_id):
    return PREFIXO[db_id.split("-")[0]]


def uni_folders(pack, kind="Item"):
    out = {}
    for i, (u, (nome, cor)) in enumerate(UNIVERSOS.items()):
        f = folder(f"{pack}:{u}", nome, kind, color=cor, sort=(i + 1) * 100000)
        out[u] = f
    return out


def flush_folders(pack, folders, used=None):
    for u, f in folders.items():
        if used is None or u in used:
            PACKS.setdefault(pack, []).insert(0, f)


def epigrafe(e):
    out = ""
    if e.get("citacao"):
        out += f'<blockquote class="shv-epigrafe"><p><em>{md(e["citacao"])}</em></p></blockquote>'
    return out


def rodape(e):
    bits = []
    if e.get("nome_original"):
        bits.append(f"Original: {md(e['nome_original'])}")
    if e.get("jogo"):
        bits.append(f"Jogo: {md(e['jogo'])}")
    return f'<p class="shv-fonte"><small>{" · ".join(bits)}</small></p>' if bits else ""


def nota_html(nota):
    if not nota:
        return ""
    return (f'<section class="secret" id="secret-{make_id("nota", nota)}"><p><strong>Nota do Foundry'
            f'</strong></p><p>{md(nota)}</p></section>')


# ---------------------------------------------------------------------------
# Automação compartilhada (feats com atividades/efeitos)
# ---------------------------------------------------------------------------

def build_effects(owner_key, specs):
    """Retorna (lista de efeitos, mapa nome->id)."""
    effs, by_name = [], {}
    for sp in specs or []:
        e = effect(
            owner_key, sp["nome"], sp.get("mudancas", []), img=sp.get("img"),
            transfer=bool(sp.get("passivo") or sp.get("durante")),
            disabled=bool(sp.get("desativado") or sp.get("durante")),
            statuses=sp.get("status", []),
            duration=tuple(sp["duracao"]) if sp.get("duracao") else None,
            description=md(sp.get("desc", "")),
            kind="enchantment" if sp.get("encantamento") else "base",
        )
        if sp.get("encantamento"):
            e["system"]["rider"] = {"activities": [], "effects": [], "items": []}
        if sp.get("durante"):
            e["flags"][core.MODULE_ID] = {"durante": CLASS_RES.get("@" + sp["durante"], "@" + sp["durante"]).lstrip("@")}
        if sp.get("acumulo"):
            e["flags"].setdefault(core.MODULE_ID, {})["acumulo"] = sp["acumulo"]
        effs.append(e)
        by_name[sp["nome"]] = e["_id"]
    return effs, by_name


def build_activities(owner_key, specs, eff_ids, links_out, classe=""):
    acts = []
    for i, sp in enumerate(specs or []):
        sp = dict(sp)
        sp["_classe"] = classe
        sp.setdefault("ordem", (i + 1) * 100000)
        if sp.get("consome") is not None:
            cs = sp["consome"] if isinstance(sp["consome"], list) else [sp["consome"]]
            sp["consome"] = [CLASS_RES.get(c, c) if isinstance(c, str) else c for c in cs]
        linked = []
        for nm in sp.get("efeitos", []):
            on_save = nm.endswith("!")
            nm = nm.rstrip("!")
            if nm not in eff_ids:
                WARN.append(f"{owner_key}: efeito '{nm}' não existe")
                continue
            linked.append((eff_ids[nm], on_save))
        sp["_effects"] = linked
        kind = sp.get("tipo", "utility")
        if kind == "cast" and isinstance(sp.get("magia"), str):
            ref = resolve_spell_ref(sp["magia"])
            if not ref:
                WARN.append(f"{owner_key}: magia '{sp['magia']}' não encontrada; atividade vira utilitária")
                kind = "utility"
            else:
                sp["magia"] = {"uuid": ref, "nivel": sp.get("nivel_magia")}
        a = activity(owner_key, kind, sp)
        if sp.get("acumulo"):
            a["flags"][core.MODULE_ID] = {"acumulo": sp["acumulo"]}
        for ln in a.pop("_links", []):
            links_out.append({"activity": a["_id"], **ln})
        acts.append(a)
    return acts


SPELL_DB = {}   # nome pt (minúsculo) -> uuid de magia do módulo


def resolve_spell_ref(name):
    key = name.strip().lower().replace("*", "")
    if key in SPELL_DB:
        return SPELL_DB[key]
    s = core.srd_spell(key)
    return s[0] if s else None


def feature_doc(key, nome, desc_html, spec, *, ftype="class", subtype="", requirements="", level=None,
                img_default="icons/svg/book.svg", folder_id=None, extra_html="", classe=""):
    spec = spec or {}
    owner = f"feat:{key}"
    effs, eff_ids = build_effects(owner, spec.get("efeitos"))
    links = []
    acts = build_activities(owner, spec.get("atividades"), eff_ids, links, classe)
    html = desc_html + extra_html + nota_html(spec.get("nota"))
    system = core.feat_system(
        spec.get("id") or slug(nome), html, ftype=ftype, subtype=subtype, requirements=requirements,
        uses_spec=spec.get("usos"), activities=acts, prereq_level=level,
    )
    flags = {}
    if links:
        flags["links"] = links
    doc = item(key, nome, "feat", system, img=spec.get("img") or img_default, effects=effs,
               folder=folder_id, flags=flags)
    return doc


# ---------------------------------------------------------------------------
# Mecânicas (recursos e frascos)
# ---------------------------------------------------------------------------

def build_mecanicas():
    spec = load_yaml(os.path.join(AUTO, "mecanicas.yaml")) or {}
    pack = "shv-mecanicas"
    folders = uni_folders(pack)
    used = set()
    for key, sp in spec.items():
        u = sp.get("universo", "comum")
        used.add(u)
        desc = p(sp.get("desc", ""))
        kind = sp.get("tipo_item", "feat")
        if kind == "feat":
            doc = feature_doc(key, sp["nome"], desc, sp, ftype="feat", img_default=sp.get("img"),
                              folder_id=folders[u]["_id"])
            if sp.get("comeca_vazio"):
                doc["system"]["uses"]["spent"] = sp["comeca_vazio"]
        else:  # consumível
            owner = f"item:{key}"
            effs, eff_ids = build_effects(owner, sp.get("efeitos"))
            links = []
            acts = build_activities(owner, sp.get("atividades"), eff_ids, links)
            system = {
                "description": {"value": desc, "chat": ""},
                "source": core.source(), "quantity": sp.get("quantidade", 1),
                "weight": {"value": sp.get("peso", 0.5), "units": "lb"},
                "price": {"value": sp.get("preco", 0), "denomination": "gp"},
                "rarity": sp.get("raridade", "common"), "identified": True,
                "type": {"value": sp.get("subtipo", "potion"), "subtype": ""},
                "uses": core.uses(sp.get("usos")) | {"autoDestroy": bool(sp.get("destroi"))},
                "properties": [], "activities": {a["_id"]: a for a in acts},
                "identifier": sp.get("id", slug(sp["nome"])), "attunement": "", "equipped": False,
                "container": None, "magicalBonus": None,
            }
            doc = item(key, sp["nome"], "consumable", system, img=sp.get("img"), effects=effs,
                       folder=folders[u]["_id"], flags={"links": links} if links else None)
        add(pack, doc, key)
    flush_folders(pack, folders, used)


# ---------------------------------------------------------------------------
# Subclasses
# ---------------------------------------------------------------------------

SPELL_LEVEL_NAME = {"3": "3º", "5": "5º", "7": "7º", "9": "9º", "13": "13º", "17": "17º"}


def build_subclasses():
    pack = "shv-classes"
    folders = uni_folders(pack)
    used = set()
    feat_folders = {}
    for u in UNIVERSOS:
        if u == "comum":
            continue
        for e in load(u, "classes"):
            if e["foundry"]["tipo"] != "subclass":
                continue
            used.add(u)
            cls = e["foundry"]["classe"]
            sid = slug(e["nome"].split(":")[-1])
            spec = load_yaml(os.path.join(AUTO, "subclasses", f"{e['id']}.yaml"))
            if spec is None:
                WARN.append(f"{e['id']}: sem arquivo de automação")
                spec = {}
            car_spec = spec.get("caracteristicas", {})
            ff = feat_folders.get(u)
            if ff is None:
                ff = folder(f"{pack}:{u}:feats", "Características", "Item", parent=folders[u]["_id"], sort=900000)
                feat_folders[u] = ff
                PACKS.setdefault(pack, []).append(ff)
            sub_folder = folder(f"{pack}:{e['id']}", e["nome"], "Item", parent=ff["_id"])
            PACKS[pack].append(sub_folder)

            grants = {}  # nível -> [uuid]
            seen = set()
            for lvl, feats in sorted(e["niveis"].items(), key=lambda x: int(x[0])):
                for ft in feats:
                    nome = ft["nome"]
                    seen.add(nome)
                    fs = car_spec.get(nome)
                    if fs is None:
                        WARN.append(f"{e['id']}: característica '{nome}' sem automação")
                    key = f"{e['id']}:{slug(nome)}"
                    desc = "".join(p(x) for x in ft["desc"].split("\n"))
                    doc = feature_doc(key, nome, desc, fs, ftype="class", requirements=e["nome"],
                                      level=int(lvl), img_default=spec.get("img", "icons/svg/book.svg"),
                                      folder_id=sub_folder["_id"], classe=cls)
                    add(pack, doc, key)
                    grants.setdefault(int(lvl), []).append(uuid(pack, doc["_id"]))
            for extra in set(car_spec) - seen:
                WARN.append(f"{e['id']}: automação para '{extra}' não bate com nenhum nome do database")

            # Magias da subclasse
            exp = e.get("magias_expandidas") or {}
            if exp:
                key = f"{e['id']}:magias"
                advs, rows, faltam = [], [], []
                for lvl, names in sorted(exp.items(), key=lambda x: int(x[0])):
                    uu, cells = [], []
                    for n in names:
                        ref = resolve_spell_ref(n)
                        if ref:
                            uu.append(ref)
                            cells.append(f"@UUID[{ref}]{{{md(n)}}}")
                        else:
                            faltam.append(n)
                            cells.append(f"<em>{md(n)}</em>*")
                    if uu:
                        advs.append(core.adv_item_grant(key, int(lvl), uu, title=f"Magias de {e['nome']}",
                                                        spell={"prepared": 2,
                                                               "method": "pact" if cls == "warlock" else "spell"}))
                    rows.append(f"<tr><td><p>{lvl}</p></td><td><p>{', '.join(cells)}</p></td></tr>")
                nome_mag = f"Magias de {e['nome'].split(':')[-1].strip()}"
                html = (f"<p>Ao alcançar os níveis de {CLASSES.get(cls, cls)} da tabela, você passa a ter sempre "
                        f"preparadas as magias listadas. Elas não contam no seu limite de magias preparadas.</p>"
                        f"<table><thead><tr><td><p>Nível</p></td><td><p>Magias</p></td></tr></thead>"
                        f"<tbody>{''.join(rows)}</tbody></table>")
                if faltam:
                    html += ("<p>* Magia fora do SRD 5.2: o Foundry não a concede sozinho. Adicione-a do seu "
                             "Livro do Jogador (ou de outro compêndio) como sempre preparada.</p>")
                system = core.feat_system(slug(nome_mag), html, ftype="class", requirements=e["nome"],
                                          prereq_level=3, advancement=advs)
                doc = item(key, nome_mag, "feat", system, img="icons/sundries/books/book-embossed-clasp-gold-brown.webp",
                           folder=sub_folder["_id"])
                add(pack, doc, key)
                grants.setdefault(3, []).insert(0, uuid(pack, doc["_id"]))

            # Mecânicas concedidas
            for lvl, keys in (spec.get("concede") or {}).items():
                for k in keys:
                    ref = INDEX.get(k)
                    if not ref:
                        WARN.append(f"{e['id']}: mecânica '{k}' não existe")
                        continue
                    grants.setdefault(int(lvl), []).append(uuid(ref[0], ref[1]))

            sk = f"subclass:{e['id']}"
            advs = []
            for lvl, uu in sorted(grants.items()):
                advs.append(core.adv_item_grant(sk, lvl, uu, title="Características da Subclasse"))
            for sc in spec.get("escalas", []):
                advs.append(core.adv_scale(sk, sc["id"], sc["nome"], sc.get("tipo", "number"),
                                           sc["valores"], hint=sc.get("dica", "")))
            html = (epigrafe(e) + p(e.get("resumo")) + p(e.get("lore")) +
                    "".join(f"<h3>Nível {lvl}</h3>" + "".join(f"<p><strong>{md(f['nome'])}.</strong> "
                                                              f"{md(f['desc'].splitlines()[0])}</p>" for f in fs)
                            for lvl, fs in sorted(e["niveis"].items(), key=lambda x: int(x[0]))) + rodape(e))
            system = {
                "description": {"value": html, "chat": ""}, "source": core.source(),
                "identifier": sid, "classIdentifier": cls,
                "advancement": {a["_id"]: a for a in advs},
                "spellcasting": {"progression": "none", "ability": "", "preparation": {"formula": ""}},
            }
            doc = item(f"subclass:{e['id']}", e["nome"], "subclass", system,
                       img=spec.get("img", "icons/svg/book.svg"), folder=folders[u]["_id"],
                       flags={"classe": cls})
            add(pack, doc, e["id"])
    flush_folders(pack, folders, used)



# ---------------------------------------------------------------------------
# Magias
# ---------------------------------------------------------------------------

ESCOLAS = {"evocação": "evo", "conjuração": "con", "adivinhação": "div", "necromancia": "nec", "transmutação": "trs",
           "encantamento": "enc", "abjuração": "abj", "ilusão": "ill"}
CLASSES_PT = {v: k for k, v in CLASSES.items()}


def parse_tempo(t):
    t = (t or "").lower()
    if "bônus" in t or "bonus" in t:
        return {"type": "bonus", "value": None, "condition": ""}
    if "reação" in t:
        return {"type": "reaction", "value": None, "condition": ""}
    m = re.search(r"(\d+)\s*minuto", t)
    if m:
        return {"type": "minute", "value": int(m.group(1)), "condition": ""}
    m = re.search(r"(\d+)\s*hora", t)
    if m:
        return {"type": "hour", "value": int(m.group(1)), "condition": ""}
    return {"type": "action", "value": None, "condition": ""}


def parse_duracao(t):
    t = (t or "").lower()
    for word, unit in (("minuto", "minute"), ("hora", "hour"), ("dia", "day"), ("rodada", "round")):
        m = re.search(r"(\d+)\s*" + word, t)
        if m:
            return {"value": m.group(1), "units": unit, "special": ""}
    if "instant" in t:
        return {"value": "", "units": "inst", "special": ""}
    return {"value": "", "units": "spec", "special": t}


def parse_alcance(t):
    t = (t or "").lower()
    if t.startswith("pessoal") or t.startswith("cone") or t.startswith("linha"):
        return {"value": "", "units": "self", "special": ""}
    if "toque" in t:
        return {"value": "", "units": "touch", "special": ""}
    if "ilimit" in t:
        return {"value": "", "units": "any", "special": ""}
    m = re.search(r"(\d+)\s*pés", t)
    if m:
        return {"value": m.group(1), "units": "ft", "special": ""}
    return {"value": "", "units": "spec", "special": t}


def spell_doc(key, e, sp, folder_id):
    sp = sp or {}
    comp = e.get("componentes", "")
    props = []
    if re.search(r"\bV\b", comp):
        props.append("vocal")
    if re.search(r"\bS\b", comp):
        props.append("somatic")
    mat = re.search(r"\bM\b\s*(?:\(([^)]*)\))?", comp)
    if mat:
        props.append("material")
    if e.get("concentracao"):
        props.append("concentration")
    if e.get("ritual"):
        props.append("ritual")
    owner = f"spell:{key}"
    effs, eff_ids = build_effects(owner, sp.get("efeitos"))
    links = []
    acts = build_activities(owner, sp.get("atividades") or [{"tipo": "utility", "nome": e["nome"]}], eff_ids, links)
    for a in acts:  # na magia, ativação/alcance/alvo/duração vêm do item
        for k in ("activation", "duration", "range", "target"):
            a[k]["override"] = False
        if not any(c["type"] == "itemUses" for c in a["consumption"]["targets"]) and not sp.get("_sem_espaco"):
            a["consumption"]["spellSlot"] = True
    target = {"affects": {"choice": False, "count": "", "type": "", "special": ""},
              "template": {"contiguous": False, "units": "ft", "type": "", "stationary": False, "size": "",
                           "count": "", "width": "", "height": ""}}
    area = sp.get("area")
    if area:
        (shape, size), = area.items()
        target["template"].update({"type": {"esfera": "sphere", "raio": "radius", "cone": "cone", "linha": "line",
                                            "cubo": "cube", "cilindro": "cylinder", "emanacao": "radius"}[shape],
                                   "size": str(size), "count": "1"})
        if shape == "linha":
            target["template"]["width"] = "5"
    alvo = sp.get("alvo")
    if alvo:
        target["affects"].update({"type": {"criatura": "creature", "aliado": "ally", "inimigo": "enemy"}.get(
            alvo.get("tipo"), alvo.get("tipo")), "count": str(alvo.get("qtd", ""))})
    elif not area:
        target["affects"].update({"type": "creature", "count": "1"})
    classes = [CLASSES_PT.get(c, slug(c)) for c in e.get("classes", [])]
    html = (epigrafe(e) + p(e.get("resumo")) + p(e.get("desc")) +
            (f"<p><strong><em>Usando um Espaço de Magia de Nível Superior.</em></strong> {md(e['niveis_superiores'])}</p>"
             if e.get("niveis_superiores") else "") +
            f"<p><strong>Tradição:</strong> {md(e.get('tradicao', ''))}. <strong>Listas:</strong> "
            f"{', '.join(e.get('classes', []))}.</p>" + nota_html(sp.get("nota")) + rodape(e))
    system = {
        "description": {"value": html, "chat": ""}, "source": core.source(),
        "activation": parse_tempo(e.get("tempo")), "duration": parse_duracao(e.get("duracao")),
        "target": target, "range": parse_alcance(e.get("alcance")), "uses": core.uses(None),
        "level": int(e.get("nivel", 0)), "school": ESCOLAS.get(e.get("escola", "").lower(), "evo"),
        "properties": props,
        "materials": {"value": (mat.group(1) or "") if mat else "", "consumed": False, "cost": 0, "supply": 0},
        "method": "spell", "prepared": 0, "identifier": slug(e["nome"]),
        "activities": {a["_id"]: a for a in acts}, "sourceClass": "",
    }
    flags = {"classes": classes, "tradicao": e.get("tradicao", "")}
    if links:
        flags["links"] = links
    return item(key, e["nome"], "spell", system, img=sp.get("img", "icons/magic/symbols/runes-star-orange-purple.webp"),
                effects=effs, folder=folder_id, flags=flags)


@step
def build_magias():
    pack = "shv-magias"
    folders = uni_folders(pack)
    used = set()
    spec = load_yaml(os.path.join(AUTO, "magias.yaml")) or {}
    extras = spec.pop("extras", {})
    for u in UNIVERSOS:
        for e in load(u, "magias"):
            used.add(u)
            sp = spec.get(e["id"])
            if sp is None:
                WARN.append(f"{e['id']}: magia sem automação")
            doc = spell_doc(e["id"], e, sp, folders[u]["_id"])
            add(pack, doc, e["id"])
            SPELL_DB[e["nome"].lower()] = uuid(pack, doc["_id"])
            short = re.sub(r"\s*\(.*\)$", "", e["nome"]).lower()
            SPELL_DB.setdefault(short, uuid(pack, doc["_id"]))
            base_entries[e["id"]] = e
    for key, x in extras.items():
        base = dict(base_entries[x["base"]])
        base.update({"id": key, "nome": x["nome"], "nivel": x.get("nivel", base["nivel"]), "resumo": x.get("resumo"),
                     "desc": x["desc"], "niveis_superiores": x.get("niveis_superiores"), "citacao": None,
                     "nome_original": None})
        u = uni_of(key)
        doc = spell_doc(key, base, x, folders[u]["_id"])
        add(pack, doc, key)
        SPELL_DB[x["nome"].lower()] = uuid(pack, doc["_id"])
    flush_folders(pack, folders, used)


base_entries = {}

# ---------------------------------------------------------------------------

def write_packs():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    for pack, docs in PACKS.items():
        d = os.path.join(OUT, pack)
        os.makedirs(d, exist_ok=True)
        names = set()
        for doc in docs:
            base = slug(doc["name"])[:60] or doc["_id"]
            if doc["_key"].startswith("!folders"):
                base = "_folder-" + base
            n = f"{base}_{doc['_id']}.json"
            assert n not in names
            names.add(n)
            with open(os.path.join(d, n), "w", encoding="utf-8") as fh:
                json.dump(doc, fh, ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT, "src", "index.json"), "w", encoding="utf-8") as fh:
        json.dump({k: {"pack": v[0], "id": v[1], "type": v[2]} for k, v in sorted(INDEX.items())}, fh,
                  ensure_ascii=False, indent=0)


def main():
    build_mecanicas()
    for fn in STEPS:
        fn()
    build_subclasses()
    write_packs()
    total = sum(len(v) for v in PACKS.values())
    print(f"{total} documentos em {len(PACKS)} packs")
    for pk, docs in PACKS.items():
        print(f"  {pk}: {len(docs)}")
    if WARN:
        print(f"\n{len(WARN)} avisos:")
        for w in WARN:
            print("  -", w)


if __name__ == "__main__":
    main()
