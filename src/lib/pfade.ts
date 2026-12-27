export type EintragArt = 'ordner' | 'beat' | 'pdf';
/** Pfade sind relativ zu library/, mit «/» getrennt; "" ist die oberste Ebene. */
export interface Eintrag { art: EintragArt; name: string; datei: string; pfad: string; kinder?: Eintrag[]; gesperrt?: Gesperrt }
/** Was von einem fremden Stück öffentlich ist. Die Noten bleiben wegen der Urheberrechte auf dem eigenen Gerät. */
export interface Gesperrt { interpret?: string; tempo?: number; drummer?: string; takte: number }

export const BEAT = '.beat.json';
export const anzeigename = (datei: string) => datei.replace(/\.beat\.json$|\.pdf$/i, '').normalize('NFC');
export const elternpfad = (pfad: string) => pfad.split('/').slice(0, -1).join('/');
export const verbinde = (...teile: string[]) => teile.filter(Boolean).join('/');

/** Macht aus einer Eingabe einen Dateinamen, der auf Mac, Windows und im Web funktioniert. */
export function saubererName(eingabe: string): string {
  return eingabe.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/[/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().replace(/^[._]+|\.+$/g, '').slice(0, 100).trim();
}
