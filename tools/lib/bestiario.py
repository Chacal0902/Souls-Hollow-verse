"""Conversão do bestiário (data/<universo>/bestiario.json) em atores NPC do dnd5e 6.x.

Lê o bloco de estatísticas em português e monta ações, traços e ações lendárias com atividades
de verdade: ataques com bônus fixo, testes de resistência com CD fixa, áreas, recargas,
condições como efeitos e acúmulos de status (flag lida pelo script do módulo).
"""
import copy
import json
import os
import re

import core
from core import make_id, md, p, slug

LIB = os.path.dirname(os.path.abspath(__file__))
NPC_BASE = json.load(open(os.path.join(LIB, "npc_base.json"), encoding="utf-8"))
ICONES = set(open(os.path.join(LIB, "icones.txt")).read().split())

TAMANHO = {"pequeno": "sm", "médio": "med", "grande": "lg", "enorme": "huge", "gargantuesco": "grg",
           "colossal": "grg", "miúdo": "tiny"}
TOKEN = {"tiny": 0.5, "sm": 1, "med": 1, "lg": 2, "huge": 3, "grg": 4}
TIPO = {"humanoide": "humanoid", "monstruosidade": "monstrosity", "aberração": "aberration", "demônio": "fiend",
        "corruptor": "fiend", "constructo": "construct", "fera": "beast", "dragão": "dragon",
        "morto-vivo": "undead", "planta": "plant", "celestial": "celestial", "gigante": "giant",
        "feérico": "fey", "elemental": "elemental", "gosma": "ooze", "limo": "ooze"}
IDIOMAS = {"comum": "common", "dracônico": "draconic", "gigante": "giant", "élfico": "elvish",
           "anão": "dwarvish", "abissal": "abyssal", "celestial": "celestial", "infernal": "infernal",
           "primordial": "primordial", "silvestre": "sylvan", "subcomum": "undercommon"}
DANO = {"ácido": "acid", "concussão": "bludgeoning", "contundente": "bludgeoning", "frio": "cold",
        "fogo": "fire", "força": "force", "relâmpago": "lightning", "raio": "lightning", "elétrico": "lightning",
        "necrótico": "necrotic", "perfurante": "piercing", "veneno": "poison", "venenoso": "poison",
        "psíquico": "psychic", "radiante": "radiant", "cortante": "slashing", "trovejante": "thunder",
        "trovão": "thunder", "sagrado": "radiant"}
CONDICOES = {
    "amedrontad": "frightened", "encantad": "charmed", "envenenad": "poisoned", "caíd": "prone", "cai": "prone",
    "derrubad": "prone", "impedid": "restrained", "contid": "restrained", "agarrad": "grappled",
    "cegad": "blinded", "cego": "blinded", "surd": "deafened", "atordoad": "stunned", "paralisad": "paralyzed",
    "incapacitad": "incapacitated", "petrificad": "petrified", "exaust": "exhaustion",
}
COND_PT = {"frightened": "Amedrontado", "charmed": "Encantado", "poisoned": "Envenenado", "prone": "Caído",
           "restrained": "Impedido", "grappled": "Agarrado", "blinded": "Cego", "deafened": "Surdo",
           "stunned": "Atordoado", "paralyzed": "Paralisado", "incapacitated": "Incapacitado",
           "petrified": "Petrificado", "exhaustion": "Exaustão"}
ATRIB = {"força": "str", "forca": "str", "destreza": "dex", "constituição": "con", "constituicao": "con",
         "inteligência": "int", "sabedoria": "wis", "carisma": "cha"}
ABREV = {"for": "str", "des": "dex", "con": "con", "int": "int", "sab": "wis", "car": "cha"}
NUM = {"um": 1, "uma": 1, "dois": 2, "duas": 2, "três": 3, "quatro": 4, "cinco": 5, "seis": 6}

# palavra-chave do nome -> ícone (o primeiro que existir no core)
ICONE_POR_NOME = [
    (("mordida", "presas", "dentes"), "icons/creatures/abilities/fangs-teeth-bite.webp"),
    (("garra", "patas", "unha"), "icons/commodities/claws/claw-bear-brown-grey.webp"),
    (("soco", "punho", "pancada", "chute", "pisão", "pisada"), "icons/skills/melee/unarmed-punch-fist-white.webp"),
    (("ferrão", "agulha", "espinho"), "icons/creatures/abilities/stinger-poison-green.webp"),
    (("lança", "tridente", "pique"), "icons/skills/melee/spear-tips-quintuple-orange.webp"),
    (("machado",), "icons/skills/melee/strike-axe-blood-red.webp"),
    (("martelo", "maça", "clava", "mangual"), "icons/skills/melee/hand-grip-hammer-spiked-blue.webp"),
    (("flecha", "arco", "tiro", "bala", "pistola", "besta"), "icons/containers/ammunition/arrows-quiver-black.webp"),
    (("espada", "lâmina", "foice", "katana", "alabarda", "cutelo", "adaga", "corte"),
     "icons/skills/melee/weapons-crossed-swords-white-blue.webp"),
    (("sopro", "vômito", "jato"), "icons/creatures/abilities/dragon-fire-breath-orange.webp"),
    (("teleporte", "salto", "investida", "corrida", "mergulho", "move", "dança"),
     "icons/magic/movement/trail-streak-zigzag-yellow.webp"),
    (("cura", "recupera", "regenera"), "icons/magic/life/heart-cross-strong-green.webp"),
    (("invoca", "chamado", "mártires", "espíritos"), "icons/magic/death/undead-ghost-scream-teal.webp"),
    (("resistência lendária",), "icons/magic/defensive/barrier-shield-dome-deflect-teal.webp"),
    (("ataques múltiplos",), "icons/skills/melee/weapons-crossed-swords-yellow.webp"),
]
ICONE_POR_DANO = {
    "fire": "icons/magic/fire/explosion-fireball-large-red-orange.webp",
    "cold": "icons/magic/water/projectiles-ice-faceted-shard-salvo-gray.webp",
    "lightning": "icons/magic/lightning/bolt-strike-blue.webp",
    "necrotic": "icons/magic/death/skull-energy-light-purple.webp",
    "radiant": "icons/magic/light/explosion-star-glow-yellow.webp",
    "force": "icons/magic/light/projectile-bolts-salvo-white.webp",
    "psychic": "icons/magic/control/hypnosis-mesmerism-eye-tan.webp",
    "poison": "icons/creatures/abilities/stinger-poison-green.webp",
    "acid": "icons/magic/acid/dissolve-drip-droplet-smoke.webp",
}


