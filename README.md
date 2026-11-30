# VC Kalken Scouting

Webapp van **VC Kalken** die **Click&Scout**-rapporten (PDF's) en **DataVolley-bestanden** (`.dvw`) van meerdere matchen inleest,
er gestructureerde data van maakt en die analyseert en visualiseert: seizoenstrends, spelersprofielen,
gedetailleerde matchanalyse en scoutingrapporten van tegenstanders.

**Live:** https://landerreynvoet.github.io/clickandscout-analyzer/

## Privacy

Alles gebeurt **in je browser**. PDF's worden niet geüpload: de app leest ze lokaal in, en de resultaten
blijven bewaard in de opslag van je browser (IndexedDB). Om data te delen met trainers of ploeggenoten
exporteer je ze in het tabblad **Data** naar één JSON-bestand; de ander laadt dat bestand in zijn eigen browser in.

Deze repository bevat geen matchdata.

## Gebruik

1. Open de app en ga naar **Importeren**.
2. Sleep er Click&Scout-PDF's, `.dvw`-bestanden, een volledige matchmap (met submappen voor de tegenstander) of een zip in.
   Rapporten van dezelfde match worden automatisch samengevoegd. De legende-PDF wordt overgeslagen.
3. Kies bovenaan je **eigen ploeg** (wordt automatisch geraden) en eventueel een type match
   (bv. hoofdmatch/reserven).
4. De tabbladen:
   - **Seizoen**: kerncijfers, trends per match, herkomst van de punten en inzichten (aandachtspunten eerst).
   - **Focuspunten**: werkpunten van je eigen ploeg gerangschikt op geschat puntenverlies per match, elk met
     onderbouwing en een trainingsfocus; verloop van de sets per fase (0–8, 8–16, 16–21, 21–einde), aanval per
     fase per speler, opslag per serveerder (fouten, druk, landingsplaats) en side-out/break per match.
   - **Match**: beide ploegen vergeleken, puntverloop per set met reeksen, time-outs en side-out/break per rotatie (uit `.dvw`), cijfers per set, spelers met opstelling per set, evaluaties per
     vaardigheid (`= / - ! + #`), aanval per fase, en aanvals-/opslagrichtingen per speler, type en rotatie.
   - **Spelers**: profiel per speler over alle matchen, met evolutie, fases, aanvalstypes en richtingen.
   - **Tegenstander**: scoutingrapport met bovenaan een **speelplan** (op wie en waar serveren, wat blokken per
     aanvaller, zwakke rotaties, hun opslag), uit `.dvw` ook wie de bal krijgt per spelmoment (begin, midden, money-time), punten per rotatie, de beste blokkers en blokopstellingen; daarna aanvallers, ontvangers, serveerders, rotaties en richtingen.
     Standaard per matchtype (A-ploeg en reserven apart). Afdrukbaar als PDF.
   - **Data**: overzicht van welke rapporten per match zijn ingeladen, resultaten van de controles,
     export/import als JSON.

## DataVolley-bestanden (.dvw)

Click&Scout kan een scout exporteren naar *Data Volley 2007*; dat levert een `.dvw`-bestand op (naam begint met `&`).
Dat is de meest complete bron: elke balcontact zit erin. De app leidt er dezelfde rapporten uit af als uit de PDF's
(Match Report, statistieken, aanval per fase, richtingen, receptie, distributie), exact geteld in plaats van via
beeldherkenning, en daarnaast het **puntverloop** rally per rally: stand, serveerder, rotatie, tijdstip, hoe het punt
viel. Daarmee worden side-out en break exact (ook per rotatie) en komen reeksen en tijd tussen punten beschikbaar.

Uit de balcontacten volgen ook diepere patronen (tabbladen Tegenstander en Focuspunten): spelverdeling volgens receptiekwaliteit en per rotatie, side-out volgens zone en type van de opslag, wat er gebeurt na een time-out, transitie na verdediging of vrije bal, reactie op fouten, verloop per fase van de set, winst volgens rallylengte, receptie per speler en rotatie, en waar de aanvallen landen.

Staan voor dezelfde match zowel PDF's als een `.dvw` in de app, dan krijgt de `.dvw` voorrang. Matchtype (hoofd/reserven)
wordt afgeleid uit de bestandsnaam (`HOOFD`/`RES`) of overgenomen van de PDF's van dezelfde match.

## Ondersteunde rapporten

Zowel Engelstalige als Nederlandstalige exports worden herkend (bv. *Match Report* of *Wedstrijd Rapport*,
*General Statistics* of *Algemene Statistieken*). Tabellen die over meerdere pagina's lopen worden volledig ingelezen, en
afgekorte ploegnamen in de kop ("Promo Mo...") worden aan de volledige naam gekoppeld.

| Rapport | Wat wordt uitgelezen |
|---|---|
| Match Report | volledig: score, sets, tussenstanden, setduur, spelers, opstelling per set (startpositie, spelverdeler, wissels), punten, opslag, receptie, aanval, blok, punten per set |
| General Statistics | volledig: opslag/receptie/aanval/blok per speler en per set met alle symbolen |
| Attack Statistics | volledig: aanval per fase (na receptie, na positieve receptie, transitie) per speler en per set |
| Player Attack Directions (+ by type) | aanvalspijlen per speler, per fase en per type (High/Quick/Tense/Super) |
| Team Attack Directions | aanvalspijlen per rotatie (S1–S6) |
| Player Serve Directions | opslagpijlen per speler en type (Jump/Jump-Float/Float) |
| Team Reception / Team Distribution | receptie per zone en rotatie, distributie per zone (cijfers uit de veldkaarten) |

### Hoe dat werkt

Click&Scout-PDF's bevatten **geen tekstlaag**: elke tabelcel is een klein plaatje en elk veld met pijlen is een
rasterafbeelding.

- **Tekst**: de positie van elk plaatje ligt vast in de PDF. Elk plaatje wordt opgesplitst in tekens, die
  vergeleken worden met een bibliotheek van gelabelde voorbeeldtekens (`src/parser/glyphs.json`, template
  matching). Zo kan het tabelrooster exact gereconstrueerd worden.
- **Controles**: dezelfde getallen staan vaak in meerdere rapporten en tabellen moeten optellen (spelers →
  team, sets → totaal, symbolen → totaal, setpunten → setscore). Bij het importeren worden die controles
  uitgevoerd en getoond.
- **Pijlen**: pixels worden per kleur geclassificeerd. Pijlpunten worden gezocht als brede driehoekige
  vlekken, waarna de lijn terug gevolgd wordt tot het startpunt. Kleurbetekenis in Click&Scout (geverifieerd
  tegen de statistieken): **zwart = punt (#)**, **rood = fout (= of /)**, **groen = bal blijft in spel**.
  Ongeveer 97% van de pijlen wordt herkend; samenvallende pijlpunten kunnen soms gemist worden.

## Ontwikkeling

```bash
npm install
npm run dev      # lokale ontwikkelserver
npm test         # tests (de echte PDF-tests draaien enkel als er PDF's in ./samples staan)
npm run build    # productie-build in dist/
```

Handige scripts (Node ≥ 22 met TypeScript type-stripping):

- `node scripts/parse.ts <map>`: alle PDF's in een map parsen en de resultaten van de controles tonen.
- `node scripts/dump.ts <pdf>`: herkende tekst per regel met x-posities.
- `node scripts/dvw.ts <bestand.dvw>`: een DataVolley-bestand inlezen en de afgeleide rapporten samenvatten.
- `node scripts/arrowcheck.ts`: herkende pijlen vergelijken met de aantallen in de statistieken (map `samples`).
- `scripts/glyph-tools/`: de tekenbibliotheek uitbreiden als er onbekende tekens opduiken.

Bij elke push naar `main` bouwt de GitHub Action in `.github/workflows/deploy.yml` de app en publiceert ze op
GitHub Pages.

### Structuur

```
src/parser/   PDF → tekst-items en rasters (pdf.ts), tekenherkenning (ocr.ts), tabellen (reports.ts),
              pijlen (arrows.ts, graphics.ts); DataVolley-bestanden (dvw.ts)
src/model/    datatypes
src/lib/      import, opslag, analyse en inzichten
src/views/    schermen;  src/components/  grafieken, veld, UI
```
