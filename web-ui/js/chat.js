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

// Leert den Zustand, bevor der Verlauf neu geladen wird (nach 409 oder 400).
// Danach baut der Verlauf Set und Cursor von vorn auf.
export function clearMessages(roomState) {
    roomState.shownIds.clear();
    roomState.lastEventId = null;
}

// Wartezeiten zwischen zwei Versuchen in Sekunden (Spezifikation S5). Der
// letzte Wert gilt danach für jeden weiteren Versuch, ohne Ende.
export const RETRY_DELAYS_SECONDS = [1, 2, 4, 8, 10];

// Liefert die Wartezeit nach failedAttempts misslungenen Versuchen in Folge:
// 0 → 1 s, 1 → 2 s, 2 → 4 s, 3 → 8 s, ab 4 → 10 s.
export function retryDelaySeconds(failedAttempts) {
    const lastIndex = RETRY_DELAYS_SECONDS.length - 1;
    const index = Math.min(failedAttempts, lastIndex);
    return RETRY_DELAYS_SECONDS[index];
}

// Wartet die angegebene Zeit. Wird der Raum vorher verlassen, endet das
// Warten sofort, damit kein geplanter Versuch im alten Raum mehr startet.
export function waitMilliseconds(milliseconds, signal) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, milliseconds);
        // Beim Verlassen des Raums: Zeitgeber stoppen und sofort weitermachen.
        const stopWaiting = () => {
            clearTimeout(timer);
            resolve();
        };
        signal.addEventListener('abort', stopWaiting, { once: true });
    });
}

// Hält den Stream eines Raums offen, bis der Raum verlassen wird (S5).
//
// Bricht der Stream ab, endet er normal oder antwortet der Server nicht mit
// 200, meldet onStatus «Verbindung weg» mit der Wartezeit, und nach dem
// Warten kommt der nächste Versuch. Jeder Versuch schickt den aktuellen
// Cursor als Last-Event-ID, damit der Server nachholt, was fehlt. Doppelte
// Nachrichten filtert onEvent über das Set (acceptStreamEvent).
//
// Bei 409 (ID unbekannt) oder 400 (ID ungültig) hilft der Cursor nicht
// weiter: Der Verlauf wird neu geladen, und der nächste Versuch geht sofort
// und ohne Last-Event-ID (Spezifikation, Tabelle der Statuscodes).
//
// connection enthält alles, was von aussen kommt, damit der Test es ersetzen
// kann: openStream, onEvent, onStatus, reloadHistory und wait.
export async function keepConnected(roomState, connection) {
    let failedAttempts = 0;
    let useCursor = true;
    while (!isLeft(roomState)) {
        const lastEventId = useCursor ? roomState.lastEventId : null;
        useCursor = true;
        connection.onStatus({ state: 'connecting' });
        const outcome = await connectOnce(roomState, connection, lastEventId);
        if (isLeft(roomState)) {
            return;
        }
        if (outcome.opened) {
            failedAttempts = 0;
        }
        if (outcome.cursorRejected) {
            await connection.reloadHistory(roomState);
            useCursor = false;
            continue;
        }
        const delaySeconds = retryDelaySeconds(failedAttempts);
        failedAttempts += 1;
        connection.onStatus({ state: 'lost', retryInSeconds: delaySeconds });
        await connection.wait(delaySeconds * 1000, roomState.abortController.signal);
    }
}

// Ein einzelner Versuch: öffnet den Stream und liest, bis er endet. Liefert,
// ob der Server mit 200 geantwortet hat und ob er den Cursor abgelehnt hat.
// Der Cursor gilt nur als abgelehnt, wenn einer mitgeschickt wurde; sonst
// gäbe es bei einem 400 ohne Cursor eine Schleife ohne Wartezeit.
async function connectOnce(roomState, connection, lastEventId) {
    const outcome = { opened: false, cursorRejected: false };
    // Wird von openStream nach dem 200 aufgerufen: Verbindung steht.
    const markOpened = () => {
        outcome.opened = true;
        connection.onStatus({ state: 'connected' });
    };
    const options = { signal: roomState.abortController.signal, onOpen: markOpened };
    try {
        await connection.openStream(roomState.roomId, lastEventId, connection.onEvent, options);
    } catch (error) {
        const rejected = error.status === 409 || error.status === 400;
        outcome.cursorRejected = rejected && lastEventId !== null;
    }
    return outcome;
}