def icone(nome, tipos=(), padrao="icons/svg/book.svg"):
    n = nome.lower()
    for chaves, ic in ICONE_POR_NOME:
        if any(c in n for c in chaves) and ic in ICONES:
            return ic
    for t in tipos:
        if ICONE_POR_DANO.get(t) in ICONES:
            return ICONE_POR_DANO[t]
    return padrao


# ---------------------------------------------------------------------------
# Leitura dos campos do bloco
# ---------------------------------------------------------------------------

def lista_tipos(txt):
    out = []
    for w in re.split(r",\s*|\s+e\s+|\s*\+\s*|\s+", (txt or "").lower()):
        w = w.strip(" .;()")
        if w in DANO and DANO[w] not in out:
            out.append(DANO[w])
    return out


def lista_condicoes(txt):
    out = []
    for w in re.split(r",\s*|\s+e\s+", (txt or "").lower()):
        for k, v in CONDICOES.items():
            if w.strip().startswith(k) and v not in out:
                out.append(v)
    return out


def parse_nd(t):
    t = str(t).strip()
    m = re.match(r"(\d+)\s*/\s*(\d+)\b(?!\s*\+)", t)
    if m and not re.match(r"\d+\s*/\s*\d+\s*\(", t) and len(t) <= 4:
        return int(m.group(1)) / int(m.group(2))
    m = re.match(r"(\d+)", t)
    return int(m.group(1)) if m else None


def parse_pv(t):
    t = str(t)
    m = re.match(r"\s*(\d+)\s*(?:\(([^)]+)\))?", t) or re.search(r"(\d+)()", t)
    if not m:
        return 1, ""
    form = (m.group(2) or "").replace(" ", "")
    form = re.sub(r"([+-])", r" \1 ", form).strip()
    return int(m.group(1)), form


def parse_deslocamento(t):
    t = (t or "").lower()
    speeds, special, hover = {}, [], "pairar" in t
    nomes = {"voo": "fly", "natação": "swim", "nado": "swim", "escalada": "climb", "escavação": "burrow"}
    for parte in re.split(r",\s*", t):
        m = re.match(r"\s*(?:(voo|natação|nado|escalada|escavação)\s+)?(\d+)(?:\s*pés)?\s*(.*)$", parte)
        if not m:
            if parte.strip() and parte.strip() != "igual":
                special.append(parte.strip())
            continue
        k = nomes.get(m.group(1), "walk")
        if k in speeds:
            special.append(parte.strip())
            continue
        speeds[k] = m.group(2)
        resto = m.group(3).strip()
        if resto and resto != "(pairar)":
            special.append(parte.strip())
    if "walk" not in speeds and "fly" not in speeds and not speeds:
        speeds["walk"] = "30"
    return speeds, "; ".join(special), hover


def parse_sentidos(t):
    ranges, passiva = {}, None
    t = (t or "").lower()
    for nome, chave in (("visão no escuro", "darkvision"), ("percepção às cegas", "blindsight"),
                        ("sentido sísmico", "tremorsense"), ("visão verdadeira", "truesight")):
        m = re.search(nome + r"\s+(\d+)", t)
        if m:
            ranges[chave] = int(m.group(1))
    m = re.search(r"percepção passiva\s+(\d+)", t)
    if m:
        passiva = int(m.group(1))
    return ranges, passiva


def parse_salvaguardas(t):
    out = {}
    for m in re.finditer(r"(For|Des|Con|Int|Sab|Car)\s*([+-]\d+)", t or ""):
        out[ABREV[m.group(1).lower()]] = int(m.group(2))
    return out


# ---------------------------------------------------------------------------
# Ações
# ---------------------------------------------------------------------------

RE_DADO = r"(\d+d\d+(?:\s*[+-]\s*\d+)?)"
RE_TIPOS = r"((?:\s*(?:de\s+)?(?:" + "|".join(sorted(DANO, key=len, reverse=True)) + r")(?:\s+cristalino)?" \
           r"(?:\s*(?:,|e|\+)\s*(?:de\s+)?(?:" + "|".join(sorted(DANO, key=len, reverse=True)) + r"))*)?)"


TIPO_POR_NOME = [
    (("espada", "lâmina", "foice", "machado", "garra", "cutelo", "katana", "alabarda", "corte", "giro", "glaive",
      "rakuyo", "chicote", "seda", "fios", "penas", "unha", "bumerangue"), "slashing"),
    (("lança", "tridente", "agulha", "florete", "flecha", "besta", "mordida", "presa", "ferrão", "adaga",
      "forcado", "bala", "tiro", "bacamarte", "estocada", "espinho", "pique"), "piercing"),
    (("martelo", "maça", "soco", "punho", "pancada", "pisão", "chute", "cauda", "braços", "bater", "galho",
      "bengala", "rolar", "investida", "salto", "mergulho", "erguer", "esmag", "pinça", "placenta", "golpe",
      "patas", "dança", "rajada", "incensário", "roda", "pedra", "tocha"), "bludgeoning"),
]


