// Wer schreibt: die senderId dieses Tabs und die Prüfung von Name und Raum.

// Unter diesem Schlüssel liegt die senderId im sessionStorage.
const SENDER_ID_KEY = 'chat.senderId';

// Längster erlaubter Name (Spezifikation 3.1).
export const MAX_NAME_LENGTH = 50;

// Liefert die senderId dieses Tabs. Gibt es schon eine, bleibt sie gleich,
// auch nach dem Neuladen. Sonst wird eine neue erzeugt und gespeichert.
// sessionStorage gilt pro Tab: Ein zweites Fenster bekommt eine eigene ID und
// erkennt so seine eigenen Nachrichten, auch bei gleichem Namen.
// storage ist austauschbar, damit der Test ohne Browser läuft.
export function getSenderId(storage = window.sessionStorage) {
    const existingId = storage.getItem(SENDER_ID_KEY);
    if (existingId) {
        return existingId;
    }
    const newId = crypto.randomUUID();
    storage.setItem(SENDER_ID_KEY, newId);
    return newId;
}

// Prüft die Eingaben auf dem Eintrittsbildschirm. Liefert eine Meldung für
// den Benutzer, wenn etwas fehlt, sonst null. Der Name wird vorher von
// Leerzeichen am Anfang und am Ende befreit, so wie er später gesendet wird.
export function validateEntry(name, roomId) {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
        return 'Bitte gib deinen Namen ein.';
    }
    if (trimmedName.length > MAX_NAME_LENGTH) {
        return `Der Name darf höchstens ${MAX_NAME_LENGTH} Zeichen lang sein.`;
    }
    if (!roomId) {
        return 'Bitte wähle einen Raum aus.';
    }
    return null;
}
