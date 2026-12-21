# Roadmap

Start nach den ETH-Prüfungen. Jede Phase ist ein GitHub-Milestone. Details stehen in [DESIGN.md](DESIGN.md).

| Nr. | Phase | Status | Inhalt |
|---|---|---|---|
| 0 | Fundament | 🔵 als Nächstes | Vite + Svelte + TypeScript, Deploy auf GitHub Pages, Datenformat für Key und Beat festlegen, Haupt-Key nach dem Aered-Grid, 3 Beispiel-Beats von Hand |
| 1 | Notenbild | ⚪ später | SVG-Zeichner: Linien, Schlüssel, Taktstriche, proportionale Abstände, 4 Takte pro Zeile, Notenköpfe und Zeichen aus dem Key, Hälse pro Stimme, Fähnchen, einfache Pausen |
| 2 | Bibliothek | ⚪ später | Ordnerbaum, Ordnerseite mit allen Beats untereinander, Unterkapitel einblenden, PDF-Vorschau, online auf Pages, nutzbar auf iPad und Handy |
| 3 | Editor | ⚪ später | Raster-Knöpfe mit Notensymbolen, Hover-Vorschau, Klick setzen, wechseln, löschen, Takte und Taktart, Undo, lokal speichern, Beats und Ordner anlegen, umbenennen, verschieben |
| 4 | Notation Key | ⚪ später | Key-Grid wie in Aered, Instrumente hinzufügen, Kopie pro Beat, Hinweis bei Abweichung, „Haupt-Key übernehmen“ mit Vorschau |
| 5 | Schöne Notation | ⚪ später | Balken nach Zählzeit, Triolen mit Klammer, saubere Pausen pro Stimme, Hilfslinien, Feinschliff am Abstand |
| 6 | Komfort | ⚪ später | Suche, Tags, Kapitel drucken oder als PDF, Tastaturkürzel, Beat duplizieren |
| 7 | Eigenes Programm | 💬 zuerst besprechen | Mit Tauri als Mac-App verpacken, eventuell iPad-App |

**Reihenfolge:**
- Das Notenbild kommt vor dem Editor: Was der Editor anzeigt, ist dasselbe Bild.
- Schon nach Phase 2 ist die Library als Notenheft nutzbar. Beats werden bis dahin als Datei von Hand
  geschrieben (oder von Claude).
- Der Haupt-Key aus Phase 0 deckt die Instrumente aus dem Aered-Grid ab, damit Phase 1 echte Notenköpfe hat.
