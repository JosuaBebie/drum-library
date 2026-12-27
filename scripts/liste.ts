// Schreibt die öffentliche Liste neu: `npm run liste`. Fremde Noten bleiben auf diesem Gerät.
import { fileURLToPath } from 'node:url';
import { Library } from '../server/dateien.ts';

const { eigene, platzhalter } = await new Library(fileURLToPath(new URL('../library', import.meta.url))).schreibeListe();
console.log(['Ganz öffentlich:', ...eigene, '', 'Nur als Platzhalter:', ...platzhalter].join('\n'));
