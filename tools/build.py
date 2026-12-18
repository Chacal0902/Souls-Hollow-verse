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


SUBPASTAS = {}


def subpasta(pack, pai, nome, kind="Item"):
    """Pasta filha (criada uma vez, ordenada pelo nome)."""
    chave = (pack, pai["_id"], nome)
    if chave not in SUBPASTAS:
        f = folder(f"{pack}:{pai['_id']}:{nome}", nome, kind, parent=pai["_id"], color=pai.get("color"))
        SUBPASTAS[chave] = f
        PACKS.setdefault(pack, []).insert(0, f)
    return SUBPASTAS[chave]


GRUPO_ARMA = {
    "dagger": "Adagas", "shortsword": "Espadas retas", "longsword": "Espadas retas", "rapier": "Estoques",
    "scimitar": "Espadas curvas", "greatsword": "Espadas grandes", "glaive": "Armas de haste", "halberd": "Armas de haste",
    "pike": "Lanças", "spear": "Lanças", "trident": "Lanças", "lance": "Lanças", "maul": "Martelos e maças",
    "warhammer": "Martelos e maças", "club": "Martelos e maças", "mace": "Martelos e maças", "flail": "Martelos e maças",
    "morningstar": "Martelos e maças", "greatclub": "Martelos e maças", "light-hammer": "Martelos e maças",
    "war-pick": "Martelos e maças", "quarterstaff": "Bastões", "battleaxe": "Machados", "greataxe": "Machados",
    "handaxe": "Machados", "whip": "Chicotes", "longbow": "Arcos e bestas", "shortbow": "Arcos e bestas",
    "heavy-crossbow": "Arcos e bestas", "light-crossbow": "Arcos e bestas", "hand-crossbow": "Arcos e bestas",
    "musket": "Armas de fogo", "pistol": "Armas de fogo", "sling": "Arremesso", "dart": "Arremesso",
    "javelin": "Lanças", "sickle": "Foices", "blowgun": "Arremesso", "shield": "Escudos",
}
GRUPO_ITEM = [
    (("arma de truque",), "Armas de truque"), (("arma de fogo",), "Armas de fogo"),
    (("ferrão", "agulha"), "Ferrões e agulhas"), (("foco", "catalisador", "cajado", "selo", "sino sagrado"), "Catalisadores"),
    (("munição",), "Munição"), (("escudo",), "Escudos"),
    (("talismã",), "Talismãs"), (("anel",), "Anéis"), (("amuleto",), "Amuletos"), (("brasão",), "Brasões"),
    (("traje", "armadura", "elmo", "manopla", "grevas"), "Armaduras e trajes"),
    (("cinza de guerra",), "Cinzas de guerra"), (("cinza espiritual", "cinzas espirituais"), "Cinzas espirituais"),
    (("grande runa",), "Grandes runas"),
    (("gema de sangue",), "Gemas de sangue"), (("runa de caryll",), "Runas de Caryll"),
    (("arremessável",), "Arremessáveis"), (("graxa",), "Graxas"),
    (("pote", "aromático", "comida", "bolo", "pedra mágica", "frasco", "consumível", "lágrima"), "Consumíveis"),
    (("material", "ingrediente"), "Materiais"), (("moeda", "alma"), "Almas e moedas"),
    (("chave", "item especial", "item-chave"), "Itens-chave"),
    (("ferramenta", "instrumento de caçador"), "Ferramentas"), (("livro de receitas", "receita"), "Livros de receitas"),
    (("lembrança", "relíquia", "tesouro"), "Relíquias e lembranças"),
    (("fragmento", "melhoria", "sino"), "Melhorias"),
]
PACK_ARMAS = {"Armas de truque", "Armas de fogo", "Ferrões e agulhas", "Catalisadores", "Munição", "Escudos"}


def grupo_item(e, sp):
    """(pack, pasta) de um item: armas, escudos e catalisadores vão para shv-armas, o resto para shv-itens."""
    cat = (e.get("categoria_item") or "").lower()
    base = sp.get("base")
    for chaves, nome in GRUPO_ITEM:
        if any(cat.startswith(c) or f" {c}" in f" {cat}" for c in chaves) and nome in PACK_ARMAS:
            return "shv-armas", nome
    if base in GRUPO_ARMA:
        return "shv-armas", GRUPO_ARMA[base]
    if cat == "arma" or cat.startswith(("arma ", "arma(")):
        return "shv-armas", "Outras armas"
    for chaves, nome in GRUPO_ITEM:
        if any(cat.startswith(c) for c in chaves):
            return "shv-itens", nome
    return "shv-itens", "Itens maravilhosos" if "maravilhoso" in cat or not cat else cat.split(" (")[0].capitalize()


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
    rel = [x for x in (link_db(r) for r in e.get("relacoes", []) or []) if x] if "link_db" in globals() else []
    if e.get("nome_original"):
        bits.append(f"Original: {md(e['nome_original'])}")
    if e.get("jogo"):
        bits.append(f"Jogo: {md(e['jogo'])}")
    out = f'<p class="shv-fonte"><small>{" · ".join(bits)}</small></p>' if bits else ""
    if rel:
        out = "<p><strong>Veja também:</strong> " + ", ".join(rel) + "</p>" + out
    return out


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
        # extensões das classes novas: DAE, exigências (escudo/armadura/nível), auras e valores da origem
        mf = e["flags"].setdefault(core.MODULE_ID, {})
        for chave, yk in (("requer", "requer"), ("origem", "origem"), ("penalidadePesado", "penalidade_pesado"),
                          ("escolha", "escolha"), ("perTurno", "por_turno"), ("ganho", "ganho"),
                          ("escalaQuantidade", "escala_quantidade"), ("curaAcerto", "cura_acerto"), ("porUsos", "por_usos")):
            if sp.get(yk):
                mf[chave] = sp[yk]
        if sp.get("requer"):
            e["disabled"] = True  # o script liga quando a exigência é cumprida
        if sp.get("escolha") and not sp.get("escolha_ligado"):
            e["disabled"] = True  # ligado pela janela de escolha
        if sp.get("aura"):
            au = sp["aura"]
            mf["aura"] = {"raio": au.get("raio", 5),
                          "disposicao": {"aliado": 1, "inimigo": -1, "qualquer": 0}.get(au.get("disposicao", "aliado"), 1),
                          "aplicaASi": bool(au.get("a_si", False))}
            e["transfer"], e["disabled"] = False, True  # modelo: o script cria a aura de verdade
        dae = {}
        if sp.get("dae"):
            dae["specialDuration"] = list(sp["dae"])
        if sp.get("proprio"):
            dae["selfTarget"] = True
        if dae:
            e["flags"]["dae"] = dae
        if not mf:
            e["flags"].pop(core.MODULE_ID)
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
        if kind == "summon":
            perfis = []
            for pf in sp.get("perfis", []):
                alvo = INDEX.get(pf.get("ator", ""))
                if alvo:
                    perfis.append(dict(pf, uuid=uuid(alvo[0], alvo[1], "Actor")))
                elif INDEX:
                    WARN.append(f"{owner_key}: ator '{pf.get('ator')}' não encontrado para invocar")
            sp["perfis"] = perfis
            if not perfis:
                kind = "utility"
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
        if sp.get("auto"):
            a["flags"].setdefault(core.MODULE_ID, {})["auto"] = sp["auto"]
            ign = sp["auto"].get("ignoraResistencia")
            if ign:
                # MidiQOL lê a lista na atividade; sem ele, o motor do módulo faz o mesmo
                a.setdefault("midiProperties", {})["ignoreTraits"] = [f"idr.{t}" for t in ign]
        if sp.get("midi"):
            mi = sp["midi"]
            if mi.get("condicao") is not None:
                a["useConditionText"] = str(mi["condicao"])
            mp = {}
            if mi.get("escolher_efeitos"):
                mp["chooseEffects"] = True
            if mi.get("dispara"):
                mp["_dispara"] = mi["dispara"]
                mp["triggeredActivityTargets"] = mi.get("dispara_alvos", "hitTargets")
                mp["triggeredActivityConditionText"] = mi.get("dispara_condicao", "")
                mp["triggeredActivityConsume"] = False
                mp["triggeredActivityConfigure"] = False
            if mi.get("magico"):
                mp["magicEffect"] = mp["magicDamage"] = True
            if mp:
                a["midiProperties"] = {**a.get("midiProperties", {}), **mp}
        acts.append(a)
    # MidiQOL: atividade disparada pelo nome -> id
    by_name = {a["name"]: a["_id"] for a in acts}
    for a in acts:
        mp = a.get("midiProperties") or {}
        alvo = mp.pop("_dispara", None)
        if alvo:
            if alvo in by_name:
                mp["triggeredActivityId"] = by_name[alvo]
            else:
                WARN.append(f"{owner_key}: atividade disparada '{alvo}' não existe")
    return acts


SPELL_DB = {}   # nome pt (minúsculo) -> uuid de magia do módulo


def resolve_spell_ref(name):
    key = name.strip().lower().replace("*", "")
    if key in SPELL_DB:
        return SPELL_DB[key]
    s = core.srd_spell(key)
    return s[0] if s else None


GATILHOS = (("aoReceber", "ao_receber"), ("aoZerarPV", "ao_zerar_pv"), ("aoConjurar", "ao_conjurar"))


