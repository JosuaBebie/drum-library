// Schreibt die öffentliche Songliste neu: `npm run songliste`. Die Noten selbst bleiben auf diesem Gerät.
import { fileURLToPath } from 'node:url';
import { Library } from '../server/dateien.ts';

const n = await new Library(fileURLToPath(new URL('../library', import.meta.url))).schreibeSongliste();
console.log(`${n} ${n === 1 ? 'Song' : 'Songs'} in der öffentlichen Liste`);
