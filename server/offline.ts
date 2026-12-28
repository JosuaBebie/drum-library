import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Braucht nur der Editor (PDF einlesen) oder kommt in Titeln nie vor. */
const UNNOETIG = /pdf\.worker|\/(pdf|pdflesen|einlesen)-[^/]*\.js$|cyrillic|devanagari|vietnamese|\.woff$|\.txt$|drum-notebook\.png$/;

/** Schreibt den Service Worker mit der Liste aller Dateien, die offline da sein müssen. */
export async function schreibeOffline(ziel: string) {
  const dateien = (await readdir(ziel, { recursive: true, withFileTypes: true }))
    .filter((d) => d.isFile())
    .map((d) => path.relative(ziel, path.join(d.parentPath, d.name)).split(path.sep).join('/'))
    .filter((d) => !['sw.js', 'version.json'].includes(d) && !UNNOETIG.test(`/${d}`)).sort();
  const vorlage = await readFile(fileURLToPath(new URL('./sw.js', import.meta.url)), 'utf8');
  const hash = createHash('sha256').update(vorlage);
  for (const d of dateien) hash.update(d).update(await readFile(path.join(ziel, d)));
  const version = hash.digest('hex').slice(0, 16);
  await writeFile(path.join(ziel, 'version.json'), JSON.stringify(version));
  const adressen = [...dateien, 'version.json'].map((d) => d.split('/').map(encodeURIComponent).join('/'));
  await writeFile(path.join(ziel, 'sw.js'), vorlage.replace("'__VERSION__'", () => JSON.stringify(version)).replace('__DATEIEN__', () => JSON.stringify(adressen)));
}
