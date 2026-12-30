"""What an ad's words say (collector/cw_read.py): phrases from real ads, the ones that must raise a flag and the ones
that look alike and must not."""
import pytest

from conftest import load


def red(cc, text):
    return cc.flags_of(text)[0].split("; ") if cc.flags_of(text)[0] else []


def green(cc, text):
    return cc.flags_of(text)[1].split("; ") if cc.flags_of(text)[1] else []


WARNS = [
    ("ca", "Accident mentioned", "2017 Mustang. Minor front end collision professionally repaired."),
    ("ca", "Accident mentioned", "The car has had two previous accidents, both professionally repaired."),
    ("ca", "Accident mentioned", "CARFAX Canada reports the following accident history for this vehicle: September 22, 2021"),
    ("ca", "Accident mentioned", "Got in a recent accident and front bumper and hood need replacement"),
    ("ca", "Salvage title", "Manuelle 6 vitesses, cuir. Miles (usa). VGA. Jamais sortie l'hiver."),
    ("ca", "Salvage title", "insurer estimate $30,868.21 noted as total loss October 17, 2024"),
    ("ca", "Salvage title", "the car was backed into something and was written off, no airbags were set off"),
    ("ca", "Rebuilt title", "Véhicule avec mention reconstruit, nous sommes le réparateur, dossier en main."),
    ("ca", "Engine trouble", "2013 Genesis Coupe R-Spec (ROD KNOCK) want to sell full car"),
    ("ca", "Engine trouble", "Owned for 4 years, has been sitting since June 2026 due to engine sieze."),
    ("ca", "Engine trouble", "Tinted windows, rear spoiler. Engine requires a rebuild. Currently has 153,000 km."),
    ("ca", "Engine trouble", "Around 175,000 km when it stopped running. Never winter driven."),
    ("ca", "Engine trouble", "*CRANK BUT NO START, NEEDS NEW FUEL PUMP *SELLING AS IS*"),
    ("ca", "Sold as-is", "*SOLD AS IS* Selling my 2011 Hyundai Genesis. It runs and drives."),
    ("ca", "Sold as-is", "As is $5000 firm. text no questions take it or leave it"),
    ("ca", "Safety extra", "As per OMVIC regulations this vehicle is advertised as not certified; certification available for $995+HST."),
    ("ca", "Rust", "typical paint finish thinning on body, and some rust on quarter panels"),
    ("ca", "Rust", "mais aucun rouille à ces endroits. Un peu de rouille près des roues arrière"),
    ("ca", "Needs work", "2013 Subaru wrx sti -172000km Sold as-is (needs rotors and pads to safety)"),
    ("ca", "Needs work", "Problems: Check engine light on : cylinder 1 and 6"),
    ("ca", "Modified", "professionally ecutek tuned by Definitive Tuning in Aurora, KW V3 coilovers"),
    ("br", "Accident mentioned", "Veículo com passagem por leilão de financeira"),
    ("br", "Accident mentioned", "• valor: R$ 39.900,00 • obs.: possui leilão (não consta no documento)"),
    ("br", "Accident mentioned", "VEÍCULO DE LEILÃO RECUPERADO DE SINISTRO, LAUDO CAUTELAR REPROVADO"),
    ("br", "Failed inspection", "VEÍCULO DE LEILÃO RECUPERADO DE SINISTRO, LAUDO CAUTELAR REPROVADO"),
    ("br", "Theft record", "CARRO POSSUI UMA CONSULTA DE PASSAGEM DE ROUBO E FURTO ALGUMA PARTE DA VIDA DO CARRO"),
    ("br", "Sold as-is", "Veiculo de REPASSE portanto sem Garantia. Possibilidade de financiamento sem entrada."),
    ("br", "Sold as-is", "Repasse, sem garantia e no estado que se encontra."),
    ("br", "Gas conversion", "carro com gnv legalizado com excelente dirigibilidade !!!"),
    ("br", "Down payment not in price", "VALOR ANUNCIADO REFERENTE A FINANCIAMENTO MAIS ENTRADA DE $10.000,00"),
    ("br", "Down payment not in price", "Valor anunciado não refere-se a preço a vista do auto e sim a plano sugerido de pequena entrada e financiamento"),
    ("br", "Needs a trade-in", "Seminovos abaixo da FIPE! Valor anunciado válido para pagamento à vista ou financiado, COM USADO NA TROCA!"),
]
QUIET = [
    ("ca", "Accident mentioned", "Clean Carfax with no accident claim history. Original Bill of Sale."),
    ("ca", "Accident mentioned", "Finding a flawless, zero-accident history car. Under the hood rests the hand-built 7.0L"),
    ("ca", "Accident mentioned", "PARKING SENSORS, FRONT COLLISION WARNING, REAR CROSS TRAFFIC ALERT"),
    ("ca", "Accident mentioned", "Nice car. Can they drive the car to me? Vehicle Insurance Need car coverage? Get a quote from TD Insurance. "
                                 "It checks for: Accident history Money owed on vehicle"),
    ("ca", "Accident mentioned", "No Previous Accidents Reported Safety Certification Included"),
    ("ca", "Salvage title", "No salvage/rebuilt designation and no issues with ownership"),
    ("ca", "Needs work", "All maintenance up to date. No check engine light 18inch aftermarket wheels"),
    ("ca", "Needs work", "Bone stock good for project car and first manual car. Runs and drives perfectly"),
    ("ca", "Needs work", "3000 km Power Train Warranty and 1 Week 500 KM check engine light warranty."),
    ("ca", "Needs work", "nothing needs to be repaired. car gets inspected during summer"),
    ("ca", "Engine trouble", "car was originally purchased with a blown engine and swapped in an SG9 STI engine"),
    ("ca", "Sold as-is", "The convertible top is like new as is the overall condition of this car. All stock"),
    ("ca", "Sold as-is", "The car is not flawless, as is regularly driven, but it is very well taken care of."),
    ("ca", "Sold as-is", "this vehicle is advertised as not certified; certification available for $995"),
    ("ca", "Rust", "never winter driven, not a spec of rust. has been very well taken care of"),
    ("ca", "Rust", "Krown rust protected (2020-2023). Rust-free undercarriage."),
    ("ca", "Modified", "limited slip differential, sport-tuned suspension, driver-focused cockpit"),
    ("ca", "Modified", "3.0L Supercharged V6, one owner"),
    ("br", "Accident mentioned", "Não vendemos veículos sinistrados nem de leilão, 100% de procedência"),
    ("br", "Accident mentioned", "procedência garantida (sem passagem por leilão/sinistro), documentação paga e sem multas"),
    ("br", "Accident mentioned", "Não trabalhamos com veículos de seguradora, ex táxi ou de leilão, todos possuem laudo"),
    ("br", "Accident mentioned", "Não trata-se de veículo com passagem por Leilão ou com histórico de Sinistro."),
    ("br", "Accident mentioned", "Pegamos o seu usado na troca, mesmo com dividas ou leilao"),
    ("br", "Theft record", "sem histórico de sinistro, roubo, furto ou envolvimento em leilão"),
    ("br", "Theft record", "alarme antifurto perimétrico, airbags"),
    ("br", "Failed inspection", "não trabalhamos com veículos de leilão, sinistros ou com perícia reprovada"),
    ("br", "Gas conversion", "CIVIC LXR 2.0 bem conservado sem GNV super confortável"),
    ("br", "Gas conversion", "Araruama - RJ (ao lado do posto rede bellas de gnv)"),
    ("br", "Modified", "Temos uma equipe de consultores preparada para lhe atender."),
    ("br", "Modified", "UNICO DONO! (VEICULO EM PREPARAÇÃO) Valor: R$71.900,00"),
    ("br", "Needs work", "Atendimento no whatsapp - precisa trocar de carro? - pegamos o seu"),
    ("br", "Down payment not in price", "Valor anunciado válido para pagamento à vista ou financiado. Aceitamos troca."),
]