def gatilhos(spec, flags):
    """Gatilhos do motor de automação no item (ao entrar na ficha, ao zerar PV, ao conjurar)."""
    for chave, yk in GATILHOS:
        if (spec or {}).get(yk):
            flags[chave] = spec[yk]
    return flags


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
    flags = gatilhos(spec, {})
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
            magias_conc = {}  # nível -> [uuid] (magias que a característica concede, sempre preparadas)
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
                    for nm_mag in (fs or {}).get("magias_concedidas", []):
                        ref = resolve_spell_ref(nm_mag)
                        if ref:
                            magias_conc.setdefault(int(lvl), []).append(ref)
                        else:
                            WARN.append(f"{e['id']}: magia concedida '{nm_mag}' não encontrada")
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
            for lvl, uu in sorted(magias_conc.items()):
                advs.append(core.adv_item_grant(f"{sk}:magias-concedidas", lvl, uu, title="Magias Concedidas",
                                                spell={"prepared": 2, "method": "pact" if cls == "warlock" else "spell"}))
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
    flags = gatilhos(sp, {"classes": classes, "tradicao": e.get("tradicao", "")})
    if links:
        flags["links"] = links
    return item(key, e["nome"], "spell", system, img=sp.get("img", "icons/magic/symbols/runes-star-orange-purple.webp"),
                effects=effs, folder=folder_id, flags=flags)


ESCOLA_ER = {"carian": "cariana", "lua cariana": "cariana", "gravidade": "gravitacional", "noite": "noturna",
             "sangue": "chama de sangue", "gigantes do fogo": "gigantes de Fogo", "gigantes de fogo": "gigantes de Fogo",
             "ordem dourada": "Ordem Dourada", "chama frenética": "Chama Frenética", "chama negra de godwyn": "chama negra de Godwyn",
             "pele divina": "Pele Divina", "facas negras": "Facas Negras", "dragões antigos": "Dragões Antigos",
             "haima": "Haima", "comunhão": "comunhão dracônica"}


def grupo_magia(u, e):
    """Caminho de pastas de uma magia dentro do universo: Elden Ring e Dark Souls separam feitiços e encantamentos."""
    t = (e.get("tradicao") or "").strip()
    tags = set(e.get("tags", []))
    tl = t.lower()
    if u == "elden-ring":
        if tl.startswith("feitiç") or "feitiço" in tags or "feitiçaria" in tags and not tl.startswith("encant"):
            escola = re.sub(r"^feitiçaria\s*(?:dos|das|de|da|do)?\s*|[()]", "", t, flags=re.I).strip().lower()
            escola = escola if escola == "sangue" else ESCOLA_ER.get(escola, escola)
            return ["Feitiços", (escola[:1].upper() + escola[1:]) if escola else "Outros feitiços"]
        escola = re.sub(r"^(?:encantamento|comunhão)\s*(?:dos|das|de|da|do)?\s*|[()]", "", t, flags=re.I).strip().lower()
        if tl.startswith("comunhão") or "dragão" in escola:
            escola = "comunhão dracônica"
        escola = ESCOLA_ER.get(escola, escola)
        return ["Encantamentos", (escola[:1].upper() + escola[1:]) if escola else "Outros encantamentos"]
    if u == "dark-souls":
        jogo = re.search(r"\((Dark Souls(?: II| III)?)\)", t)
        jogo = jogo.group(1) if jogo else {"DS1": "Dark Souls", "DS2": "Dark Souls II", "DS3": "Dark Souls III"}.get(
            (e.get("jogo") or "").split("/")[0], "Vários jogos")
        for chave, nome in (("feitiç", "Feitiçarias"), ("milagre", "Milagres"), ("piromancia", "Piromancias"),
                            ("malefic", "Maleficências")):
            if tl.startswith(chave) or chave in " ".join(tags):
                return [nome, jogo]
        return ["Feitiçarias", jogo]
    if u == "bloodborne":
        return ["Ferramentas de caçador" if "caçador" in tl or "ferramenta de caçador" in tags else "Ritos e hemomancia"]
    if u == "hollow-knight":
        if "seda" in tl or "needolin" in tl or "silksong" in tags:
            return ["Artes de Seda e canções"]
        if "alma" in tl or "sonho" in tl or "pesadelo" in tl:
            return ["Feitiços de Alma e sonhos"]
        return ["Habilidades"]
    return []


def pasta_magia(pack, raiz, u, e):
    pasta = raiz
    for nome in grupo_magia(u, e):
        pasta = subpasta(pack, pasta, nome)
    return pasta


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
            doc = spell_doc(e["id"], e, sp, pasta_magia(pack, folders[u], u, e)["_id"])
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
        doc = spell_doc(key, base, x, pasta_magia(pack, folders[u], u, base)["_id"])
        add(pack, doc, key)
        SPELL_DB[x["nome"].lower()] = uuid(pack, doc["_id"])
    flush_folders(pack, folders, used)


base_entries = {}

# ---------------------------------------------------------------------------
# Origens: raças, linhagens, antecedentes e talentos
# ---------------------------------------------------------------------------
import heuristica  # noqa: E402

TAMANHOS = {"miúdo": "tiny", "pequeno": "sm", "médio": "med", "grande": "lg", "enorme": "huge", "imenso": "grg"}
TIPOS = {"humanoide": "humanoid", "morto-vivo": "undead", "fera": "beast", "monstruosidade": "monstrosity",
         "fada": "fey", "feérico": "fey", "constructo": "construct", "celestial": "celestial", "corruptor": "fiend",
         "demônio": "fiend", "ínfero": "fiend", "dragão": "dragon", "gigante": "giant", "aberração": "aberration",
         "planta": "plant", "elemental": "elemental", "limo": "ooze", "gosma": "ooze", "inseto": "beast"}
ATR_DB = {"for": "str", "des": "dex", "con": "con", "int": "int", "sab": "wis", "car": "cha"}
FEATS_SRD = {"alerta": "phbftAlert000000", "iniciado em magia": "phbftMagicInitia",
             "atacante selvagem": "phbftSavageAttac", "habilidoso": "phbftSkilled0000"}


def merge_spec(auto, over):
    if not over:
        return auto
    out = dict(auto)
    for k, v in over.items():
        out[k] = v
    return out


def trait_feat(key, nome, desc, over, requirements, folder_id, subtype=""):
    """Traço racial: feat com automação heurística + sobrescrita."""
    auto, avancos = heuristica.analisar(nome, desc, {"spells": resolve_spell_ref})
    spec = merge_spec(auto, over)
    doc = feature_doc(key, nome, p(desc), spec, ftype="race", subtype=subtype, requirements=requirements,
                      img_default=(over or {}).get("img", "icons/magic/symbols/rune-sigil-white-pink.webp"),
                      folder_id=folder_id)
    advs = []
    if not (over or {}).get("sem_avancos"):
        for i, (kind, dd) in enumerate(avancos):
            if kind == "trait":
                advs.append(core.adv_trait(f"{key}:{i}", 0, dd.get("grants", ()), dd.get("choices", ()),
                                           title="Proficiências"))
            elif kind == "spell":
                sp = {"prepared": 2, "method": "spell", "ability": [dd["ability"]] if dd["ability"] else []}
                adv = core.adv_item_grant(f"{key}:{i}", dd["level"], [dd["uuid"]], title="Magia inata", spell=sp,
                                          optional=dd["optional"])
                if dd["lr"]:
                    adv["configuration"]["spell"]["uses"] = {"max": "1", "per": "lr", "requireSlot": False}
                advs.append(adv)
    for mk in (over or {}).get("concede", []):
        ref = INDEX.get(mk)
        if ref:
            advs.append(core.adv_item_grant(f"{key}:{mk}", 0, [uuid(ref[0], ref[1])], title="Recurso"))
        else:
            WARN.append(f"{key}: mecânica {mk} não existe")
    doc["system"]["advancement"] = {a["_id"]: a for a in advs}
    return doc


def asi_feat(key, nome, atributos, folder_id):
    fixed = {ATR_DB[k]: v for k, v in atributos.items() if k in ATR_DB and isinstance(v, int)}
    escolha = atributos.get("escolha", "")
    pts = 0
    m = re.search(r"\+1 em (dois|um|mais um)", escolha)
    if m:
        pts = 2 if m.group(1) == "dois" else 1
    if "+2 e +1" in escolha:
        pts = 3
    txt = ", ".join(f"+{v} {k.upper()}" for k, v in atributos.items() if isinstance(v, int))
    html = (f"<p>Regra de 2014: {md(txt or '')}{(' · ' + md(escolha)) if escolha else ''}.</p>"
            "<p>Se a mesa usa as regras de 2024 (atributos vêm do antecedente), desmarque este item ao "
            "escolher a espécie.</p>")
    adv = core.adv_asi_race(key, fixed, pts)
    system = core.feat_system(slug(nome), html, ftype="race", advancement=[adv])
    return item(key, nome, "feat", system, img="icons/magic/control/buff-strength-muscle-damage.webp",
                folder=folder_id)


def parse_sentidos(t):
    out = {"darkvision": None, "blindsight": None, "tremorsense": None, "truesight": None}
    t = (t or "").lower()
    for word, k in (("visão no escuro", "darkvision"), ("às cegas", "blindsight"), ("sísmic", "tremorsense"),
                    ("tremor", "tremorsense"), ("verdadeira", "truesight")):
        m = re.search(word + r"[^0-9]*(\d+) pés", t)
        if m:
            out[k] = int(m.group(1))
    return out


def lang_trait(key, idiomas):
    t = (idiomas or "").lower()
    grants, choices = [], []
    if "comum" in t:
        grants.append("languages:standard:common")
    m = re.search(r"(um|dois) idiomas? à escolha", t)
    if m:
        choices.append((1 if m.group(1) == "um" else 2, ["languages:*"]))
    if not grants and not choices:
        return None
    return core.adv_trait(f"{key}:idiomas", 0, grants, choices, title="Idiomas",
                          hint=md(idiomas))


