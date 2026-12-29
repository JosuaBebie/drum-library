// Tastenkürzel im Editor. Jede Aktion hat genau eines, änderbar in den Einstellungen.
// Geschrieben als «befehl+shift+z»: befehl ist ⌘ auf dem Mac, Ctrl auf anderen Computern.

export const AKTIONEN = {
  flam: { name: 'Flam setzen oder entfernen', wo: 'Maus auf der Note, oder für die Auswahl', standard: 'f' },
  choke: { name: 'Choke setzen oder entfernen', wo: 'Maus auf der Note, oder für die Auswahl', standard: 'c' },
  lauter: { name: 'Lauter werden (Crescendo) setzen oder entfernen', wo: 'für die Auswahl', standard: '<' },
  leiser: { name: 'Leiser werden (Decrescendo) setzen oder entfernen', wo: 'für die Auswahl', standard: '>' },
  loeschen: { name: 'Auswahl löschen', wo: '', standard: 'backspace' },
  aufheben: { name: 'Auswahl aufheben', wo: '', standard: 'escape' },
  kopieren: { name: 'Auswahl kopieren', wo: '', standard: 'befehl+c' },
  einfuegen: { name: 'Einfügen', wo: 'an der Stelle der Maus', standard: 'befehl+v' },
  rueckgaengig: { name: 'Rückgängig', wo: '', standard: 'befehl+z' },
  wiederherstellen: { name: 'Wiederherstellen', wo: '', standard: 'befehl+shift+z' },
  speichern: { name: 'Sofort speichern', wo: 'auch im Notation Key', standard: 'befehl+s' },
} as const;
export type Aktion = keyof typeof AKTIONEN;
export type Tasten = Record<Aktion, string>;
export const AKTION_IDS = Object.keys(AKTIONEN) as Aktion[];
export const STANDARDTASTEN = Object.fromEntries(AKTION_IDS.map((a) => [a, AKTIONEN[a].standard])) as Tasten;

type Druck = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
const NAMEN: Record<string, string> = { backspace: '⌫', escape: 'Esc' };
/** Diese gehören dem Browser oder dem System, eine Webseite bekommt sie nicht oder richtet damit Schaden an. */
const VERGEBEN = ['n', 't', 'w', 'q', 'r', 'l', 'h', 'm', 'a', 'x'];

/** null, solange nur Umschalttasten gedrückt sind. */
export function kuerzelVon(e: Druck): string | null {
  // Die beiden Löschtasten gelten als dieselbe.
  const k = e.key === 'Delete' ? 'backspace' : e.key.toLowerCase();
  if (['meta', 'control', 'shift', 'alt', 'capslock', 'dead', 'altgraph'].includes(k)) return null;
  // Bei Zeichen wie ? steckt die Umschalttaste schon im Zeichen.
  const shift = e.shiftKey && (k.length > 1 || k !== k.toUpperCase());
  return `${e.metaKey || e.ctrlKey ? 'befehl+' : ''}${e.altKey ? 'alt+' : ''}${shift ? 'shift+' : ''}${k}`;
}
export const aktionVon = (e: Druck, tasten: Tasten): Aktion | undefined => {
  const k = kuerzelVon(e);
  return k === null ? undefined : AKTION_IDS.find((a) => tasten[a] === k);
};

/** Was gegen dieses Kürzel spricht, sonst leer. */
export function einwand(kuerzel: string, aktion: Aktion, tasten: Tasten): string {
  const befehl = kuerzel.startsWith('befehl+');
  const taste = kuerzel.replace(/^(befehl\+)?(alt\+)?(shift\+)?/, '');
  if (kuerzel.includes('alt+')) return 'Kürzel mit Alt gehen nicht, Alt macht aus Buchstaben Sonderzeichen';
  if (taste.length > 1 && !NAMEN[taste] && !/^f\d+$/.test(taste) || taste === ' ') return 'Diese Taste braucht der Browser selbst';
  if (befehl && VERGEBEN.includes(taste)) return 'Dieses Kürzel braucht der Browser selbst';
  const andere = AKTION_IDS.find((a) => a !== aktion && tasten[a] === kuerzel);
  return andere ? `Schon vergeben für «${AKTIONEN[andere].name}»` : '';
}

export function anzeige(kuerzel: string, mac = true): string {
  const taste = kuerzel.replace(/^(befehl\+)?(shift\+)?/, '');
  return `${kuerzel.includes('shift+') ? (mac ? '⇧' : 'Shift+') : ''}${kuerzel.startsWith('befehl+') ? (mac ? '⌘' : 'Ctrl+') : ''}${NAMEN[taste] ?? taste.toUpperCase()}`;
}

/** Unbekanntes und Doppeltes fällt auf den Standard zurück. */
export function leseTasten(daten: unknown): Tasten {
  const roh = (typeof daten === 'object' && daten ? daten : {}) as Partial<Tasten>;
  const t = Object.fromEntries(AKTION_IDS.map((a) => [a, typeof roh[a] === 'string' ? roh[a] : STANDARDTASTEN[a]])) as Tasten;
  return AKTION_IDS.some((a) => einwand(t[a], a, t)) ? { ...STANDARDTASTEN } : t;
}
