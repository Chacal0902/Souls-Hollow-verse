"""Leitura automática de traços em pt-BR -> especificação de automação.

Cobre os padrões que aparecem no database (usos por descanso, resistências,
imunidades, perícias, truques e magias inatas, armas naturais, testes de
resistência com condição, curas, deslocamentos, CA natural). O resultado tem o
mesmo formato dos YAML de automacao/ e pode ser sobrescrito por eles.
"""
import re

import core

DANO = {
    "ácido": "acid", "concussão": "bludgeoning", "contundente": "bludgeoning", "frio": "cold", "fogo": "fire",
    "força": "force", "relâmpago": "lightning", "raio": "lightning", "elétrico": "lightning", "necrótico": "necrotic",
    "perfurante": "piercing", "veneno": "poison", "psíquico": "psychic", "radiante": "radiant",
    "cortante": "slashing", "trovejante": "thunder", "trovão": "thunder",
}
CONDICOES = {
    "amedrontad": "frightened", "encantad": "charmed", "envenenad": "poisoned", "caíd": "prone", "derrubad": "prone",
    "impedid": "restrained", "agarrad": "grappled", "cegad": "blinded", "cego": "blinded", "surd": "deafened",
    "atordoad": "stunned", "paralisad": "paralyzed", "incapacitad": "incapacitated", "petrificad": "petrified",
    "invisível": "invisible", "exaust": "exhaustion",
}
PERICIAS = {
    "acrobacia": "acr", "adestrar animais": "ani", "lidar com animais": "ani", "arcanismo": "arc", "atletismo": "ath",
    "enganação": "dec", "história": "his", "intuição": "ins", "intimidação": "itm", "investigação": "inv",
    "medicina": "med", "natureza": "nat", "percepção": "prc", "atuação": "prf", "persuasão": "per",
    "religião": "rel", "prestidigitação": "slt", "furtividade": "ste", "sobrevivência": "sur",
}
ATRIB = {"força": "str", "destreza": "dex", "constituição": "con", "inteligência": "int", "sabedoria": "wis",
         "carisma": "cha", "for": "str", "des": "dex", "con": "con", "int": "int", "sab": "wis", "car": "cha"}


def _lista_dano(txt):
    out = []
    for w in re.split(r",\s*|\s+e\s+|\s+ou\s+", txt):
        w = w.strip().strip(".").lower()
        w = re.sub(r"^(de|a)\s+", "", w)
        if w in DANO:
            out.append(DANO[w])
    return out


def usos(desc):
    d = desc.lower()
    if re.search(r"usos? iguais? ao (seu )?bônus de proficiência por descanso longo", d):
        return {"max": "@prof", "rec": "lr"}
    if re.search(r"usos? iguais? ao (seu )?bônus de proficiência por descanso curto", d):
        return {"max": "@prof", "rec": ["sr", "lr"]}
    if re.search(r"duas vezes por descanso longo", d):
        return {"max": "2", "rec": "lr"}
    if re.search(r"uma vez por descanso curto( ou longo)?", d):
        return {"max": "1", "rec": ["sr", "lr"]}
    if re.search(r"uma vez por descanso longo", d):
        return {"max": "1", "rec": "lr"}
    return None


def ativacao(desc):
    d = desc.lower()
    if "ação bônus" in d:
        return "bonus"
    if re.search(r"\breação\b", d):
        return "reacao"
    if re.search(r"como ação\b|usar sua ação|como uma ação\b|^ação[:.]", d):
        return "acao"
    return "especial"


def cd_de(desc, atr_conj):
    m = re.search(r"CD (\d+)\b(?! \+)", desc)
    if m:
        return m.group(1)
    m = re.search(r"CD 8 \+ (?:seu )?(?:bônus de )?proficiência \+ mod(?:ificador)?\.? de (\w+)", desc, re.I)
    if m:
        a = ATRIB.get(m.group(1).lower()[:3]) or ATRIB.get(m.group(1).lower())
        if a:
            return f"8 + @prof + @abilities.{a}.mod"
    if atr_conj:
        return f"8 + @prof + @abilities.{atr_conj}.mod"
    return "8 + @prof + @abilities.con.mod"