def build_origens():
    pack = "shv-origens"
    over_all = load_yaml(os.path.join(AUTO, "racas.yaml")) or {}
    folders = uni_folders(pack)
    used = set()
    for u in UNIVERSOS:
        racas = load(u, "racas")
        origens = load(u, "origens")
        if not racas and not origens:
            continue
        used.add(u)
        f_esp = folder(f"{pack}:{u}:esp", "Espécies", "Item", parent=folders[u]["_id"], sort=1)
        f_tr = folder(f"{pack}:{u}:tr", "Traços de Espécie", "Item", parent=folders[u]["_id"], sort=2)
        f_bg = folder(f"{pack}:{u}:bg", "Antecedentes", "Item", parent=folders[u]["_id"], sort=3)
        PACKS.setdefault(pack, []).extend([f_esp, f_tr, f_bg])
        for e in racas:
            over = over_all.get(e["id"], {})
            sub_f = folder(f"{pack}:{e['id']}", e["nome"], "Item", parent=f_tr["_id"])
            PACKS[pack].append(sub_f)
            grants = []
            for t in e.get("tracos", []):
                k = f"{e['id']}:{slug(t['nome'])}"
                doc = trait_feat(k, t["nome"], t["desc"], over.get(t["nome"]), e["nome"], sub_f["_id"])
                add(pack, doc, k)
                grants.append(uuid(pack, doc["_id"]))
            asi = asi_feat(f"{e['id']}:asi", f"Atributos de {e['nome']} (2014)", e.get("atributos") or {}, sub_f["_id"])
            add(pack, asi, f"{e['id']}:asi")
            advs = [core.adv_item_grant(f"race:{e['id']}", 0, grants, title=f"Traços de {e['nome']}")]
            g_asi = core.adv_item_grant(f"race:{e['id']}:asi", 0, [uuid(pack, asi["_id"])],
                                        title="Atributos (regra de 2014)", optional=True,
                                        hint="Desmarque se usar as regras de 2024.")
            g_asi["configuration"]["items"][0]["optional"] = True
            advs.append(g_asi)
            # linhagens
            if e.get("subracas"):
                pool = []
                for s_ in e["subracas"]:
                    lk = f"{e['id']}:lin:{slug(s_['nome'])}"
                    lg = []
                    for t in s_.get("tracos", []):
                        k = f"{lk}:{slug(t['nome'])}"
                        doc = trait_feat(k, t["nome"], t["desc"], over.get(t["nome"]), s_["nome"], sub_f["_id"])
                        add(pack, doc, k)
                        lg.append(uuid(pack, doc["_id"]))
                    ladv = []
                    if lg:
                        ladv.append(core.adv_item_grant(lk, 0, lg, title=f"Traços de {s_['nome']}"))
                    if s_.get("atributos"):
                        a2 = asi_feat(f"{lk}:asi", f"Atributos de {s_['nome']} (2014)", s_["atributos"], sub_f["_id"])
                        add(pack, a2, f"{lk}:asi")
                        g2 = core.adv_item_grant(f"{lk}:asi", 0, [uuid(pack, a2["_id"])], title="Atributos (2014)",
                                                 optional=True)
                        g2["configuration"]["items"][0]["optional"] = True
                        ladv.append(g2)
                    html = p(s_.get("desc")) + "".join(f"<p><strong>{md(t['nome'])}.</strong> {md(t['desc'])}</p>"
                                                      for t in s_.get("tracos", []))
                    system = core.feat_system(slug(s_["nome"]), html, ftype="race", subtype="lineage",
                                              requirements=e["nome"], advancement=ladv)
                    ldoc = item(lk, s_["nome"], "feat", system, img="icons/sundries/flags/banner-worn-blue.webp",
                                folder=sub_f["_id"])
                    add(pack, ldoc, lk)
                    pool.append(uuid(pack, ldoc["_id"]))
                ch = {
                    "_id": make_id("adv", e["id"], "linhagem"), "type": "ItemChoice", "title": "Linhagem",
                    "configuration": {"allowDrops": True, "choices": {"0": {"count": 1, "replacement": False}},
                                      "pool": [{"uuid": x, "sort": 0} for x in pool],
                                      "restriction": {"list": [], "school": [], "type": "race", "subtype": "lineage"},
                                      "sorting": "a", "spell": None, "type": "feat"},
                    "value": {"added": {}, "replaced": {}}, "hint": "Escolha uma linhagem (sub-raça).", "flags": {},
                }
                advs.append(ch)
            tam = (e.get("tamanho") or "médio").lower()
            sizes = [v for k, v in TAMANHOS.items() if k in tam.split("(")[0]] or ["med"]
            advs.append(core.adv_size(f"race:{e['id']}", sizes, hint=md(e.get("tamanho"))))
            lt = lang_trait(f"race:{e['id']}", e.get("idiomas"))
            if lt:
                advs.append(lt)
            desl = e.get("deslocamento") or {}
            speeds = {"walk": str(desl.get("caminhada", 30))}
            for pt, en in (("voo", "fly"), ("escalada", "climb"), ("natação", "swim"), ("escavação", "burrow")):
                if desl.get(pt):
                    speeds[en] = str(desl[pt])
            tipo = (e.get("tipo_criatura") or "humanoide").lower()
            html = (epigrafe(e) + p(e.get("resumo")) + p(e.get("lore")) +
                    f"<p><strong>Idade.</strong> {md(e.get('idade'))}</p>" +
                    f"<p><strong>Tendência.</strong> {md(e.get('tendencia'))}</p>" +
                    f"<p><strong>Tamanho.</strong> {md(e.get('tamanho'))}. <strong>Idiomas.</strong> {md(e.get('idiomas'))}</p>" +
                    "".join(f"<p><strong>{md(t['nome'])}.</strong> {md(t['desc'])}</p>" for t in e.get("tracos", [])) +
                    (f"<p><strong>Linhagens:</strong> {', '.join(md(s_['nome']) for s_ in e.get('subracas', []))}.</p>"
                     if e.get("subracas") else "") +
                    (f"<p><strong>Nomes:</strong> {md(', '.join(e['nomes']) if isinstance(e.get('nomes'), list) else e.get('nomes'))}</p>"
                     if e.get("nomes") else "") +
                    (f"<p><strong>Restrição:</strong> {md(e['restricao'])}</p>" if e.get("restricao") else "") + rodape(e))
            system = {
                "description": {"value": html, "chat": ""}, "source": core.source(), "identifier": slug(e["nome"]),
                "advancement": {a["_id"]: a for a in advs},
                "movement": {"units": None, "hover": False, "speeds": speeds, "ignoredDifficultTerrain": []},
                "senses": {"units": None, "special": "", "ranges": parse_sentidos(e.get("sentidos"))},
                "type": {"value": next((v for k, v in TIPOS.items() if k in tipo), "humanoid"), "custom": "",
                         "subtype": ""},
            }
            doc = item(f"race:{e['id']}", e["nome"], "race", system, img=over.get("_img", "icons/environment/people/commoner.webp"),
                       folder=f_esp["_id"])
            add(pack, doc, e["id"])
        for e in origens:
            build_background(pack, e, f_bg["_id"])
    flush_folders(pack, folders, used)


def build_background(pack, e, folder_id):
    k = f"bg:{e['id']}"
    advs = []
    abil = [ATR_DB.get(a.lower()[:3]) for a in e.get("atributos_2024", [])]
    abil = [a for a in abil if a]
    if abil:
        advs.append(core.adv_asi_background(k, abil, hint="Aumente um em 2 e outro em 1, ou os três em 1 (máx. 20)."))
    skills = [heuristica.PERICIAS.get(s_.lower()) for s_ in e.get("proficiencias", [])]
    skills = [f"skills:{s_}" for s_ in skills if s_]
    if skills:
        advs.append(core.adv_trait(k, 0, skills, title="Proficiências do Antecedente"))
    tal = (e.get("talento_2024") or "").lower()
    base = re.sub(r"\s*\(.*\)", "", tal)
    feat_ref = None
    if base in FEATS_SRD:
        feat_ref = f"Compendium.dnd5e.feats24.Item.{FEATS_SRD[base]}"
    else:
        for kk, (pk, did, _) in INDEX.items():
            if kk.split("-tal-")[-1:] and pk == "shv-talentos":
                pass
        mod_feat = TALENTO_POR_NOME.get(base)
        if mod_feat:
            feat_ref = mod_feat
    if feat_ref:
        advs.append(core.adv_item_grant(k, 0, [feat_ref], title="Talento do Antecedente"))
    lt = lang_trait(k, ", ".join(e.get("idiomas", [])) if isinstance(e.get("idiomas"), list) else e.get("idiomas"))
    if lt:
        advs.append(lt)
    trs = e.get("tracos_sugeridos") or {}
    tabela = ""
    for chave, rot in (("personalidade", "Traço de Personalidade"), ("ideal", "Ideal"), ("vinculo", "Vínculo"),
                       ("defeito", "Defeito")):
        if trs.get(chave):
            tabela += (f"<h4>{rot}</h4><table><thead><tr><td><p>d{len(trs[chave])}</p></td><td><p>{rot}</p></td></tr>"
                       f"</thead><tbody>" + "".join(f"<tr><td><p>{i + 1}</p></td><td><p>{md(x)}</p></td></tr>"
                                                   for i, x in enumerate(trs[chave])) + "</tbody></table>")
    car = e.get("caracteristica") or {}
    html = (epigrafe(e) + p(e.get("resumo")) + p(e.get("lore")) +
            f"<p><strong>Atributos (2024):</strong> {', '.join(e.get('atributos_2024', []))}</p>" +
            f"<p><strong>Talento (2024):</strong> {md(e.get('talento_2024'))}"
            + ("" if feat_ref else " (fora do SRD 5.2: adicione o talento do seu Livro do Jogador)") + "</p>" +
            f"<p><strong>Perícias:</strong> {', '.join(e.get('proficiencias', []))}</p>" +
            f"<p><strong>Ferramentas:</strong> {md(', '.join(e.get('ferramentas', [])))}</p>" +
            f"<p><strong>Idiomas:</strong> {md(', '.join(e.get('idiomas', [])) if isinstance(e.get('idiomas'), list) else e.get('idiomas'))}</p>" +
            f"<p><strong>Equipamento:</strong> {md(', '.join(e.get('equipamento', [])))}</p>" +
            (f"<h3>{md(car.get('nome'))}</h3>{p(car.get('desc'))}" if car else "") + tabela + rodape(e))
    system = {"description": {"value": html, "chat": ""}, "source": core.source(), "identifier": slug(e["nome"]),
              "advancement": {a["_id"]: a for a in advs}, "startingEquipment": [], "wealth": "50"}
    doc = item(k, e["nome"], "background", system, img="icons/sundries/documents/document-sealed-brown-red.webp",
               folder=folder_id)
    add(pack, doc, e["id"])


