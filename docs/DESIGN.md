# Drum Notebook – Design

Stand: 21.12.2026 · mit Josua abgestimmt · Phasen 0–5 gebaut am 23.12.2026

## Wozu

Ein eigenes Notenheft für Drums. Beats und Fills sollen schnell zu finden und direkt zu spielen sein: blättern,
Groove sehen, spielen. Heute schreibt Josua kurze Beats in Aered. Das lohnt sich nur für ganze Songs, und Aered
exportiert nur ganze A4-Seiten.

**Aufteilung:**
- **Ganze Songs:** im eigenen Editor, mit Export auf A4, oder aus einem PDF importieren.
- **Beats und Fills (beliebig viele Takte):** im eigenen Editor dieser App.

## Ziele

- **Ordner = Kapitel.** Beliebig tief verschachtelt, z. B. `Hihat-Beats/`, `Fills/16tel/`.
- **Ordner öffnen = Seite im Notenheft.** Alle Beats des Ordners stehen gerendert untereinander, ohne dass man
  eine Datei öffnet. Song-PDFs liegen im selben Ordner, mit Vorschau der ersten Seite.
- **Einheitliches Notenbild:**
  - immer 4 Takte pro Zeile; bei 6 Takten stehen 4 in der ersten und 2 in der zweiten Zeile,
  - **Abstände streng proportional zur Zeit**: Eine Viertel ist überall gleich breit, eine Achtel genau halb so
    breit. So bekommt man ein Gefühl für die Pausen.
- **Editor wie Aered.** Knöpfe für die Notenlänge zeigen je das Notensymbol, der aktive Knopf ist ausgegraut.
  Hovern zeigt eine Vorschau der Note, ein Klick setzt sie fest.
- **Eigener Notation Key als Grid wie in Aered.** Jede Zeile ist ein Instrument; man legt fest, auf welcher Linie
  es steht, welchen Notenkopf es hat und welches Zusatzzeichen (offen, halb offen). Der Key ist erweiterbar.
- **Ein Haupt-Key für die ganze Library.** Jeder Beat speichert seine eigene Kopie des Keys. Ändert sich später
  der Haupt-Key, sieht ein alter Beat genau gleich aus wie vorher.
  - Weicht die Kopie eines Beats vom Haupt-Key ab, zeigt der Editor einen kleinen Hinweis.
  - Ein Klick auf „Haupt-Key übernehmen“ passt den Beat an. Vorher erscheint eine Vorschau.
- **Online ansehen, lokal schreiben.** Die Ansicht läuft auf GitHub Pages (öffentlich, gratis) und ist auf iPad
  und Handy nutzbar. Geschrieben wird nur am Mac: Die App speichert direkt in den Projektordner, ein Push
  veröffentlicht.

## Nicht-Ziele

- Kein Abspielen, kein Metronom. Das Tempo steht nur auf dem Blatt.
- Kein Schreiben im Browser über GitHub Pages (kein Zugangsschlüssel im Browser).
- Kein allgemeines Notenprogramm: nur Schlagzeug, ein Notensystem, Schlagzeugschlüssel.

## Anti-Ziele (wäre ein Fehlschlag, selbst wenn es technisch läuft)

- Ein alter Beat sieht plötzlich anders aus, weil der Key geändert wurde.
- Ungleiche Abstände, also Noten, die nach Platzbedarf statt nach Zeit verteilt sind.
- Beats nur in einem Format, das ausserhalb dieser App niemand mehr lesen kann.
- Notenschreiben ist mühsamer als in Aered.

## Ansätze (entschieden: A)

| | Ansatz | Vorteil | Nachteil |
|---|---|---|---|
| **A ✅** | **Eigener SVG-Zeichner** | Proportionale Abstände, Key-Grid, Hover und Klick in voller Kontrolle; nur Drum-Umfang | Balken, Fähnchen und Pausen selbst lösen |
| B | VexFlow | Balken und Pausen fertig | Verteilt Noten nach eigenen Regeln, nicht proportional; Key und Hover müssten an der Bibliothek vorbei gebaut werden |
| C | ABC / abcjs | Am schnellsten ein erstes Bild | Notenköpfe und Positionen pro Instrument kaum steuerbar |

Gewählt wurde A, weil die wichtigsten Wünsche (proportionale Abstände, eigener Key, Hover und Klick) genau das
sind, was Bibliotheken schlecht können.

