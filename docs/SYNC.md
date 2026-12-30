# Abgleich GitHub ↔ Notion

Gleiches Prinzip wie beim Finanz-Planer und bei Sozial Lohn. GitHub ist die Wahrheit, Notion der Spiegel und
der Eingang für Ideen.

- **Backlog, automatisch:** die Action [notion-backlog.yml](../.github/workflows/notion-backlog.yml) mit
  [scripts/notion_backlog_sync.py](../scripts/notion_backlog_sync.py). Läuft bei jeder Änderung an einem Issue und alle
  3 Stunden. Eine Notion-Zeile mit Titel, aber ohne Nr. wird ein neues Issue. Braucht das Secret `NOTION_TOKEN`; die
  Notion-Integration muss Zugriff auf die Datenbank «Backlog» haben. Fehlt das Secret, wird der Lauf übersprungen.
- **Alles andere, Mittwoch und Sonntag 18:05:** Ideen, Roadmap, Funktionen und Struktur gleicht der gemeinsame geplante
  Claude-Lauf für alle Projekte ab, derselbe wie beim Finanz-Planer. Dazwischen jederzeit auf Zuruf.

## Wo was steht

| Abschnitt | GitHub (Wahrheit) | Notion (Spiegel + Eingang) |
|---|---|---|
| Ideen | – | `## Ideen`: Josua schreibt frei hinein |
| Roadmap | [ROADMAP.md](ROADMAP.md) + Milestones | Tabelle «Roadmap» |
| Backlog | Issues | Datenbank «Backlog» (`43dc60df261c81bfb3f6d179557c8ca6`), nur die Action |
| Funktionen | [FUNKTIONEN.md](FUNKTIONEN.md) | Tabelle «Funktionen» |
| Struktur | [README.md](../README.md) | Kurzfassung + Link |

- Notion-Seite: `43dc60df-261c-8130-a441-fcedbef822fb` (unter «Projekte-Übersicht»)
- Repo: `JosuaBebie/drum-notebook` (öffentlich – Issues sind für alle sichtbar)

## Ablauf

1. Commits seit dem letzten Abgleich, ROADMAP.md, FUNKTIONEN.md, README.md, Issues und Milestones lesen.
2. Ideen ohne Vermerk einordnen: kleine Aufgabe → Issue `backlog` oder `bug`, grösseres Vorhaben → Issue `idee`,
   unklar → Issue `frage`. In Notion stehen lassen und «→ eingeordnet: [#Nr](Link)» dahinter schreiben. Nie löschen.
3. Roadmap, Funktionen und Struktur nach Notion spiegeln. Den Backlog nicht anfassen.
4. «Zuletzt abgeglichen» oben auf der Notion-Seite setzen.

Phasen mit 💬 nicht ohne Josua beginnen. Bei Widersprüchen gewinnt GitHub, in Notion einen Vermerk hinterlassen.

## Labels
`backlog` (kleine Aufgabe) · `bug` (Fehler) · `idee` (grösseres Vorhaben) · `frage` (Rückfrage) ·
`besprechen` (nicht ohne Josua beginnen)
