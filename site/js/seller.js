"use strict";
// ---------- a message for the seller, with the questions this ad leaves open, and saved cars side by side ----------
// Each model's own questions, from its buying guide (data/guides.json): families, model years when only some cars have the
// weak point, then the question in English, French and Portuguese (the languages of the stores that track the model).
const ASK = [
  ["E46M3 Z4M_R Z4M_C", 0, "Have the rod bearings and the VANOS been done? Do you have the receipts?", "Les coussinets de bielle et le VANOS ont-ils été faits? Avez-vous les factures?", "As bronzinas de biela e o VANOS já foram feitos? Tem as notas?"],
  ["E9XM3 E60M5", 0, "When were the rod bearings replaced? Do you have the receipt?", "Quand les coussinets de bielle ont-ils été remplacés? Avez-vous la facture?", "Quando as bronzinas de biela foram trocadas? Tem a nota?"],
  ["E46M3 E46_330 E36M3 E36_3 Z3M_R Z3M_C", 0, "Has the rear subframe area been checked for cracks, or reinforced?", "L'ancrage du berceau arrière a-t-il été vérifié ou renforcé?", "A fixação do subchassi traseiro já foi vistoriada ou reforçada?"],
  ["E39M5 B6_S4 B7_S4", 0, "Is there any chain noise on a cold start, and how much oil does it use?", "Y a-t-il un bruit de chaîne au démarrage à froid? Combien d'huile consomme-t-elle?", "Faz barulho de corrente na partida a frio? Quanto consome de óleo?"],
  ["E39_540", 0, "Have the timing chain guides been done? Do you have the receipt?", "Les guides de chaîne de distribution ont-ils été remplacés? Avez-vous la facture?"],
  ["E36M3 E46_330 E36_3", 0, "When was the cooling system last done (radiator, water pump, hoses)?", "Quand le système de refroidissement a-t-il été refait (radiateur, pompe à eau, boyaux)?", "Quando o sistema de arrefecimento foi feito (radiador, bomba d'água, mangueiras)?"],
  ["E91", 0, "Have the electric water pump and the thermostat been replaced?", "La pompe à eau électrique et le thermostat ont-ils été remplacés?", "A bomba d'água elétrica e a válvula termostática já foram trocadas?"],
  ["E9X_335 E82_135 E82_1M", 0, "Have the water pump, the high-pressure fuel pump and the injectors been replaced?", "La pompe à eau, la pompe à essence haute pression et les injecteurs ont-ils été remplacés?", "Bomba d'água, bomba de alta e bicos injetores já foram trocados?"],
  ["F22_M235", 0, "Has the plastic charge pipe been replaced? Any oil leaks?", "Le tuyau de suralimentation en plastique a-t-il été remplacé? Y a-t-il des fuites d'huile?"],
  ["F22_M240", 0, "Are there any oil or coolant leaks?", "Y a-t-il des fuites d'huile ou de liquide de refroidissement?"],
  ["Z3M_R Z3M_C", [2001, 2002], "Have the rod bearings been done (S54 engine)?", "Les coussinets de bielle ont-ils été faits (moteur S54)?", "As bronzinas de biela já foram feitas (motor S54)?"],
  ["E30M3 AE86 MR2_AW11 S10 S110 S12 S13 S14 S15 S13_240 S14_240 RPS13 S30_240 S30_260 S30_280 S130 S130_T BA4 JZX100 GOL_GTI1 GOL_GTI3 GOL_GTS KADETT_GSI CORSA_GSI OPALA OPALA_SS CHEVETTE MONZA MAVERICK DART_BR SP2 STI_GC EVO4 EVO5 EVO6 EVO7 EVO9W", 0,
    "Any rust or past body repairs? Could you send photos of the floors and the sills?", "Y a-t-il de la rouille ou des réparations de carrosserie? Pourriez-vous m'envoyer des photos du plancher et des bas de caisse?", "Tem ferrugem ou reparo de lataria? Pode mandar fotos do assoalho e das caixas de ar?"],
  ["Z350 G35C", 0, "How is the oil pressure, and does it use oil between changes?", "La pression d'huile est-elle bonne? Consomme-t-elle de l'huile entre les vidanges?", "A pressão de óleo está boa? Consome óleo entre as trocas?"],
  ["Z370 G37C", 0, "Has the clutch slave cylinder been replaced? Does the pedal ever stick to the floor?", "Le cylindre récepteur d'embrayage a-t-il été remplacé? La pédale reste-t-elle parfois au plancher?", "O atuador da embreagem já foi trocado? O pedal chega a ficar preso embaixo?"],
  ["S2K_AP1 S2K_AP2", 0, "Does second gear grind, and how much oil does it use?", "La deuxième vitesse craque-t-elle? Combien d'huile consomme-t-elle?", "A segunda marcha arranha? Quanto consome de óleo?"],
  ["FA5_SI FG2_SI FG4_SI FB_SI RSX_S EP3", 0, "Does it grind going into second or third?", "Est-ce que ça craque en deuxième ou en troisième?", "Arranha ao engatar a segunda ou a terceira?"],
  ["FC3_SI", 0, "Was it ever tuned? Does the oil smell of fuel?", "A-t-elle déjà été reprogrammée? L'huile sent-elle l'essence?", "Já foi remapeado? O óleo tem cheiro de combustível?"],
  ["FK8", 0, "Does second gear grind on quick shifts? Was it ever on a track?", "La deuxième vitesse craque-t-elle quand on passe vite? A-t-elle déjà roulé sur piste?", "A segunda arranha em trocas rápidas? Já foi para a pista?"],
  ["FA5", [2006, 2009], "Was the engine block ever replaced, or does it lose coolant?", "Le bloc moteur a-t-il été remplacé? Perd-elle du liquide de refroidissement?", ""],
  ["FA5", 0, "", "", "Faz alguma batida na suspensão traseira? Tem histórico de revisões?"],
  ["FB", 0, "Does the A/C blow cold? Any clicking when turning?", "La climatisation refroidit-elle bien? Y a-t-il un claquement en tournant?", "O ar-condicionado gela bem? Faz algum estalo ao esterçar?"],
  ["GC_BK1 GC_BK2", 0, "Do all the gears go in cleanly, cold and warm?", "Toutes les vitesses passent-elles bien, à froid comme à chaud?", "Todas as marchas entram sem arranhar, com o motor frio e quente?"],
  ["NSX_NA1 NSX_NA2 NSX_NA2F GTR_R32 GTR_R33 GTR_R34 A70 A70_TT A80 A80_TT Z32 Z32_TT BB6 BB6_SH BB1 VR4 JZX100 MX5_NA D32A B5_S4 IS300_XE10 WRX_GD WRX_GR STI_GC STI_GD STI_GR STI_VA EVO1 EVO2 EVO3 EVO4 EVO5 EVO6 EVO7 EVO8 EVO9 EVO9W GOLF4_GTI TT_8N MAREA_TURBO TEMPRA_TURBO CORSA_GSI", 0,
    "When was the timing belt last done, with the water pump?", "Quand la courroie de distribution a-t-elle été faite, avec la pompe à eau?", "Quando a correia dentada foi trocada, com a bomba d'água?"],
  ["A70 A70_TT WRX_GD WRX_GR STI_GC STI_GD STI_GR", 0, "Have the head gaskets been done? Is there a recent compression test?", "Les joints de culasse ont-ils été faits? Y a-t-il un test de compression récent?", "A junta do cabeçote já foi feita? Tem teste de compressão recente?"],
  ["RX7_FB RX7_FC RX7_FC_T2 RX7_FD RX8", 0, "Is there a recent rotary compression test? Does it restart well when hot?", "Y a-t-il un test de compression rotatif récent? Redémarre-t-elle bien à chaud?", "Tem teste de compressão recente do motor rotativo? Pega bem com o motor quente?"],
  ["MR2_SW20 MR2_SW20T", 0, "Which engine does it have? Any crunching into gear or coolant leaks?", "Quel moteur a-t-elle? Est-ce que ça craque en passant les vitesses? Y a-t-il des fuites de liquide?", "Qual é o motor? Arranha marcha ou perde água?"],
  ["MR2_ZZW30", 0, "Have the pre-cats been checked or removed?", "Les pré-catalyseurs ont-ils été vérifiés ou retirés?", "Os pré-catalisadores já foram verificados ou retirados?"],
  ["MX5_NA MX5_NB MX5_NB_MS MX5_NC", 0, "Any rust on the rear sills or arches? How is the soft top?", "Y a-t-il de la rouille aux bas de caisse arrière ou aux ailes? Comment est le toit souple?", "Tem ferrugem nas caixas de ar traseiras ou nas caixas de roda? Como está a capota?"],
  ["MX5_ND", 0, "Has the gearbox ever been replaced or given trouble?", "La boîte de vitesses a-t-elle déjà été remplacée ou causé des problèmes?", "O câmbio já foi trocado ou deu problema?"],
  ["B986 B986S B987 B987S P996 P997 P997S", [1997, 2008], "Has the IMS bearing been replaced? Do you have the receipt?", "Le roulement IMS a-t-il été remplacé? Avez-vous la facture?", "O rolamento IMS já foi trocado? Tem a nota?"],
  ["B987S B987SP C987 C987S P996 P997 P997S", [1999, 2008], "Have the cylinders been scoped for scoring?", "Les cylindres ont-ils été inspectés à l'endoscope (rayures)?", "Os cilindros já foram vistos com boroscópio (riscos)?"],
  ["C981 C981S C987 C987S B987S B987SP P997 P997S", [2009, 2016], "Who serviced it, and is there an over-rev report?", "Qui en a fait l'entretien? Y a-t-il un rapport de surrégime?", "Quem fez a manutenção? Tem relatório de sobregiro do motor?"],
  ["ITR_DC2", 0, "Is it a North American or a Japanese car, and do the VIN stickers on the panels match?", "Est-ce une version nord-américaine ou japonaise? Les étiquettes de NIV des panneaux correspondent-elles?", "É a versão americana ou a japonesa? As etiquetas de chassi das peças conferem?"],
  ["EVOX", 0, "Has the AYC pump been replaced?", "La pompe AYC a-t-elle été remplacée?", "A bomba do AYC já foi trocada?"],
  ["EVO8 EVO9", 0, "Does the AYC warning light stay off? Do you have the import papers?", "Le voyant AYC reste-t-il éteint? Avez-vous les papiers d'importation?", "A luz do AYC fica apagada? Tem os documentos de importação?"],
  ["EVO4 EVO5 EVO6 EVO7 EVO9W", 0, "Does the AYC warning light stay off? Any groans from the rear in slow turns?", "Le voyant AYC reste-t-il éteint? Y a-t-il des grognements à l'arrière dans les virages lents?", "A luz do AYC fica apagada? A traseira geme em manobra lenta?"],
  ["EVO1 EVO2 EVO3", 0, "Any rust along the roof edges or on the front suspension towers? Could you send photos of those and of the chassis plate?", "Y a-t-il de la rouille le long du toit ou sur les tours de suspension avant? Pourriez-vous m'en envoyer des photos, avec la plaque du châssis?", "Tem ferrugem nas bordas do teto ou nas torres da suspensão dianteira? Pode mandar fotos, e da plaqueta do chassi?"],
  ["VR4", 0, "Was the transfer case recall done? Any leaks there?", "Le rappel de la boîte de transfert a-t-il été fait? Y a-t-il des fuites?", "O recall da caixa de transferência foi feito? Tem vazamento?"],
  ["ZN6 ZC6", [2012, 2013], "Was the valve-spring recall done, and has it run well since?", "Le rappel des ressorts de soupape a-t-il été fait? Le moteur va-t-il bien depuis?", "O recall das molas de válvula foi feito? O motor ficou bom depois?"],
  ["ZN6 ZC6", 0, "Has it been tracked or drifted? Does second gear grind?", "A-t-elle fait de la piste ou du drift? La deuxième vitesse craque-t-elle?", "Já foi para pista ou drift? A segunda marcha arranha?"],
  ["ZN8 ZD8", 0, "Has it been on a track? Was there any engine work under warranty?", "A-t-elle roulé sur piste? Le moteur a-t-il été réparé sous garantie?", "Já foi para a pista? Teve algum serviço de motor na garantia?"],
  ["M2_F87 M2C_F87 M2CS_F87 ELAN_N SANDERO_RS", 0, "Has it been tracked or tuned? How is the clutch?", "A-t-elle roulé sur piste ou été reprogrammée? Comment est l'embrayage?", "Já foi para a pista ou tem alguma modificação? Como está a embreagem?"],
  ["S197_46", 0, "Does second gear crunch when cold?", "La deuxième vitesse craque-t-elle à froid?", "A segunda marcha arranha com o motor frio?"],
  ["S197_50 S550", 0, "Does the gearbox go cleanly into second and third when cold?", "La boîte passe-t-elle bien la deuxième et la troisième à froid?", "O câmbio engata bem a segunda e a terceira com o motor frio?"],
  ["CAM5_SS", 0, "Were the recalls done (airbag sensor, ignition key)?", "Les rappels ont-ils été faits (capteur de coussin gonflable, clé de contact)?", "Os recalls foram feitos (sensor do airbag, chave de ignição)?"],
  ["C5 C5Z06", 0, "Any steering lock trouble? Do the headlight motors work?", "Y a-t-il eu des problèmes de verrouillage de direction? Les moteurs des phares fonctionnent-ils?", "Já teve problema na trava da direção? Os motores dos faróis funcionam?"],
  ["C6 C6ZR1", 0, "Does the crank pulley wobble? Any leaks?", "La poulie de vilebrequin oscille-t-elle? Y a-t-il des fuites?", "A polia do virabrequim oscila? Tem vazamento?"],
  ["C6Z06", 0, "Have the valve guides been checked or done? Any leaks?", "Les guides de soupapes ont-ils été vérifiés ou refaits? Y a-t-il des fuites?", "As guias de válvula já foram verificadas ou feitas? Tem vazamento?"],
  ["GTO_LS1 GTO_LS2", 0, "Which parts are aftermarket? Have the front strut mounts been done?", "Quelles pièces ne sont pas d'origine? Les supports de jambes de force avant ont-ils été faits?", "Quais peças não são originais? Os coxins dos amortecedores dianteiros já foram trocados?"],
  ["GTI_MK5", 0, "When was the fuel pump cam follower last changed?", "Quand le poussoir de la pompe à essence a-t-il été remplacé?"],
  ["GTI_MK6", 0, "Was the timing chain tensioner updated? Do you have the receipt?", "Le tendeur de chaîne de distribution a-t-il été mis à jour? Avez-vous la facture?"],
  ["GTI_MK7 GOLFR_MK7", 0, "Have the thermostat housing and water pump been replaced? Is it stock or tuned?", "Le boîtier de thermostat et la pompe à eau ont-ils été remplacés? Est-elle d'origine ou reprogrammée?"],
  ["GOLFR_MK7", 0, "When was the Haldex oil last changed?", "Quand l'huile du Haldex a-t-elle été changée?"],
  ["FOCUS_ST3", 0, "Is it stock or tuned? Is the trunk ever damp?", "Est-elle d'origine ou reprogrammée? Le coffre est-il parfois humide?"],
  ["FIESTA_ST", [2014, 2014], "Was the cylinder-head recall done?", "Le rappel de la culasse a-t-il été fait?"],
  ["FIESTA_ST VELO_N", 0, "Is it stock or tuned? Does the clutch slip in third at full throttle?", "Est-elle d'origine ou reprogrammée? L'embrayage patine-t-il en troisième à plein gaz?"],
  ["MS3_BK MS3_BL", 0, "Is it stock? Any smoke at idle, or clunks from the motor mounts?", "Est-elle d'origine? Y a-t-il de la fumée au ralenti ou un cognement des supports de moteur?"],
  ["R53 R52", 0, "Is the power steering fine? Any coolant or oil leaks?", "La direction assistée fonctionne-t-elle bien? Y a-t-il des fuites de liquide ou d'huile?"],
  ["WRX_VA", 0, "Is it stock or tuned? Any clutch bearing noise?", "Est-elle d'origine ou reprogrammée? La butée d'embrayage fait-elle du bruit?"],
  ["STI_VA", 0, "Is it stock or tuned? Is there a recent compression or leak-down test?", "Est-elle d'origine ou reprogrammée? Y a-t-il un test de compression ou d'étanchéité récent?", "É original ou remapeado? Tem teste de compressão ou de estanqueidade recente?"],
  ["CHEVY_SS", 0, "Were the recalls done (power steering)? Any dealer service history?", "Les rappels ont-ils été faits (direction assistée)? Y a-t-il un historique d'entretien?"],
  ["G8_GXP", 0, "Is it a factory manual GXP? Any clunks from the front suspension?", "Est-ce une vraie GXP manuelle d'usine? La suspension avant cogne-t-elle?"],
  ["CTSV2", 0, "Any rattle from the supercharger at idle? When were the fluids changed?", "Le compresseur fait-il du bruit au ralenti? Quand les liquides ont-ils été changés?"],
  ["GRC", 0, "Has it been on a track? Are the recalls and updates done?", "A-t-elle roulé sur piste? Les rappels et mises à jour sont-ils faits?"],
  ["DE_INT DE_INTS", 0, "Was the steering gearbox recall done?", "Le rappel du boîtier de direction a-t-il été fait?"],
  ["CL9 CU2", 0, "Does it use oil between changes? How is the clutch?", "Consomme-t-elle de l'huile entre les vidanges? Comment est l'embrayage?"],
  ["LC_CHAL", 0, "Is it a manual from the factory, and which engine exactly?", "Est-ce une manuelle d'usine? Quel moteur exactement?"],
  ["B8_S4", 0, "Has the water pump been replaced? Any coolant leaks?", "La pompe à eau a-t-elle été remplacée? Y a-t-il des fuites de liquide de refroidissement?"],
  ["ELISE_S2", 0, "Any damage to the chassis or the clams? Was the oil line recall done?", "Le châssis ou les capots ont-ils été endommagés? Le rappel des conduites d'huile a-t-il été fait?"],
  ["S10 S110 S12 S13 S14 S15 RPS13 AE86 JZX100 GTR_R32 GTR_R33 GTR_R34 EVO1 EVO2 EVO3 EVO4 EVO5 EVO6 EVO7 EVO9W STI_GC", 0, "Do you have the export certificate and the auction sheet from Japan?", "Avez-vous le certificat d'exportation et la fiche d'enchère du Japon?", ""],
  ["EVO1 EVO2 EVO3 EVO4 EVO5 EVO6 EVO7 EVO9W STI_GC", 0, "", "", "Tem os documentos da importação, e o ano confere com o CRLV?"],
  ["YARIS_S", "a", "", "", "O óleo do câmbio CVT já foi trocado? Com quantos km?"],
  ["OPALA OPALA_SS MAVERICK DART_BR PUMA_GT", 0, "", "", "O motor é o original e os números batem com o documento?"],
  ["OPALA OPALA_SS", 0, "", "", "As longarinas dianteiras têm trinca ou solda?"],
  ["PUMA_GT", 0, "", "", "A fibra tem trinca? O chassi de aço tem ferrugem?"],
  ["GOL_GTI1 GOL_GTI2 GOL_GTI3 XR3_MK5 XR3_MK3 GOL_GTS", 0, "", "", "Motor e acabamentos são originais? Tem vazamento de óleo?"],
  ["GOLF4_GTI TT_8N", 0, "", "", "Já foi chipado? O que foi mudado no motor?"],
  ["KADETT_GSI VECTRA_GSI", 0, "", "", "O painel digital e os itens originais do GSi funcionam?"],
  ["OMEGA_A", 0, "", "", "A injeção está redonda, sem luz acesa? As buchas da suspensão estão em dia?"],
  ["UNO_TURBO PUNTO_TJET BRAVO_TJET TEMPRA_TURBO MAREA_TURBO", 0, "", "", "Que óleo usa e a cada quantos km é trocado? A turbina assobia ou solta fumaça?"],
  ["TEMPRA_TURBO", 0, "", "", "É turbo de fábrica?"],
  ["DS3_THP P208_GT", 0, "", "", "Faz barulho de corrente na partida a frio? Já fez descarbonização?"],
  ["KA_SPORT", 0, "", "", "Como estão a embreagem e o sistema de arrefecimento?"],
  ["F500_ABARTH", 0, "", "", "Já bateu? Tem o histórico de revisões?"],
  ["R56_S R56_JCW", 0, "", "", "É o motor N18 (2011 em diante)? Faz barulho de corrente na partida a frio?"],
  ["R56_COOPER R56_S R56_JCW", 0, "", "", "Quanto óleo consome entre as trocas? Tem vazamento de água ou óleo?"],
];
const LANGS = {en: 2, fr: 3, pt: 4};
const priceIn = (v, lang) => lang === "fr" ? `${Math.round(v).toLocaleString("fr-CA")} $` : money(v);
const modelAsks = (c, lang) => ASK.filter(([f, when, ...q]) => f.split(" ").includes(c.family) && q[LANGS[lang] - 2]
  && (!when || when === c.trans || Array.isArray(when) && c.year >= when[0] && c.year <= when[1])).map(a => a[LANGS[lang]]).slice(0, 2);