## Technik (Claudes Entscheidungen, von Josua bestätigt)

- **Web-App in TypeScript mit Vite.** Für die Oberfläche Svelte: klein, wenig Boilerplate.
- **Symbole aus der Musikschrift Bravura.** Sie folgt dem SMuFL-Standard und ist frei (SIL OFL). Daraus kommen
  Notenköpfe, Pausen, Fähnchen und der Schlagzeugschlüssel. Linien, Hälse und Balken zeichnen wir selbst.
- **Zwei Modi aus demselben Code:**
  - **Lokal** (`npm run dev`): Ein kleiner Zusatz im Vite-Server liest und schreibt Dateien in `library/`.
    Editor und Key-Editor sind sichtbar.
  - **Pages** (`npm run build`): Beim Bauen entsteht ein Inhaltsverzeichnis `library-index.json`. Die Seite ist
    nur zum Ansehen, der Editor ist ausgeblendet.
- **Urheberrecht:** Mit Noten öffentlich ist nur, was in `library/_eigene.json` steht. Alles andere liegt weder in Git noch auf
  Pages, dort steht nur `library/_platzhalter.json` (Titel, Interpret, Drummer, Tempo, Anzahl Takte), geschrieben von
  `npm run liste`. Ein vergessener Eintrag führt so zu einem Platzhalter, nie zu veröffentlichten fremden Noten.
- **Eigene Noten auf der öffentlichen Seite:** `library/_privat.json` enthält alle Beats verschlüsselt (gzip, AES-256-GCM, Schlüssel per
  PBKDF2-SHA256 mit einer Million Runden, `src/lib/tresor.ts`). Auf dem Mac liegt nur der abgeleitete Schlüssel in `.env.noten`, nicht in Git.
  Der Browser merkt sich ihn als nicht auslesbaren `CryptoKey` in IndexedDB. Alte Stände bleiben im Verlauf, ein neues Passwort schützt sie nicht.
- **Offline:** Ein Service Worker (`server/sw.js`) lädt die ganze Seite auf Vorrat. Online kommt immer zuerst das Netz.
- **Veröffentlichen:** Eine GitHub Action baut bei jedem Push auf `main` und stellt auf Pages bereit.
- **Später als Mac-App:** Mit Tauri verpackbar. Die Daten sind einfache Dateien, es gibt keine Datenbank und
  keine Abhängigkeit von GitHub.

## Daten

Alles liegt als Textdatei im Repository und ist ohne App lesbar.

```
library/
  key.json                     ← Haupt-Key
  Hihat-Beats/
    _ordner.json               ← optional: Reihenfolge, Anzeigename
    Rock Basic.beat.json
    Offene Hihat auf 4+.beat.json
  Fills/
    16tel/
      Tom-Runde.beat.json
  Songs/
    Seven Nation Army.pdf      ← aus Aered exportiert
```

**Notation Key** (`key.json`, Kopie in jedem Beat):

```json
{
  "format": 1,
  "instrumente": [
    { "id": "kick",  "name": "Kick",          "linie": -3, "kopf": "normal", "zeichen": null },
    { "id": "snare", "name": "Snare",         "linie": 1,  "kopf": "normal", "zeichen": null },
    { "id": "hh",    "name": "Closed Hi-hat", "linie": 5,  "kopf": "kreuz",  "zeichen": null },
    { "id": "hho",   "name": "Open Hi-hat",   "linie": 5,  "kopf": "kreuz",  "zeichen": "offen" }
  ]
}
```

- `linie`: Position im System in halben Zeilenabständen, `0` ist die mittlere Linie. Werte über und unter dem
  System sind erlaubt, dann mit Hilfslinien.
- `kopf`: `normal`, `kreuz`, `kreis`, `kreuz-kreis`, `dreieck`, `dreieck-leer`, `raute`, `raute-leer`, `schraeg`,
  `schraeg-leer` (wie die Spalten im Aered-Grid).
- `zeichen`: `offen` (o), `halboffen` (ø) oder `null`. Erweiterbar. Es steht immer oben, über den Balken.
- `akzent` an einer Note (freiwillig): `laut` (^, immer oben; pro Schlag nur eines) oder `leise` (Klammern um den Kopf).
- `stimme` in älteren Dateien wird ignoriert: Hände und Füsse sind eine Stimme, alle Hälse zeigen nach oben.
- `id` bleibt fest, auch wenn der Name geändert wird. Beats verweisen auf die `id`.

