"""What an ad's own words say: its gearbox, its warnings and good signs, the price behind the price, and whether it is
a car for sale at all.

Part of car_collector.py (see cw_alerts.py on how the files share state). Every rule here was written against the ads
CarWatch had saved on 24 December 2026 and checked by reading what it matched: tests/test_read.py keeps those phrases.
All rules see plain text: lower case, no accents, single spaces."""
from __future__ import annotations

import json
import re
import unicodedata

import car_collector as cc

MANUAL_ONLY = set()                                # families that never came with an automatic ('manual_only' in the config)
AUTO_TRIMS = {}                                    # family -> versions that only came with one ('auto_trims')
MANUAL_TRIMS = {}                                  # family -> versions that only came with a manual ('manual_trims')


def plain(text):
    """Lower case, no accents, straight quotes, single spaces."""
    s = unicodedata.normalize("NFD", str(text or ""))
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"').replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"\s+", " ", s).strip()


# The sites' own sentences where a seller wrote little or nothing
NO_TEXT = re.compile(r"find your .{2,40} \$ ?[\d,]+ .{1,3} at autotrader\.ca|\(?encontre n?o chaves na mao|no chaves na mao\b", re.I)
SITE_TAIL = re.compile(r"Can they drive the car to me\?|Vehicle Insurance\s+Need car coverage\?|Need car coverage\? Get a quote", re.I)


def seller_text(desc):
    """The seller's words only: '' when the page had just the site's own sentence ("Find your Honda $ 9,500 - At
    Autotrader.ca..."), and without Kijiji's questions and insurance offer, which mention accidents and CARFAX."""
    d = str(desc or "")
    if NO_TEXT.match(plain(d[:200])):
        return ""
    m = SITE_TAIL.search(d)
    return (d[:m.start()] if m else d).strip()


# ---------- "no accidents", "sem leilao": a word said in the negative ----------
NEGATOR = re.compile(
    r"\b(?:no|non|zero|without|free of|free from|nor|none|nothing|except|never|not(?! (?:inspected|certified|safetied|e-?tested))|isn'?t|hasn'?t|haven'?t|doesn'?t|minimal|very little|almost no|clean"
    r"|nao (?:possui|tem|consta|constam|ha|teve|houve|foi|e|eh|sao|(?:se trata|trata-?se)(?: de(?: um)? (?:veiculo|carro)s?)?|vendemos|trabalhamos|trabalhos|trabalha|compramos|pegamos|aceitamos|temos)(?: com)?"
    r"|nao|naot|sem|nunca|nem|nenhum\w*|jamais|livres? de|isent[oa]s? de|zero|combat\w*"
    r"|pas|aucune?s?|sans|ni|tres peu)\b"
    # ... with nothing in between that starts another statement
    r"(?:(?!\b(?:has|have|had|but|needs?|some|minor|will|is|are|was|possui|consta|tem|mas|porem|apenas|mais|presence|un peu|had an?)\b"
    r"|(?<!ou )(?<!nem )(?<!de )\bcom\b)[^.;|!?\u2022*\u2705()]){0,85}$")
FIXED = re.compile(r"[^.;|!?]{0,45}\b(?:swapped|replaced|rebuilt|fixed|repaired|resolved|trocad[oa]|consertad[oa]|remplace)\b")


def said(rx, t, fixed_ok=False):
    """Does the plain text t say rx, not in the negative? fixed_ok: a fault the text says was put right doesn't count."""
    for m in re.finditer(rx, t):
        if NEGATOR.search(t[max(0, m.start() - 110):m.start()]):
            continue
        if fixed_ok and FIXED.match(t[m.end():]):
            continue
        return True
    return False