@pytest.mark.parametrize("country,flag,text", WARNS)
def test_a_warning_is_raised(country, flag, text):
    assert flag in red(load(country), text)


@pytest.mark.parametrize("country,flag,text", QUIET)
def test_what_only_looks_like_a_warning(country, flag, text):
    assert flag not in red(load(country), text)


def test_good_signs():
    ca, br = load("ca"), load("br")
    assert "No accidents stated" in green(ca, "No accidents, clean title, never winter driven")
    assert {"No rust stated", "Winter stored"} <= set(green(ca, "Rust free, winter stored in a heated garage"))
    assert "Safety included" in green(ca, "Price includes safety certification at no additional cost.")
    assert "Safety included" not in green(ca, "Certified! Vehicle is not certified, certification available for $699")
    br = load("br")
    assert "Inspection approved" in green(br, "laudo cautelar 100% aprovado, revisado")
    assert "No accidents stated" in green(br, "sem leilão, sem sinistro")
    assert "No accidents stated" not in green(br, "Possui passagem por leilão. Sem sinistro.")


def test_an_old_ad_gives_itself_away():
    cc = load("br")
    y = cc.dt.date.today().year
    assert "Old ad" in red(cc, f"Garantia, vistoria aprovada e IPVA {y - 2} pago")
    assert "Old ad" not in red(cc, f"IPVA {y} pago, único dono")


