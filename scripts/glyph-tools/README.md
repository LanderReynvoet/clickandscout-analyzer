# Glyph-bibliotheek (her)opbouwen

Click&Scout-PDF's bevatten geen tekstlaag: elke tekst is een klein plaatje. `src/parser/glyphs.json`
bevat gelabelde voorbeelden van elk teken. Duikt er in nieuwe PDF's een onbekend teken op (`?` in de
herkende tekst), dan kan de bibliotheek zo uitgebreid worden (enkel macOS, voor ontwikkelaars):

1. `node scripts/dumpimgs.mjs <map-met-pdfs> imgs.json` — alle unieke tekstplaatjes.
2. `python3 scripts/glyph-tools/topng.py imgs.json png/` en `swift scripts/glyph-tools/ocr.swift png ocr.json`
   — referentie-OCR met Apple Vision.
3. `node scripts/glyph-tools/vote.mjs imgs.json ocr.json clusters.json` — tekens clusteren en per cluster
   het meerderheidslabel kiezen.
4. Clusters zonder label bekijken met `python3 scripts/glyph-tools/montage2.py clusters.json out.png 0 100`
   en handmatig labelen; daarna exporteren naar `src/parser/glyphs.json` (velden `l, ih, w, h, t, d`).

Controleer achteraf met `npm test` en `node scripts/parse.ts samples`.

## Rasterlettertype (veldkaarten)

De getallen in de veldkaarten van *Team Reception* en *Team Distribution* staan in rasterbeelden met
een ander lettertype. Die tekens zitten in `src/parser/rasterglyphs.json` (velden `l, w, h, d`).
Uitbreiden bij een `?` of een mislukte controle:

1. `node scripts/glyph-tools/raster-harvest.ts samples clusters.json` — alle tekens uit de veldkaarten, geclusterd.
2. Bekijk de clusters (bv. als montage) en label ze: `node scripts/glyph-tools/raster-label.mjs clusters.json '12:3,13:%,...'`
   (cluster-id:label; voegt toe aan de bestaande glyphs; aaneengeplakte tekens mogen een label van meerdere tekens krijgen).
3. Controleer met `node scripts/rdump.ts samples` en `npm test`.