**Beat** (`*.beat.json`):

```json
{
  "format": 1,
  "titel": "Rock Basic",
  "taktart": [4, 4],
  "takte": 2,
  "key": { "…": "vollständige Kopie des Keys beim Schreiben" },
  "noten": [
    { "instrument": "hh",    "takt": 1, "start": "0" },
    { "instrument": "kick",  "takt": 1, "start": "0" },
    { "instrument": "snare", "takt": 1, "start": "1/4" }
  ],
  "notiz": ""
}
```

- `start` ist ein Bruch einer ganzen Note. Damit sind Triolen (`1/12`) exakt und es gibt keine Rundungsfehler.
- Gespeichert wird nur, wo geschlagen wird. `dauer` steht nur bei Noten, die ausdrücklich länger als eine Zählzeit
  klingen sollen (z. B. `"1/2"`). Kürzere `dauer` aus älteren Dateien werden beim Lesen ignoriert.
- Sind die Taktarten gemischt, steht statt `taktart` die Liste `"taktarten": [[4,4],[3,4]]`, ein Eintrag pro Takt.
- `"wiederholungen": [{"takt": 3, "takte": 2}]` (optional): Takt 3 und 4 wiederholen die zwei Takte davor. Solche
  Takte haben keine eigenen Noten und dieselbe Taktart wie ihr Original.
- `"zahl": true` an einer Note (freiwillig): Über diesem Schlag steht dauerhaft seine Zählzeit.
- `angaben` (freiwillig): was über einem Takt oder an seinen Taktstrichen steht, höchstens ein Eintrag pro Takt.
  `text` (Vers, Chorus …), `anfang: true` und `ende: 2` (Wiederholungszeichen; die Zahl sagt, wie oft gespielt wird),
  `klammer: [1]` (erster, zweiter … Durchgang), `ziel` (`segno`, `coda`), `sprung` (`zu-coda`, `fine`, `dc`, `dc-fine`,
  `dc-coda`, `ds`, `ds-fine`, `ds-coda`).
- `gabeln` (freiwillig): lauter und leiser werden, `{"art": "lauter", "von": {"takt": 1, "start": "0"}, "bis": {"takt": 2, "start": "3/4"}}`.
  Beide Enden sind Schläge und gehören dazu. `text` (freiwillig) ist eine kleine Notiz am Anfang, etwa «HiHat».
- `song` (freiwillig) macht einen Beat zum Song: `interpret` und `tempo` sind Pflicht, `drummer` und `transcriber` nicht.
- Pausen werden nicht gespeichert. Sie ergeben sich beim Zeichnen aus den Lücken, in denen nichts klingt.
- Ein Beat zeigt immer seine eigene `key`-Kopie, nie den Haupt-Key. Das garantiert das Anti-Ziel „alter Beat
  ändert sich“.
- **„Haupt-Key übernehmen“:** Die Kopie wird durch den Haupt-Key ersetzt, und Noten werden über ihre `id`
  zugeordnet. Fehlt eine `id` im Haupt-Key, bleibt das Instrument mit einem Warnhinweis in der Kopie. Es geht
  nichts verloren.
- „Weicht ab“ bedeutet: Kopie und Haupt-Key sind inhaltlich nicht gleich (Vergleich nach `id`).

## Schreibregeln

Schreiben und Darstellung sind getrennt: Ein Beat sagt nur, wo geschlagen wird. Wie das aussieht, bestimmen allein
diese Regeln (`src/lib/schreibregeln.ts`). Das Raster, mit dem geklickt wurde, hat keinen Einfluss.

1. Eine Note reicht bis zum nächsten Schlag, egal auf welchem Instrument, höchstens bis zum Ende ihrer Zählzeit.
2. Geht das nicht mit einer einzigen Note auf (bei 32teln), endet sie auf der wichtigsten Stelle dazwischen.
3. Liegt ein Schlag neben dem geraden Raster, ist es eine Triole: die grösste, in die alles passt. Eine Vierteltriole
   braucht ihren zweiten und dritten Schlag, sonst sind es Achteltriolen. Hat eine Triole mehrere Schläge, ist jeder nur ein
   Drittel lang: Achtel, Achtelpause, Achtel statt Viertel, Achtel (Entscheid vom 27.12.2026). So hängen alle am selben Balken.
4. Länger als eine Zählzeit wird eine Note nur, wenn sie mit einer so langen Notenlänge gesetzt wurde, und nur,
   solange bis zum nächsten Schlag Platz ist.
