// Legt das Passwort für die verschlüsselten Noten fest: `npm run passwort`.
import { fileURLToPath } from 'node:url';
import { Library } from '../server/dateien.ts';
import { hatPasswort, schreibeTresor, setzePasswort } from '../server/schluessel.ts';
import { MINDESTLAENGE, normal } from '../src/lib/tresor.ts';

const { stdin, stdout } = process;
if (!stdin.isTTY) {
  console.error('Bitte direkt im Terminal ausführen.');
  process.exit(1);
}
/** Zeigt beim Tippen nichts an. */
const frage = (text: string) => new Promise<string>((fertig) => {
  let eingabe = '';
  stdout.write(text);
  stdin.setRawMode(true).setEncoding('utf8').resume();
  const lies = (stueck: string) => {
    for (const z of stueck) {
      if (z === '\u0003') { stdout.write('\nAbgebrochen, nichts geändert.\n'); process.exit(1); }
      if (z === '\r' || z === '\n') {
        stdin.off('data', lies).setRawMode(false).pause();
        stdout.write('\n');
        return fertig(eingabe);
      }
      if (z === '\u007f' || z === '\b') eingabe = [...eingabe].slice(0, -1).join('');
      else if (z >= ' ') eingabe += z;
    }
  };
  stdin.on('data', lies);
});

const projekt = fileURLToPath(new URL('..', import.meta.url));
console.log(`Passwort für deine Noten auf der öffentlichen Seite. Mindestens ${MINDESTLAENGE} Zeichen, am besten fünf zufällige Wörter.`);
if (await hatPasswort(projekt)) console.log('Es gibt schon eines. Mit einem neuen musst du auf allen Geräten neu entsperren.');
console.log('Beim Tippen siehst du nichts, das ist richtig so.\n');
const eins = await frage('Passwort: ');
if (normal(eins).length < MINDESTLAENGE) {
  console.error(`Zu kurz, es braucht mindestens ${MINDESTLAENGE} Zeichen. Nichts geändert.`);
  process.exit(1);
}
if (normal(await frage('Noch einmal: ')) !== normal(eins)) {
  console.error('Die beiden sind nicht gleich. Nichts geändert.');
  process.exit(1);
}
await setzePasswort(projekt, eins);
await schreibeTresor(projekt, new Library(fileURLToPath(new URL('../library', import.meta.url))));
console.log('\nGespeichert. Auf die Seite kommen die Noten mit «npm run veroeffentlichen».');
