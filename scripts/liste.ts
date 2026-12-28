// Bereitet die Library fürs Veröffentlichen vor: `npm run liste`. Fremde Noten kommen nur verschlüsselt mit.
import { fileURLToPath } from 'node:url';
import { Library } from '../server/dateien.ts';
import { schreibeTresor } from '../server/schluessel.ts';

const projekt = fileURLToPath(new URL('..', import.meta.url));
const lib = new Library(fileURLToPath(new URL('../library', import.meta.url)));
const { eigene, platzhalter } = await lib.schreibeListe();
const tresor = await schreibeTresor(projekt, lib);
console.log(['Ganz öffentlich:', ...eigene, '', 'Nur als Platzhalter:', ...platzhalter, '',
  { fehlt: 'Verschlüsselte Noten: noch kein Passwort, leg eines fest mit «npm run passwort»', gleich: 'Verschlüsselte Noten: unverändert', neu: 'Verschlüsselte Noten: neu geschrieben' }[tresor]].join('\n'));