5. Pausen stehen nur, wo Hände und Füsse schweigen, möglichst gross, nie über eine Zählzeit hinaus.
6. Balken verbinden alles mit Fähnchen innerhalb einer Zählzeit oder Triole. Zweite und dritte Balken trennen eine 16tel-Triole
   von den Noten daneben.

Alle 16tel-Muster einer Zählzeit (`x` = Schlag, 8 = Achtel, 16 = 16tel, 8. = punktierte Achtel, 𝄽 = Pause davor):

| Muster | Schreibweise | Muster | Schreibweise | Muster | Schreibweise |
|---|---|---|---|---|---|
| `x...` | Viertel | `xxx.` | 16 16 8 | `.xx.` | 𝄽 16 8 |
| `xx..` | 16 8. | `x.xx` | 8 16 16 | `.x.x` | 𝄽 8 16 |
| `x.x.` | 8 8 | `xx.x` | 16 8 16 | `..xx` | 𝄽 16 16 |
| `x..x` | 8. 16 | `xxxx` | 16 16 16 16 | `.xxx` | 𝄽 16 16 16 |
| `.x..` | 𝄽 8. | `..x.` | 𝄽 8 | `...x` | 𝄽 16 |

## Notenbild

- Fünf Notenlinien, Schlagzeugschlüssel am Zeilenanfang, Taktart am Anfang und bei jedem Wechsel.
- **Jede Zeile füllt die ganze Breite.** Nur die letzte darf kürzer sein, wenn noch Takte hineinpassen. Innerhalb einer Zeile
  ist gleiche Zeit gleich breit, ein 2/4-Takt also halb so breit wie ein 4/4-Takt daneben.
- **x-Position einer Note** = Taktanfang + Taktinnenrand + `start × Breite pro ganze Note`. Die Breite pro ganze
  Note ergibt sich aus der Taktbreite und der Taktart. Für Taktstrich und Rand gibt es einen festen Abstand,
  der nicht von der Zeit abhängt.
- Die Breite skaliert mit dem Bildschirm. Wo vier Takte zu klein würden (unter 640 px, etwa auf dem Handy), stehen zwei in einer Zeile.
- **Hälse:** Alle zeigen nach oben, auch die der Füsse (Entscheid vom 27.12.2026). Was zusammen klingt, teilt sich einen Hals und
  einen Balken. So steht der ganze Rhythmus in einer Linie. Der Import liest weiterhin auch PDFs mit Hälsen nach unten.
- **Höhe:** Alle Hälse einer Zeile enden auf gleicher Höhe, dort liegt auch der oberste Balken. Die höchste Note der Zeile
  bestimmt sie. Das gilt auch für einzelne Noten mit Fähnchen, etwa die Bassdrum in einer Triole mit Klammer.
- **Balken** (Phase 5): Gruppiert wird nach Zählzeit, bei 4/4 pro Viertel, bei 6/8 pro punktierter Viertel. Bis
  dahin gibt es Fähnchen.
- **Pausen:** Eine Pause steht nur dort, wo nichts klingt, möglichst gross, aber nicht über eine Zählzeit hinaus.

- **Über den Noten:** Zuunterst stehen die Zählzeiten, genau über dem Hals der Note, darüber Notiz, Segno und Coda (am Taktanfang) und Sprünge (am
  Taktende), zuoberst die Klammern. Notizen, Segno und Coda einer Zeile stehen auf gleicher Höhe, die Anzahl («8×») links vom
  Taktstrich daneben. Notizen sind im Export rund 9 Punkt gross. Alles sitzt so tief wie möglich und rückt nur hoch, wenn es sich in die Quere
  kommt. Nur Zeilen, über denen etwas steht, werden höher.
- **Ablauf:** Vor D.S., D.C. und nach Fine steht ein Doppelstrich, die Coda unterbricht die Zeile nicht.
- **4 Plätze pro Zeile, im Editor 3:** Takte bis 5/4 belegen einen Platz, längere so viele, wie sie ganze Noten lang sind.
  12/8 und 16/8 stehen darum zu zweit. Hat ein Beat nur Takte bis 2/4, stehen acht in einer Zeile.
- **Ein Wiederholungszeichen für zwei Takte ist so breit wie ein Takt** (Entscheid vom 27.12.2026), überall.

## A4-Export

