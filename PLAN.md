# ClickAndScout Analyzer: plan

Webapp die Click&Scout-PDF's (volleybal-scouting) van meerdere matchen inleest, er gestructureerde data van maakt en die analyseert en visualiseert.

## 1. Wat zit er in de data (bevindingen)

**Structuur van één aanlevering** (`261122 Balti Kortrijk - VCK A/`):

```
Voormatch/   (reserven, 16:24, 0-2 maar 3 sets gespeeld: 17-25, 21-25, 15-11)
  *_RES.pdf               → rapporten over VC Kalken A
  Kortrijk/*_RES.pdf      → dezelfde rapporten over de tegenstander
Hoofdmatch/  (17:48, 0-3: 21-25, 14-25, 22-25)
  *_HOOFD.pdf
  Kortrijk/*_HOOFD.pdf
Legende van de Gebruikte Symbolen.pdf
```

**9 rapporttypes:**

| Rapport | Inhoud | Soort |
|---|---|---|
| Match Report | beide ploegen: spelers, startopstelling per set, punten (Tot/BP/W-L), opslag, receptie (Pos%/Exc%), aanval, blok, punten per set (serv/att/blo/op.err), setduur, tussenstanden 8/16/21 | tabel |
| General Statistics | opslag/receptie/aanval/blok met volledige symboolverdeling `= / - ! + #`, #%, E% per speler per set | tabel |
| Attack Statistics | aanval opgesplitst: totaal / na receptie / na POS-receptie / transitie & NEG-receptie / transitie, per speler per set | tabel |
| Team Reception | receptie per rotatie S1–S6 per zone (pos%, fouten, aantal) + per ontvanger de plaatsen op het veld (#, +, =, …) | veldkaart |
| Team Distribution | spelverdeling na positieve receptie per rotatie (match, set 1, set 2, …) | veldkaart |
| Team Attack Directions | aanvalspijlen per rotatie, na POS-receptie vs transitie | pijlen |
| Player Attack Directions (+ by type) | aanvalspijlen per speler, per type: High / Quick / Tense / Super | pijlen |
| Player Serve Directions | opslagpijlen per speler, per type: Jump / Jump-Float / Float | pijlen |
| Legende | betekenis van `# + ! - / =` per vaardigheid | referentie |

**Aandachtspunten:**
- **De PDF's bevatten geen tekst.** Elke tabelcel is een los plaatje (in een Match Report zitten ~1750 plaatjes) en elk veld met pijlen is één rasterafbeelding. Ik moet de PDF's dus als beeld uitlezen.
  - Gelukkig ligt de plaats van elk plaatje vast in de PDF. Zo kan ik het tabelrooster exact reconstrueren.
  - Click&Scout tekent altijd met hetzelfde lettertype. Daardoor kan ik de cijfers en tekens herkennen door ze te vergelijken met een bibliotheek van voorbeeldtekens (*template matching*). Dat is betrouwbaarder dan gewone OCR.
  - Pijlen en receptiepunten lees ik uit via kleuranalyse (groen, rood en zwart). Begin- en eindpunt van een pijl worden daardoor **benaderend**, niet exact.
- **Niet elke map is volledig.** Bij de hoofdmatch ontbreekt *General Statistics*, en in de tegenstandersmappen ontbreken soms *Match Report* en *by type*. De app moet dus werken met wat er wel is.
- **Rapporten overlappen.** Hetzelfde getal staat vaak in meerdere rapporten, bv. het aantal aanvallen in het Match Report, General Stats en Attack Stats. Ik gebruik dat als **controle** op het uitlezen.
- **Bestandsnamen dragen info**: `_RES` = voormatch (reserven), `_HOOFD` = hoofdmatch, en een submap met de clubnaam = tegenstander. Datum, uur, plaats en score staan in de kop van elk rapport.

## 2. Architectuur

- **Statische webapp op GitHub Pages** (gratis, publieke repo), zonder server.
- **Stack:** Vite + React + TypeScript; `pdf.js` om de PDF's te lezen; IndexedDB (Dexie) om data in de browser te bewaren; ECharts voor grafieken; eigen SVG voor het volleybalveld (heatmaps, pijlen, zones).
- **Privacy:** de PDF's worden volledig in de browser verwerkt; er gaat niets naar een server. De repo bevat geen matchdata.
- **Delen:** een seizoen exporteren en importeren als één `.json`-bestand. Dat bestand kun je naar ploeggenoten of trainers sturen.
- **Deploy:** een GitHub Action bouwt de app en zet hem automatisch op `https://landerreynvoet.github.io/<repo>/` bij elke push naar `main`.

## 3. Datamodel (kern)

```
Match        id, datum, uur, plaats, type (hoofd|reserven), thuis, uit, sets[{score, duur, tussenstanden}]
Team         naam, isEigenTeam
PlayerLine   match, team, speler(nr, naam, rol L/C), per set: startopstelling/wissel
SkillStats   match, team, speler|team, set|totaal, skill (serve|reception|attack|block),
             counts {=,/,-,!,+,#}, tot, #%, E%, (aanval: fase = all|afterRec|afterPosRec|transNeg|transition)
RotationStats match, team, rotatie S1–S6, receptie per zone, distributie per zone
Arrow        match, team, speler, skill (attack|serve), type (High/Quick/Tense/Super | Jump/JF/Float),
             rotatie?, fase?, start(x,y), eind(x,y), uitkomst (kleur → kill/fout/in spel)
ReceptionDot match, team, speler, (x,y), symbool
ParseReport  per bestand: herkend type, waarschuwingen, mislukte controles
```

## 4. Functionaliteit

1. **Import**
   - Een zip, map of losse PDF's in de app slepen.
   - De app herkent automatisch het rapporttype, de match, de ploeg en hoofd/reserven.
   - Je krijgt een preview met kwaliteitscontrole (groen = alle controles kloppen, oranje = nakijken).
   - Je kunt fouten handmatig corrigeren.
2. **Seizoensdashboard (eigen team)**
   - Trends per match: side-out%, breakpunt%, receptie pos%/exc%, aanvalsefficiëntie (en per fase), opslag (ace/fout/E%), blokpunten.
   - Verband tussen die cijfers en winst of verlies.
   - Filter op hoofd/reserven, periode en tegenstander.
3. **Spelersprofiel**
   - Per speler: evolutie over het seizoen, verdeling per vaardigheid, prestaties per set (zakt iemand weg in set 3?).
   - Aanvalstypes en heatmaps van richtingen, opslagzones.
   - Vergelijking tussen spelers, constantheid (spreiding per match).
4. **Matchanalyse in detail**
   - Per set en per rotatie (S1–S6): receptie per zone, spelverdeling van de spelverdeler, aanval na pos- vs neg-receptie, transitie.
   - Herkomst van de punten (opslag/aanval/blok/fout tegenstander), tussenstanden 8/16/21, setduur.
   - Beide ploegen naast elkaar.
5. **Tegenstander scouten**
   - Per tegenstander alle matchen samen: hun belangrijkste aanvallers en hun richtingen/types, spelverdeling per rotatie, zwakke ontvangers en zones, opslagtypes en -richtingen.
   - Exporteren als **printbaar scoutingrapport**.
6. **Automatische inzichten**
   - Regelgebaseerde opmerkingen, bv. "Receptie in S1 zakt naar 33%", "Speler X scoort 75% op Quick maar 20% op High", "Tegenstander speelt na pos-receptie in S4 70% naar positie 4".
7. **Export**
   - Seizoen als JSON.
   - Grafieken en rapporten als PNG of afdrukbare pagina.

## 5. Uitvoering in fasen

| Fase | Wat | Klaar wanneer |
|---|---|---|
| 0 | Repo, Vite/TS-skelet, GitHub Action → Pages, README | lege app staat online |
| 1 | PDF-kern: pdf.js → lijst van plaatjes met positie; tekenbibliotheek opbouwen uit deze PDF's; herkenning van het rapporttype en de kop (teams, score, datum) | koppen van alle 32 PDF's correct |
| 2 | Tabelparsers: Match Report, General Stats, Attack Stats + controles | getallen van deze match kloppen 100% met de PDF (vaste testwaarden in unit tests) |
| 3 | Beeldparsers: receptiekaarten, distributie, aanvals-/opslagpijlen | pijlen en punten visueel gelijk aan het origineel |
| 4 | Opslag (IndexedDB), import-UI, kwaliteitsrapport, correctie, JSON export/import | volledige match inladen in de browser |
| 5 | Dashboards: seizoen, speler, match | alle views uit §4.2–4.4 |
| 6 | Scouting, inzichten, afdrukbare rapporten | §4.5–4.7 |
| 7 | Afwerking: mobiel, donkere modus, docs, release | gedeelde link werkt |

**Testaanpak:** de PDF's van deze match blijven lokaal (in `.gitignore`). De verwachte waarden schrijf ik over in tests. Zo bevat de repo geen namen, terwijl de parser toch getest wordt.

## 6. Nog te bevestigen

- **Pijlkleuren:** ik veronderstel groen = punt (`#`), rood = fout (`=` of `/`) en zwart = bal in spel. Klopt dat?
- **Eigen team:** VC Kalken A (`VCK`). Moet de app ook overweg kunnen met meerdere eigen ploegen (A, reserven, jeugd)?
- **Taal van de app:** Nederlands.
- **Naam van de repo:** voorstel `clickandscout-analyzer`.