# ---------- warnings and good signs ----------
RED = {
    "Rebuilt title": r"\brebuilt (?:title|status|vehicle)|\b(?:title|status|brand(?:ed)?|vehicle is|has been) ?[:\-]? ?rebuilt\b(?! (?:engine|motor|trans))"
                     r"|\breconstruite?\b|\brebuilt from salvage|\bas a rebuild\b|\bbranded title",
    "Salvage title": r"\bsalvage\b(?! (?:yard|part))|\birrecuperable|\btotal loss|\bwrit(?:e|ten)[ -]?off\b|\bperte totale|\bvga\b|\bgravement accidente",
    "Accident mentioned":
        r"\b(?:minor|small|light|previous|prior|past|one|two|1|2|recent|front|rear|side|an?|the)[ -](?:end )?(?:accident|collision|crash|fender bender)s?\b"
        r"(?![ -]*(?:free|warning|avoid|alert|mitigat|prevent|assist|detect|cent(?:er|re)|protect|claim history|history report))"
        r"|\baccidents? (?:history for|repaired|reported|in (?:19|20)\d\d)|\b(?:collision|accident|insurance|minor|small) claims?\b|\bclaims? (?:of|totall?ing|for) \$ ?\d"
        r"|\bhit (?:a|the) (?:guard|curb|deer|pole)|\b(?:front|rear|side|body|hail|flood|water|frame|structural)(?: \w+)? damaged?\b|\baccidente?e?s?\b(?= (?:en|a l|sur|repare))"
        # Brazil: auctions and insurance write-offs
        r"|\b(?:passagem|historico|registros?|procedencia) (?:por|de|em|com) (?:leil|sinistr|seguradora)|\b(?:possui|consta|tem|com|de|teve) leil?(?:ao|oes)\b"
        r"|\b(?:possui|consta|tem|com|teve|houve|apresenta) (?:um |leve |pequeno |algum ){0,2}sinistros?\b|\bsinistro (?:(?:no|em|na) (?:doc|crlv|laudo)|informado|registrado|recuperad)|\bproveniente de (?:leil?ao|sinistr|seguradora)"
        r"|\bleilao (?:de |da )?(?:financeira|seguradora|financiamento|banco|media|pequena|grande|recuperad)|\bsinistrad[oa]s?\b"
        r"|\brecuperad[oa]s? (?:de |do )?(?:sinistro|leilao|seguradora|financeira)|\bchassis? remarcad|\bindenizad[oa] (?:pela|por)|\b(?:pequena|media|grande) monta\b",
    "Failed inspection": r"\b(?:laudo|cautelar|pericia|vistoria|inspecao)(?: cautelar| veicular)?(?: foi| esta)? reprovad",
    "Theft record": r"\b(?:passagem|historico|registro|ocorrencia) (?:por|de) (?:roubo|furto)|\b(?:foi|carro|veiculo) (?:furtado|roubado)|\brecuperad[oa] de (?:roubo|furto)"
                    r"|\b(?:previously|was|been) stolen\b|\btheft recover",
    "Engine trouble":
        r"\brod[ -]?knock|\b(?:engine|motor|block) (?:is |has |was )?(?:seiz|siez|blown|blew|knock|smok|dead\b|fail(?:ed|ure)|gone\b|misfir|overheat)|\bengine (?:sieze|seizure)"
        r"|\b(?:existing |occasional |an )?engine misfire|\bblown (?:engine|motor|head ?gasket|turbo)|\bhead ?gasket (?:is |leak|gone|blown)|\bspun (?:a )?(?:rod )?bearing"
        r"|\b(?:engine|motor|bottom end[^.;|]{0,15}) (?:requires?|needs?|needing) (?:to be )?(?:a |an |some )?(?:full |complete )?(?:rebuil|replac|work|repair|new)"
        r"|\bneeds? (?:a |an )?(?:new |full |complete |rotary )*(?:engine|motor|rebuild)\b|\b(?:but|has|is a|crank) no[ -]start|\bwon'?t (?:start|run)|\b(?:does not|doesn'?t|not|non|stopped|not currently) (?:run\b|running|start\b|starting)"
        r"|\boverheated and|\b(?:as a|is a|only a|good|great|for a) parts car\b|\b(?:good|great|solid|only) (?:car )?for parts\b|\bpour (?:les )?pieces\b"
        r"|\bturbos? (?:seals? )?(?:have |has |is |are |a |est )?(?:failed|blown|gone|shot|finie?|saute)\b|\b(?:cannot|can'?t|won'?t|does not|doesn'?t|not) build(?:ing)? (?:any )?boost"
        r"|\bmotor (?:batendo|fundido|travado|fumando|com barulho)|\bnao liga\b|\bpara retifica|\bmoteur (?:saute|fini|a refaire)",
    "Needs work":
        r"\bneeds? (?:some |a bit of |a little |minor |major |new |an? |to be |front |rear )*(?:[\w/-]+ ){0,2}?(?:work|tlc|repairs?|repaired|fixed|clutch|trans(?:mission)?|paint(?:ing)?|windshield|brakes?|rotors?|bearings?|fuel pump|tires|diagnos\w*|reconditioning)\b"
        r"|\b(?:will|may|might) (?:require|need) (?:some |a |an )?(?:[\w-]+ ){0,3}(?:work|repairs?|brakes?)|(?<!for )(?<!for a )(?<!or a )\bproject car\b|\b(?:this|summer|unfinished|honest) project\b"
        r"|\bmechanic'?s special|\bfixer|\bcheck engine(?: light)?(?! warranty| light warranty)|\bprecisa (?:de (?:reparo|reforma|manuten|pintura|servico|retoque|polimento)|fazer|reform|trocar (?!de carro|o carro|seu))|\bpara reforma\b|\b(?:a|para) (?:reformar|restaurar)\b|\bdetalhes (?:esteticos )?a (?:serem|fazer)"
        r"|\bbesoin (?:de|d')(?: |)(?:quelques |un )?(?:reparation|travaux|peinture|amour|freins|align)|\btravaux? (?:\w+ ){0,2}a (?:effectuer|faire|prevoir)"
        r"|\b(?:window|a/c|ac|heater|heat|radio|sunroof|abs|fenetre|clim\w*|chauffage|toit|serrure|lock)\b[^.;|]{0,30}(?:\bnot work|\bdoes(?: not|n'?t) work|\bne fonctionne)",
    "Rust": r"(?<!anti )(?<!anti-)(?<!rotor )(?<!rotors )\b(?:rust(?:y|ed|ing)?|corrosion)\b(?![ -]*(?:free|proof|protect|check|inhibit|coat|prevent|preven))|\brouille\w*|\bferrugem|\brocker panels? (?:replaced|need|rot)|\bneed rocker panels",
    "Sold as-is":
        r"\b(?:sold|sell(?:ing)?|sale|offered|available|advertised|asking|firm|price[ds]?|vehicle|car|condition|this is an)\b[^.;|]{0,14}\bas[ -]is\b(?! (?:the|regularly|though|with))"
        r"|(?:^|[|*\u2022\-:.] ?)\"?as[ -]is\b(?! (?:the|regularly|though))|\bas[ -]is\b[\" ,.*:-]*(?:where[ -]is|sale|unfit|no |you |\$|\d)|\btel(?:le)? quel(?:le)?\b|\bunsafetied|\bnot safetied"
        r"|\brepasse\b|\bvendid[oa] no estado|\bno estado (?:em )?que se encontra|\bsem (?:qualquer (?:tipo de )?)?garantia\b",
    "Gas conversion": r"(?<!bellas de )(?<!posto de )\bgnv\b(?! gratis)|\bkit gas\b|\bgas natural",
    "Modified":
        r"(?<!sport-)(?<!sport )(?<!finely )(?<!factory )(?<!well )\btuned\b(?! by the factory)|\bmodified\b|\bmods\b|\bmodifie[es]*\b|\bcoil ?overs?\b|\bheaders\b|\b(?:super|pro)[ -]?charger? (?:kit|installed)|\bturbo kit|\bstage ?[123]\b|\bstraight[ -]?pipe|\bcatless|\bcat[ -]?back\b"
        r"|\baftermarket (?:exhaust|intake|suspension|turbo|downpipe|tune)|\b(?:engine|motor|ls|k24|k20|\dj\w*) swap|\bjb4\b|\bcobb\b|\bbagged\b|\bdrift (?:car|build)"
        r"|\brebaixad|\bremap|\bturbinad|\b(?:motor|cabecotes?|aspirado|chevette|opala|gol|projeto) (?:\w+ )?preparad|^[^.]{0,60}\bpreparado\b(?! p(?:a)?ra\b)|\bpreparacao (?:stage|de motor|completa|turbo|aspirad)|\bsuspensao (?:a ar|(?:de )?rosca|regulavel)|\besca(?:pe|pamento) esportivo",
    "Gearbox problem":
        r"\bcambio (?:dando |com |da )?(?:trancos?|solavancos?)|\bcambio (?:patinando|arranhando|com (?:defeito|problema|barulho|ruido))|\bmarchas? (?:escapando|arranhando)|\b(?:defeito|problema) no cambio"
        r"|\b(?:transmission|gearbox) (?:is |has )?(?:slipping|slips|problem|issue|needs|grind)|\b(?:slipping|harsh) (?:shifts?|shifting)|\bgrinds? (?:into|in|going into) (?:\w+ )?gear",
    "Clutch slipping": r"\bembreagem (?:patinando|alta|no fim|ruim|batendo)|\bclutch (?:is |feels |seems )?(?:a (?:little|bit) |starting to |slightly )?(?:slipping|slippery|slips?\b)|\bslipping clutch|\bclutch (?:is )?(?:worn|on its way out|needs)"
                       r"|\bembrayage\b[^.;|]{0,22}\b(?:a (?:changer|remplacer|refaire)|glisse|patine|finie?)\b",
    "Down payment not in price":
        r"\bvalor(?:es)?[^.;|!]{0,50}(?:referente|refere-?se|relativo)[^.;|!]{0,60}financ[^.;|!]{0,45}entrada|\bnao (?:se )?refere-?se a(?:o)? (?:preco|valor) a vista",
    "Needs a trade-in": r"\b(?:valor|preco)[^.;|!]{0,80}\bcom (?:seu )?usado na troca",
    "Goes to auction": r"\bwill (?:go|be (?:sold|offered))\b[^.;|]{0,20}\bauction\b|\btimed online auction\b|\bpublic auction (?:on|this)\b|\bsera vendue? a l'?encan\b",
}
GREEN = {
    "Rod bearings done": r"\brod bearings? (?:were |have been |was |are )?(?:done|replaced|serviced|upgraded|new)|\b(?:new|replaced|fresh|upgraded) rod bearings|\brod bearing (?:service|job|replacement)"
                         r"|\bcoussinets (?:de bielle )?(?:remplac|fait)",
    "Subframe reinforced": r"\bsubframe (?:reinforc|repair|plates?|kit|fixed|done)|\breinforced (?:rear )?subframe|\breinforcement plates",
    "VANOS/timing done": r"\bvanos (?:rebuilt|done|replaced|serviced|seals)|\bnew (?:timing chain|timing belt|chain guides|vanos)|\b(?:timing (?:chain|belt)|chain guides?|correia dentada) (?:were |was |have been |has been )?(?:done|replaced|serviced|trocad|nova)"
                         r"|\bims (?:bearing )?(?:done|replaced|upgraded|retrofit|solution)",
    "Clutch done": r"\bnew clutch|\bclutch (?:was |has been |just )?(?:replaced|done|installed|changed)|\brecent(?:ly replaced)? clutch|\bnouvel(?:le)? embrayage|\bembrayage (?:neuf|remplac)|\bembreagem (?:nova|trocada|recem trocada)",
    "Gearbox serviced": r"\b(?:troca|trocad[oa]|substitu\w*) (?:do |de )?(?:oleo|fluido) (?:do |de |da )?(?:cambio|cvt|transmiss)|\b(?:oleo|fluido) (?:do |de |da )?(?:cambio|cvt|transmiss\w*)(?: cvt| autom\w*)? (?:trocad|novo|substitu)"
                        r"|\bcambio (?:revisado|retificado|reformado|refeito|novo)|\btransmission (?:fluid|oil|service) (?:was |has been )?(?:done|changed|replaced|flushed)|\b(?:new|rebuilt) (?:transmission|gearbox)|\b(?:transmission|gearbox) (?:was |has been )?(?:rebuilt|replaced)",
    "Service records": r"\b(?:service|maintenance) (?:records|history|receipts)|\brecords available|\bfull history|\ball (?:records|receipts)|\breceipts for|\bdealer (?:maintained|serviced)|\bcarnet d.entretien|\bhistorique d.entretien|\bfactures"
                       r"|\brevis(?:oes|ado) (?:\w+ ){0,3}concessionaria|\btodas as revisoes|\bmanual e chave reserva|\bnotas (?:fiscais )?d[aeo]s? (?:servicos|revisoes|manutenc)",
    "No accidents stated": r"\b(?:no|zero|0|without|never (?:had |been in )?an?y?)[ -](?:\w+ ){0,2}?accidents?|\baccident[ -]free|\bsans accident|\bjamais (?:ete )?accident|\baucun accident|\bclean (?:carfax|accident)|\bnunca batid|\bsem batida"
                           r"|\bsem (?:\w+ ){0,3}?(?:sinistro|leilao)|\bnao (?:possui|tem|consta)(?: \w+){0,2} (?:leilao|sinistro)|\bnunca (?:teve |foi )?(?:de )?leilao",
    "One owner": r"\bone[ -]owner\b|\b1(?:st)?[ -]owner\b|\bsingle owner|\boriginal owner|\b1er? proprietaire|\b(?:un )?seul proprietaire|\bunic[oa] don[oa]|\b1 don[oa]\b",
    "Winter stored": r"\bnever (?:been )?(?:seen|driven in) (?:a |the )?(?:winter|snow)|\bno winters?\b|\bwinter stored|\bstored (?:for the |in |indoors? )*(?:the )?winters?|\bsummer (?:car|only|driven)|\bnever winter[ -]driven|\bjamais (?:\w+ ){0,3}hiver|\bremisee? l.hiver|\bentrepose",
    "No rust stated": r"\b(?:no|zero|0|without(?: any)?|not a spec of|free of(?: any)?|absolutely no|aucune|pas de|sans|sem) (?:sign of |signs of )?(?:rust|rouille|ferrugem)\b|\brust[ -]?free\b",
    "Inspection approved": r"\b(?:laudo|vistoria|pericia|cautelar)(?: cautelar| veicular| pericial)?(?: \d+%)?(?: foi| esta)? aprovad(?![oa] com [\"' ]*(?:apontament|ressalva|restric))|\bcautelar (?:100% )?(?:aprovad(?![oa] com [\"' ]*(?:apontament|ressalva|restric))|ok)|\bpericiado e aprovado",
    "Collector plate": r"\bplacas? (?:pretas?|de colec\w*|colec\w*)\b|\bveiculo de colecao\b",
    "Safety included": r"\b(?:price |prices )?includ\w* (?:a |the |ontario |full |new )*(?:safety|certification)|\bsafety (?:certif\w* |inspection )?(?:is |was )?(?:included|done|passed)|\b(?:comes?|sold|fully|being sold|ontario|safety)[ -](?:safety )?certified\b(?! pre| for an)"
                       r"|\bsafetied\b|\bfresh (?:ontario )?safety|\bnew mvi\b|\binspecte (?:saaq|et pret)",
}
# Sold with Ontario's dealer disclaimer: roadworthy or not is unknown, and the safety certificate costs extra
NO_SAFETY = re.compile(r"\bnot (?:safety )?certified|\bcertification (?:is )?available|\bcan be certified|\bsafety(?: certif\w*)? not included|\buncertified|\bnot e-?tested")
OLD_YEAR = re.compile(r"\b(?:ipva|licenciamento|documento|documentacao|doc)\W{0,3}(?:\w+ ){0,2}?(20[12]\d)\b(?! ?/)")
FROM_TEXT = set(RED) | {"Old ad", "Safety extra"}           # flags read in the text; the others come from the ad's data
FIXABLE = ("Engine trouble", "Needs work", "Gearbox problem", "Clutch slipping", "Rust")        # "clutch replaced": put right, no longer a flag
LOOSE = {"Accident mentioned": r"accident|collision|leil|sinistr|carfax shows|claims?", "Modified": r"preparad|supercharg|mods|modified|tuned|stage|coilover|headers|rebaixad|remap|turbinad|escape",
         "Needs work": r"needs|check engine|project car|does not run|not running|precisa|para reforma", "Sold as-is": r"as[- ]is|certified|safety|tel quel|no estado",
         "Rebuilt title": r"rebuilt|reconstruit", "Salvage title": r"salvage|irrecup", "Gearbox problem": r"cambio|transmission|gear|marcha", "Clutch slipping": r"clutch|embreagem"}