GEARS = [   # family, the site's field, the seller's text, title and address, version, what it is
    ("ca", "FK8", "Manual", "Dual-Zone Automatic Climate Control, automatic headlights", "2019 Honda Civic Type R", "", "m"),
    ("ca", "FK8", "Automatic", "306HP pristine, 1 owner", "2019-honda-civic-type-r-manual", "", "m"),            # never came as one
    ("ca", "Z370", "Manual", "Very Clean Nissan 370Z RWD 3.7L V6 Automatic Transmission. Black on Black Interior", "2020 Nissan 370Z", "", "a"),
    ("ca", "GC_BK1", "Manual", "3.8L V6 (GT trim) 6-speed automatic with manual shift mode", "Hyundai Genesis Coupe", "", "a"),
    ("ca", "MX5_ND", "Manual", "Air Conditioning, Automatic temperature control, Brake assist", "2023 Mazda MX-5", "", "m"),
    ("ca", "FA5", "Manual", "Reason for sale...we've decided to get an automatic instead.", "2010 Honda Civic", "", "m"),
    ("ca", "GTI_MK7", "Manuelle", "TRANSMISSION AUTOMATIQUE MANUEL 6 RAPPORTS, MAGS 18 POUCES", "golf-autobahn-manuel-6-rapports", "", "c"),
    ("ca", "E46M3", "Automatic", "originally equipped with BMW's SMG transmission and has since been professionally converted to a 6-speed manual", "2002 BMW M3", "", "c"),
    ("ca", "E46M3", "Manual", "Clean title, new brakes", "2002 BMW M3", "", "u"),                                # it also came with SMG
    ("ca", "MR2_ZZW30", "Manual", "Japanese engine, SMT transmission (semi-automatic, no clutch)", "2000 Toyota MR 2", "", "a"),
    ("ca", "EVOX", "Manual", "Leather, sunroof", "2015 Mitsubishi Lancer", "GSR", "m"),                          # only the MR had the twin-clutch
    ("br", "FB", "Manual", "", "2016 Honda Civic LXR 2.0 i-VTEC (Aut) (Flex) Sedan", "LXR", "a"),               # FIPE has no manual LXR
    ("br", "FB", "Manual", "Sedã 1.8 flex com câmbio manual. 169.494 km.", "2015 Honda Civic LXS 1.8 i-VTEC (Aut) (Flex) Sedan", "LXS", "m"),
    ("br", "FB", "Manual", "Manual e chave reserva, laudo aprovado", "2014 Honda Civic 1.8 I Vtec Flex Lxs Auto", "LXS", "c"),
    ("br", "FA5", "Manual", "Ar-condicionado, piloto automático, volante multifuncional", "2011 Honda Civic LXL 1.8", "LXL", "m"),
    ("br", "YARIS_S", "Manual", "CHAVE RESERVA E MANUAL", "2021 Toyota Yaris 1.5 Xl Plus Connect Sedan Cvt", "XL", "a"),
    ("br", "BRAVO_TJET", "Manual", "FIAT BRAVO SPORTING 1.8 DUALOGIC FLEX 16V", "2014 Fiat Bravo T-jet", "", "a"),
]


@pytest.mark.parametrize("country,family,field,text,title,trim,want", GEARS)
def test_the_gearbox(country, family, field, text, title, trim, want):
    assert load(country).classify_trans(family, field, text, title, trim) == want


def test_not_a_car():
    cc = load("ca")
    assert cc.not_a_car("looking for a bmw 335i coupe rwd Manual with n54 engine") == "wanted ad"
    assert cc.not_a_car("I am looking for a Honda prelude") == "wanted ad"
    assert cc.not_a_car("1990-2005 Mazda Miata MX5 Eunos Roadster Hardtop NA NB") == "a part, not a car"
    for title, text in (("2006 Honda S2000 with hardtop", "Selling my S2000, comes with OEM hardtop"), ("2010 BMW 135i", "Looking for a quick sale, price is firm"),
                        ("2014/2015 Honda Civic", ""), ("2008 BMW M3", "If you're looking for a clean M3 this is it")):
        assert cc.not_a_car(title, text) == "", title


