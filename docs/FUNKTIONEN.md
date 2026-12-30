# Funktionen

Alles hier ist gebaut (Phasen 0–5). Details in [DESIGN.md](DESIGN.md).

| Bereich | Funktion | Beschreibung |
|---|---|---|
| Bibliothek | Ordner = Kapitel | Beliebig tief verschachtelt. Ein Ordner ist eine Seite im Notenheft. |
| Bibliothek | Beats untereinander | Alle Beats eines Ordners erscheinen gerendert, ohne eine Datei zu öffnen. |
| Bibliothek | PDF importieren | Macht aus PDFs, Scans und Fotos Songs zum Bearbeiten. Unsichere Takte zeigt der Editor an. PDFs, die schon im Ordner liegen, lassen sich ebenso übertragen. |
| Bibliothek | Ordnen | Kapitel und Beats anlegen, umbenennen, verschieben, per Ziehen sortieren, in den Papierkorb legen (nur lokal). |
| Notenbild | Proportionale Abstände | Gleiche Notenlänge bedeutet gleiche Breite, für ein Gefühl für die Pausen. |
| Notenbild | 4 Takte pro Zeile | Beliebig viele Takte, in Übersicht und Export 4 pro Zeile, im Editor 3. Lange Takte wie 12/8 oder 16/8 stehen zu zweit, reine 2/4 zu acht. Eine 2-Takt-Wiederholung ist so breit wie ein Takt. |
| Notenbild | Feste Schreibregeln | Das Notenbild ergibt sich nur daraus, wo geschlagen wird, nicht aus dem Raster beim Schreiben. |
| Notenbild | Balken, Pausen, Triolen | Balken pro Zählzeit, alle Hälse nach oben und pro Zeile gleich hoch, automatische Pausen, Triolen mit Ziffer, ohne Balken auch mit Klammer. |
| Editor | Raster-Knöpfe | Notenlängen mit Notensymbol, der aktive Knopf ist ausgegraut, Schalter für Triole und Punkt. |
| Editor | Hover und Klick | Hovern zeigt eine Vorschau, ein Klick setzt die Note, ein weiterer Klick wechselt das Instrument auf derselben Linie. |
| Editor | Akzente | Rechtsklick auf eine Note: `^` für laut, `( )` für leise, dann wieder ohne. |
| Editor | Flam | Maus auf eine Note und F drücken: kleine durchgestrichene Vorschlagsnote davor. Nochmals F entfernt sie. Geht auch für eine Auswahl. |
| Editor | Choke | Maus auf eine Note und C drücken, oder Noten auswählen und den Knopf: Apostroph hinter dem Kopf, also anschlagen und sofort mit der Hand abstoppen. Nochmals C entfernt ihn. |
| Editor | Lauter und leiser | Noten auswählen, dann Knopf oder `<` und `>`: Die Gabel steht über diesen Noten, auch über Takte und Zeilen hinweg. Nochmals drücken oder Rechtsklick auf die Gabel entfernt sie. Im Feld daneben steht eine kleine Notiz dazu, etwa «HiHat». Ein Klick auf die Gabel wählt sie wieder an. |
| Editor | Auswahl | Mit der Maus über Noten ziehen, mit der Löschtaste entfernen. |
| Editor | Kopieren | Auswahl mit ⌘C kopieren, auf eine Stelle zeigen, mit ⌘V einfügen, auch in einem anderen Beat. |
| Editor | Taktart pro Takt | Jeder Takt hat seine eigene Taktart, auf Wunsch für alle übernehmen. |
| Editor | Wiederholungen | Zeichen für 1 oder 2 Takte Wiederholung per Knopf, direkt nach dem gewählten Takt. |
| Editor | Zählzeiten | Zählung über den Noten, passend zur gewählten Notenlänge. Mit «Zählzeiten einblenden» bleiben sie über ausgewählten Noten dauerhaft stehen. |
| Editor | Notiz pro Takt | Freitext wie Vers oder Chorus, direkt über dem Takt, auch im Export. |
| Editor | Ablauf | Wiederholungszeichen mit Anzahl, Klammern 1. und 2., Segno, Coda, Fine, D.C. und D.S. mit al Fine und al Coda. |
| Songs | Angaben | Titel, Interpret und Tempo sind Pflicht, Drummer und Transcriber freiwillig. |
| Songs | Blätter | In der Bibliothek erscheinen Songs als kleine A4-Seiten, ein Klick zeigt sie bildschirmfüllend: ein ganzes Blatt im Hochformat, zwei nebeneinander im Querformat. Blättern mit Wischen, Pfeiltasten oder Mausrad, Zoomen mit zwei Fingern, Doppelklick oder +/-. |
| Songs | Notizen mit dem Stift | In der Grossansicht schreibt der Apple Pencil direkt aufs Blatt, der Finger blättert weiter. Drei Farben, Radierer, Rückgängig und Ausblenden. Mit der Maus geht es über den Knopf «Notizen». Ändert sich der Song, wandert eine Notiz als Ganzes mit ihren Takten mit. Passt sie nicht mehr sicher, steht dort ein «?»: Antippen zeigt sie mit den alten Noten, zum neu Hinlegen oder Löschen. Sie liegen nur auf diesem Gerät, in den Einstellungen lassen sie sich als Datei sichern und laden. |
| Songs | Blätter sparen | Passt ein Song mit etwas engeren Zeilen und höchstens 12 % kleineren Noten auf ein Blatt weniger, wird er so gesetzt, in der Vorschau und im PDF. |
| Bibliothek | Suche | Findet Kapitel, Songs und Beats nach Name, Interpret, Drummer und Kapitel, auch ohne Akzente und Bindestriche. Ein Treffer öffnet das Kapitel an der richtigen Stelle. |
| Songs | Kapitel durchspielen | «Durchspielen» oder ein Tipp auf ein Blatt zeigt alle Songs des Kapitels gross hintereinander, in der Reihenfolge des Kapitels. Auf dem letzten Blatt steht, was als Nächstes kommt, über die Songliste geht es direkt zu einem Song. Der Bildschirm bleibt dabei an, soweit das Gerät es zulässt. |
| Editor | Automatisch speichern | Kurz nach jeder Änderung, ohne Knopf. |
| Songs | Export | A4-PDF mit Titelkopf, Tempo und Seitenzahl. Über jeder Zeile steht die Nummer ihres ersten Takts, Wiederholungen mitgezählt. Es enthält auch die Noten selbst und lässt sich darum ohne Verlust wieder importieren. |
| Key | Notation Key als Grid | Linie, Notenkopf und Zeichen pro Instrument, erweiterbar. |
| Key | Kopie pro Beat | Alte Beats ändern sich nie von selbst. Ein Hinweis erscheint bei Abweichung, „Haupt-Key übernehmen“ mit einem Klick, die Änderungen sind vorher rot. Noten, deren Instrument im Key fehlt, sind im Editor rot und lassen sich ersetzen oder löschen. |
| Einstellungen | Dark Mode | Hell, Dunkel oder wie das Gerät. Takte und Blätter bleiben weiss. |
| Einstellungen | Schrift | Acht Schriften für Titel und Interpret, getrennt wählbar, gleich in Vorschau und PDF. |
| Einstellungen | Tastenkürzel | Alle Kürzel des Editors ändern oder zurücksetzen. Doppelte und vom Browser belegte werden abgelehnt. |
| Veröffentlichen | GitHub Pages | Ansehen überall, schreiben lokal am Mac, ein Push veröffentlicht. |