def flags_of(text):
    """-> ('red; flags', 'green; flags') in the seller's words. Negatives ("no accidents", "sem leilao") don't count."""
    t = plain(seller_text(text))
    # ("offers will not be accepted by phone this vehicle will go to public auction": that negative isn't about the auction)
    red = [k for k in cc.SCORE["red"] if k in RED and (re.search(RED[k], t) if k == "Goes to auction" else said(RED[k], t, fixed_ok=k in FIXABLE))]
    if any(int(m.group(1)) <= cc.dt.date.today().year - 2 for m in OLD_YEAR.finditer(t)):
        red.append("Old ad")
    if "Sold as-is" not in red and NO_SAFETY.search(t):
        red.append("Safety extra")
    if "Engine trouble" in red and "Needs work" in red:
        red.remove("Needs work")                         # the engine is the work
    green = [k for k in cc.SCORE["green"] if k in GREEN and re.search(GREEN[k], t)]
    if "Collector plate" in green and not said(GREEN["Collector plate"], t):
        green.remove("Collector plate")
    if "Safety included" in green and ("Sold as-is" in red or "Safety extra" in red):
        green.remove("Safety included")
    if "No accidents stated" in green and "Accident mentioned" in red:
        green.remove("No accidents stated")
    if "No rust stated" in green and "Rust" in red:
        green.remove("No rust stated")
    return "; ".join(red), "; ".join(green)