TALENTO_POR_NOME = {}


@step
def build_talentos():
    pack = "shv-talentos"
    over_all = load_yaml(os.path.join(AUTO, "talentos.yaml")) or {}
    folders = uni_folders(pack)
    used = set()
    for u in UNIVERSOS:
        for e in load(u, "talentos"):
            used.add(u)
            over = over_all.get(e["id"])
            texto = " ".join(e.get("beneficios") or [e.get("desc", "")])
            auto, _ = heuristica.analisar(e["nome"], texto, {"spells": resolve_spell_ref})
            spec = merge_spec(auto, over)
            tipo = (e.get("tipo_talento") or "geral").lower()
            subtype = {"origem": "origin", "geral": "general", "épico": "epicBoon"}.get(tipo, "general")
            html = (epigrafe(e) + p(e.get("resumo")) +
                    (f"<p><em>Pré-requisito: {md(e['prerequisito'])}</em></p>" if e.get("prerequisito") else "") +
                    "<ul>" + "".join(f"<li><p>{md(b)}</p></li>" for b in (e.get("beneficios") or [e.get("desc", "")])) +
                    "</ul>" + rodape(e))
            doc = feature_doc(e["id"], e["nome"], html, spec, ftype="feat", subtype=subtype,
                              img_default=(over or {}).get("img", "icons/sundries/scrolls/scroll-bound-gold-brown.webp"),
                              folder_id=folders[u]["_id"])
            m = re.match(r"\+1 em (\w+)(?: ou (\w+))?", (e.get("beneficios") or [""])[0])
            if m:
                ok = [heuristica.ATRIB.get(x.lower()) for x in m.groups() if x]
                allab = ["str", "dex", "con", "int", "wis", "cha"]
                adv = {"_id": make_id("adv", e["id"], "asi"), "type": "AbilityScoreImprovement",
                       "configuration": {"cap": 1, "fixed": {a: 0 for a in allab},
                                         "locked": [a for a in allab if a not in ok], "points": 1},
                       "value": {}, "level": 0, "title": "", "hint": "", "flags": {}}
                doc["system"]["advancement"] = {adv["_id"]: adv}
            m = re.search(r"(\d+)º nível", e.get("prerequisito") or "")
            if m:
                doc["system"]["prerequisites"]["level"] = int(m.group(1))
            add(pack, doc, e["id"])
            TALENTO_POR_NOME[e["nome"].lower()] = uuid(pack, doc["_id"])
    flush_folders(pack, folders, used)

# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Itens
# ---------------------------------------------------------------------------

RARIDADE = {"comum": "common", "incomum": "uncommon", "raro": "rare", "muito raro": "veryRare",
            "lendário": "legendary", "artefato": "artifact"}
PRECO = {"common": 100, "uncommon": 400, "rare": 4000, "veryRare": 40000, "legendary": 200000, "artifact": 0}
LOOT_TIPO = {"loot": "treasure"}


def raridade(txt):
    t = (txt or "").lower().split(" a ")[0].strip()
    return RARIDADE.get(t, "common")


def sintonia(v):
    if not v:
        return "", ""
    s = str(v).strip()
    if s.lower().startswith("não"):
        return "", s
    extra = ""
    m = re.search(r"\((.+)\)", s)
    if m:
        extra = m.group(1)
    elif not s.lower().startswith("sim"):
        extra = s
    return "required", extra