def tipo_por_nome(nome):
    n = nome.lower()
    for chaves, t in TIPO_POR_NOME:
        if any(c in n for c in chaves):
            return t
    return None


def parse_danos(txt):
    """'16 (2d10+5) cortante + 4 (1d8) radiante' -> [('2d10+5', ['slashing']), ('1d8', ['radiant'])]."""
    out = []
    padrao = re.compile(r"(?:\d+\s*\(\s*" + RE_DADO + r"\s*\)|\b" + RE_DADO + r")" + RE_TIPOS, re.I)
    for m in padrao.finditer(txt):
        dado = (m.group(1) or m.group(2)).replace(" ", "")
        tipos = lista_tipos(m.group(3) or "")
        # "cortante + necrótico" sem dado no segundo: os dois tipos ficam na mesma parte
        out.append((dado, tipos))
    return out


def recarga(nome, desc):
    txt = f"{nome} {desc}"
    m = re.search(r"Recarga\s+(\d)(?:\s*[-–]\s*6)?", txt)
    if m:
        return {"max": "1", "recovery": [{"period": "recharge", "formula": m.group(1), "type": "recoverAll"}],
                "spent": 0}
    m = re.search(r"(\d+)\s*/\s*dia", txt, re.I)
    if m:
        return {"max": m.group(1), "recovery": [{"period": "day", "type": "recoverAll"}], "spent": 0}
    m = re.search(r"uma vez por combate|1\s*/\s*combate", txt, re.I)
    if m:
        return {"max": "1", "recovery": [{"period": "sr", "type": "recoverAll"}], "spent": 0}
    return None