def reread_flags(rows, today=""):
    """Saved ads get today's flags from the text kept with them (its first 700 characters). A flag that the kept text
    shows to be wrong goes ("zero accident history"); one from further down the page stays. Ads read whole today have
    theirs already. -> how many ads changed."""
    n = 0
    for r in rows:
        if r["status"] not in ("active", "unverified") or not r.get("desc") or today and r.get("flags_read") == today:
            continue
        if NO_TEXT.match(plain(r["desc"][:200])):
            r["desc"] = ""                               # the site's own sentence, saved before it was told apart
            continue
        t = plain(seller_text(r["desc"]))
        nr, ng = (x.split("; ") if x else [] for x in flags_of((r.get("note") or "").split("; gone ")[0] + "\n" + r["desc"]))
        old_r = [f for f in (r.get("red_flags") or "").split("; ") if f]
        old_g = [f for f in (r.get("green_flags") or "").split("; ") if f]
        whole = len(r["desc"]) < 690                     # the kept text is all of it: nothing further down
        keep = [f for f in old_r if f in nr or f not in FROM_TEXT or (not whole and not re.search(LOOSE.get(f, "$^"), t))]
        red = keep + [f for f in nr if f not in keep]
        green = [f for f in old_g if f in ng or f not in GREEN or not whole] + [f for f in ng if f not in old_g]
        if "Accident mentioned" in red:
            green = [f for f in green if f != "No accidents stated"]
        if (red, green) != (old_r, old_g):
            r["red_flags"], r["green_flags"] = "; ".join(red), "; ".join(green)
            n += 1
        facts = price_facts((r.get("note") or "").split("; gone ")[0] + ". " + r["desc"], r["price"]) if str(r.get("price")).isdigit() else {}
        if whole or facts:                               # (today's price against the text: it may have changed since)
            r["facts"] = json.dumps(facts, separators=(",", ":")).strip("{}")
    return n