def analisar(nome, desc, ctx):
    """ctx: {'chave': str, 'spells': callable(nome)->uuid|None}. Retorna (spec, avancos)."""
    spec = {"atividades": [], "efeitos": []}
    avancos = []          # (tipo, dados)
    d = desc
    dl = d.lower()
    u = usos(d)
    if u:
        spec["usos"] = u
    atr_conj = None
    m = re.search(r"(Inteligência|Sabedoria|Carisma) é (?:o )?seu atributo de conjuração", d)
    if m:
        atr_conj = ATRIB[m.group(1).lower()]

    passivo = []
    # resistências
    for m in re.finditer(r"resistência (?:a|ao|aos) danos? (?:de |do |dos )?([\wáéíóúâêôãõç ,]+?)(?:[.;]| e vantagem| e proficiência| e ignora| e pode|$)", dl):
        for t in _lista_dano(m.group(1)):
            passivo.append(["system.traits.dr.value", t, "add"])
    # imunidades a dano
    for m in re.finditer(r"imunes? a danos? (?:de |do )?([\wáéíóúâêôãõç ,]+?)(?:[.;]| e à| e a | e vantagem|$)", dl):
        for t in _lista_dano(m.group(1)):
            passivo.append(["system.traits.di.value", t, "add"])
    m = re.search(r"imunes? (?:à|a) (?:condição )?([\wáéíóúç ]+?)(?: e a dano| e à|[.;,]|$)", dl)
    if m and "dano" not in m.group(1):
        for k, v in CONDICOES.items():
            if k in m.group(1):
                passivo.append(["system.traits.ci.value", v, "add"])
    if re.search(r"imunes? a ser encantad", dl):
        passivo.append(["system.traits.ci.value", "charmed", "add"])
    if "imune à doença" in dl or "imune a doenças" in dl:
        passivo.append(["system.traits.ci.value", "diseased", "add"])
    # deslocamentos
    for m in re.finditer(r"deslocamento de (voo|escalada|natação|escavação) (?:de )?(\d+) pés", dl):
        key = {"voo": "fly", "escalada": "climb", "natação": "swim", "escavação": "burrow"}[m.group(1)]
        passivo.append([f"system.attributes.movement.speeds.{key}", int(m.group(2)), "upgrade"])
    m = re.search(r"deslocamento de (escalada|natação) igual ao de caminhada", dl)
    if m:
        key = {"escalada": "climb", "natação": "swim"}[m.group(1)]
        passivo.append([f"system.attributes.movement.speeds.{key}", "@attributes.movement.walk", "upgrade"])
    m = re.search(r"seu deslocamento (?:de caminhada )?é (\d+) pés", dl)
    if m:
        passivo.append(["system.attributes.movement.speeds.walk", int(m.group(1)), "upgrade"])
    # visão no escuro em traço
    m = re.search(r"visão no escuro (?:de |até )?(\d+) pés", dl)
    if m:
        passivo.append(["system.attributes.senses.ranges.darkvision", int(m.group(1)), "upgrade"])
    # CA natural
    m = re.search(r"sem armadura, sua ca é (\d+) \+ mod(?:ificador)?\.? de destreza(?: \+ (\d+))?(?: \+ metade do mod(?:ificador)?\.? de constituição)?", dl)
    if m:
        f = f"{m.group(1)} + @abilities.dex.mod"
        if m.group(2):
            f += f" + {m.group(2)}"
        if "metade do mod" in m.group(0):
            f += " + floor(@abilities.con.mod / 2)"
        passivo.append(["system.attributes.ac.calc", "custom", "override"])
        passivo.append(["system.attributes.ac.formula", f, "override"])
    # PV por nível
    if re.search(r"máximo de pontos de vida aumenta em 1.*sempre que você sobe de nível", dl):
        passivo.append(["system.attributes.hp.bonuses.level", "+1", "add"])
    if passivo:
        spec["efeitos"].append({"nome": nome, "passivo": True, "mudancas": passivo})

    # perícias / ferramentas
    for m in re.finditer(r"proficiência em ([^.;]+)", d):
        trecho = m.group(1).lower()
        trecho = re.split(r" e vantagem| com nobres| e em um| e pode| e com", trecho)[0]
        found = [(k, v) for k, v in PERICIAS.items() if k in trecho]
        if not found:
            continue
        if " ou " in trecho and len(found) >= 2:
            avancos.append(("trait", {"choices": [(1, [f"skills:{v}" for _, v in found])]}))
        else:
            avancos.append(("trait", {"grants": [f"skills:{v}" for _, v in found]}))
    m = re.search(r"proficiência em uma perícia à sua escolha", dl)
    if m:
        avancos.append(("trait", {"choices": [(1, ["skills:*"])]}))

    # magias citadas
    spells = re.findall(r"\*([^*]+)\*", d)
    if spells and re.search(r"conhece|conjura|conjurar|aprende", dl):
        nivel_por = {}
        for sm in re.finditer(r"(?:no|a partir do) (\d+)º(?: nível)?[^*]*\*([^*]+)\*", d, re.I):
            nivel_por[sm.group(2).lower()] = int(sm.group(1))
        for sm in re.finditer(r"no (\d+)º \*([^*]+)\*", d, re.I):
            nivel_por[sm.group(2).lower()] = int(sm.group(1))
        escolha = " ou " in d.split("*")[2] if len(spells) >= 2 and len(d.split("*")) > 2 else False
        for i, sname in enumerate(spells):
            ref = ctx["spells"](sname)
            lvl = nivel_por.get(sname.lower(), 0)
            if not ref:
                continue
            avancos.append(("spell", {"uuid": ref, "level": lvl, "ability": atr_conj,
                                      "lr": lvl > 0, "optional": escolha}))

    # armas naturais
    m = re.search(r"(\d+d\d+) \+ mod(?:ificador)?\.? de (força|for ou des|destreza|for|des)[^.]*?dano (\w+)", dl)
    if m and ("arma natural" in dl or "desarmado" in dl or "garras" in dl or "mordida" in dl or "chifres" in dl
              or "armas naturais" in dl or "braços" in dl):
        tipo = DANO.get(m.group(3), "bludgeoning")
        atr = {"força": "str", "for": "str", "destreza": "dex", "des": "dex"}.get(m.group(2), "")
        mod = "@mod" if "ou" in m.group(2) else f"@abilities.{atr}.mod"
        alcance = 10 if "10 pés de alcance" in dl or "até 10 pés" in dl else 5
        spec["atividades"].append({"tipo": "attack", "nome": nome, "ativacao": "acao", "alcance": alcance,
                                   "ataque": {"atr": "" if "ou" in m.group(2) else atr, "tipo": "melee",
                                              "classe": "unarmed"},
                                   "dano": [f"{m.group(1)} + {mod} {tipo}"]})
    elif re.search(r"arma natural de (\d+d\d+) de dano (\w+)", dl):
        m = re.search(r"arma natural de (\d+d\d+) de dano (\w+)", dl)
        spec["atividades"].append({"tipo": "attack", "nome": nome, "ativacao": ativacao(d) if u else "acao",
                                   "consome": [1] if u else None,
                                   "alcance": 10 if "10 pés" in dl else 5,
                                   "ataque": {"atr": "str", "tipo": "melee", "classe": "unarmed"},
                                   "dano": [f"{m.group(1)} + @abilities.str.mod {DANO.get(m.group(2), 'piercing')}"]})

    # testes de resistência impostos
    ms = re.search(r"(?:fazem|faz|fazer|passar em) (?:um )?teste de resistência de (\w+)|teste de (\w+) \(cd", dl)
    if ms and not re.search(r"você (?:tem )?vantagem em testes", dl[:ms.start()]):
        atr = ATRIB.get((ms.group(1) or ms.group(2) or "").lower())
        if atr:
            act = {"tipo": "save", "nome": nome, "ativacao": ativacao(d), "save": {"atr": atr, "cd": cd_de(d, atr_conj),
                                                                                   "sucesso": "nada"}}
            if u:
                act["consome"] = [1]
            dm = re.search(r"(\d+d\d+(?: \+ [^ ]+)?) de dano (\w+)", dl)
            if dm:
                act["dano"] = [f"{dm.group(1).replace('mod. de constituição', '@abilities.con.mod')} {DANO.get(dm.group(2), '')}".strip()]
                act["save"]["sucesso"] = "metade" if "metade" in dl else "nada"
            am = re.search(r"a até (\d+) pés|a (\d+) pés", dl)
            if am:
                act["alcance"] = "self"
                act["area"] = {"emanacao": int(am.group(1) or am.group(2))}
            conds = [v for k, v in CONDICOES.items() if k in dl[ms.start():]]
            if conds:
                ef = {"nome": f"{nome}: efeito", "status": conds[:1]}
                if "até o fim do seu próximo turno" in dl:
                    ef["duracao"] = ["rodada", 1]
                elif "1 minuto" in dl:
                    ef["duracao"] = ["minuto", 1]
                spec["efeitos"].append(ef)
                act["efeitos"] = [ef["nome"]]
            spec["atividades"].append(act)

    # curas e PV temporários
    hm = re.search(r"recupera(?:r)? (\d+d\d+(?: \+ [\w./ ]+?)?) (?:pv|pontos de vida)", dl)
    if hm:
        f = re.sub(r"mod\. de (\w+)", lambda mm: f"@abilities.{ATRIB.get(mm.group(1)[:3], 'con')}.mod", hm.group(1)).replace(
            "nível/2", "floor(@details.level / 2)").replace("seu nível", "@details.level")
        spec["atividades"].append({"tipo": "heal", "nome": nome, "ativacao": ativacao(d), "alcance": "self",
                                   "consome": [1] if u else None, "cura": f})
    tm = re.search(r"pontos de vida temporários iguais ao seu (bônus de proficiência|nível)", dl)
    if tm:
        spec["atividades"].append({"tipo": "heal", "nome": nome, "ativacao": "nenhuma", "alcance": "self",
                                   "cura": "@prof" if "prof" in tm.group(1) else "@details.level",
                                   "temporario": True})
    rm = re.search(r"reduz(?:i-lo|ir)? (?:o dano )?(?:em )?(\d+d\d+ \+ mod\. de (\w+))", dl)
    if rm:
        atr = ATRIB.get(rm.group(2).lower(), "con")
        spec["atividades"].append({"tipo": "heal", "nome": f"{nome} (redução)", "ativacao": "reacao",
                                   "consome": [1] if u else None, "alcance": "self",
                                   "cura": rm.group(1).split(" + ")[0] + f" + @abilities.{atr}.mod",
                                   "condicao": "Quando sofre dano: reduza o dano neste valor (aplique como cura)."})
    # teletransporte
    tp = re.search(r"teletransporta(?:r)? (?:até )?(\d+) pés", dl)
    if tp:
        spec["atividades"].append({"tipo": "teleport", "nome": nome, "ativacao": ativacao(d), "alcance": "self",
                                   "consome": [1] if u else None, "distancia": int(tp.group(1))})

    # magia inata com uso diário: o uso fica na própria magia
    if any(k == "spell" and dd["lr"] for k, dd in avancos):
        spec.pop("usos", None)
        u = None
    # traço com usos mas sem atividade: botão utilitário
    if u and not spec["atividades"]:
        spec["atividades"].append({"tipo": "utility", "nome": nome, "ativacao": ativacao(d), "consome": [1],
                                   "alcance": "self"})
    for a in spec["atividades"]:
        if a.get("consome") is None:
            a.pop("consome", None)
    return spec, avancos