def build_itens():
    import copy
    over_all = load_yaml(os.path.join(AUTO, "itens.yaml")) or {}
    base_db = json.load(open(os.path.join(ROOT, "tools", "lib", "equip_base.json"), encoding="utf-8"))
    pastas = {"shv-itens": uni_folders("shv-itens"), "shv-armas": uni_folders("shv-armas")}
    usados = {"shv-itens": set(), "shv-armas": set()}
    for u in UNIVERSOS:
        for e in load(u, "itens"):
            key = e["id"]
            sp = dict(over_all.get(key) or {})
            if not over_all.get(key):
                WARN.append(f"{key}: item sem automação em itens.yaml")
            pack, grupo = grupo_item(e, sp)
            usados[pack].add(u)
            pasta = subpasta(pack, pastas[pack][u], grupo)
            owner = f"item:{key}"
            effs, eff_ids = build_effects(owner, sp.get("efeitos"))
            links = []
            acts = build_activities(owner, sp.get("atividades"), eff_ids, links)
            rar = raridade(e.get("raridade"))
            att, att_req = sintonia(e.get("sintonia"))
            # descrição
            linhas = [f"<p><em>{md(e.get('categoria_item', '').capitalize())}, {md(e.get('raridade', ''))}"
                      + (" (requer sintonia" + (f" {md(att_req)}" if att_req else "") + ")" if att else "")
                      + "</em></p>"]
            if e.get("resumo"):
                linhas.append(f"<blockquote class=\"shv-epigrafe\"><p><em>{md(e['resumo'])}</em></p></blockquote>")
            linhas.append(p(e.get("desc", "")))
            if e.get("cargas"):
                linhas.append(f"<p><strong>Cargas:</strong> {md(e['cargas'])}</p>")
            if e.get("dano"):
                linhas.append(f"<p><strong>Dano:</strong> {md(e['dano'])}</p>")
            html = "".join(linhas) + rodape(e) + nota_html(sp.get("nota"))
            usos_sp = sp.get("usos")
            if usos_sp is not None:
                usos_sp = dict(usos_sp)
                usos_sp.setdefault("rec", [])
            magic = rar != "common" or bool(sp.get("bonus")) or bool(att)
            flags = gatilhos(sp, {"links": links} if links else {})
            if sp.get("recurso_compartilhado"):
                ref = INDEX.get(sp["recurso_compartilhado"])
                if ref:
                    flags["recursoCompartilhado"] = {"pack": ref[0], "id": ref[1],
                                                     "identificador": sp.get("recurso_ident", "")}
                elif INDEX:
                    WARN.append(f"{key}: recurso compartilhado '{sp['recurso_compartilhado']}' não existe")
            if sp.get("acumulo"):
                flags["acumulo"] = sp["acumulo"]
            if sp.get("acumulo_critico"):
                flags["acumuloCritico"] = sp["acumulo_critico"]

            if sp.get("base"):
                b = copy.deepcopy(base_db[sp["base"]])
                kind = b["type"]
                s = b["system"]
                img = sp.get("img") or b["img"]
                s["description"] = {"value": html, "chat": ""}
                s["source"] = core.source()
                s["rarity"] = "" if (rar == "common" and not magic) else rar
                s["attunement"] = att
                s["identifier"] = slug(e["nome"])
                if magic:
                    s["price"] = {"value": PRECO[rar] or s["price"]["value"], "denomination": "gp"}
                props = list(s.get("properties", []))
                for pr in sp.get("propriedades_extra", []):
                    if pr not in props:
                        props.append(pr)
                if magic and "mgc" not in props:
                    props.append("mgc")
                s["properties"] = props
                if kind == "weapon":
                    s["magicalBonus"] = sp.get("bonus")
                    if sp.get("alcance_arremesso"):
                        a, l = sp["alcance_arremesso"]
                        s["range"].update({"value": a, "long": l})
                    base_acts = {}
                    for old in s.get("activities", {}).values():
                        old = copy.deepcopy(old)
                        old["_id"] = make_id("activity", owner, "base", old["type"])
                        if old["type"] == "attack":
                            if sp.get("dano_extra"):
                                old["damage"]["parts"] = [core.damage_part(f"{f} {t}") for f, t in sp["dano_extra"]]
                            if sp.get("ataque_atr"):
                                old["attack"]["ability"] = core.ABIL[sp["ataque_atr"]]
                        base_acts[old["_id"]] = old
                    for a in acts:
                        if a["range"]["units"] in ("ft",):
                            a["range"]["override"] = True
                    s["activities"] = base_acts | {a["_id"]: a for a in acts}
                else:  # escudo
                    s["armor"]["magicalBonus"] = sp.get("bonus")
                    s["activities"] = {a["_id"]: a for a in acts}
                if usos_sp is not None:
                    s["uses"] = core.uses(usos_sp)
            else:
                tipo = sp.get("tipo", "wondrous")
                img = sp.get("img")
                if tipo == "consumable":
                    kind = "consumable"
                    sub = sp.get("subtipo", "potion")
                    s = {
                        "description": {"value": html, "chat": ""}, "source": core.source(),
                        "quantity": sp.get("quantidade", 1), "weight": {"value": 0.5, "units": "lb"},
                        "price": {"value": PRECO[rar] // 2, "denomination": "gp"}, "rarity": rar,
                        "identified": True, "unidentified": {"description": ""},
                        "type": {"value": sub, "subtype": "firearmBullet" if sub == "ammo" else ""},
                        "uses": core.uses(usos_sp) | {"autoDestroy": bool(sp.get("destroi"))},
                        "properties": ["mgc"] if magic else [], "activities": {a["_id"]: a for a in acts},
                        "identifier": slug(e["nome"]), "attunement": att, "attuned": False, "equipped": False,
                        "container": None, "magicalBonus": None,
                    }
                elif tipo == "loot":
                    kind = "loot"
                    s = {
                        "description": {"value": html, "chat": ""}, "source": core.source(),
                        "quantity": sp.get("quantidade", 1), "weight": {"value": 0, "units": "lb"},
                        "price": {"value": 1, "denomination": "gp"}, "rarity": "", "identified": True,
                        "unidentified": {"description": ""}, "type": {"value": "treasure", "subtype": ""},
                        "properties": [], "identifier": slug(e["nome"]), "container": None,
                    }
                else:
                    b = copy.deepcopy(base_db["_wondrous"])
                    kind = "equipment"
                    s = b["system"]
                    s["description"] = {"value": html, "chat": ""}
                    s["source"] = core.source()
                    s["type"] = {"value": tipo, "baseItem": ""}
                    s["rarity"] = rar
                    s["attunement"] = att
                    s["attuned"] = False
                    s["identifier"] = slug(e["nome"])
                    s["price"] = {"value": PRECO[rar], "denomination": "gp"}
                    s["properties"] = ["mgc"] if magic else []
                    s["quantity"] = sp.get("quantidade", 1)
                    s["uses"] = core.uses(usos_sp)
                    s["activities"] = {a["_id"]: a for a in acts}
                    if sp.get("armadura"):  # {ca, des (máx. ou null), forca}
                        arm = sp["armadura"]
                        s["armor"] = {"value": arm["ca"], "magicalBonus": sp.get("bonus"), "dex": arm.get("des")}
                        s["strength"] = arm.get("forca")
                        s["weight"] = {"value": {"light": 10, "medium": 25, "heavy": 55}.get(tipo, 5), "units": "lb"}
                        if arm.get("furtividade"):
                            s["properties"] = s["properties"] + ["stealthDisadvantage"]
            doc = item(key, e["nome"], kind, s, img=img, effects=effs, folder=pasta["_id"], flags=flags)
            add(pack, doc, key)
    for pk in pastas:
        flush_folders(pk, pastas[pk], usados[pk])



# ---------------------------------------------------------------------------
# Bestiário
# ---------------------------------------------------------------------------

IMG_TIPO = {
    "humanoid": "icons/environment/people/spearfighter.webp",
    "monstrosity": "icons/creatures/abilities/bear-roar-bite-brown.webp",
    "aberration": "icons/creatures/tentacles/tentacles-octopus-black-pink.webp",
    "fiend": "icons/creatures/unholy/demon-fire-horned-winged-roar.webp",
    "construct": "icons/creatures/magical/construct-iron-stomping-yellow.webp",
    "beast": "icons/creatures/abilities/wolf-howl-moon-white.webp",
    "dragon": "icons/creatures/reptiles/dragon-horned-blue.webp",
    "undead": "icons/magic/death/undead-skeleton-deformed-red.webp",
    "plant": "icons/creatures/tentacles/tentacle-earth-green.webp",
    "celestial": "icons/creatures/magical/humanoid-silhouette-glowing-pink.webp",
    "giant": "icons/creatures/magical/humanoid-giant-forest-blue.webp",
    "fey": "icons/creatures/magical/fae-fairy-winged-glowing-green.webp",
}


def build_bestiario():
    import bestiario
    pack = "shv-bestiario"
    folders = uni_folders(pack, "Actor")
    used = set()
    magias_db = {(d.get("flags", {}).get(core.MODULE_ID) or {}).get("dbId"): d for d in PACKS.get("shv-magias", [])
                 if d["_key"].startswith("!items")}
    for u in UNIVERSOS:
        for e in load(u, "bestiario"):
            used.add(u)
            rel = [x for x in (link_db(r) for r in e.get("relacoes", []) or []) if x]
            extra = ("<p><strong>Veja também:</strong> " + ", ".join(rel) + "</p>") if rel else ""
            tags = set(e.get("tags", []))
            grupo = ("Chefes" if "chefe" in tags else "Espíritos invocáveis" if "espírito" in tags
                     else "Personagens" if tags & {"pdm", "npc", "personagem"} else "Inimigos e criaturas")
            pasta = subpasta(pack, folders[u], grupo, "Actor")
            doc = bestiario.npc_doc(e, pasta["_id"], IMG_TIPO, extra, magias_db)
            add(pack, doc, e["id"], kind="Actor")
    flush_folders(pack, folders, used)


# ---------------------------------------------------------------------------
# Diários (lore, regras variantes e guia)
# ---------------------------------------------------------------------------

ROTULOS = {
    "tipo": "Tipo", "governante": "Governante", "ambiente": "Ambiente", "nd_sugerido": "ND sugerido",
    "locais": "Locais", "habitantes": "Habitantes", "perigos": "Perigos", "tesouros": "Tesouros",
    "ganchos": "Ganchos de aventura", "lema": "Lema", "simbolo": "Símbolo", "lideranca": "Liderança",
    "sede": "Sede", "alinhamento": "Alinhamento", "objetivos": "Objetivos", "recursos": "Recursos",
    "aliados": "Aliados", "inimigos": "Inimigos", "postos": "Postos e patentes", "categoria": "Categoria",
    "estado": "Estado", "dominios": "Domínios", "patrono": "Pode ser patrono", "seguidores": "Seguidores",
    "dogma": "Dogma", "bencao": "Bênção", "regras": "Regras",
}
IGNORAR = {"id", "nome", "nome_original", "jogo", "tags", "resumo", "lore", "foundry", "relacoes", "citacao"}
CATEGORIAS_LORE = [("regioes", "Regiões"), ("faccoes", "Facções"), ("divindades", "Divindades")]


def page_id(jkey, pkey):
    return make_id("page", jkey, pkey)


def link_db(db_id, rotulo=None):
    if db_id in LORE_PAGES:
        jid, pid, nome = LORE_PAGES[db_id]
        return f"@UUID[Compendium.{core.MODULE_ID}.shv-lore.JournalEntry.{jid}.JournalEntryPage.{pid}]{{{rotulo or nome}}}"
    if db_id in INDEX:
        pk, did, kind = INDEX[db_id]
        return f"@UUID[{uuid(pk, did, kind)}]{{{rotulo or NOMES.get(db_id, db_id)}}}"
    return None


def render_valor(v):
    if isinstance(v, str):
        return md(v)
    if isinstance(v, list):
        if v and isinstance(v[0], dict):
            return "".join(f"<p><strong>{md(x.get('nome', ''))}.</strong> {md(x.get('desc', ''))}</p>" for x in v)
        return "<ul>" + "".join(f"<li>{md(str(x))}</li>" for x in v) + "</ul>"
    if isinstance(v, dict):
        if "nome" in v and "desc" in v:
            return f"<p><strong>{md(v['nome'])}.</strong> {md(v['desc'])}</p>"
        return "<ul>" + "".join(f"<li><strong>{md(k.capitalize())}:</strong> {md(str(x))}</li>" for k, x in v.items()) + "</ul>"
    return md(str(v))


def render_entrada(e):
    out = []
    if e.get("resumo"):
        out.append(f'<blockquote class="shv-epigrafe"><p><em>{md(e["resumo"])}</em></p></blockquote>')
    if e.get("lore"):
        out.append(p(e["lore"]))
    for k, v in e.items():
        if k in IGNORAR or v in (None, "", []):
            continue
        rot = ROTULOS.get(k, k.replace("_", " ").capitalize())
        html = render_valor(v)
        if html.startswith(("<ul", "<p")):
            out.append(f"<h3>{rot}</h3>{html}")
        else:
            out.append(f"<p><strong>{rot}:</strong> {html}</p>")
    out.append(rodape(e))
    return "".join(out)


def journal(jkey, nome, pages, folder_id, sort=0):
    jid = make_id("journal", jkey)
    docs = []
    for i, (pkey, pnome, html) in enumerate(pages):
        pid = page_id(jkey, pkey)
        docs.append({
            "_id": pid, "name": pnome, "type": "text", "title": {"show": True, "level": 1},
            "image": {}, "text": {"format": 1, "content": html, "markdown": ""},
            "video": {"controls": True, "volume": 0.5}, "src": None, "system": {},
            "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {}, "category": None,
            "_stats": core.stats(), "_key": f"!journal.pages!{jid}.{pid}",
        })
    return {"_id": jid, "name": nome, "pages": docs, "folder": folder_id, "sort": sort, "categories": [],
            "ownership": {"default": 0}, "flags": {core.MODULE_ID: {"dbId": jkey}}, "_stats": core.stats(),
            "_key": f"!journal!{jid}"}


NOME_MEC = {}
LORE_PAGES = {}   # dbId -> (journal id, page id, nome)
NOMES = {}


def plan_lore():
    """Reserva ids das páginas antes de gerar o resto, para que qualquer documento possa linkar."""
    for u in UNIVERSOS:
        for cat, _ in CATEGORIAS_LORE:
            jkey = f"lore:{u}:{cat}"
            for e in load(u, cat):
                LORE_PAGES[e["id"]] = (make_id("journal", jkey), page_id(jkey, e["id"]), e["nome"])
    for e in load("comum", "regras-variantes"):
        LORE_PAGES[e["id"]] = (make_id("journal", "lore:regras"), page_id("lore:regras", e["id"]), e["nome"])
    for k, v in (load_yaml(os.path.join(AUTO, "mecanicas.yaml")) or {}).items():
        NOME_MEC[k] = v["nome"]
    for u in UNIVERSOS:
        for cat in ("itens", "bestiario", "classes", "magias", "racas", "origens", "talentos"):
            for e in load(u, cat):
                NOMES[e["id"]] = e["nome"]


def build_lore():
    pack = "shv-lore"
    folders = uni_folders(pack, "JournalEntry")
    used = {"comum"}
    # guia e regras variantes
    guia = load_yaml(os.path.join(AUTO, "guia.yaml")) or {}
    if guia:
        add(pack, journal("guia", guia["nome"], [(f"g{i}", pg["nome"], pg["html"]) for i, pg in enumerate(guia["paginas"])],
                          folders["comum"]["_id"], sort=0), "guia", kind="JournalEntry")
    regras = load("comum", "regras-variantes")
    pages = []
    mec_por_regra = {
        "cm-regras-esvaziamento": ["mec-esvaziamento"], "cm-regras-discernimento": ["mec-discernimento"],
        "cm-regras-frenesi": ["mec-frenesi", "mec-acumulos"], "cm-regras-alma": ["mec-reserva-alma"],
        "cm-regras-seda": ["mec-carretel-seda"],
        "cm-regras-frascos": ["mec-frasco-estus", "mec-frasco-lagrimas", "mec-frasco-ceruleo", "mec-frasco-sangue"],
    }
    for e in regras:
        html = render_entrada(e)
        links = [l for l in (link_db(k, NOME_MEC.get(k)) for k in mec_por_regra.get(e["id"], [])) if l]
        if links:
            html += "<p><strong>No compêndio Mecânicas:</strong> " + ", ".join(links) + "</p>"
        pages.append((e["id"], e["nome"], html))
    add(pack, journal("lore:regras", "Regras Variantes Soulslike", pages, folders["comum"]["_id"], sort=100000),
        "lore:regras", kind="JournalEntry")
    for u, (uname, _) in UNIVERSOS.items():
        for j, (cat, cnome) in enumerate(CATEGORIAS_LORE):
            ents = load(u, cat)
            if not ents:
                continue
            used.add(u)
            jkey = f"lore:{u}:{cat}"
            intro = ""
            path = os.path.join(DATA, u, f"{cat}.json")
            with open(path, encoding="utf-8") as fh:
                intro = json.load(fh).get("intro", "")
            pages = []
            if intro:
                pages.append(("intro", "Introdução", p(intro)))
            pages += [(e["id"], e["nome"], render_entrada(e)) for e in ents]
            add(pack, journal(jkey, f"{uname}: {cnome}", pages, folders[u]["_id"], sort=(j + 1) * 100000),
                jkey, kind="JournalEntry")
    flush_folders(pack, folders, used)


# ---------------------------------------------------------------------------
# Classes novas (data/classes-novas/*.json + automacao/classes-novas/*.yaml)
# ---------------------------------------------------------------------------

TIPOS_MAGICOS = ["acid", "lightning", "force", "fire", "cold", "poison", "necrotic", "psychic", "radiant", "thunder"]
PERICIAS = {"acr": "Acrobacia", "ani": "Adestrar Animais", "arc": "Arcanismo", "ath": "Atletismo", "dec": "Enganação",
            "his": "História", "ins": "Intuição", "itm": "Intimidação", "inv": "Investigação", "med": "Medicina",
            "nat": "Natureza", "prc": "Percepção", "prf": "Atuação", "per": "Persuasão", "rel": "Religião",
            "slt": "Prestidigitação", "ste": "Furtividade", "sur": "Sobrevivência"}
ATRIB_PT = {"str": "Força", "dex": "Destreza", "con": "Constituição", "int": "Inteligência", "wis": "Sabedoria",
            "cha": "Carisma"}
ARMAS_PT = {"sim": "armas simples", "mar": "armas marciais"}
ARMAD_PT = {"lgt": "armaduras leves", "med": "armaduras médias", "hvy": "armaduras pesadas", "shl": "escudos"}
CAT_ESCUDO = {"leve": "Leve", "medio": "Médio", "pesado": "Pesado"}
ESTILO_UUIDS = []


def desc_html(texto):
    return "".join(p(x) for x in (texto or "").split("\n") if x.strip())


def adv_asi(owner_key, level, nome=""):
    return {"_id": make_id("adv", owner_key, "asi", level), "type": "AbilityScoreImprovement",
            "configuration": {"points": 2, "fixed": {a: 0 for a in ATRIB_PT}, "cap": 2, "locked": [],
                              "recommendation": None},
            "value": {"type": "asi"}, "level": level, "title": nome, "hint": "", "flags": {}}


def adv_item_choice_estilo(owner_key, pool):
    choices = {"1": {"count": 1, "replacement": False}}
    for lv in range(2, 21):
        choices[str(lv)] = {"count": None, "replacement": True}
    return {"_id": make_id("adv", owner_key, "estilo"), "type": "ItemChoice",
            "configuration": {"choices": choices, "allowDrops": True, "type": "feat",
                              "pool": [{"uuid": u} for u in pool], "spell": None,
                              "restriction": {"type": "feat", "subtype": "fightingStyle", "list": [], "school": []},
                              "sorting": "a"},
            "value": {"added": {}, "replaced": {}}, "title": "Estilo de Luta", "hint": "", "flags": {}}


def trait_cls(owner_key, level, grants=(), choices=(), title="", restriction="primary"):
    a = core.adv_trait(owner_key, level, grants, choices, title=title)
    a["_id"] = make_id("adv", owner_key, "trait", level, title, restriction)
    a["classRestriction"] = restriction
    return a


def feature_nova(key, nome, desc, fs, *, classe, requisito, nivel, folder_id, img_default):
    fs = dict(fs or {})
    advs = []
    owner = f"feat:{key}"
    for lv, n in sorted((fs.get("maestria") or {}).items()):
        advs.append(core.adv_trait(owner, int(lv), choices=[(n, ["weapon:sim:*", "weapon:mar:*"])],
                                   title="Maestria em Armas", mode="mastery"))
    for lv, n in sorted((fs.get("resistencias") or {}).items()):
        advs.append(core.adv_trait(owner, int(lv), choices=[(n, [f"dr:{t}" for t in TIPOS_MAGICOS])],
                                   title="Tolerância Mágica"))
    for lv, n in sorted((fs.get("imunidades") or {}).items()):
        advs.append(core.adv_trait(owner, int(lv), choices=[(n, [f"di:{t}" for t in TIPOS_MAGICOS])],
                                   title="Imunidade Antimagia"))
    if fs.get("escolha_estilo"):
        advs.append(adv_item_choice_estilo(owner, ESTILO_UUIDS))
    doc = feature_doc(key, nome, desc, fs, ftype="class", requirements=requisito, level=nivel,
                      img_default=img_default, folder_id=folder_id, classe=classe)
    for a in advs:
        doc["system"]["advancement"][a["_id"]] = a
    if fs.get("exige_escudo"):
        doc["flags"][core.MODULE_ID]["exigeEscudo"] = True
    return doc


def build_classes_novas():
    pack = "shv-classes-novas"
    for path in sorted(glob.glob(os.path.join(DATA, "classes-novas", "*.json"))):
        c = json.load(open(path, encoding="utf-8"))
        spec = load_yaml(os.path.join(AUTO, "classes-novas", f"{c['identificador']}.yaml")) or {}
        cid = c["identificador"]
        raiz = folder(f"{pack}:{cid}", c["nome"], "Item", color=spec.get("cor"), sort=100000)
        f_car = folder(f"{pack}:{cid}:car", "Características da Classe", "Item", parent=raiz["_id"], sort=200000)
        f_est = folder(f"{pack}:{cid}:est", "Estilos de Luta", "Item", parent=raiz["_id"], sort=800000)
        f_esc = folder(f"{pack}:{cid}:esc", "Escudos", "Item", parent=raiz["_id"], sort=900000)
        PACKS.setdefault(pack, []).extend([raiz, f_car, f_est, f_esc])

        # estilos de luta (talentos)
        ESTILO_UUIDS.clear()
        for est in c.get("estilos", []):
            es = (spec.get("estilos") or {}).get(est["nome"]) or {}
            key = f"{c['id']}:estilo:{slug(est['nome'])}"
            doc = feature_doc(key, est["nome"], p(est["desc"]), es, ftype="feat", subtype="fightingStyle",
                              requirements="Estilo de Luta", img_default="icons/svg/book.svg", folder_id=f_est["_id"])
            if es.get("exige_escudo"):
                doc["flags"][core.MODULE_ID]["exigeEscudo"] = True
            add(pack, doc, key)
            ESTILO_UUIDS.append(uuid(pack, doc["_id"]))

        # escudos
        for esc in c.get("escudos", []):
            build_escudo(pack, c, esc, (spec.get("escudos") or {}).get(esc["nome"]) or {}, f_esc["_id"])

        # características da classe
        grants, car = {}, spec.get("caracteristicas") or {}
        for ft in c["caracteristicas"]:
            key = f"{c['id']}:{slug(ft['nome'])}"
            fs = car.get(ft["nome"])
            if fs is None:
                WARN.append(f"{c['id']}: característica '{ft['nome']}' sem automação")
            doc = feature_nova(key, ft["nome"], desc_html(ft["desc"]), fs, classe=cid, requisito=c["nome"],
                               nivel=ft["nivel"], folder_id=f_car["_id"], img_default=spec.get("img"))
            add(pack, doc, key)
            grants.setdefault(ft["nivel"], []).append(uuid(pack, doc["_id"]))

        ck = f"class:{c['id']}"
        advs = [{"_id": make_id("adv", ck, "hp"), "type": "HitPoints", "configuration": {}, "value": {},
                 "flags": {}, "hint": "", "title": ""}]
        for lv, uu in sorted(grants.items()):
            advs.append(core.adv_item_grant(ck, lv, uu, title="Características"))
        for lv in (4, 8, 12, 16):
            advs.append(adv_asi(ck, lv))
        boon = adv_asi(ck, 19, "Dádiva Épica")
        advs.append(boon)
        advs.append({"_id": make_id("adv", ck, "subclass"), "type": "Subclass", "configuration": {},
                     "value": {"document": None, "uuid": None}, "level": 3, "title": "", "hint": "", "flags": {}})
        for sc in spec.get("escalas", []):
            advs.append(core.adv_scale(ck, sc["id"], sc["nome"], sc.get("tipo", "number"), sc["valores"]))
        per = c["pericias"]
        advs += [
            trait_cls(ck, 1, [f"saves:{a}" for a in c["salvaguardas"]], title="Proficiência em Salvaguardas"),
            trait_cls(ck, 1, choices=[(per["quantidade"], [f"skills:{x}" for x in per["opcoes"]])],
                      title="Proficiência em Perícias"),
            trait_cls(ck, 1, [f"weapon:{x}" for x in c["armas"]], title="Proficiência em Armas"),
            trait_cls(ck, 1, [f"armor:{x}" for x in c["armaduras"]], title="Treino com Armaduras"),
            trait_cls(ck, 1, [f"weapon:{x}" for x in c["multiclasse"]["armas"]], title="Proficiência em Armas",
                      restriction="secondary"),
            trait_cls(ck, 1, [f"armor:{x}" for x in c["multiclasse"]["armaduras"]], title="Treino com Armaduras",
                      restriction="secondary"),
        ]
        html = classe_html(c, spec)
        system = {
            "description": {"value": html, "chat": ""}, "source": core.source(), "identifier": cid, "levels": 1,
            "spellcasting": {"progression": "none", "ability": "", "preparation": {"formula": ""}},
            "wealth": str(c.get("riqueza", "")),
            "primaryAbility": {"value": list(c["atributo_primario"]), "all": False},
            "hd": {"denomination": f"d{c['dado_vida']}", "spent": 0, "additional": ""},
            "properties": [], "startingEquipment": equipamento_inicial(ck, pack, c),
            "advancement": {a["_id"]: a for a in advs},
        }
        doc = item(ck, c["nome"], "class", system, img=spec.get("img"), folder=raiz["_id"])
        add(pack, doc, c["id"])

        # subclasses
        for i, sub in enumerate(c.get("subclasses", [])):
            ss = (spec.get("subclasses") or {}).get(sub["id"]) or {}
            fsub = folder(f"{pack}:{sub['id']}", sub["nome"], "Item", parent=raiz["_id"], sort=300000 + i * 100000)
            PACKS[pack].append(fsub)
            grants, car = {}, ss.get("caracteristicas") or {}
            for ft in sub["caracteristicas"]:
                key = f"{sub['id']}:{slug(ft['nome'])}"
                fs = car.get(ft["nome"])
                if fs is None:
                    WARN.append(f"{sub['id']}: característica '{ft['nome']}' sem automação")
                doc = feature_nova(key, ft["nome"], desc_html(ft["desc"]), fs, classe=cid,
                                   requisito=f"{c['nome']}: {sub['nome']}", nivel=ft["nivel"],
                                   folder_id=fsub["_id"], img_default=ss.get("img"))
                add(pack, doc, key)
                grants.setdefault(ft["nivel"], []).append(uuid(pack, doc["_id"]))
            sk = f"subclass:{sub['id']}"
            advs = [core.adv_item_grant(sk, lv, uu, title="Características do Caminho") for lv, uu in sorted(grants.items())]
            for sc in ss.get("escalas", []):
                advs.append(core.adv_scale(sk, sc["id"], sc["nome"], sc.get("tipo", "number"), sc["valores"]))
            html = (p(sub.get("resumo")) + p(sub.get("lore")) +
                    "".join(f"<h3>{f['nivel']}º nível: {md(f['nome'])}</h3>" + desc_html(f["desc"])
                            for f in sub["caracteristicas"]))
            system = {
                "description": {"value": html, "chat": ""}, "source": core.source(),
                "identifier": sub["identificador"], "classIdentifier": cid,
                "advancement": {a["_id"]: a for a in advs},
                "spellcasting": {"progression": "none", "ability": "", "preparation": {"formula": ""}},
            }
            doc = item(sk, sub["nome"], "subclass", system, img=ss.get("img"), folder=fsub["_id"],
                       flags={"classe": cid})
            add(pack, doc, sub["id"])


def equipamento_inicial(ck, pack, c):
    """Opções A, B ou PO, com os escudos da própria classe."""
    def ent(n, **kw):
        return {"_id": make_id("equip", ck, n), "requiresProficiency": False, "sort": len(out) * 100000 + 100000,
                "group": kw.pop("group", ""), **kw}
    out = []
    escudo = {e["nome"]: INDEX.get(f"{c['id']}:escudo:{slug(e['nome'])}") for e in c.get("escudos", [])}
    raiz = ent("or", type="OR"); out.append(raiz)
    a = ent("a", type="AND", group=raiz["_id"]); out.append(a)
    for n, kw in [("a1", dict(type="armor", key="hvy", count=None)),
                  ("a2", dict(type="linked", key=uuid(*escudo["Escudo Heater"][:2]) if escudo.get("Escudo Heater") else "", count=None)),
                  ("a3", dict(type="weapon", key="mar", count=None)),
                  ("a4", dict(type="weapon", key="sim", count=4)),
                  ("a5", dict(type="currency", key="gp", count=8))]:
        out.append(ent(n, group=a["_id"], **kw))
    b = ent("b", type="AND", group=raiz["_id"]); out.append(b)
    for n, kw in [("b1", dict(type="armor", key="med", count=None)),
                  ("b2", dict(type="linked", key=uuid(*escudo["Escudo Gota"][:2]) if escudo.get("Escudo Gota") else "", count=None)),
                  ("b3", dict(type="weapon", key="mar", count=None)),
                  ("b4", dict(type="weapon", key="mar", count=None)),
                  ("b5", dict(type="currency", key="gp", count=11))]:
        out.append(ent(n, group=b["_id"], **kw))
    out.append(ent("c", type="currency", key="gp", count=int(c.get("riqueza", 150) or 150), group=raiz["_id"]))
    return [e for e in out if e.get("type") != "linked" or e.get("key")]


def build_escudo(pack, c, esc, sp, folder_id):
    key = f"{c['id']}:escudo:{slug(esc['nome'])}"
    owner = f"item:{key}"
    cat = esc["categoria"]
    efs, ats = [], []
    if cat == "pesado":
        efs.append({"nome": "Peso do escudo pesado", "passivo": True, "penalidade_pesado": True,
                    "img": "icons/skills/movement/feet-winged-boots-brown.webp",
                    "mudancas": [["system.attributes.movement.bonus", "-5", "add"]],
                    "desc": "Deslocamento reduzido em 1,5 m enquanto este escudo estiver equipado."})
    cob = sp.get("cobertura")
    if cob == "meia":
        efs.append({"nome": "Atrás do escudo", "duracao": ["turno", 1], "status": ["coverHalf"],
                    "img": sp.get("img"), "desc": "Meia cobertura contra este ataque à distância."})
        ats.append({"tipo": "utility", "nome": "Erguer contra projéteis", "alcance": "self", "efeitos": ["Atrás do escudo"],
                    "ativacao": {"tipo": "reacao", "condicao": "Quando um ataque à distância o atingiria."},
                    "midi": {"condicao": 'reaction === "isHit" && ["rwak", "rsak"].includes(workflow.activity?.actionType)'}})
    elif cob == "total":
        efs.append({"nome": "Escondido atrás do escudo", "duracao": ["turno", 1],
                    "img": sp.get("img"), "mudancas": [["system.attributes.ac.bonus", "+99", "add"]],
                    "desc": "Cobertura total contra este ataque à distância."})
        ats.append({"tipo": "utility", "nome": "Cobertura total", "alcance": "self", "efeitos": ["Escondido atrás do escudo"],
                    "ativacao": {"tipo": "reacao", "condicao": "Quando um ataque à distância o atingiria."},
                    "midi": {"condicao": 'reaction === "isHit" && ["rwak", "rsak"].includes(workflow.activity?.actionType)'}})
    if sp.get("bloqueio"):
        efs.append({"nome": "Bloqueio do escudo", "duracao": ["turno", 1], "dae": ["isAttacked"],
                    "img": sp.get("img"), "mudancas": [["flags.midi-qol.grants.disadvantage.attack.mwak", "1", "override"]],
                    "desc": "O ataque corpo a corpo contra você tem desvantagem."})
        ats.append({"tipo": "utility", "nome": "Bloquear", "alcance": "self", "efeitos": ["Bloqueio do escudo"],
                    "ativacao": {"tipo": "reacao", "condicao": "Quando uma criatura o ataca corpo a corpo."},
                    "midi": {"condicao": 'reaction === "isAttacked" && workflow.activity?.actionType === "mwak"'}})
    if sp.get("aparar"):
        efs.append({"nome": "Aparar com o broquel", "duracao": ["turno", 1], "dae": ["isDamaged"],
                    "img": sp.get("img"), "mudancas": [["flags.midi-qol.uncanny-dodge", "1", "override"]],
                    "desc": "O dano do ataque corpo a corpo cai à metade."})
        ats.append({"tipo": "utility", "nome": "Aparar", "alcance": "self", "efeitos": ["Aparar com o broquel"],
                    "ativacao": {"tipo": "reacao", "condicao": "Destreza 15 ou mais, quando um ataque corpo a corpo o atinge."},
                    "midi": {"condicao": 'reaction === "isHit" && workflow.activity?.actionType === "mwak" && (target?.abilities?.dex?.value ?? 0) >= 15'}})
    if sp.get("fincar"):
        efs.append({"nome": "Atrás do Baluarte", "duracao": ["minuto", 1], "status": ["coverHalf"],
                    "img": sp.get("img"), "desc": "Meia cobertura enquanto o Baluarte estiver fincado e o portador não se mover."})
        ats.append({"tipo": "utility", "nome": "Fincar o Baluarte", "ativacao": "acao", "alcance": "self",
                    "area": {"emanacao": 5}, "alvo": {"tipo": "aliado"}, "efeitos": ["Atrás do Baluarte"]})
    effs, eff_ids = build_effects(owner, efs)
    links = []
    acts = build_activities(owner, ats, eff_ids, links)
    linhas = [f"<p><strong>Categoria:</strong> {CAT_ESCUDO[cat]} &middot; <strong>CA:</strong> +{esc['ca']} &middot; "
              f"<strong>Peso:</strong> {esc['peso']} lb &middot; <strong>Preço:</strong> {esc['preco']} PO"
              + (f" &middot; <strong>Força:</strong> {esc['forca']}" if esc.get("forca") else "") + "</p>",
              p(esc["desc"]), p(f"**Qualidades.** {esc['qualidades']}")]
    if cat == "pesado":
        linhas.append(p("Escudos pesados pedem treino próprio (Discípulo do Escudo Pesado). O módulo avisa quando "
                        "alguém sem esse treino equipa um."))
    system = {
        "description": {"value": "".join(linhas), "chat": ""},
        "price": {"value": esc["preco"], "denomination": "gp"}, "source": core.source(), "identified": True,
        "unidentified": {"description": ""}, "container": None, "quantity": 1,
        "weight": {"value": esc["peso"], "units": "lb"}, "rarity": "", "attunement": "", "attuned": False,
        "equipped": False, "cover": None, "crewed": False, "uses": {"max": "", "spent": 0, "recovery": []},
        "armor": {"value": esc["ca"], "magicalBonus": None, "dex": None},
        "hp": {"value": None, "max": None, "dt": None, "conditions": ""},
        "type": {"value": "shield", "baseItem": "shield" if cat != "pesado" else ""},
        "properties": ["stealthDisadvantage"] if cat == "pesado" else [],
        "speed": {"value": None, "conditions": ""}, "strength": esc.get("forca"), "proficient": None,
        "identifier": slug(esc["nome"]), "activities": {a["_id"]: a for a in acts},
    }
    flags = {"categoriaEscudo": cat}
    if links:
        flags["links"] = links
    doc = item(key, esc["nome"], "equipment", system, img=sp.get("img"), effects=effs, folder=folder_id, flags=flags)
    add(pack, doc, key)


def classe_html(c, spec):
    nomes = {}
    for ft in c["caracteristicas"]:
        nomes.setdefault(ft["nivel"], []).append(ft["nome"])
    for lv in (8, 12, 16):
        nomes.setdefault(lv, []).append("Aumento no Valor de Atributo")
    for lv in (6, 10, 14, 18):
        nomes.setdefault(lv, []).append("Característica do Caminho")
    nomes[4] = [n for n in nomes[4]]
    qg = {lv: v for sc in spec.get("escalas", []) if sc["id"] == "quebra-guarda" for lv, v in sc["valores"].items()}
    mae = {1: 2, 4: 3, 10: 4}
    linhas, q, m = [], "—", 2
    for lv in range(1, 21):
        q = qg.get(lv, q)
        m = mae.get(lv, m)
        prof = 2 + (lv - 1) // 4
        linhas.append(f"<tr><td>{lv}</td><td>+{prof}</td><td>{', '.join(nomes.get(lv, [])) or '—'}</td>"
                      f"<td>{m}</td><td>{('+' + str(q)) if q != '—' else q}</td></tr>")
    tabela = ("<table><thead><tr><td>Nível</td><td>Bônus de Proficiência</td><td>Características</td>"
              "<td>Maestria</td><td>Quebra-Guarda</td></tr></thead><tbody>" + "".join(linhas) + "</tbody></table>")
    per = c["pericias"]
    traits = (
        "<h2>Traços básicos</h2><ul>"
        f"<li><strong>Atributo primário:</strong> {', '.join(ATRIB_PT[a] for a in c['atributo_primario'])}</li>"
        f"<li><strong>Dado de Pontos de Vida:</strong> d{c['dado_vida']} por nível</li>"
        f"<li><strong>Salvaguardas:</strong> {' e '.join(ATRIB_PT[a] for a in c['salvaguardas'])}</li>"
        f"<li><strong>Perícias:</strong> escolha {per['quantidade']} entre "
        f"{', '.join(PERICIAS[x] for x in per['opcoes'])}</li>"
        f"<li><strong>Armas:</strong> {' e '.join(ARMAS_PT[x] for x in c['armas'])}</li>"
        f"<li><strong>Treino com armaduras:</strong> {', '.join(ARMAD_PT[x] for x in c['armaduras'])}</li>"
        f"<li><strong>Equipamento inicial:</strong> {md(c['equipamento'])}</li></ul>"
        "<h3>Multiclasse</h3>"
        f"<p>Requisito: {md(c['multiclasse']['requisito'])}. Você ganha proficiência com "
        f"{' e '.join(ARMAS_PT[x] for x in c['multiclasse']['armas'])} e treino com "
        f"{', '.join(ARMAD_PT[x] for x in c['multiclasse']['armaduras'])}.</p>")
    notas = "<h2>O que mudou na adaptação para 5.5e</h2><ul>" + "".join(f"<li>{md(n)}</li>" for n in c["notas_adaptacao"]) + "</ul>"
    auto = ("<h2>Automação</h2><p>A classe funciona só com o dnd5e, mas foi feita para rodar com <strong>MidiQOL</strong>, "
            "<strong>DAE</strong> e <strong>Aura Effects</strong>: reações aparecem sozinhas, bônus opcionais viram botões "
            "nas rolagens, efeitos expiram no momento certo e as auras do Imortal seguem o token. O script do módulo "
            "acompanha o escudo empunhado (leve, médio ou pesado), liga e desliga os efeitos que dependem dele e calcula "
            "o dado da Pancada com Escudo.</p>")
    escudos = "<h2>Escudos</h2>" + p(c.get("escudos_intro")) + (
        "<table><thead><tr><td>Escudo</td><td>Categoria</td><td>CA</td><td>Força</td><td>Peso</td><td>Preço</td></tr></thead><tbody>"
        + "".join(f"<tr><td>{md(e['nome'])}</td><td>{CAT_ESCUDO[e['categoria']]}</td><td>+{e['ca']}</td>"
                  f"<td>{e.get('forca') or '—'}</td><td>{e['peso']} lb</td><td>{e['preco']} PO</td></tr>" for e in c["escudos"])
        + "</tbody></table>")
    return (p(c.get("resumo")) + p(c.get("lore")) + "<h2>Criando um Mestre do Escudo</h2>" + desc_html(c.get("criacao"))
            + traits + "<h2>Tabela da classe</h2>" + tabela + escudos + auto + notas + p(f"*Fonte:* {c['fonte']}"))


# ---------------------------------------------------------------------------
# Listas de magias por classe (dnd5e 6 "spells" pages): o dnd5e junta com as listas do SRD pelo identificador
# e o Spell Book lê todas as páginas de lista dos compêndios de diário.
# ---------------------------------------------------------------------------

ORDEM_CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard",
                 "fighter", "monk", "rogue", "barbarian"]