def app_words():
    """The words above, for the text of an ad pasted in the app (site/js/flags.js reads it the way flags_of does)."""
    return {"red": [[k, RED[k]] for k in cc.SCORE["red"] if k in RED], "green": [[k, GREEN[k]] for k in cc.SCORE["green"] if k in GREEN],
            "no": NEGATOR.pattern, "fixed": FIXED.pattern, "no_safety": NO_SAFETY.pattern, "old_year": OLD_YEAR.pattern,
            "fixable": FIXABLE}


# ---------- the gearbox ----------
AUTO_WORD = r"(?:automatic|automatique|automatic[oa]|automatizad[oa]|auto|aut|dct|pdk|smg|dkg|dsg|sst|cvt|tiptronic|steptronic|shiftronic|torqueflite|selectshift|tapshift|dualogic|i-?motion|dual[ -]clutch|double[ -]clutch|twin[ -]clutch)"
N_SPEED = r"(?:\d{1,2}|two|four|five|six|seven|eight|nine|ten|cinq|sept|huit|dix)[ -]?(?:speed|spd|sp|rapports?|vitesses?|marchas?)"
# "automatic climate control", "piloto automatico", "manual do proprietario": about something else
NOT_GEAR = re.compile(
    r"\b(?:fully )?automati(?:c|que|co|ca)s?[ -]+(?:temp|clim|dual|air|a/?c\b|head|high|door|lock|lighting|lights?|wind|wiper|level|brak|stabil|crash|colli|emerg|on\b|off\b|dimm|tonneau|top\b|soft|hard|roof|canvas|convert|transfer|full|start|"
    r"seat|mirror|trunk|tail|lift|park|hold|bi-?zone|deux|a deux|awd|sun|cruise|control|parking|digital|de velocidade|dos? |das? |da |two|2)\w*"
    r"|\b(?:clima\w*|temperature|phares?|head ?lights?|wipers?|verrouillage|fenetres?|chauffage|controle?|air|a/?c|condicionado|digital|piloto|farol|farois|acendimento|vidros?|retrovisor(?:es)?|travamento|destravamento|lumieres?|toit|frein\w*|regulateur|coffre|systeme|essuie\S*|zone|time)(?: \w+){0,2} automati(?:c|que|co|ca)s?\b"
    r"|\bmanual (?:e|do|da|de|\+|,)? ?(?:chave|propriet|dono|instru|revis|copia|do carro|do veiculo|veicular)\w*|\bmanuais\b|\bmanual[/,;] ?(?:chave|copia|nota)|\bchaves?(?: reserva)?(?: e|,|/) manual\b|\bowner'?s manual|\bmanuals?(?: and| &) (?:keys?|books?)|\bmanual (?:tilt|mode|override|recline|adjust|seat|window|lock|air|a/c|climate)\w*"
    r"|\bwith manual (?:shift )?mode|\bmanual shift(?:ing)? (?:mode|option|override)|\bmode (?:de changement )?manuel|\bmanual\W{1,3}(?=(?:chave|ipva|nota|revis))")