def test_the_price_behind_the_price():
    ca = load("ca")
    assert ca.price_facts("Finance Price: $26,290 when you finance with Clutch (OAC). Cash Price: $27,590.", 26290) == {"cash": 27590}
    assert ca.price_facts("Price advertised includes $2000 finance discount. Cash purchase price is $50,999. All vehicles can be certified for an additional $899.", 48999) \
        == {"cash": 50999, "cert": 899}
    assert ca.price_facts("the advertising price reflects a financed vehicle purchase and includes the $1,500 financing rebate", 30298) == {"cash": 31798}
    assert ca.price_facts("Special cash price: $12,999 + HST. Optional financing price: $15,499", 12999) == {}
    assert ca.price_facts("A Carfax claim of $26,917. Serviced for $8300", 29888) == {}
    br = load("br")
    assert br.price_facts("Valor à vista: R$ 69.890,00", 76900) == {"says": 69890}
    assert br.price_facts("**Valor na troca: R$ 43.990,00**", 42990) == {"trade": 43990}
    assert br.price_facts("R$ 42.990,00 à vista", 42990) == {}


def test_miles_given_as_km():
    cc = load("ca")
    assert cc.km_from_miles("1999 BMW Z3 M Coupe - 65,000 miles Make: BMW", 65000) == 104585
    assert cc.km_from_miles("Mileage: 97,000 miles (156,100 km)", 156100) is None                 # already in km
    assert cc.km_from_miles("comes with 2 sets of tires, 40 miles from Toronto", 65000) is None


def test_an_ad_read_again_keeps_its_miles(monkeypatch):
    """The site goes on showing 65,000 "km" for a car CarWatch knows as 104,585 km: still the same car."""
    cc = load("ca")
    row = {"km": "104585", "red_flags": "Odometer in miles"}
    assert cc.same_odometer(row, 65000) and cc.same_odometer(row, 104585) and not cc.same_odometer(row, 30000)
    assert not cc.same_odometer({"km": "104585", "red_flags": ""}, 65000)


def test_saved_flags_are_read_again():
    cc = load("ca")
    ad = lambda desc, r="", g="": {"status": "active", "note": "2007 Corvette", "desc": desc, "red_flags": r, "green_flags": g}
    rows = [ad("a flawless, zero-accident history. Stock.", "Accident mentioned"), ad("x" * 699, "Accident mentioned"),
            ad("engine requires a rebuild", "Price hidden"), ad("very nice car")]
    assert cc.reread_flags(rows) == 2
    assert [r["red_flags"] for r in rows] == ["", "Accident mentioned", "Price hidden; Engine trouble", ""]       # the second says it further down the page
    assert rows[0]["green_flags"] == "No accidents stated"


def test_a_recorded_accident_however_it_is_written():
    """30 Dec 2026: a Cooper S "com sinistro no documento" had no warning; only "leilao" was looked for after com / possui."""
    cc = load("br")
    for t in ("VEICULO COM SINISTRO NO DOCUMENTOE E NO  LAUDO CAUTELAR", "documentação ok ℹ️ possui sinistro 💰 R$ 80.000,00", "Consta sinistro no documento", "veículo com sinistro informado.", "**Proveniente de leião/sinistro**",
              "Honda Civic, sinistro recuperado", "veículo proveniente de leilão!", "teve um leve sinistro na traseira"):
        assert "Accident mentioned" in cc.flags_of(t)[0], t
    for t in ("sem sinistro", "Não possui sinistro", "nunca teve sinistro", "livres de sinistro, financiamentos com ou sem entrada", "Leilão ou sinistro: Não", "s/ enchente, sem leilão e sinistro", "Não trabalhamos com veículos com sinistro", "O leão da Peugeot"):
        assert "Accident mentioned" not in cc.flags_of(t)[0], t
    assert cc.flags_of("Laudo cautelar aprovado com apontamento")[1] == "" and cc.flags_of('laudo cautelar aprovado com "apontamento" em razão de: painel traseiro recuperado')[1] == ""
    assert cc.flags_of("Laudo cautelar aprovado, com garantia")[1] == "Inspection approved"
    assert load("ca").flags_of("Clutch is a little slippery and may need replacing")[0] == "Clutch slipping"


