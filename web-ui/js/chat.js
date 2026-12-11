// Was die Seite über den aktuellen Raum weiss: welche Nachrichten schon
// angezeigt sind und welche die neueste ist. Kein DOM hier, damit sich die
// Regeln gegen doppelte Nachrichten ohne Browser testen lassen.

// Legt den Zustand für einen frisch betretenen Raum an.
// shownIds: IDs aller angezeigten Nachrichten. Kommt eine Nachricht zweimal
// (aus dem Verlauf und aus dem Stream, oder beim Nachholen), zeigt die Seite
// sie nur einmal.
// lastEventId: ID der neuesten angezeigten Nachricht. Mit ihr holt der Stream
// später nach, was die Seite verpasst hat (Header Last-Event-ID).
export function createRoomState(roomId) {
    return {
        roomId: roomId,
        shownIds: new Set(),
        lastEventId: null,
    };
}

// Merkt sich eine Nachricht. Liefert true, wenn sie neu ist und angezeigt
// werden soll, und false, wenn sie schon da ist. Nur eine neue Nachricht
// verschiebt den Cursor, sonst spränge er beim Nachholen zurück.
export function rememberMessage(roomState, message) {
    if (roomState.shownIds.has(message.id)) {
        return false;
    }
    roomState.shownIds.add(message.id);
    roomState.lastEventId = message.id;
    return true;
}

// Nimmt ein Ereignis aus dem Stream an. Liefert die Nachricht, wenn sie neu
// ist und angezeigt werden soll, sonst null: bei einer schon angezeigten
// Nachricht oder bei data, das kein JSON ist.
export function acceptStreamEvent(roomState, event) {
    const message = parseMessage(event.data);
    if (message === null) {
        return null;
    }
    const isNew = rememberMessage(roomState, message);
    if (!isNew) {
        return null;
    }
    return message;
}

// Liest die Nachricht aus dem data-Feld. Kaputtes JSON darf die Leseschleife
// nicht beenden: Die Nachricht wird übersprungen, der Stream läuft weiter.
function parseMessage(data) {
    try {
        return JSON.parse(data);
    } catch (error) {
        console.warn('Ereignis ohne gültiges JSON übersprungen', error);
        return null;
    }
}