EITHER = re.compile(rf"(?:{N_SPEED}[ -]*)?\b(?:manual|manuel(?:le)?)\b(?: trans\w*)?(?:,? (?:or|and|ou|e|/) |/)(?:an? |available )?(?:{N_SPEED}[ -]*)?(?:\w+ )?{AUTO_WORD}\b(?: trans\w*)?|{N_SPEED}[ -]*{AUTO_WORD}\b(?: trans\w*)?,? (?:or|ou|/) (?:an? )?(?:{N_SPEED}[ -]*)?manual\w*")
WAS_AUTO = re.compile(r"\b(?:originally|factory|former|converted from|swapped from|was)(?: an?)? (?:smg|automatic|auto|dct)\b[^.;|]{0,60}|\b(?:smg|automatic|auto|dct)[ -]?(?:to|->|para)[ -]?(?:\w+[ -]){0,3}manual|\b(?:smg|dct) (?:delete|swap|conversion)|\bmanual[ -](?:swap|conversion|converted)")
NOT_AUTO = re.compile(rf"\b(?:not|no|non|isn'?t|pas|never|nao e|sem) (?:an? |une? )?{AUTO_WORD}\b|\bno (?:autobox|paddle\w*)|\b(?:get|getting|want|prefers?|insist\w*|besoin d'|sur|wife \w+)(?: \w+){{0,2}} (?:an? |une? )automati\w+")
SAYS_AUTO = re.compile(
    rf"\b{N_SPEED}[ -]*(?:\w+[ -]){{0,2}}?{AUTO_WORD}\b|\b{AUTO_WORD}[ -]+(?:trans\w*|gear ?box|boite|cambio)\b"
    rf"|\b(?:transmission|gear ?box|boite(?: de vitesses?)?|cambio|transmissao)\b ?(?:type|:|-|is|est|e|=)? ?(?:an? )?(?:{N_SPEED}[ -]*)?{AUTO_WORD}\b"
    r"|\b(?:smg(?: ?(?:ii|iii|2|3))?|m[ -]?dct|dct|pdk|dkg|tiptronic|steptronic|shiftronic|dualogic|smt|tc[ -]?sst|cvt)\b|\bsemi[ -]automatic|\bcambio borboleta|\bpaddle[ -]?shift")
SAYS_MANUAL = re.compile(
    rf"\b(?:{N_SPEED}|[56])[ -]*(?:\w+[ -]){{0,2}}?(?:manual|manuel(?:le)?|stick|mt|mec(?:anico)?)\b|\bmanual[ -]*(?:trans\w*|gear ?box|{N_SPEED}|[56]\b)|\bmanuel(?:le)?[ -]*(?:a )?[56]\b|\b(?:transmission|boite)(?: de vitesses?)? ?:? ?manuel(?:le)?"
    r"|\b(?:transmission|trans|gear ?box) ?(?:type|:|-|is|=) ?(?:an? )?manual|\bbvm\b|\b[56] ?mt\b|\b[56][ -]?speed stick|\bstick ?shift|\b(?:three|3)[ -]pedals?|\bclutch pedal|\b(?:rare|true|proper|real) manual|\bcambio ?:? ?(?:manual|mec)|\btransmissao ?:? ?(?:manual|mec)"
    r"|\bmanual de [456] marchas|\bis (?:a )?manual\b|\bmanual (?:only|car|vehicle)")