// What this ad leaves open, most important first: [on in the message from the start, the question]
const needsSafety = c => /, (ON|MB|SK|NS|NB|PE)$/.test(c.place || "");      // provinces that ask for a safety certificate at the sale
function questionsFor(c, lang) {
  const T = (en, fr, pt) => ({en, fr, pt})[lang], out = [], ask = (on, q) => q && out.push({on, q});
  const red = new Set(c.red), green = new Set(c.green), F = c.facts || {}, br = lang === "pt", dealer = c.seller === "d", old = c.year && new Date().getFullYear() - c.year >= 8;
  if ("cash" in F || red.has("Down payment not in price") || red.has("Needs a trade-in")) ask(true, T("What is the full price in cash, with all fees?",
    "Quel est le prix comptant complet, avec tous les frais?", "Qual é o valor total à vista, sem troca e sem financiamento?"));
  else if (!br && dealer) ask(true, T(`Is ${money(c.price)} the full price with all fees, before tax?`, `Le prix de ${priceIn(c.price, "fr")} comprend-il tous les frais, avant taxes?`));
  if (c.trans === "u" || c.trans === "c") ask(true, T("Can you confirm it has the manual gearbox?", "Pouvez-vous confirmer que c'est bien la boîte manuelle?", "Confirma que o câmbio é manual?"));
  if (red.has("Version unconfirmed") || !verOf(c) && DATA.score.versions?.[mkOfCar(c)]) ask(true, T("Which version is it exactly?", "C'est quelle version exactement?", "Qual é a versão exata? Pode mandar uma foto do documento?"));
  if (red.has("Mileage looks wrong")) ask(true, T("Can you confirm the mileage with a photo of the dash?", "Pouvez-vous confirmer le kilométrage avec une photo du tableau de bord?", "Confirma a quilometragem com uma foto do painel?"));
  if (["Needs work", "Engine trouble", "Gearbox problem", "Clutch slipping"].some(f => red.has(f))) ask(true, T("What exactly needs fixing, and do you have a quote?",
    "Qu'est-ce qui est à réparer exactement? Avez-vous une soumission?", "O que precisa ser feito, exatamente? Já tem orçamento?"));
  if (red.has("Theft record")) ask(true, T("Is the theft report closed on the papers?", "Le dossier de vol est-il fermé dans les papiers?", "A ocorrência de roubo ou furto já foi baixada no documento?"));
  if (["Accident mentioned", "Rebuilt title", "Salvage title", "Failed inspection"].some(f => red.has(f))) ask(true, T("What was the damage, who repaired it, and do you have photos and invoices?",
    "Quels étaient les dommages, qui a fait la réparation, et avez-vous des photos et des factures?", "O que aconteceu, quem consertou, e tem fotos e notas do reparo?"));
  else ask(true, br ? (green.has("Inspection approved") ? "Pode me mandar o laudo cautelar?" : green.has("No accidents stated") ? "Posso fazer um laudo cautelar antes de fechar?" : "Tem passagem por leilão, sinistro ou batida? Aceita laudo cautelar?")
    : green.has("No accidents stated") ? T("Could you send me the CARFAX?", "Pourriez-vous m'envoyer le rapport CARFAX?")
    : T("Has it had any accidents or claims? Could you send me the CARFAX?", "A-t-elle eu des accidents ou des réclamations? Pourriez-vous m'envoyer le rapport CARFAX?"));
  const own = modelAsks(c, lang).map(q => red.has("Modified") ? q.replace(/^(?:Is it stock(?: or tuned)?|Est-elle d'origine(?: ou reprogrammée)?|É original(?: ou remapeado)?)\? /, "") : q), rustAsked = own.some(q => /rust|rouille|ferrugem/i.test(q));
  own.forEach((q, i) => ask(!i || out.length < 5, q));
  if (red.has("Modified")) ask(true, T("Which parts are aftermarket, who fitted them, and do the original parts come with it?",
    "Quelles pièces ne sont pas d'origine, qui les a posées, et les pièces d'origine sont-elles incluses?", "O que foi modificado, quem fez, e as peças originais vão junto? Está legalizado no documento?"));
  if (!green.has("Service records")) ask(out.length < 5, T("Do you have the service records? What was done last?", "Avez-vous les factures d'entretien? Qu'est-ce qui a été fait récemment?", "Tem histórico de revisões e notas? O que foi feito por último?"));
  if (!br && (red.has("Safety extra") || red.has("Sold as-is"))) ask(true, T("What would it need to pass the safety inspection?", "De quoi a-t-elle besoin pour passer l'inspection?"));
  else if (!br && needsSafety(c) && !green.has("Safety included")) ask(out.length < 6, T("Does the price include the safety certificate?", "Le prix comprend-il le certificat de sécurité?"));
  if (!br && !rustAsked && (red.has("Rust") || old && !green.has("No rust stated") && !green.has("Winter stored"))) ask(red.has("Rust") || out.length < 6,
    T("Any rust? Could you send photos of the underbody and the rocker panels?", "Y a-t-il de la rouille? Pourriez-vous m'envoyer des photos du dessous et des bas de caisse?"));
  if (br) ask(out.length < 6, "O documento está em dia, sem multas, dívida ou IPVA atrasado?");
  if (!dealer) ask(false, T("How long have you had it, and why are you selling?", "Depuis quand l'avez-vous, et pourquoi la vendez-vous?", "Há quanto tempo está com o carro e por que está vendendo?"));
  if (!br && !dealer) ask(false, T("Is there any money owing on it?", "Reste-t-il un solde à payer dessus?"));
  return out;
}
function sellerText(c, lang, asks, offer) {
  const T = (en, fr, pt) => ({en, fr, pt})[lang], km = v => lang === "fr" ? `${v.toLocaleString("fr-CA")} km` : kmFull(v);
  const price = v => priceIn(v, lang), car = carWords(c);
  const id = [c.km != null ? km(c.km) : "", price(c.price)].filter(Boolean).join(", ");
  const q = asks.length ? "\n\n" + (asks.length > 1 ? T("A few questions:", "Quelques questions :", "Tenho algumas dúvidas:") + "\n" + asks.map(x => "- " + x).join("\n") : asks[0]) : "";
  return T(`Hi! Is your ${c.year ?? ""} ${car} (${id}) still for sale?`, `Bonjour! Votre ${car} ${c.year ?? ""} (${id}) est-elle toujours à vendre?`, `Olá! O ${car} ${c.year ?? ""} (${id}) ainda está à venda?`).replace(/ +/g, " ")
    + q + (offer ? "\n\n" + T(`If it is as described, would you take ${price(offer)}?`, `Si elle est conforme à l'annonce, accepteriez-vous ${price(offer)}?`, `Se estiver como no anúncio, você aceitaria ${price(offer)} à vista?`) : "")
    + "\n\n" + T("If all is good, when could I come and see it? Thank you!", "Si tout est beau, quand pourrais-je passer la voir? Merci!", "Se estiver tudo certo, quando posso ir ver? Desde já, agradeço!");
}
// "VA WRX", "E92 M3", "Mk7 GTI": the chassis code is ours, sellers don't use it
const PLAIN = {"DS3 THP": "DS3 THP", "GR Corolla": "GR Corolla", "G8 GXP": "G8 GXP", "E91 wagon": "3 Series wagon", "8N TT 1.8T": "TT 1.8T", "AE86": "Corolla AE86", "R32 GT-R": "Skyline GT-R R32",
  "R33 GT-R": "Skyline GT-R R33", "R34 GT-R": "Skyline GT-R R34", "996 Carrera": "911 Carrera", "997 Carrera": "911 Carrera", "997 Carrera S": "911 Carrera S", "Omega A (6 cyl)": "Omega", "Vectra A GSi": "Vectra GSi",
  "Dart / Charger": "Dart", "NA2 NSX facelift": "NSX"};
const CODE = /^(?:E\d\d(?:\/\d)?|E9X|F\d\d|FA5|F[BCD]3?|FG\d|FK8|EP3|DC\d|DE|BB\d|BA4|AP\d|N[A-D]\d?|SE3P|Z[CDN]\d|ZZW30|SW20|AW11|A[78]0|Z\d\dA?|R\d\d|RPS13|S\d{1,3}|JZX100|G[DRV]|VA|CT9A|CZ4A|BK\d?|BL|JS|CN7|CL9|CU2|CV3\d|LC|LS\d|VF|XE10|B\d|C[56]|Mk\d|G\d|2G|9\d\d|5th-gen|2nd gen) (?=\S)/;
const plainName = n => PLAIN[n] || n.replace(CODE, "").replace(/ \/ .*$/, "");
function carWords(c) {                            // "Subaru BRZ Sport-tech", as a seller would call it
  if (/FR-S/i.test(c.trim || "")) return "Scion FR-S";
  const make = brandOf(c.name), name = plainName(c.name);
  return [name.startsWith(make) ? "" : make, name, (c.trim || "").split(" ").filter(w => !name.toUpperCase().includes(w.toUpperCase())).join(" ")].filter(Boolean).join(" ");
}
function sellerPhone(c, text) {                   // a mobile number the seller wrote in the ad
  if (COUNTRY === "BR") {
    const m = /(?:\+?55\s?)?\(?\b(\d{2})\)?\s?(9\s?\d{4})[-.\s]?(\d{4})\b/.exec(text || "");
    return m ? {show: `(${m[1]}) ${m[2].replace(/\s/g, "")}-${m[3]}`, to: "55" + m[1] + m[2].replace(/\s/g, "") + m[3]} : null;
  }
  const m = /(?:\+?1[-.\s]?)?\(?\b([2-9]\d{2})\)?[-.\s]?([2-9]\d{2})[-.\s](\d{4})\b/.exec(text || "");
  return m ? {show: `${m[1]}-${m[2]}-${m[3]}`, to: "+1" + m[1] + m[2] + m[3]} : null;
}
const inQuebec = c => /, ?QC$|qu[ée]bec|montr[ée]al|laval|longueuil|gatineau/i.test(c.place || "");
let MSG = null;                                   // the message being written: {c, lang, asks, offer, withOffer}
function sellerSheet(c) {
  const o = noDeal(c) ? null : offerFor(c), lang = COUNTRY === "BR" ? "pt" : inQuebec(c) ? "fr" : "en";
  MSG = {c, lang, asks: questionsFor(c, lang), offer: o && !["sus"].includes(o.k) ? o.start : 0, withOffer: false};
  paintSeller();
  descOf(c).then(text => { if (MSG?.c === c && text && sellerPhone(c, text)) { MSG.phone = sellerPhone(c, text); paintSellerBar(); } });
}
function putMsg(text) {                           // the whole message shows, without a scroll of its own
  const t = $("#msgTxt");
  if (text != null) t.value = text;
  t.style.height = "auto"; t.style.height = t.scrollHeight + 3 + "px";
}
const sellerMsg = () => sellerText(MSG.c, MSG.lang, MSG.asks.filter(a => a.on).map(a => a.q), MSG.withOffer ? MSG.offer : 0);
const AD_LINK = (c, cls) => `<a class="${cls}" href="${esc(c.url)}" target="_blank" rel="noopener">${L("See the ad", "Ver o anúncio")}</a>`;
function paintSeller() {
  const {c, lang} = MSG;
  openSheet(`
    <h2>${L("Message for the seller", "Mensagem para o vendedor")}</h2>
    <p class="sub">${L("With the questions this ad leaves open. Change anything before you send it.", "Com as perguntas que o anúncio deixa em aberto. Mude o que quiser antes de enviar.")}</p>
    ${COUNTRY === "CA" ? `<div class="seg msglang" role="group" aria-label="${L("Language of the message", "Idioma")}">${[["en", "English"], ["fr", "Français"]].map(([k, t]) =>
      `<button type="button" data-msglang="${k}" aria-pressed="${lang === k}">${t}</button>`).join("")}</div>` : ""}
    <textarea id="msgTxt" class="msgtxt" rows="8" aria-label="${L("Message", "Mensagem")}">${esc(sellerMsg())}</textarea>
    <h3>${L("Questions", "Perguntas")}</h3>
    <div class="asks" id="msgAsks"></div>
    ${c.url && (COUNTRY === "BR" || MSG.phone) ? AD_LINK(c, "secondary") : ""}
    <div class="dbar" id="msgBar"></div>`, L("Message for the seller", "Mensagem para o vendedor"), "details");
  paintAsks(); paintSellerBar(); putMsg();
  $("#msgTxt").oninput = () => putMsg();
  document.querySelectorAll("[data-msglang]").forEach(b => b.onclick = () => {
    const on = MSG.asks.map(a => a.on), l = b.dataset.msglang;
    MSG.lang = l; MSG.asks = questionsFor(MSG.c, l).map((a, i) => ({...a, on: on[i] ?? a.on}));
    document.querySelectorAll("[data-msglang]").forEach(x => x.setAttribute("aria-pressed", x.dataset.msglang === l));
    paintAsks(); putMsg(sellerMsg());
  });
}
function paintAsks() {
  const row = (on, q, i) => `<button type="button" class="ask" data-ask="${i}" aria-pressed="${on}"><i aria-hidden="true"></i><span>${esc(q)}</span></button>`;
  $("#msgAsks").innerHTML = MSG.asks.map((a, i) => row(a.on, a.q, i)).join("")
    + (MSG.offer ? row(MSG.withOffer, L(`Include an offer: ${money(MSG.offer)}`, `Incluir uma proposta: ${money(MSG.offer)}`), "offer")
      + `<p class="fine">${L("Better after seeing the car; useful now if the ad is old or the price is high.", "Melhor depois de ver o carro; ajuda agora se o anúncio é antigo ou o preço está alto.")}</p>` : "");
  document.querySelectorAll("[data-ask]").forEach(b => b.onclick = () => {
    if (b.dataset.ask === "offer") MSG.withOffer = !MSG.withOffer; else MSG.asks[+b.dataset.ask].on = !MSG.asks[+b.dataset.ask].on;
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    putMsg(sellerMsg());
  });
}
function paintSellerBar() {
  const bar = $("#msgBar"), br = COUNTRY === "BR", p = MSG.phone;
  if (!bar) return;
  bar.innerHTML = `<button type="button" class="primary" id="msgCopy">${L("Copy", "Copiar")}</button>`
    + (br || p ? `<a class="primary alt" id="msgSend" target="_blank" rel="noopener" href="#">${br ? "WhatsApp" : L("Text", "SMS")}${p ? ` ${esc(p.show)}` : ""}</a>` : MSG.c.url ? AD_LINK(MSG.c, "primary alt") : "");
  $("#msgCopy").onclick = () => {
    const t = $("#msgTxt");
    (navigator.clipboard?.writeText(t.value) || Promise.reject()).catch(() => { t.select(); document.execCommand("copy"); })
      .then(() => { toast(L("Copied. Paste it in the ad's message box.", "Copiado. Cole na mensagem do anúncio.")); $("#msgCopy").textContent = L("Copied", "Copiado"); });
  };
  if ($("#msgSend")) $("#msgSend").onclick = e => {      // the address takes the text as it is now, with the reader's changes
    const t = encodeURIComponent($("#msgTxt").value);
    e.currentTarget.href = br ? `https://wa.me/${p ? p.to : ""}?text=${t}` : `sms:${p.to}?body=${t}`;
  };
}

// ---------- saved cars side by side ----------
const CMP_MAX = 4;
let CMP = null;                                   // the ids compared, in order
const cmpCars = () => savedAds().map(s => findCar(s.id)).filter(Boolean);
function compareSheet() {
  const all = cmpCars();
  CMP = (CMP || []).filter(id => all.some(c => c.id === id));
  if (CMP.length < 2) CMP = all.slice(0, CMP_MAX).map(c => c.id);
  const cars = CMP.map(id => all.find(c => c.id === id));
  const best = (v, low) => { const n = v.filter(x => x != null); return n.length > 1 && new Set(n).size > 1 ? (low ? Math.min(...n) : Math.max(...n)) : null; };
  const row = (label, val, num, low) => {          // num: the number compared, the best one gets the mark
    const cells = cars.map(val), nums = num ? cars.map(num) : [], b = num ? best(nums, low) : null;
    return cells.some(Boolean) ? `<tr><th scope="row">${label}</th>${cells.map((x, i) => `<td${b != null && nums[i] === b ? ` class="best"` : ""}>${x || "–"}</td>`).join("")}</tr>` : "";
  };
  const vs = c => noDeal(c) ? null : vsOf(c), pct = v => v == null ? "" : Math.abs(v) < .005 ? L("at the fair price", "no preço justo") : `${Math.round(Math.abs(v) * 100)}% ${v > 0 ? L("under", "abaixo") : L("over", "acima")}`;
  const off = c => noDeal(c) ? null : offerFor(c), cut = c => totalChange(c), flags = (l, cls) => l.map(f => `<span class="${cls}">${flagTxt(f)}</span>`).join("");
  openSheet(`
    <h2>${L("Side by side", "Lado a lado")}</h2>
    <p class="sub">${L("Your saved cars. The best number in each line is marked.", "Seus carros salvos. O melhor número de cada linha está marcado.")}</p>
    ${all.length > 2 ? `<div class="cmp-pick">${all.map(c => `<button type="button" class="chip" data-cmp="${esc(c.id)}" aria-pressed="${CMP.includes(c.id)}">${esc([c.year, plainName(c.name)].join(" "))}<span class="n">${kShort(c.price)}</span></button>`).join("")}</div>` : ""}
    <div class="cmp-wrap"><table class="cmp" style="--n:${cars.length}"><thead><tr><td></td>${cars.map(c => `<th scope="col"><button type="button" data-opencar="${esc(c.id)}">${c.photos[0]
        ? `<img src="${esc(c.photos[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="noimg"></span>`}<b>${esc([c.year, c.name].join(" "))}</b></button></th>`).join("")}</tr></thead><tbody>
      ${row(L("Price", "Preço"), c => `<b>${money(payOf(c))}</b>${c.facts?.cash ? `<small>${L("in cash", "à vista")}</small>` : ""}`, payOf, true)}
      ${row(L("Against fair", "Ante o justo"), c => vs(c) == null ? "" : `${pct(vs(c))}<small style="color:${DEAL_COL[dealC(c)]}">${dealName(dealC(c))}</small>`, vs)}
      ${row(L("Fair price", "Preço justo"), c => vs(c) == null ? "" : money(fairUsed(c)))}
      ${row(L("Open with", "Proponha"), c => off(c) && dealC(c) !== "sus" ? money(off(c).start) : "")}
      ${row(L("Score", "Nota"), c => `<b style="color:${scoreColor(scoreOf(c))}">${scoreTxt(scoreOf(c))}</b>`, scoreOf)}
      ${row("Km", c => c.km != null ? kmFull(c.km) : "", c => c.km, true)}
      ${row(L("Km a year", "Km por ano"), c => c.km && c.year ? nf(Math.round(c.km / Math.max(1, new Date().getFullYear() - c.year) / 100) * 100) : "", c => c.km && c.year ? c.km / Math.max(1, new Date().getFullYear() - c.year) : null, true)}
      ${row(L("Version", "Versão"), c => esc(c.trim || ""))}
      ${row(L("Body", "Carroceria"), c => esc(BD()[c.body] || ""))}
      ${row("FIPE", c => fipeOf(c) ? money(fipeOf(c)) : "")}
      ${row(L("On sale", "À venda há"), c => c.days == null ? "" : `${c.days_src === "about" ? "~" : ""}${c.days}${c.days_src === "tracked" ? "+" : ""} ${L("days", "dias")}`)}
      ${row(L("Price cuts", "Baixas"), c => cut(c)?.diff < 0 ? "−" + money(-cut(c).diff) : "")}
      ${row(L("Warnings", "Alertas"), c => c.red.length ? flags(c.red, "flag") : c.mute ? `<small>${L("no text", "sem texto")}</small>` : "")}
      ${row(L("Good signs", "Positivos"), c => flags(c.green, "plus"))}
      ${row(L("Seller", "Vendedor"), c => ({p: L("Private", "Particular"), d: L("Dealer", "Loja")})[c.seller] || "")}
      ${row(L("Where", "Onde"), c => esc(placeTxt(c.place) || "") + (LOC.active && c.geo ? `<small>${nf(Math.round(kmBetween(LOC.active.geo, c.geo)))} km</small>` : ""))}
    </tbody></table></div>`, L("Side by side", "Lado a lado"), "details");
  document.querySelectorAll("[data-opencar]").forEach(b => b.onclick = () => openCar(b.dataset.opencar));
  document.querySelectorAll("[data-cmp]").forEach(b => b.onclick = () => {
    const id = b.dataset.cmp;
    if (CMP.includes(id)) { if (CMP.length > 2) CMP = CMP.filter(x => x !== id); else return toast(L("Two cars at least.", "Pelo menos dois carros.")); }
    else CMP = [...CMP.slice(-(CMP_MAX - 1)), id];
    const at = $("#sheet").scrollTop;
    compareSheet(); $("#sheet").scrollTop = at;
  });
}
