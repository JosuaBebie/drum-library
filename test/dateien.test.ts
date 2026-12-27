import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Library } from '../server/dateien.ts';
import { neuerBeat, schreibeBeat } from '../src/lib/modell.ts';
import { saubererName } from '../src/lib/pfade.ts';

const inhalt = schreibeBeat(neuerBeat('A', { format: 1, instrumente: [] }));
let wurzel: string, lib: Library;
beforeEach(async () => {
  wurzel = await mkdtemp(path.join(tmpdir(), 'drum-'));
  lib = new Library(wurzel);
});

describe('Library auf der Platte', () => {
  it('lässt keinen Pfad aus dem Ordner hinaus', () => {
    for (const p of ['../x', 'a/../../x', '/etc', 'a//b', '.papierkorb', '_ordner.json', 'a\\b']) expect(() => lib.ort(p), p).toThrow();
  });
  it('überschreibt nie stillschweigend', async () => {
    await lib.schreibe('A.beat.json', inhalt, true);
    await expect(lib.schreibe('A.beat.json', inhalt, true)).rejects.toThrow(/gibt es hier schon/);
    await lib.schreibe('B.beat.json', inhalt, true);
    await expect(lib.verschiebe('A.beat.json', 'B.beat.json')).rejects.toThrow(/gibt es dort schon/);
  });
  it('speichert nur Gültiges', async () => {
    await expect(lib.schreibe('A.beat.json', '{}', true)).rejects.toThrow(/Nicht gespeichert/);
    await expect(lib.schreibe('A.txt', inhalt, true)).rejects.toThrow();
    await expect(lib.schreibe('einstellungen.json', '{"titel":"toString","interpret":"syne"}', false)).rejects.toThrow(/Unbekannte Schrift/);
    expect(await readdir(wurzel)).toEqual([]);
  });
  it('hält Reihenfolge ein, auch nach dem Umbenennen', async () => {
    for (const n of ['A', 'B', 'C']) await lib.schreibe(`${n}.beat.json`, inhalt, true);
    await lib.setzeReihenfolge('', ['C.beat.json', 'A.beat.json']);
    expect((await lib.baum()).map((e) => e.name)).toEqual(['C', 'A', 'B']);
    await lib.verschiebe('C.beat.json', 'Z.beat.json');
    expect((await lib.baum()).map((e) => e.name)).toEqual(['Z', 'A', 'B']);
  });
  it('ordnet Unterkapitel immer alphabetisch und vor dem Inhalt, die obersten Kapitel von Hand', async () => {
    for (const o of ['Songs', 'Beats', 'Songs/B', 'Songs/A 10', 'Songs/A 2']) await lib.neuerOrdner(o);
    await lib.schreibe('Songs/A.beat.json', inhalt, true);
    await lib.setzeReihenfolge('', ['Songs', 'Beats']);
    await lib.setzeReihenfolge('Songs', ['A.beat.json', 'B', 'A 2']);
    const baum = await lib.baum();
    expect(baum.map((e) => e.name)).toEqual(['Songs', 'Beats']);
    expect(baum[0].kinder!.map((e) => e.name)).toEqual(['A 2', 'A 10', 'B', 'A']);
  });
  it('verschachtelt, verschiebt und wirft in den Papierkorb', async () => {
    await lib.neuerOrdner('Fills');
    await lib.neuerOrdner('Fills/16tel');
    await lib.schreibe('A.beat.json', inhalt, true);
    await lib.verschiebe('A.beat.json', 'Fills/16tel/A.beat.json');
    await expect(lib.verschiebe('Fills', 'Fills/16tel/Fills')).rejects.toThrow(/in sich selbst/);
    expect((await lib.baum())[0].kinder![0].kinder![0].pfad).toBe('Fills/16tel/A.beat.json');
    await lib.wegwerfen('Fills');
    expect(await lib.baum()).toEqual([]);
    const [tag] = await readdir(path.join(wurzel, '.papierkorb'));
    expect(await readFile(path.join(wurzel, '.papierkorb', tag, 'Fills/16tel/A.beat.json'), 'utf8')).toBe(inhalt);
  });
  it('veröffentlicht ohne Papierkorb und stoppt bei kaputten Beats', async () => {
    const ziel = await mkdtemp(path.join(tmpdir(), 'dist-'));
    await lib.schreibe('A.beat.json', inhalt, true);
    await lib.schreibe('B.beat.json', inhalt, true);
    await lib.wegwerfen('B.beat.json');
    await lib.veroeffentliche(ziel);
    expect(await readdir(path.join(ziel, 'library'))).toEqual(['A.beat.json']);
    await writeFile(path.join(wurzel, 'Kaputt.beat.json'), '{');
    await expect(lib.veroeffentliche(ziel)).rejects.toThrow(/Kaputt/);
  });
  it('macht Namen brauchbar', () => {
    expect(saubererName(' Übung 1/4: «leicht» ')).toBe('Übung 1-4- «leicht»');
    expect(saubererName('../..')).toBe('-');
    expect(saubererName('_x.')).toBe('x');
  });
});