Songs lassen sich als PDF herunterladen, auch auf der Webseite. Seite 1: Titel gross in der Mitte, darunter der
Interpret, links «Viertelnote = Tempo», rechts Drummer und Transcriber (nur wenn angegeben). Unten steht «1/4».
Die Notiz zum Song steht unter dem Tempo. Über dem Schlüssel jeder Zeile steht dünn die Nummer ihres ersten Takts.
Gezählt wird, wie gespielt wird (`src/lib/ablauf.ts`): Wiederholungen, Klammern und Sprünge zur Coda zählen mit. Der Editor zeigt dieselben Nummern. 4 Takte füllen die Seitenbreite.
In der Bibliothek zeigt ein Song diese Blätter klein nebeneinander, ein Klick zeigt sie gross. `src/lib/blatt.ts` verteilt
den Song auf Seiten, Vorschau und Export zeichnen beide genau das. Die Schrift für Titel und Interpret steht in den Einstellungen. Alles ist als Form gezeichnet,
auch die Buchstaben; Text im PDF lässt sich darum nicht markieren.
Notizen mit dem Stift (`src/lib/notizen.ts`): Züge, die kurz nacheinander (1,5 Sekunden) und nahe beieinander entstehen, sind eine Notiz. Sie kennt
alle Takte, die ihre Tinte berührt, und deren Lage zueinander. Ändert sich der Song, werden die Takte wiedergesucht. Stehen alle noch gleich zueinander,
wandert die Notiz als Ganzes mit. Sonst (Zeilenumbruch dazwischen, Takt gelöscht, anderes Blatt, oder unter gleichen Takten nicht eindeutig, welcher neu
ist) verschwindet sie von den Noten und kommt unter «zu prüfen»: Ein Zeichen beim nächsten Takt zeigt sie mit den Noten von damals, dann legt man sie neu
hin oder löscht sie. Passt der Song später wieder, kommt sie von selbst zurück. Notizen werden nie verformt, und es wird nie geraten.
Dafür liegt der Stand des Songs bei den Notizen, nur in diesem Browser (IndexedDB) und in der gesicherten Datei, nie auf GitHub.
Auch einen umbenannten oder verschobenen Song erkennt die Seite an seinen Takten wieder.
Beim Spielen ist jedes Umblättern eines zu viel. Fällt dafür ein Blatt weg, rücken die Zeilen darum bis auf 2 Punkt zusammen und die Noten werden bis
auf 88 % kleiner. Die Takte werden im gleichen Mass gestreckt und füllen weiter die Blattbreite (`weit` in `notenbild.ts`).
Ein Kapitel ist zugleich eine Setliste: Die Grossansicht läuft über das Songende hinaus zum nächsten Song des Kapitels. Jeder Song
beginnt auf einem neuen Bildschirm, darum bleibt im Querformat manchmal eine Hälfte leer. Übersprungen werden Beats, PDFs, Unterkapitel und gesperrte
Songs. Eigene Setlisten mit Verweisen gibt es bewusst noch nicht; nötig wären sie, sobald derselbe Song in mehreren Programmen steht.
Im PDF liegt der Song zusätzlich als Anhang `drum-notebook.beat.json`.

## Einstellungen

- **Darstellung:** Hell, Dunkel oder wie das Gerät. Gilt pro Gerät (localStorage), auch auf der Webseite. Dunkel wird nur die
  Umgebung: Alles mit der Klasse `.weiss` (Takte, Blätter) behält die hellen Farben, der Ausdruck ebenso.
- **Schrift für Titel und Interpret:** acht freie Schriften (`src/lib/schriften.ts`), getrennt wählbar, für alle Songs.
  Die Wahl liegt in `library/einstellungen.json`, damit die Webseite dieselbe zeigt. Schriften vom Gerät gibt es bewusst nicht:
  Der Browser gibt die Schriftdatei meist nicht her, das PDF braucht sie aber, und auf anderen Geräten fehlt die Schrift.

- **Tastenkürzel:** `src/lib/tasten.ts` kennt alle Aktionen mit ihrem Standard. Geänderte liegen im localStorage, gelten also pro
  Gerät. ⌘ und Ctrl zählen gleich. Mausaktionen und das Halten von ⌘ sind fest.

## PDF-Import

Läuft ganz im Browser, nichts wird verschickt. Der Weg einer Datei:

1. **Eigenes PDF:** Der Anhang enthält die Noten, sie kommen unverändert zurück.
2. **PDF aus einem Notenprogramm** (`pdflesen.ts`): Linien, Balken und Umrisse kommen direkt aus dem PDF.
3. **Scan, Foto oder nicht deutbares PDF** (`bildlesen.ts`): Die Seite wird gerade gestellt, geschärft und in dieselben
   Teile zerlegt. `einlesen.ts` entscheidet pro Seite und nimmt das bessere Ergebnis.

Danach ist alles gleich: `notenformen.ts` vergleicht jede Form mit Vorlagen (12 × 12 Felder), unabhängig von der Schrift.
`notenerkennung.ts` setzt Köpfe, Hälse, Balken, Taktstriche und Text zu Takten zusammen. `rhythmus.ts` sucht für jeden
Takt die Einsätze, die am besten aufgehen. Geht ein Takt nicht sicher auf, steht er im Editor zum Prüfen; diese Liste
liegt nur im Browser. Köpfe auf Plätzen, die der Key nicht kennt, werden im Key des Songs neue Instrumente.

**Grenzen:** Text wird auf Scans nicht gelesen. Handsatz (R/L), Vorschlagsnoten und Wirbelstriche fallen weg. Handschriftliche
Noten sind nicht vorgesehen. Eine Garantie für fehlerfreies Lesen gibt es nicht.

## Editor

```
 [𝅝][𝅗𝅥][♩][♪][𝅘𝅥𝅯][𝅘𝅥𝅰] [3]        ⚠ Key weicht ab · [Haupt-Key übernehmen]
 Titel [Rock Basic   ]  Taktart [4/4]  [+ Takt] [− Takt]              [Speichern]
 ┌──────────┬──────────┬──────────┬──────────┐
 │ Takt 1   │ Takt 2   │ Takt 3   │ Takt 4   │
 ├──────────┼──────────┼──────────┴──────────┘
 │ Takt 5   │ Takt 6   │
 └──────────┴──────────┘
```

- **Raster-Knöpfe:** von der ganzen Note bis zur 32tel, dazu ein Triolen-Schalter. Der aktive Knopf ist
  ausgegraut. Er bestimmt nur, wo Noten einrasten. Halbe und Ganze (und alles über einer Zählzeit) klingen zusätzlich lang.
- **Hover:** Die Mausposition rastet auf Raster-Schritt und Linie ein. Dort erscheint eine halbtransparente Note
  mit dem Notenkopf des Instruments für diese Linie.
- **Klick auf eine leere Stelle:** Setzt das erste Instrument des Keys auf dieser Linie.
- **Klick auf eine bestehende Note:** Wechselt zum nächsten Instrument auf derselben Linie, z. B.
  Snare → Rimshot → Cross Stick. Nach dem letzten wird die Note gelöscht.
- **Rechtsklick auf eine Note:** Setzt einen Akzent: `^` für laut, dann `( )` für leise, dann wieder ohne.
- **Alt-Klick:** Löscht die Note sofort.
- **Flam:** F macht aus der Note unter der Maus (oder aus der Auswahl) einen Flam, nochmals F entfernt ihn. In der Datei steht
  `flam: true` bei der Note. Gezeichnet wird eine kleine Achtel mit Strich durch den Hals, links von der Hauptnote, mit demselben
  Kopf und auf derselben Linie. Der Bindebogen fehlt mit Absicht, in Schlagzeugnoten ist er nicht nötig. Die Abstände der
  Schläge bleiben gleich, nur nach einem Wiederholungszeichen bekommt der Flam zusätzlich Platz.
- **Choke:** C setzt bei der Note unter der Maus (oder bei der Auswahl) einen Choke, nochmals C entfernt ihn. Für die Auswahl gibt es
  auch einen Knopf. Er geht bei jedem Instrument. In der Datei steht `choke: true` bei der Note. Gezeichnet wird ein Apostroph rechts
  über dem Kopf, das übliche Zeichen für «anschlagen und sofort mit der Hand abstoppen». Er verschiebt nichts. Der Import aus
  fremden PDFs erkennt ihn nicht.
- **Rückgängig/Wiederherstellen:** ⌘Z / ⇧⌘Z.
- **Auswahl:** Ziehen mit der linken Maustaste wählt Noten und Wiederholungen aus, die Löschtaste entfernt sie, Esc
  oder ein Klick hebt die Auswahl auf.