def build_listas_magias():
    pack = "shv-listas-magias"
    por_classe = {}
    for doc in PACKS.get("shv-magias", []):
        if doc.get("type") != "spell":
            continue
        for c in doc.get("flags", {}).get(core.MODULE_ID, {}).get("classes", []):
            if c in CLASSES:
                por_classe.setdefault(c, []).append((doc["system"].get("level", 0), doc["name"], uuid("shv-magias", doc["_id"])))
    jkey = "listas-magias"
    jid = make_id("journal", jkey)
    pages = []
    for i, c in enumerate(k for k in ORDEM_CLASSES if k in por_classe):
        spells = [u for _, _, u in sorted(por_classe[c])]
        pid = page_id(jkey, c)
        pages.append({
            "_id": pid, "name": f"{CLASSES[c]} (Souls-Hollow-verse)", "type": "spells",
            "title": {"show": True, "level": 1}, "image": {}, "text": {"format": 1, "content": "", "markdown": ""},
            "video": {"controls": True, "volume": 0.5}, "src": None,
            "system": {"type": "class", "identifier": c, "grouping": "level",
                       "description": {"value": p(f"Magias do Souls-Hollow-verse na lista de {CLASSES[c]}: "
                                                  f"{len(spells)}. O dnd5e junta esta lista com a do SRD.")},
                       "spells": spells, "unlinkedSpells": []},
            "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {core.MODULE_ID: {"classe": c}},
            "category": None, "_stats": core.stats(), "_key": f"!journal.pages!{jid}.{pid}",
        })
        LISTAS_MAGIAS.append(f"Compendium.{core.MODULE_ID}.{pack}.JournalEntry.{jid}.JournalEntryPage.{pid}")
    doc = {"_id": jid, "name": "Listas de Magias (Souls-Hollow-verse)", "pages": pages, "folder": None, "sort": 0,
           "categories": [], "ownership": {"default": 0}, "flags": {core.MODULE_ID: {"dbId": jkey, "listasMagias": True}},
           "_stats": core.stats(), "_key": f"!journal!{jid}"}
    add(pack, doc, jkey, kind="JournalEntry")


LISTAS_MAGIAS = []


def write_listas_js():
    """scripts/dados/listas-magias.js: UUIDs das páginas, para o script registrar no dnd5e (com setting)."""
    d = os.path.join(ROOT, "scripts", "dados")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "listas-magias.js"), "w", encoding="utf-8") as fh:
        fh.write("// Gerado por tools/build.py (build_listas_magias). Não edite à mão.\n")
        fh.write("export const LISTAS_MAGIAS = " + json.dumps(sorted(set(LISTAS_MAGIAS)), indent=1) + ";\n")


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


def build_all():
    plan_lore()
    build_mecanicas()
    for fn in STEPS:
        fn()
    build_origens()
    build_itens()
    build_bestiario()
    build_subclasses()
    build_classes_novas()
    build_lore()
    build_listas_magias()


def main():
    # duas passagens: a primeira preenche o índice (ids são determinísticos) para que
    # qualquer documento consiga linkar qualquer outro na segunda
    build_all()
    PACKS.clear()
    LISTAS_MAGIAS.clear()
    SUBPASTAS.clear()
    WARN.clear()
    build_all()
    write_packs()
    write_listas_js()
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