def parse_area(desc):
    d = desc.lower()
    m = re.search(r"(linha|cone|esfera|cubo|cilindro|coluna|colunas|pilar|pilares|área)(?:s)?\s+(?:de\s+)?(\d+)\s*pés", d)
    if m:
        forma = {"linha": "linha", "cone": "cone", "esfera": "esfera", "cubo": "cubo", "cilindro": "cilindro",
                 "coluna": "cilindro", "colunas": "cilindro", "pilar": "cilindro", "pilares": "cilindro",
                 "área": "esfera"}[m.group(1)]
        tam = m.group(2)
        if m.group(1) == "área":
            tam = str(int(tam) // 2)
        return {forma: tam}
    m = re.search(r"raio\s+de\s+(\d+)\s*pés", d)
    if m:
        centro = re.search(r"(?:centrad[oa]|em torno de|ao redor de)\s+(?:um|uma)\s+ponto|ponto\s+(?:a|que)", d)
        return {"esfera": m.group(1)} if centro else {"emanacao": m.group(1)}
    m = re.search(r"(\d+)\s*pés\s*(?:de\s+)?(?:raio|esfera)", d)
    if m:
        return {"esfera": m.group(1)}
    m = re.search(r"(?:pilares|colunas)\s+de\s+(?:fogo|luz\s+)?(?:de\s+)?(\d+)\s*pés", d)
    if m:
        return {"cilindro": m.group(1)}
    m = re.search(r"(?:todos|todas as criaturas|cada criatura|criaturas)\s+(?:a|em)\s+(?:até\s+)?(\d+)\s*pés", d)
    if m:
        return {"emanacao": m.group(1)}
    return None


def parse_alcance(desc, area):
    d = desc.lower()
    m = re.search(r"(?:a|até|em ponto a|em um ponto a)\s+(\d+)\s*pés", d)
    if m and (area is None or "emanacao" not in area):
        return int(m.group(1))
    return "self" if area else None


def parse_acao(nome, desc, ativacao="acao"):
    """Retorna (spec de atividades, tipo de item, dados extra) para uma ação do bloco."""
    texto = f"{desc}"
    low = texto.lower()
    acts = []
    n_acoes = 1
    m = re.search(r"\((\d+)\s+ações\)", nome)
    if m:
        n_acoes = int(m.group(1))
    danos = parse_danos(texto)
    if danos and not danos[0][1]:
        t = tipo_por_nome(nome)
        if t:
            danos[0] = (danos[0][0], [t])
    tipos_todos = [t for _, ts in danos for t in ts]
    acum = None
    m = re.search(r"Acúmulo de ([A-Za-zÀ-ú]+)\s*\((\d+)\)", texto)
    if m:
        acum = {"tipo": slug(m.group(1)), "valor": int(m.group(2))}
    conds = []
    for k, v in CONDICOES.items():
        if re.search(r"\b" + k, low) and v not in conds and k not in ("cai",):
            conds.append(v)
    if re.search(r"\be caído\b|\bcai\b|derrubad|\bcaído\b", low) and "prone" not in conds:
        conds.append("prone")

    # 1) ataque: "+9, 10 pés" (corpo a corpo) ou "+11, 120 pés" (à distância)
    at = re.search(r"(?:ataque\s+(?:corpo a corpo|à distância|mágico)?\s*:?\s*)?\+(\d+)\s*,\s*(?:alcance\s+)?(\d+)(?:\s*/\s*\d+)?\s*pés", low)
    sv = re.search(r"(força|destreza|constituição|inteligência|sabedoria|carisma)\s+cd\s+(\d+)", low)
    if at:
        bonus, dist = int(at.group(1)), int(at.group(2))
        magico = "mágico" in low or nome.lower().startswith(("orbe", "bolha", "raio"))
        corpo = dist <= 15 and not magico
        alvo = None
        mq = re.search(r"até\s+(\d+)\s+alvos", low) or re.match(r"\s*até\s+(\d+)", low) or \
            re.match(r"\s*(\w+)\s+(?:orbes|lanças|raios|adagas|flechas)", low)
        if mq:
            q = mq.group(1)
            q = NUM.get(q, q)
            if str(q).isdigit():
                alvo = {"tipo": "criatura", "qtd": int(q)}
        spec = {"tipo": "attack", "nome": "", "ativacao": ativacao,
                "ataque": {"tipo": "melee" if corpo else "ranged", "classe": "spell" if magico else "weapon",
                           "bonus": str(bonus), "fixo": True},
                "alcance": None if corpo else dist,
                "dano": [f"{d} {' '.join(ts)}".strip() for d, ts in danos]}
        if alvo:
            spec["alvo"] = alvo
        acts.append(spec)
        kind = "weapon" if corpo or not magico else "feat"
        extra = {"alcance_corpo": dist if corpo else None, "distancia": None if corpo else dist}
        if sv:   # ataque com teste extra ("... e Constituição CD 14 ou envenenado")
            acts.append({"tipo": "save", "nome": "Efeito do acerto", "ativacao": "nenhuma",
                         "save": {"atr": ATRIB[sv.group(1)], "cd": sv.group(2), "sucesso": "nada"},
                         "alcance": None, "_conds": conds})
            conds = []
        if conds:
            acts[0]["_conds"] = conds
    elif sv:
        area = parse_area(texto)
        alcance = parse_alcance(texto, area)
        sucesso = "metade" if ("metade" in low or danos) and "ou é" not in low else "nada"
        if "metade" in low:
            sucesso = "metade"
        spec = {"tipo": "save", "nome": "", "ativacao": ativacao,
                "save": {"atr": ATRIB[sv.group(1)], "cd": sv.group(2), "sucesso": sucesso},
                "dano": [f"{d} {' '.join(ts)}".strip() for d, ts in danos], "_conds": conds}
        if area:
            spec["area"] = area
        if alcance is not None:
            spec["alcance"] = alcance
        mq = re.match(r"\s*(?:até\s+)?(\w+)\s+(?:pilares|colunas|esferas|orbes|raios)", low)
        if mq and NUM.get(mq.group(1), mq.group(1)).__str__().isdigit() and area:
            spec["area_qtd"] = int(NUM.get(mq.group(1), mq.group(1)))
        acts.append(spec)
        kind = "feat"
        extra = {}
    elif re.search(r"recupera\s+(\d+d\d+(?:[+-]\d+)?|\d+)\s*pv", low):
        mh = re.search(r"recupera\s+(\d+d\d+(?:[+-]\d+)?|\d+)\s*pv", low)
        acts.append({"tipo": "heal", "nome": "", "ativacao": ativacao, "alcance": "self", "cura": mh.group(1)})
        kind, extra = "feat", {}
    elif danos:   # dano automático sem teste
        area = parse_area(texto)
        spec = {"tipo": "damage", "nome": "", "ativacao": ativacao,
                "dano": [f"{d} {' '.join(ts)}".strip() for d, ts in danos]}
        if area:
            spec["area"] = area
        alc = parse_alcance(texto, area)
        if alc is not None:
            spec["alcance"] = alc
        acts.append(spec)
        kind, extra = "feat", {}
    else:
        spec = {"tipo": "utility", "nome": "", "ativacao": ativacao, "alcance": "self"}
        m = re.search(r"(?:move|movem-se|reaparece a|salta)\s+(?:até\s+)?(\d+)\s*pés", low)
        if m and "teleport" in nome.lower() or (m and "some" in low):
            spec = {"tipo": "teleport", "nome": "", "ativacao": ativacao, "alcance": "self",
                    "distancia": int(m.group(1))}
        acts.append(spec)
        kind, extra = "feat", {}
    for a in acts:
        if acum and a["tipo"] in ("attack", "save", "damage"):
            a["acumulo"] = acum
            acum = None
    extra["n_acoes"] = n_acoes
    extra["tipos"] = tipos_todos
    return acts, kind, extra


# ---------------------------------------------------------------------------
# Montagem do ator
# ---------------------------------------------------------------------------

def _embed(actor_id, doc):
    doc["_key"] = f"!actors.items!{actor_id}.{doc['_id']}"
    for e in doc.get("effects", []):
        e["_key"] = f"!actors.items.effects!{actor_id}.{doc['_id']}.{e['_id']}"
    doc.pop("folder", None)
    doc["folder"] = None
    return doc


def _item_acao(actor_key, actor_id, grupo, ordem, entrada, ativacao, legendary=False, warn=None):
    nome, desc = entrada["nome"], entrada.get("desc", "")
    owner = f"npc:{actor_key}:{grupo}:{nome}"
    nome_limpo = re.sub(r"\s*\(\d+\s+ações\)", "", nome)
    if nome.lower().startswith(("ataques múltiplos", "ataque múltiplo")) or re.match(
            r"^(um|uma|dois|duas|três|quatro|cinco)\s+(ataques?|mordidas?|garras?|usos|ações)\b", desc.lower()):
        specs, kind, extra = [{"tipo": "utility", "nome": "", "ativacao": ativacao, "alcance": "self"}], "feat", \
            {"n_acoes": 1, "tipos": []}
    else:
        specs, kind, extra = parse_acao(nome, desc, ativacao)
    if legendary:
        extra_n = extra.get("n_acoes", 1)
        for s in specs:
            if s.get("ativacao") != "nenhuma":
                s["ativacao"] = {"tipo": "lendaria", "valor": extra_n}
                s.setdefault("_cons_legact", extra_n)
    usos = recarga(nome, desc)
    effs = []
    acts = []
    for i, s in enumerate(specs):
        s["ordem"] = (i + 1) * 100000
        if usos and i == 0:
            s["consome"] = [1]
        conds = s.pop("_conds", [])
        linked = []
        for c in conds:
            e = core.effect(owner, COND_PT[c], statuses=[c], img=None)
            e["img"] = f"systems/dnd5e/icons/svg/statuses/{c}.svg"
            effs.append(e)
            linked.append((e["_id"], False))
        s["_effects"] = linked
        if s["tipo"] == "teleport":
            s.setdefault("distancia", 30)
        a = core.activity(owner, s["tipo"], s)
        if s.get("alcance") is None and s["tipo"] == "attack":
            a["range"] = {"override": False, "units": "", "special": "", "value": ""}
        if s.get("area_qtd"):
            a["target"]["template"]["count"] = str(s["area_qtd"])
        if s.get("_cons_legact"):
            a["consumption"]["targets"].append({"type": "attribute", "value": str(s["_cons_legact"]),
                                                "target": "resources.legact.value", "scaling": {}})
        if s.get("acumulo"):
            a["flags"][core.MODULE_ID] = {"acumulo": s["acumulo"]}
        if kind == "weapon" and s["tipo"] == "attack":
            a["damage"]["includeBase"] = False
            if extra.get("distancia"):
                a["attack"]["type"] = {"value": "ranged", "classification": "weapon"}
            else:
                a["attack"]["type"] = {"value": "", "classification": ""}
            a["range"] = {"override": False, "units": "self", "special": "", "value": ""}
        acts.append(a)
    html = p(desc)
    img = icone(nome, extra.get("tipos", []))
    iid = make_id("item", owner)
    if kind == "weapon":
        reach = extra.get("alcance_corpo") or 5
        system = {
            "description": {"value": html, "chat": ""}, "source": core.source(),
            "identified": True, "unidentified": {"description": ""}, "container": None, "quantity": 1,
            "weight": {"value": 0, "units": "lb"}, "price": {"value": 0, "denomination": "gp"},
            "rarity": "", "attunement": "", "attuned": False, "equipped": True, "cover": None, "crewed": False,
            "range": ({"value": extra["distancia"], "long": None, "units": "ft", "reach": None}
                      if extra.get("distancia") else
                      {"value": None, "long": None, "units": "ft", "reach": reach if reach > 5 else None}),
            "uses": usos or {"max": "", "spent": 0, "recovery": []},
            "damage": {"base": {"number": None, "denomination": 0, "types": [], "custom": {"enabled": False},
                                "scaling": {"number": 1}, "bonus": ""},
                       "versatile": {"number": None, "denomination": None, "bonus": "", "types": [],
                                     "custom": {"enabled": False, "formula": ""},
                                     "scaling": {"mode": "", "number": None, "formula": ""}}},
            "armor": {"value": None}, "hp": {"value": None, "max": None, "dt": None, "conditions": ""},
            "type": {"value": "natural", "baseItem": ""}, "magicalBonus": None, "properties": [],
            "proficient": None, "activities": {a["_id"]: a for a in acts}, "identifier": slug(nome_limpo),
            "mastery": "", "ammunition": {"type": ""},
        }
        doc = {"_id": iid, "name": nome_limpo, "type": "weapon", "img": img, "system": system}
    else:
        system = core.feat_system(slug(nome_limpo), html, ftype="monster", activities=acts)
        if usos:
            system["uses"] = usos
        doc = {"_id": iid, "name": nome_limpo, "type": "feat", "img": img, "system": system}
    doc.update({"effects": [], "folder": None, "sort": ordem, "ownership": {"default": 0},
                "flags": {}, "_stats": core.stats()})
    for e in effs:
        e["origin"] = None
        doc["effects"].append(e)
    return _embed(actor_id, doc)


def _item_traco(actor_key, actor_id, grupo, ordem, entrada, sistema):
    nome, desc = entrada["nome"], entrada.get("desc", "")
    owner = f"npc:{actor_key}:{grupo}:{nome}"
    acts = []
    usos = None
    m = re.search(r"Resistência Lendária\s*\((\d+)\s*/\s*dia\)", nome, re.I)
    if m:
        sistema["resources"]["legres"]["max"] = int(m.group(1))
        a = core.activity(owner, "utility", {"nome": "", "ativacao": {"tipo": "especial",
                          "condicao": "falha em um teste de resistência"}, "alcance": "self"})
        a["consumption"]["targets"] = [{"type": "attribute", "value": "1", "target": "resources.legres.value",
                                        "scaling": {}}]
        acts.append(a)
    else:
        usos = recarga(nome, desc)
        mh = re.search(r"recupera\s+(\d+d\d+(?:[+-]\d+)?|\d+)\s*pv", desc.lower())
        if mh:
            a = core.activity(owner, "heal", {"nome": "", "ativacao": "especial", "alcance": "self",
                                               "cura": mh.group(1), "consome": [1] if usos else None})
            acts.append(a)
    iid = make_id("item", owner)
    system = core.feat_system(slug(nome), p(desc), ftype="monster", activities=acts)
    system["properties"] = ["trait"]
    if usos:
        system["uses"] = usos
    doc = {"_id": iid, "name": nome, "type": "feat", "img": icone(nome, (), "icons/svg/aura.svg"),
           "system": system, "effects": [], "folder": None, "sort": ordem, "ownership": {"default": 0},
           "flags": {}, "_stats": core.stats()}
    return _embed(actor_id, doc)


PERICIAS = {"acrobacia": "acr", "adestrar animais": "ani", "arcanismo": "arc", "atletismo": "ath",
            "enganação": "dec", "história": "his", "intuição": "ins", "intimidação": "itm",
            "investigação": "inv", "medicina": "med", "natureza": "nat", "percepção": "prc",
            "atuação": "prf", "persuasão": "per", "religião": "rel", "prestidigitação": "slt",
            "furtividade": "ste", "sobrevivência": "sur"}
PERICIA_ATR = {"acr": "dex", "ani": "wis", "arc": "int", "ath": "str", "dec": "cha", "his": "int", "ins": "wis",
               "itm": "cha", "inv": "int", "med": "wis", "nat": "int", "prc": "wis", "prf": "cha", "per": "cha",
               "rel": "int", "slt": "dex", "ste": "dex", "sur": "wis"}


def npc_doc(e, folder_id, img_por_tipo=None, extra_html="", magias_db=None):
    key = e["id"]
    aid = make_id("actor", key)
    base = copy.deepcopy(NPC_BASE)
    s = base["system"]
    s["identifier"] = slug(e["nome"])
    s["source"] = core.source() | {"rules": "2024"}
    # atributos e salvaguardas
    for k, v in e.get("atributos", {}).items():
        s["abilities"][ABREV[k]]["value"] = int(v)
    nd = parse_nd(e.get("nd", ""))
    s["details"]["cr"] = nd
    prof = 2 + max(0, (int(nd or 0) - 1) // 4)
    for ab, val in parse_salvaguardas(e.get("salvaguardas")).items():
        mod = (s["abilities"][ab]["value"] - 10) // 2
        s["abilities"][ab]["proficient"] = 1
        extra = val - mod - prof
        if extra:
            s["abilities"][ab]["bonuses"]["save"] = f"{extra:+d}"
    # PV, CA, deslocamento, sentidos
    pv, form = parse_pv(e.get("pv", "1"))
    s["attributes"]["hp"].update({"value": pv, "max": pv, "formula": form})
    mca = re.match(r"\d+", str(e.get("ca", 10)))
    s["attributes"]["ac"] = {"flat": int(mca.group(0)) if mca else 10, "calc": "natural"}
    notas = []
    if not mca:
        notas.append(f"<p><strong>CA:</strong> {md(str(e['ca']))}</p>")
    if not re.match(r"\s*\d+\s*(\(|$)", str(e.get("pv", "1"))):
        notas.append(f"<p><strong>PV:</strong> {md(str(e['pv']))}</p>")
    if nd is None or not re.fullmatch(r"\d+(/\d+)?", str(e.get("nd", "")).strip()):
        notas.append(f"<p><strong>ND:</strong> {md(str(e.get('nd', '')))}</p>")
    speeds, special, hover = parse_deslocamento(e.get("deslocamento"))
    s["attributes"]["movement"].update({"speeds": speeds, "special": special, "hover": hover})
    ranges, passiva = parse_sentidos(e.get("sentidos"))
    s["attributes"]["senses"]["ranges"] = ranges
    if passiva:
        wis = (s["abilities"]["wis"]["value"] - 10) // 2
        dif = passiva - 10 - wis
        if dif >= prof * 2:
            s["skills"]["prc"]["value"] = 2
        elif dif >= prof:
            s["skills"]["prc"]["value"] = 1
    # perícias: "Percepção +5, Furtividade +7"
    for nome_p, bonus_p in re.findall(r"([A-Za-zÀ-ú]+(?: [A-Za-zÀ-ú]+)?)\s*\+(\d+)", e.get("pericias", "") or ""):
        chave = PERICIAS.get(nome_p.strip().lower())
        if not chave:
            continue
        atr_p = s["skills"][chave].get("ability") or PERICIA_ATR[chave]
        dif = int(bonus_p) - (s["abilities"][atr_p]["value"] - 10) // 2
        s["skills"][chave]["value"] = 2 if dif >= prof * 2 else 1
    # tipo, tamanho, alinhamento
    tam = TAMANHO.get(e.get("tamanho", "médio").split()[0].lower(), "med")
    s["traits"]["size"] = tam
    tipo_txt = e.get("tipo", "")
    m = re.match(r"([^\s(]+)\s*(?:\(([^)]*)\))?", tipo_txt)
    tval = TIPO.get(m.group(1).lower(), "custom") if m else "custom"
    s["details"]["type"] = {"value": tval, "subtype": (m.group(2) or "") if m else "", "swarm": "",
                            "custom": tipo_txt if tval == "custom" else ""}
    s["details"]["alignment"] = e.get("alinhamento", "")
    # resistências, imunidades
    s["traits"]["dr"]["value"] = lista_tipos(e.get("resistencias"))
    s["traits"]["di"]["value"] = lista_tipos(e.get("imunidades"))
    s["traits"]["dv"]["value"] = lista_tipos(e.get("vulnerabilidades"))
    s["traits"]["ci"]["value"] = lista_condicoes(e.get("imunidades_condicao"))
    # idiomas
    langs, custom = [], []
    for w in re.split(r",\s*", e.get("idiomas", "") or ""):
        w = w.strip()
        if not w or w == "—":
            continue
        if IDIOMAS.get(w.lower()):
            langs.append(IDIOMAS[w.lower()])
        else:
            custom.append(w)
    s["traits"]["languages"]["value"] = langs
    s["traits"]["languages"]["custom"] = "; ".join(custom)
    # lendárias
    if e.get("acoes_lendarias"):
        s["resources"]["legact"]["max"] = 3
    # biografia
    bio = []
    if e.get("resumo"):
        bio.append(f'<blockquote class="shv-epigrafe"><p><em>{md(e["resumo"])}</em></p></blockquote>')
    if e.get("lore"):
        bio.append(p(e["lore"]))
    bio += notas
    if e.get("fases"):
        bio.append("<h3>Fases</h3>" + "".join(f"<p><strong>{md(f['nome'])}.</strong> {md(f.get('desc', ''))}</p>"
                                              for f in e["fases"]))
    if e.get("recompensa"):
        bio.append(f"<p><strong>Recompensa:</strong> {md(e['recompensa'])}</p>")
    bits = [x for x in (e.get("nome_original") and f"Original: {md(e['nome_original'])}",
                        e.get("jogo") and f"Jogo: {md(e['jogo'])}") if x]
    if bits:
        bio.append(f'<p class="shv-fonte"><small>{" · ".join(bits)}</small></p>')
    s["details"]["biography"] = {"value": "".join(bio) + extra_html, "public": ""}

    items = []
    ordem = 100000
    for t in e.get("tracos", []):
        items.append(_item_traco(key, aid, "traco", ordem, t, s))
        ordem += 100000
    for a in e.get("acoes", []):
        items.append(_item_acao(key, aid, "acao", ordem, a, "acao"))
        ordem += 100000
    for a in e.get("acoes_bonus", []) or []:
        items.append(_item_acao(key, aid, "bonus", ordem, a, "bonus"))
        ordem += 100000
    for a in e.get("reacoes", []) or []:
        items.append(_item_acao(key, aid, "reacao", ordem, a, "reacao"))
        ordem += 100000
    for a in e.get("acoes_lendarias", []) or []:
        items.append(_item_acao(key, aid, "lendaria", ordem, a, "acao", legendary=True))
        ordem += 100000

    # magias (conjuração inata): {"atr", "nivel", "listas": [{"uso": "vontade"|"N/dia", "ids": [...]}]}
    mg = e.get("magias")
    if mg and magias_db:
        s["attributes"]["spellcasting"] = ABREV.get(mg.get("atr", "int"), mg.get("atr", "int"))
        s["attributes"]["spell"]["level"] = int(mg.get("nivel") or max(1, int(nd or 1)))
        for lista in mg.get("listas", []):
            uso = str(lista.get("uso", "vontade"))
            m_uso = re.match(r"(\d+)\s*/\s*dia", uso)
            for sid in lista.get("ids", []):
                fonte = magias_db.get(sid)
                if not fonte:
                    continue
                sp = copy.deepcopy(fonte)
                sp["_id"] = make_id("item", f"npc:{key}:magia:{sid}")
                sp["sort"] = ordem
                ordem += 100000
                sp["system"]["method"] = "innate" if m_uso else "atwill"
                sp["system"]["prepared"] = 1
                if m_uso:
                    sp["system"]["uses"] = {"max": m_uso.group(1), "spent": 0,
                                            "recovery": [{"period": "day", "type": "recoverAll"}]}
                sp["effects"] = [dict(ef, _id=make_id("effect", sp["_id"], ef["_id"])) for ef in sp.get("effects", [])]
                for act in (sp["system"].get("activities") or {}).values():
                    act["effects"] = [dict(x, _id=make_id("effect", sp["_id"], x["_id"])) for x in act.get("effects", [])]
                sp.pop("_stats", None)
                sp["_stats"] = core.stats()
                items.append(_embed(aid, sp))

    tok = copy.deepcopy(base["prototypeToken"])
    w = TOKEN.get(tam, 1)
    tok.update({"name": e["nome"], "width": w, "height": w})
    img = (img_por_tipo or {}).get(tval, "icons/svg/mystery-man.svg")
    tok["texture"]["src"] = img
    if ranges.get("darkvision"):
        tok["sight"].update({"enabled": True, "range": ranges["darkvision"], "visionMode": "darkvision"})
    doc = {
        "_id": aid, "name": e["nome"], "type": "npc", "img": img, "system": s, "items": items,
        "effects": [], "folder": folder_id, "sort": 0, "ownership": {"default": 0},
        "prototypeToken": tok,
        "flags": {core.MODULE_ID: {"dbId": key, "tags": e.get("tags", [])}},
        "_stats": core.stats(), "_key": f"!actors!{aid}",
    }
    if e.get("fases"):
        doc["flags"][core.MODULE_ID]["fases"] = fases_flag(e, aid, s)
    if e.get("imune_acumulos"):
        doc["flags"][core.MODULE_ID]["imuneAcumulos"] = list(e["imune_acumulos"])
    return doc


BESTIARIO_UUID = "Compendium.souls-hollow-verse.shv-bestiario.Actor.{}"
DANO_RE = re.compile(r"(\d+\s*\(\d+d\d+(?:\s*[+-]\s*\d+)?\)\s*(?:de\s+)?[a-zà-ú]+)", re.I)


def reforcar_desc(desc, extra):
    """Acrescenta um dano extra ('7 (2d6) necrótico') depois do último dano do texto do ataque."""
    achados = list(DANO_RE.finditer(desc))
    if not achados:
        return desc
    m = achados[-1]
    return desc[:m.end()] + f" + {extra}" + desc[m.end():]


def _limpo(doc):
    doc = copy.deepcopy(doc)
    for k in ("_key", "folder", "_stats"):
        doc.pop(k, None)
    for ef in doc.get("effects", []):
        ef.pop("_key", None)
    return doc


def fases_flag(e, aid, sistema):
    """Monta flags.souls-hollow-verse.fases a partir de e["fases"] (lido por scripts/fases.js).

    Campos de cada fase no database:
      nome, desc, anuncio, gatilho (% de PV; 0 = ao chegar a 0; "manual"), curar ("nenhum"|"total"|%),
      ator (id de outra entrada do bestiário: troca a ficha inteira), nome_ator, img_token,
      ca, pv_max, tamanho, deslocamento, atributos{}, resistencias, imunidades, vulnerabilidades,
      imunidades_condicao, acoes[], acoes_bonus[], reacoes[], tracos[], acoes_lendarias[],
      remover[nomes], reforcar{nome da ação|"*": "dano extra"}, efeito{nome, desc, mudancas[[chave, modo, valor]]}
    """
    key = e["id"]
    lista = []
    for n, f in enumerate(e["fases"], start=1):
        g = f.get("gatilho", 50)
        gat = {"tipo": "manual"} if g == "manual" else {"tipo": "zero"} if int(g) == 0 else {"tipo": "pv", "pct": int(g)}
        fase = {"id": make_id("fase", f"{key}:{n}")[:16], "nome": f["nome"], "desc": f.get("desc", ""),
                "gatilho": gat}
        if f.get("anuncio"):
            fase["anuncio"] = f["anuncio"]
        if "curar" in f:
            fase["curar"] = f["curar"]
        if f.get("ator"):
            fase.update(tipo="ator", ator=BESTIARIO_UUID.format(make_id("actor", f["ator"])))
            if f.get("nome_ator"):
                fase["nome_ator"] = f["nome_ator"]
            lista.append(fase)
            continue
        fase["tipo"] = "alterar"
        up = {}
        if f.get("nome_ator"):
            fase["nome_ator"] = f["nome_ator"]
        if f.get("ca") is not None:
            up["system.attributes.ac.flat"] = int(f["ca"])
        if f.get("pv_max"):
            up["system.attributes.hp.max"] = int(f["pv_max"])
        if f.get("tamanho"):
            up["system.traits.size"] = TAMANHO[f["tamanho"].split()[0].lower()]
        if f.get("deslocamento"):
            speeds, special, hover = parse_deslocamento(f["deslocamento"])
            for k, v in speeds.items():
                up[f"system.attributes.movement.speeds.{k}"] = v
            if hover:
                up["system.attributes.movement.hover"] = True
        for k, v in (f.get("atributos") or {}).items():
            up[f"system.abilities.{ABREV[k]}.value"] = int(v)
        for campo, chave in (("resistencias", "dr"), ("imunidades", "di"), ("vulnerabilidades", "dv")):
            if f.get(campo) is not None:
                up[f"system.traits.{chave}.value"] = lista_tipos(f[campo])
        if f.get("imunidades_condicao") is not None:
            up["system.traits.ci.value"] = lista_condicoes(f["imunidades_condicao"])
        if f.get("acoes_lendarias") and not e.get("acoes_lendarias"):
            up["system.resources.legact.max"] = 3
        fase["update"] = up
        if f.get("img_token"):
            fase["token"] = {"img": f["img_token"]}
        criar, remover = [], list(f.get("remover", []))
        grupo = f"fase{n}"
        ordem = 900000 + n * 10000
        # ações reforçadas: a original sai e entra uma cópia com o dano extra
        reforco = f.get("reforcar") or {}
        if reforco:
            for a in e.get("acoes", []):
                extra = reforco.get(a["nome"]) or reforco.get("*")
                if not extra or not DANO_RE.search(a.get("desc", "")) or a["nome"].lower().startswith("ataques m"):
                    continue
                if not re.match(r"\s*\+\d+", a.get("desc", "")):
                    continue
                remover.append(a["nome"])
                criar.append(_item_acao(key, aid, grupo + "r", ordem,
                                        {"nome": a["nome"], "desc": reforcar_desc(a["desc"], extra)}, "acao"))
                ordem += 100
        for t in f.get("tracos", []) or []:
            sis = copy.deepcopy(sistema)
            criar.append(_item_traco(key, aid, grupo, ordem, t, sis))
            if sis["resources"]["legres"]["max"] != sistema["resources"]["legres"]["max"]:
                up["system.resources.legres.max"] = sis["resources"]["legres"]["max"]
            ordem += 100
        for campo, ativ in (("acoes", "acao"), ("acoes_bonus", "bonus"), ("reacoes", "reacao")):
            for a in f.get(campo, []) or []:
                if a["nome"] in [x["nome"] for x in e.get(campo, [])]:
                    remover.append(a["nome"])
                criar.append(_item_acao(key, aid, grupo, ordem, a, ativ))
                ordem += 100
        for a in f.get("acoes_lendarias", []) or []:
            criar.append(_item_acao(key, aid, grupo + "l", ordem, a, "acao", legendary=True))
            ordem += 100
        fase["criar"] = [_limpo(c) for c in criar]
        fase["remover"] = sorted(set(remover))
        ef = f.get("efeito")
        if ef:
            tipos = {0: "custom", 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override"}
            doc_ef = core.effect(f"npc:{key}:{grupo}", ef["nome"],
                                 [(c[0], str(c[2]), tipos.get(int(c[1]), "add")) for c in ef.get("mudancas", [])],
                                 img=ef.get("img", "icons/magic/fire/flame-burning-skull-orange.webp"),
                                 statuses=[ef["status"]] if ef.get("status") else (),
                                 duration=("rodada", int(ef["rodadas"])) if ef.get("rodadas") else None,
                                 description=p(ef.get("desc", "")))
            doc_ef.pop("_key", None)
            fase["efeitos"] = [doc_ef]
        lista.append(fase)
    return {"modo": "padrao", "lista": lista}
