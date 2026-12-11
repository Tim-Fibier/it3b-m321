// Was die Seite über den aktuellen Raum weiss: welche Nachrichten schon
// angezeigt sind und welche die neueste ist. Kein DOM hier, damit sich die
// Regeln gegen doppelte Nachrichten ohne Browser testen lassen.

// Legt den Zustand für einen frisch betretenen Raum an.
// shownIds: IDs aller angezeigten Nachrichten. Kommt eine Nachricht zweimal
// (aus dem Verlauf und aus dem Stream, oder beim Nachholen), zeigt die Seite
// sie nur einmal.
// lastEventId: ID der neuesten angezeigten Nachricht. Mit ihr holt der Stream
// später nach, was die Seite verpasst hat (Header Last-Event-ID).
// abortController: bricht beim Verlassen des Raums den Stream und einen noch
// laufenden Verlauf ab.
export function createRoomState(roomId) {
    return {
        roomId: roomId,
        shownIds: new Set(),
        lastEventId: null,
        abortController: new AbortController(),
    };
}

// Wechselt den Raum: bricht alles ab, was zum alten Raum gehört, und liefert
// einen frischen Zustand für den neuen, mit leerem Set und ohne Cursor.
// previousState ist null beim ersten Betreten.
export function switchRoom(previousState, newRoomId) {
    if (previousState !== null) {
        previousState.abortController.abort();
    }
    return createRoomState(newRoomId);
}

// Sagt, ob der Zustand zu einem verlassenen Raum gehört. Antworten, die erst
// nach dem Wechsel ankommen, werden dann verworfen.
export function isLeft(roomState) {
    return roomState.abortController.signal.aborted;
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

// Nimmt ein Ereignis aus dem Stream an. roomState ist der Zustand des Raums,
// der gerade angezeigt wird. Liefert die Nachricht, wenn sie neu ist und
// angezeigt werden soll, sonst null: bei einer schon angezeigten Nachricht,
// bei data, das kein JSON ist, oder bei einer Nachricht aus einem anderen
// Raum. Die letzte Prüfung ist die zweite Sicherung beim Raumwechsel
// (Spezifikation S4): Selbst wenn ein alter Stream noch etwas liefert,
// landet es nicht in der Liste des neuen Raums.
export function acceptStreamEvent(roomState, event) {
    const message = parseMessage(event.data);
    if (message === null) {
        return null;
    }
    if (message.roomId !== roomState.roomId) {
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