WEAK_MANUAL = re.compile(r"\bmanual\b|\bmanuel(?:le)?\b|\bmec\b|\b(?:new|stage \d|clutch) clutch\b|\bclutch (?:replaced|kit|done)|\bembreagem\b|\bembrayage\b")
WEAK_AUTO = re.compile(r"\bautomati(?:c|que|co|ca)\b|\(aut\)|\baut\.")


def gear_words(text):
    """What a text says about the gearbox: (manual, automatic), each 2 = plainly, 1 = in passing, 0 = not."""
    t = re.sub(r"\bautomated manual|\bsequential manual\b", " smg ", plain(text))
    was = bool(WAS_AUTO.search(t))
    t = NOT_AUTO.sub(" ", WAS_AUTO.sub(" ", EITHER.sub(" ", t)))
    t = NOT_GEAR.sub(" ", t)
    man = 2 if SAYS_MANUAL.search(t) or was else 1 if WEAK_MANUAL.search(t) else 0
    aut = 2 if SAYS_AUTO.search(t) else 1 if WEAK_AUTO.search(t) else 0
    return man, aut


FIELD_AUTO = re.compile(r"auto|smg|dct|dkg|steptronic|sequential|dual|cvt|tiptronic|\bpdk\b|\bsst\b|variable")
FIELD_MANUAL = re.compile(r"manual|manuel|stick|mecan|\bmec\b|6[- ]?spd|6mt")


def classify_trans(family, field, text, title="", trim=""):
    """m = manual, c = the ad contradicts itself, u = manual not confirmed, a = automatic (or not stated).
    field: the site's own gearbox field. text: the seller's words. title: the ad's headline and address, where Brazil's
    version names end in "Aut." or "Mec.". trim: the version, when it is known."""
    f = plain(field)
    fa = bool(FIELD_AUTO.search(f))
    fm = bool(FIELD_MANUAL.search(f)) and not fa
    tm, ta = gear_words(seller_text(text))
    hm, ha = gear_words(re.sub(r"[-_]", " ", str(title or "")))
    if re.search(r"\baut\b\.?|\bauto\b|\bcvt\b", plain(title)) and not hm:
        ha = 2
    if trim and trim in AUTO_TRIMS.get(family, ()) and tm < 2 and not hm:
        return "a"
    if family in MANUAL_ONLY or trim and trim in MANUAL_TRIMS.get(family, ()):   # the field and the dealer's template can be wrong, the factory can't
        return "a" if ta == 2 and not tm and not hm else "m"
    if tm == 2 and not ta and (fm or hm):                # the seller's own words settle it
        return "m"
    if ta == 2 and not hm:
        return "a" if not tm or ha == 2 and tm < 2 else "c"
    against = fa or ha == 2 or ta == 2 or ta == 1 and not tm and not hm
    if not (fm or hm or tm):
        return "a"
    if against:
        return "a" if "cvt" in plain(title) and not tm else "c"
    if not fm:                                           # nothing in the ad's data, only its words
        return "u"
    return "m" if family not in cc.NEEDS_TEXT_CONFIRM or tm or hm else "u"


# ---------- not a car for sale ----------
WANTED = re.compile(r"^\W*(?:i am |i'?m |we are |hi,? )?(?:currently )?(?:looking (?:for|to buy)(?! (?:an? )?(?:quick|fast|new home|good home|serious|sale|trades?|offers?|\$|\d))|searching for|in search of|in the market for|wanted|wtb|iso|want to buy|je (?:re)?cherche|recherche|cherche|compro|procuro)\b|\b(?:wanted|wtb)\b ?:")
A_PART = re.compile(r"\b(?:hard ?tops?|soft ?top|engine|motor|transmission|wheels|rims|mags|jantes|seats|parts?|pieces|bumpers?|doors?|hood|fenders?|exhaust|shell|chassis)\W*(?:only|for sale|a vendre|seulement)?\W*$")


# "*SOLD* 2024 Subaru BRZ tS", "Integra Elite A-Spec SALE PENDING": left up after the sale ("sold as is" is for sale)
ALREADY_SOLD = re.compile(r"^\W*(?:sold|vendue?|vendid[oa])\b(?! as| with| no estado)|\b(?:sale pending|pending sale|deposit (?:taken|received)|vente en cours)\b")


def not_a_car(title, text=""):
    """'wanted ad' / 'a part, not a car' / '': Kijiji has both among the cars."""
    t, d = plain(title), plain(seller_text(text))
    if WANTED.search(t) or WANTED.match(d):
        return "wanted ad"
    m = re.search(r"\b((?:19|20)\d\d) ?(?:-|to|/|a) ?((?:19|20)\d\d)\b", t)
    if m and int(m.group(2)) - int(m.group(1)) >= 2:     # "1990-2005 Mazda Miata Hardtop": fits those years
        return "a part, not a car"
    if A_PART.search(t) and re.search(r"\b(?:fits|genuine oem|will fit|off (?:of )?(?:a|my)|came off|includes? all necessary mounting)\b", d[:400]):
        return "a part, not a car"
    return ""


# ---------- the price behind the price ----------
def _num(s):
    d = re.sub(r"\D", "", s or "")
    return int(d) if d else 0


