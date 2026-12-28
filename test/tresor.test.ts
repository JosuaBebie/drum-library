import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Library } from '../server/dateien.ts';
import { schreibeOffline } from '../server/offline.ts';
import { schreibeTresor, setzePasswort } from '../server/schluessel.ts';
import { neuerBeat, schreibeBeat } from '../src/lib/modell.ts';
import { alsSchluessel, leiteAb, oeffne, type Tresor } from '../src/lib/tresor.ts';

const beat = (titel: string) => schreibeBeat(neuerBeat(titel, { format: 1, instrumente: [] }));

describe('Verschlüsselte Noten', () => {
  it('lassen sich nur mit dem Passwort öffnen', async () => {
    const projekt = await mkdtemp(path.join(tmpdir(), 'tresor-'));
    const lib = new Library(path.join(projekt, 'library'));
    await mkdir(path.join(projekt, 'library/Songs'), { recursive: true });
    await lib.schreibe('Songs/Geheim.beat.json', beat('Streng geheimer Titel'), true);
    expect(await schreibeTresor(projekt, lib)).toBe('fehlt');

    await setzePasswort(projekt, 'grün Wolke  Pedal Tisch', 1000);
    const env = path.join(projekt, '.env.noten');
    expect((await stat(env)).mode & 0o777).toBe(0o600);
    expect(await readFile(env, 'utf8')).not.toContain('Wolke');
    expect(await schreibeTresor(projekt, lib)).toBe('neu');
    expect(await schreibeTresor(projekt, lib)).toBe('gleich');

    const datei = path.join(projekt, 'library/_privat.json');
    const text = await readFile(datei, 'utf8');
    expect(text).not.toMatch(/Songs|Geheim|geheim/);
    const tresor: Tresor = JSON.parse(text);
    const mit = async (passwort: string) => oeffne(tresor, await alsSchluessel(await leiteAb(passwort, tresor.salz, tresor.runden)));
    // Umlaut anders kodiert und Leerschläge am Rand: dasselbe Passwort.
    const inhalt = await mit(' grün Wolke Pedal Tisch '.normalize('NFD'));
    expect(inhalt.baum[0].kinder![0].pfad).toBe('Songs/Geheim.beat.json');
    expect(inhalt.beats['Songs/Geheim.beat.json']).toEqual(JSON.parse(beat('Streng geheimer Titel')));
    await expect(mit('grün Wolke Pedal Stuhl')).rejects.toThrow();

    await lib.schreibe('Songs/Geheim.beat.json', beat('Neu'), false);
    expect(await schreibeTresor(projekt, lib)).toBe('neu');
    expect(JSON.parse(await readFile(datei, 'utf8')).iv).not.toBe(tresor.iv);
  });
  it('Offline-Liste nennt alles Nötige und ändert ihre Version mit dem Inhalt', async () => {
    const ziel = await mkdtemp(path.join(tmpdir(), 'dist-'));
    await mkdir(path.join(ziel, 'assets'));
    for (const d of ['index.html', 'privat.json', 'assets/index-a.js', 'assets/pdf.worker.min-b.mjs', "Ain't & Co.json"]) await writeFile(path.join(ziel, d), '1');
    await schreibeOffline(ziel);
    const eins = await readFile(path.join(ziel, 'sw.js'), 'utf8');
    expect(eins).toContain(`["Ain't%20%26%20Co.json","assets/index-a.js","index.html","privat.json","version.json"]`);
    expect(eins).not.toContain('__');
    await schreibeOffline(ziel);
    expect(await readFile(path.join(ziel, 'sw.js'), 'utf8')).toBe(eins);
    await writeFile(path.join(ziel, 'privat.json'), '2');
    await schreibeOffline(ziel);
    expect(await readFile(path.join(ziel, 'sw.js'), 'utf8')).not.toBe(eins);
  });
});
