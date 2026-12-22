import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import { Fehler, Library } from './dateien.ts';

const MAX = 100 * 1024 * 1024;

async function koerper(req: IncomingMessage): Promise<Buffer> {
  const teile: Buffer[] = [];
  let groesse = 0;
  for await (const teil of req) {
    groesse += teil.length;
    if (groesse > MAX) throw new Fehler(413, 'Die Datei ist grösser als 100 MB');
    teile.push(teil);
  }
  return Buffer.concat(teile);
}

/**
 * Lokaler Modus: liest und schreibt library/ direkt auf der Platte (nur `npm run dev`).
 * Pages: kopiert library/ beim Bauen mit, die fertige Seite kann nur lesen.
 */
export function libraryPlugin(wurzel: string): Plugin {
  const lib = new Library(wurzel);
  let ziel = '';

  async function schreibe(req: IncomingMessage, url: URL) {
    // Fremde Webseiten dürfen den lokalen Server nicht benutzen: Diesen Header können sie nicht ohne
    // Vorab-Anfrage schicken, und der Ursprung muss derselbe sein.
    const herkunft = req.headers.origin;
    if (req.headers['x-drum-library'] !== '1' || (herkunft && new URL(herkunft).host !== req.headers.host)) throw new Fehler(403, 'Nicht erlaubt');
    const daten = await koerper(req);
    if (url.pathname === '/api/pdf') {
      const pfad = url.searchParams.get('pfad') ?? '';
      if (!/\.pdf$/i.test(pfad) || daten.subarray(0, 1024).indexOf('%PDF-') < 0) throw new Fehler(400, 'Das ist keine PDF-Datei');
      return lib.lege(pfad, daten, true);
    }
    const a = JSON.parse(daten.toString('utf8'));
    switch (url.pathname) {
      case '/api/schreibe': return lib.schreibe(a.pfad, a.inhalt, a.neu === true);
      case '/api/ordner': return lib.neuerOrdner(a.pfad);
      case '/api/verschiebe': return lib.verschiebe(a.von, a.nach);
      case '/api/wegwerfen': return lib.wegwerfen(a.pfad);
      case '/api/reihenfolge': return lib.setzeReihenfolge(a.pfad, a.reihenfolge);
      default: throw new Fehler(404, 'Unbekannte Aktion');
    }
  }

  async function antworte(req: IncomingMessage, res: ServerResponse, url: URL) {
    const json = (status: number, w: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(w));
    };
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'POST') throw new Fehler(405, 'Nur POST');
        await schreibe(req, url);
        return json(200, { ok: true });
      }
      if (url.pathname === '/library-index.json') return json(200, await lib.baum());
      const pfad = decodeURIComponent(url.pathname.slice('/library/'.length));
      const inhalt = await readFile(lib.ort(pfad));
      const typ = /\.pdf$/i.test(pfad) ? 'application/pdf' : path.extname(pfad) === '.json' ? 'application/json; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': typ, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(inhalt);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      const status = e instanceof Fehler ? e.status : code === 'ENOENT' ? 404 : 500;
      if (status === 500) console.error(e);
      json(status, { fehler: code === 'ENOENT' ? 'Die Datei gibt es nicht' : (e as Error).message });
    }
  }

  return {
    name: 'drum-library',
    configResolved(c) { ziel = path.resolve(c.root, c.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, weiter) => {
        const url = new URL(req.url ?? '/', 'http://lokal');
        if (/^\/(api\/|library\/|library-index\.json$)/.test(url.pathname)) void antworte(req, res, url);
        else weiter();
      });
    },
    async closeBundle(fehler) {
      if (ziel && this.environment.mode === 'build' && !fehler) await lib.veroeffentliche(ziel);
    },
  };
}