- **Kopieren:** ⌘C kopiert die ausgewählten Noten, ⌘V fügt sie dort ein, wohin die Maus zeigt: Die erste Note rastet
  auf der gewählten Notenlänge ein, der Rest behält seinen Abstand. Vorhandene Noten bleiben, fehlende Takte kommen
  dazu. Solange ⌘ gedrückt ist, zeigt das Notenbild das Ergebnis mit den neuen Noten in Blau, auch ein Klick fügt dann ein. Das geht auch von einem Beat in einen anderen. Wiederholungszeichen werden nicht mitkopiert.
- **Gewählter Takt:** Ein Klick auf «Takt 2» über den Noten oder in den Takt wählt ihn. Die Taktart gilt nur für
  diesen Takt, «Alle Takte» überträgt sie auf den ganzen Beat.
- **Wiederholung (1 oder 2 Takte):** Sie kommt direkt nach dem gewählten Takt, das Zeichen ist danach gewählt. Vorhandene Takte bleiben,
  auch leere, und rücken weiter. Zwei Takte bleiben immer in derselben Zeile und rücken dafür notfalls zusammen. Rechtsklick löscht.
- **Leiste:** Sie steht über der Zeile mit dem gewählten Takt. Beim Wechsel bleibt die angeklickte Zeile unter der Maus.
- **Takte:** «+» fügt nach dem gewählten Takt einen leeren ein, «−» entfernt den gewählten.
- **Zweite Zeile der Leiste:** gilt für den gewählten Takt: Taktart, Takte, Wiederholungen, Klammern, Sprünge und Notiz.
  Fehlt für einen Sprung etwas (z. B. das Segno zu D.S.), steht es daneben. Speichern geht trotzdem.
- **Zählzeiten einblenden:** Mit einer Auswahl blendet der Knopf die Zählzeiten dauerhaft ein, nur dort, wo eine Note steht.
- **Zählzeiten:** Über den Noten steht die Zählung zur gewählten Notenlänge (1 + 2 +, 1 e + a, Triolen 1 + a).
  Positionen ohne eigene Silbe, etwa 32tel dazwischen, zeigen einen Punkt.
- **Löschen hinterlässt keine Spur:** Danach sieht alles aus, als wäre die Note nie da gewesen.

**Key-Editor:** Ein eigenes Grid wie in Aered. Zeilen sind Instrumente, die Spaltengruppen sind Linie, Notenkopf
und Zeichen. Man kann Instrumente hinzufügen, umbenennen und sortieren. Gespeichert wird in
`library/key.json`.

## Bibliothek-Ansicht

- **Links:** der Ordnerbaum, ganz unten Notation Key und Einstellungen.
- **Rechts:** die Seite des gewählten Ordners, mit Titel, Unterordnern als Kapitel-Links, allen Beats gerendert
  untereinander und PDFs als Vorschaubild der ersten Seite (pdf.js). Ein Klick auf ein PDF öffnet es.
- **Schalter „Unterkapitel einblenden“:** zeigt alles darunter fortlaufend wie ein Buch.
- **Reihenfolge:** steht in `_ordner.json`, im lokalen Modus per Ziehen änderbar. Nicht aufgeführte Einträge
  folgen alphabetisch.
- **Lokal zusätzlich:** neuer Ordner, neuer Beat, umbenennen, verschieben, PDF importieren (Knopf oder hineinziehen).

## Präzisierungen nach der Prüfung (Claudes Entscheidungen, von Josua noch zu prüfen)

- **Akkorde:** Gleichzeitige Noten bilden einen Akkord mit einem Hals und *einer* Länge. Die
  zuletzt gesetzte Note bestimmt, ob der ganze Akkord länger als eine Zählzeit klingt. Noten auf benachbarten Linien werden wie üblich seitlich versetzt.
- **Punktierte Noten:** Es gibt einen Punkt-Schalter neben dem Triolen-Schalter (z. B. punktierte Achtel =
  `3/16`). Haltebögen gibt es nicht, im Schlagzeug fast nie nötig. Eine Note, die über eine Zählzeit
  hinausgeht, wird so gezeichnet, wie sie ist.
- **Triolen und gerade Noten** dürfen sich im selben Takt mischen; das Raster ist jederzeit umschaltbar.
  Quintolen und andere Gruppen gibt es nicht in v1. Die Triolenklammer kommt in Phase 5, bis dahin eine „3“
  über der Gruppe.
