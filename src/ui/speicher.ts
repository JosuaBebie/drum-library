/** Ein Fach im Speicher dieses Geräts (IndexedDB). */
export const speicher = (datenbank: string, fach: string) => <T>(modus: IDBTransactionMode, tue: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((ja, nein) => {
    const auf = indexedDB.open(datenbank, 1);
    auf.onupgradeneeded = () => auf.result.createObjectStore(fach);
    auf.onerror = () => nein(auf.error);
    auf.onsuccess = () => {
      const db = auf.result, vorgang = db.transaction(fach, modus), frage = tue(vorgang.objectStore(fach));
      vorgang.oncomplete = () => { db.close(); ja(frage.result); };
      vorgang.onerror = vorgang.onabort = () => { db.close(); nein(vorgang.error); };
    };
  });