CASH = [re.compile(r"\bcash (?:purchase )?price(?: is| of)?\W{0,4}\$ ?([\d,]{5,8})"), re.compile(r"\$ ?([\d,]{5,8}) cash price")]
CASH_EXTRA = [re.compile(x) for x in (                # what paying cash adds to the price shown
    r"\$ ?([\d,]{3,6}) financ\w+ (?:rebate|discount|credit|incentive)", r"\bfinanc\w+ (?:rebate|discount|credit|incentive) (?:of )?\$ ?([\d,]{3,6})",
    r"\b(?:save|receive|get) \$ ?([\d,]{3,6})(?: off)? when you financ", r"\bcash price is \$ ?([\d,]{3,6}) (?:more|higher|extra)",
    r"\bother method of payment[^|]{0,70}\$ ?([\d,]{3,6})", r"\b(?:surcharge|premium) of \$ ?([\d,]{3,6})[^.;|]{0,40}\bcash\b",
    r"\b(?:for|with|in|paying) cash\b[^.;|]{0,30}\$ ?([\d,]{3,6}) (?:surcharge|premium|fee|more|extra)")]
FINANCE_ONLY = re.compile(r"\b(?:listed|advertis\w+|sale|online)?[^.;|]{0,30}price[^.;|]{0,40}(?:is our finance price|reflects a financed|is to be financed|shown for finance|includes? (?:the |a |our )?(?:special )?financ\w+ (?:rebate|discount|savings))"
                          r"|\bfinance(?:d)? price shown\b|\bcash (?:purchase )?price (?:may|will|slightly) (?:differ|exceed)|\bfinance[- ]only (?:price|special|discount)"
                          r"|\b(?:preco|valor)[^.;|!]{0,40}(?:para|p/) (?:pagamento |negociacoes com )?financiamentos?\b(?![^.;|!]{0,20}ou)")
CERT = re.compile(r"\b(?:certif\w*|safety)\b[^|]{0,70}?\$ ?(\d{3,4})\b(?![,\d])|\$ ?(\d{3,4})\b(?![,\d])[^.;|]{0,30}\b(?:certif\w*|safety)\b")
TEXT_PRICE = {"BR": re.compile(r"r\$ ?:? ?(\d{1,3}(?:\.\d{3})+|\d{5,6})(?:,\d\d)?"), "CA": re.compile(r"\b(?:asking|price)\W{0,3}(?:is )?\$ ?(\d{1,3}(?:,\d{3})+|\d{4,6})\b")}


def price_facts(text, price):
    """What the text adds to the asking price: {'cash': the price without the dealer's financing, 'cert': what the
    safety certificate costs on top, 'says': another price in the seller's own text, 'trade': ... with a trade-in}."""
    t, price = plain(seller_text(text)), int(price or 0)
    out = {}
    if not t or price < cc.MIN_PRICE:
        return out
    named = [_num(m.group(1)) for rx in CASH for m in rx.finditer(t)]
    named += [price + v for rx in CASH_EXTRA for m in rx.finditer(t) if 300 <= (v := _num(m.group(1))) <= 6000]
    cash = next((v for v in named if price * 1.004 < v < price * 1.25), 0)
    if cash and not re.search(r"\bcash price and finance price are the same\b", t):
        out["cash"] = cash
    elif FINANCE_ONLY.search(t):
        out["cash"] = 0                                  # only with financing; the text doesn't say what cash costs
    if NO_SAFETY.search(t):
        m = CERT.search(t)
        cost = _num(next((g for g in m.groups() if g), "")) if m else 0
        if 300 <= cost <= 2000:
            out["cert"] = cost
    seen = []
    for m in TEXT_PRICE[cc.COUNTRY["country"]].finditer(t):
        v = _num(m.group(1))
        if price * .7 <= v <= price * 1.3:
            around = t[max(0, m.start() - 45):m.end() + 14]
            seen.append((v, bool(re.search(r"troca", around)) and not re.search(r"a vista", around)))
    if seen and not any(abs(v - price) <= price * .005 for v, _ in seen) and "cash" not in out:
        v, trade = min(seen)
        out["trade" if trade else "says"] = v
    return out


MILES = re.compile(r"\b(\d{1,3})(?:[ ,.]?(\d{3})|(k)|,?xxx)\+? ?(?:original |actual |orig )?(?:miles|mi)\b")


def km_from_miles(text, km):
    """The odometer in km when the ad's 'km' is really its miles ("65,000 miles" listed as 65,000 km), else None."""
    km = int(km or 0)
    for m in MILES.finditer(plain(text)):
        if not (m.group(2) or m.group(3)):
            continue
        mi = int(m.group(1)) * 1000 + int(m.group(2) or 0)
        if mi >= 5000 and km and abs(mi - km) <= max(600, km * .02):
            return round(mi * 1.609)
    return None


__all__ = ["ALREADY_SOLD", "AUTO_TRIMS", "MANUAL_ONLY", "MANUAL_TRIMS", "NO_TEXT", "app_words", "classify_trans", "flags_of", "gear_words", "km_from_miles", "not_a_car",
           "plain", "price_facts", "reread_flags", "said", "seller_text"]