def test_an_ad_that_is_something_else_comes_off():
    cc = load("br")
    ad = lambda fam, note, desc, src="napista": {"status": "active", "family": fam, "note": note, "desc": desc, "source": src, "body": "hatch", "trim": "", "gen": "", "name": ""}
    rows = [ad("PUNTO_TJET", "2015 Fiat Punto 1.4 16v Turbo T Jet", "PUNTO 1.4 ATRACTIVE SUPER CONSERVADO!!!"), ad("PUNTO_TJET", "2014 Fiat Punto T Jet", "Punto T-Jet impecável, único dono"),
            ad("MONZA", "1989 Chevrolet Monza 2.0 Sl E", "RARIDADE NA ÁREA! CHEVETTE SL 1.6 1989!"), ad("CHEVETTE", "1981 Chevrolet Chevette Sl", "Chevette SL 1981, pistões forjados de Monza 1.8"),
            ad("FG4_SI", "2015 Honda Civic Sedan Si 2.0 16v 192cv 4p", "Honda Civic Sedan LXS 1.8 Flex 16V Manual 2014/2015")]
    out = cc.drop_by_text(rows)
    assert [r["status"] for r in rows] == ["skip", "active", "skip", "active", "active"] and len(out) == 3
    assert (rows[4]["family"], rows[4]["trim"]) == ("FB", "LXS")                                    # the Si it isn't


def test_the_version_in_the_address():
    """Autotrader's titles stop at the model: the address tells an Integra Type S, a Z06, a Boxster S."""
    cc = load("ca")
    ad = lambda fam, note, url, desc="", year="2008": dict(family=fam, gen="", name="", body="coupe", note=note, trim="", source="autotrader", url="https://www.autotrader.ca/offers/" + url, desc=desc, year=year)
    cases = [(ad("DE_INT", "2025 Acura Integra", "acura-integra-type-s-gasoline-blue-cat_ma16356gr202332tr17504-b6e6ddad-b81e-4599-8c3c-30969e000000", year="2025"), "DE_INTS"),
             (ad("DE_INT", "2023 Acura Integra", "acura-integra-elite-a-spec-gasoline-black-cat_ma16356gr202332tr16688-bc09bd01-9204-44f2-9827-000000000000", year="2023"), "DE_INT"),
             (ad("C6", "2006 Chevrolet Corvette", "chevrolet-corvette-targa-top-gasoline-white-cat_ma19gr200239", "NEW ARRIVAL!!! 2006 CHEVROLET CORVETTE Z06!!! ACCIDENT FREE!"), "C6Z06"),
             (ad("C6", "2007 Chevrolet Corvette", "chevrolet-corvette-coupe-gasoline-black-cat_ma19gr200239", "2007 C6 Corvette, black on black, Z06 wheels, 100,800 km"), "C6"),
             (ad("FA5", "2010 Honda Civic", "honda-civic-gasoline-cat_ma31", "Bon état 222950km Jamais accidenté. Civic Si vous voulez m'appeler"), "FA5"),
             (ad("S130", "1983 Datsun 280ZX", "datsun-280zx-2-seater-non-turbo-gasoline-silver-cat_ma52023gr202423"), "S130")]
    for r, want in cases:
        cc.apply_split(r)
        assert r["family"] == want, r["url"]
    assert cc.version_in("LC_CHAL", "2012 Dodge Challenger", "dodge-challenger-2dr-coupe-r-t-classic-gasoline-white-cat_ma2152gr200437mt15357tr12721", 2012) == "R/T"
    assert cc.version_in("LC_CHAL", "2015 Dodge Challenger", "dodge-challenger-gasoline-black-cat_ma2152gr200437", 2015, "2015 Dodge Challenger SRT Hellcat Triple Black") == "Hellcat"
    assert cc.version_in("LC_CHAL", "2018 Dodge Challenger", "dodge-challenger-gasoline-cat_ma2152", 2018, "No Accidents | 20inch Hellcat Wheels | 5.7L Hemi") == "R/T"
    assert cc.version_in("GC_BK2", "2015 Hyundai Genesis Coupe", "hyundai-genesis-coupe-gasoline", 2015) == "3.8 V6"      # the only engine that year
    assert cc.version_in("MX5_ND", "2021 Mazda MX-5", "mazda-mx-5-miata-rf-gt-manual", 2021) == "RF GT"


def test_title_and_address_are_read_apart():
    """'... CONVERTIBLE * S' next to an address that starts with 2000 is no S2000."""
    cc = load("ca")
    m, res, _ = cc.identify("2000 PORSCHE BOXSTER * S * CONVERTIBLE * S", "2000-porsche-boxster-s-convertible-s", 2000)
    assert res and res[0] == "B986"