- **Kleine Bildschirme:** 4 Takte pro Zeile bleiben. Unterschreitet die Zeile eine Mindestbreite (ca. 900 px),
  scrollt sie waagrecht, statt Noten zu überlappen. Das Hauptgerät zum Üben ist das iPad quer.
- **Key-Kopie in jedem Beat:** Die paar KB pro Beat sind gewollt, es gibt keine Verweise.
- **„Haupt-Key übernehmen“:** Hat ein Instrument im Haupt-Key eine andere Linie, oder einen anderen Notenkopf, ändert
  sich die Note entsprechend. Genau das zeigt die Vorschau vorher, mit den betroffenen Noten in Rot und ihren Takten.
  Ändert sich an den Noten nichts, steht das dort, samt den geänderten Instrumenten.
  Instrumente, die es im Haupt-Key nicht mehr gibt, bleiben mit Warnhinweis und lassen sich danach einzeln
  löschen.
- **Grösse:** Ausgelegt auf einige hundert Beats und Dutzende PDFs. Beats und PDF-Vorschauen werden erst
  gezeichnet, wenn sie in Sicht kommen.
- **Dateien verschieben:** Nichts verweist über einen Pfad auf eine Datei, deshalb gibt es nichts nachzuführen.
  Überschreiben wird nie stillschweigend gemacht, bei gleichem Namen fragt die App nach.

## Entscheidungen beim Bauen

- **Bravura als Pfade:** Die rund 50 benötigten Symbole liegen als SVG-Pfade in `src/lib/glyphen.ts`, die Schrift
  selbst wird nicht geladen.
- **Instrumente ohne Linie** (`"linie": null`) sind im Key vorhanden, aber nicht benutzt, wie die grauen Zeilen in Aered.
- **Halbe und ganze Noten:** Sie sehen aus wie Viertel, mit ausgefülltem Kopf und Hals (Wunsch vom 29.12.2026). Am Schlagzeug
  klingt ein Schlag ohnehin aus. Wie lange er dauert, sieht man am Abstand und daran, dass keine Pause folgt.
- **Leerer Takt:** Er zeigt eine ganze Pause.
- **Triolenklammer:** Hängen mindestens zwei Schläge der Triole am selben Balken, steht nur die «3» über ihrer Mitte, auch wenn
  am Rand eine Pause steht (Entscheid vom 29.12.2026). Die Klammer bleibt, wo kein Balken zeigt, was dazugehört: bei
  Vierteltriolen und bei einem einzelnen Schlag. Klammer und Ziffer richten sich nach den Hälsen.
- **Lauter und leiser (Gabeln):** Sie beginnen am linken Rand des ersten Notenkopfs und enden am rechten des letzten, 1,5 Zwischenräume
  offen. Nach einem Zeilenumbruch gehen sie so weit offen weiter, wie sie aufgehört haben. Sie stehen über den Noten, wie alles
  andere auch (Wunsch vom 29.12.2026); sonst ist bei Instrumenten unter dem System üblich. Fallen Noten am Rand weg, wird die
  Gabel kürzer. Lautstärken wie p oder f gibt es bewusst nicht.
- **Editor vergrössert:** Der Ordnerbaum ist im Editor ausgeblendet und die Noten sind grösser, damit sich die Linien
  gut treffen lassen. Es stehen höchstens 3 Takte pro Zeile (Übersicht: 4), auf schmalen Bildschirmen scrollt die Zeile.
- **Titel = Dateiname:** Ein geänderter Titel benennt beim Speichern auch die Datei um (`/` wird zu `-`).
- **Reihenfolge im Key** bestimmt, welches Instrument der erste Klick auf eine Linie setzt.
- **Automatisch speichern:** Der Editor speichert kurz nach jeder Änderung. Solange bei einem Song Interpret oder Tempo
  fehlt, wartet er. Der Titel benennt die Datei erst um, wenn das Feld verlassen wird. Der Notation Key hat weiterhin
  einen Knopf, weil er für alle neuen Beats gilt.
- **Löschen** verschiebt nach `library/.papierkorb/`.

## Was der Bauende selbst entscheidet

- genaue Masse (Taktinnenrand, Abstände), Farben, Schriftgrössen,
- Bravura laden: eingebettet oder als Datei,
- Aufteilung in Komponenten und Tests (der Zeichner wird mit Beispiel-Beats und Bildvergleich getestet),
- wie Dateinamen bereinigt werden (Umlaute erlaubt, `/` nicht).
