# Drum Notebook

(Repository und Adresse heissen aus der Anfangszeit noch `drum-library`.)

Eigenes Notenheft für Schlagzeug: Beats und Fills, nach Kapiteln in Ordnern, direkt gerendert. Ganze Songs
lassen sich ebenfalls schreiben und als A4-PDF exportieren oder aus fremden PDFs, Scans und Fotos einlesen.

**Stand:** Phasen 0–5 gebaut (Notenbild, Bibliothek, Editor, Notation Key). Als Nächstes: Phase 6, Komfort.

## Benutzen

```bash
npm install     # nur beim ersten Mal
npm run dev     # öffnet den lokalen Modus auf http://localhost:5180
```

Lokal lässt sich alles bearbeiten, die App speichert direkt in `library/`. Nach einem Push auf `main` baut GitHub die
Seite neu und zeigt sie auf Pages, dort nur zum Ansehen. Einmalig nötig: im Repo unter Settings → Pages als Source
«GitHub Actions» wählen.

- **Kapitel** sind Ordner in `library/`. «PDF importieren» (oder eine Datei hineinziehen) macht aus einem
  Notenblatt einen Song zum Bearbeiten. Das PDF selbst wird nicht gespeichert.
- **Editor:** Klick setzt eine Note, Klick auf eine Note wechselt das Instrument auf derselben Linie, Rechtsklick
  setzt einen Akzent (laut, leise, ohne), Alt-Klick löscht. Ziehen wählt aus, ⌘C kopiert, ⌘V fügt bei der Maus ein. F macht aus der Note unter der Maus einen Flam, C einen Choke.
  ⌘Z / ⇧⌘Z / ⌘S funktionieren. Alle Tastenkürzel lassen sich in den Einstellungen ändern.
- **Songs** haben Interpret und Tempo und lassen sich als A4-PDF exportieren. Notizen, Wiederholungen und Sprünge
  (D.S. al Coda usw.) stehen in der zweiten Zeile der Editor-Leiste und gelten für den gewählten Takt.
- **Fremde Songs, Beats und Fills sind nicht öffentlich.** Ihre Noten bleiben wegen der Urheberrechte auf dem eigenen Gerät
  (nicht in Git). Mit Noten erscheint nur, was in `library/_eigene.json` steht. `npm run liste` schreibt alles andere mit Titel
  und Angaben in die [öffentliche Liste](library/README.md), die Seite zeigt es als Platzhalter.
- **Deine Noten auf anderen Geräten:** `npm run passwort` legt einmal ein Passwort fest. Danach nimmt `npm run veroeffentlichen` alle
  Noten verschlüsselt mit auf die öffentliche Seite. Dort öffnet sie «Noten entsperren», nach dem ersten Laden auch ohne Internet.
  Auf dem iPad zuerst «Zum Home-Bildschirm» wählen und erst in dieser App entsperren, sie hat einen eigenen Speicher.
- **Gelöschtes** liegt in `library/.papierkorb/` (nicht in Git).

## Entwickeln

| | |
|---|---|
| `npm test` | Tests für Zeit, Datenformat, Notenbild, Key-Abgleich und Dateizugriffe |
| `npm run check` | Typen prüfen |
| `npm run build` | Seite für Pages nach `dist/` bauen; bricht ab, wenn ein Beat ungültig ist |

- `src/lib/`: Logik ohne Oberfläche. `schreibregeln.ts` bestimmt, wie Schläge geschrieben werden, `notenbild.ts` rechnet Beats in Zeichenelemente um.
- `src/ui/`: Oberfläche (Svelte).
- `server/`: Dateizugriffe des lokalen Modus.
- `scripts/glyphen.py`: zieht Symbole aus der Musikschrift Bravura (nur bei neuen Symbolen nötig).

## Dokumentation

- [Design](docs/DESIGN.md): was, warum und wie
- [Roadmap](docs/ROADMAP.md): Phasen 0–7
- [Funktionen](docs/FUNKTIONEN.md)
- [Abgleich mit Notion](docs/SYNC.md)

Musiksymbole: Bravura, © Steinberg, [SIL Open Font License](public/BRAVURA-LIZENZ.txt).
