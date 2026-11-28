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
