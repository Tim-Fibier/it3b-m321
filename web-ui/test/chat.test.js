// Prüft die Regeln gegen doppelte Nachrichten und den Cursor für den Stream.
// Weiter unten: der Pflichttest für S5 (Neuverbindung ohne doppelte Nachrichten).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, NETWORK_ERROR } from '../js/api.js';
import {
    acceptStreamEvent,
    clearMessages,
    createRoomState,
    isLeft,
    keepConnected,
    rememberMessage,
    switchRoom,
    waitMilliseconds,
} from '../js/chat.js';

const ROOM_ID = '01a56587-61ef-4653-9d52-bcf77f5d2f1a';
const OTHER_ROOM_ID = '6508d119-1c9a-49ea-877f-3d92880dc6cc';

// Ein frischer Raum kennt noch keine Nachricht und hat keinen Cursor.
test('neuer Raum hat keine Nachrichten und keinen Cursor', () => {
    const roomState = createRoomState(ROOM_ID);

    assert.equal(roomState.shownIds.size, 0);
    assert.equal(roomState.lastEventId, null);
});

// Nach dem Verlauf zeigt der Cursor auf die neueste, also die letzte Nachricht.
test('Cursor zeigt nach dem Verlauf auf die neueste Nachricht', () => {
    const roomState = createRoomState(ROOM_ID);

    rememberMessage(roomState, { id: 'alt' });
    rememberMessage(roomState, { id: 'mitte' });
    rememberMessage(roomState, { id: 'neu' });

    assert.equal(roomState.lastEventId, 'neu');
});

// Dieselbe Nachricht ein zweites Mal wird nicht nochmals angezeigt.
test('dieselbe Nachricht zweimal ist beim zweiten Mal nicht neu', () => {
    const roomState = createRoomState(ROOM_ID);

    const first = rememberMessage(roomState, { id: 'a' });
    const second = rememberMessage(roomState, { id: 'a' });

    assert.equal(first, true);
    assert.equal(second, false);
    assert.equal(roomState.shownIds.size, 1);
});

// Eine doppelte, ältere Nachricht darf den Cursor nicht zurücksetzen.
test('doppelte Nachricht verschiebt den Cursor nicht', () => {
    const roomState = createRoomState(ROOM_ID);
    rememberMessage(roomState, { id: 'a' });
    rememberMessage(roomState, { id: 'b' });

    rememberMessage(roomState, { id: 'a' });

    assert.equal(roomState.lastEventId, 'b');
});

// Baut ein Stream-Ereignis, wie es der Parser liefert, mit der Nachricht als JSON.
function streamEvent(id) {
    const message = { id: id, roomId: ROOM_ID, content: 'Text ' + id };
    return { id: id, data: JSON.stringify(message) };
}

// Dieselbe Nachricht zweimal aus dem Stream ergibt nur einmal etwas zum Anzeigen.
test('dieselbe Nachricht zweimal aus dem Stream wird nur einmal angezeigt', () => {
    const roomState = createRoomState(ROOM_ID);

    const first = acceptStreamEvent(roomState, streamEvent('a'));
    const second = acceptStreamEvent(roomState, streamEvent('a'));

    assert.equal(first.id, 'a');
    assert.equal(second, null);
});

// Eine Nachricht, die schon im Verlauf stand, kommt aus dem Stream nicht nochmals.
test('Nachricht aus dem Verlauf wird aus dem Stream nicht nochmals angezeigt', () => {
    const roomState = createRoomState(ROOM_ID);
    rememberMessage(roomState, { id: 'a' });

    const fromStream = acceptStreamEvent(roomState, streamEvent('a'));

    assert.equal(fromStream, null);
});

// Nach den Ereignissen zeigt der Cursor auf die letzte Nachricht.
test('Cursor ist nach dem Stream die ID der letzten Nachricht', () => {
    const roomState = createRoomState(ROOM_ID);

    acceptStreamEvent(roomState, streamEvent('a'));
    acceptStreamEvent(roomState, streamEvent('b'));

    assert.equal(roomState.lastEventId, 'b');
});

// Kaputtes JSON wird übersprungen und verändert den Zustand nicht.
test('Ereignis ohne gültiges JSON wird übersprungen', () => {
    const roomState = createRoomState(ROOM_ID);

    const result = acceptStreamEvent(roomState, { id: 'x', data: '{kaputt' });

    assert.equal(result, null);
    assert.equal(roomState.shownIds.size, 0);
    assert.equal(roomState.lastEventId, null);
});

// Beim Wechsel wird der Stream des alten Raums abgebrochen, und der neue Raum
// beginnt leer und ohne Cursor.
test('Raumwechsel bricht den alten Raum ab und beginnt leer', () => {
    const oldRoom = createRoomState(ROOM_ID);
    rememberMessage(oldRoom, { id: 'a' });

    const newRoom = switchRoom(oldRoom, OTHER_ROOM_ID);

    assert.equal(oldRoom.abortController.signal.aborted, true);
    assert.equal(isLeft(oldRoom), true);
    assert.equal(newRoom.roomId, OTHER_ROOM_ID);
    assert.equal(newRoom.shownIds.size, 0);
    assert.equal(newRoom.lastEventId, null);
    assert.equal(isLeft(newRoom), false);
});

// Beim ersten Betreten gibt es noch keinen alten Raum.
test('erstes Betreten ohne alten Raum', () => {
    const firstRoom = switchRoom(null, ROOM_ID);

    assert.equal(firstRoom.roomId, ROOM_ID);
    assert.equal(isLeft(firstRoom), false);
});

// Eine Nachricht aus einem anderen Raum wird nicht angezeigt und verändert
// weder das Set noch den Cursor.
test('Nachricht mit fremder roomId wird verworfen', () => {
    const roomState = createRoomState(ROOM_ID);
    const message = { id: 'fremd', roomId: OTHER_ROOM_ID, content: 'falscher Raum' };
    const event = { id: 'fremd', data: JSON.stringify(message) };

    const result = acceptStreamEvent(roomState, event);

    assert.equal(result, null);
    assert.equal(roomState.shownIds.size, 0);
    assert.equal(roomState.lastEventId, null);
});

// ---------------------------------------------------------------------------
// Neuverbindung (S5). Ein Ersatz für den Server spielt pro Versuch ein
// Drehbuch ab. Gewartet wird nicht wirklich, die Wartezeiten werden nur
// aufgeschrieben. Sind alle Drehbücher gespielt, verlässt der Test den Raum,
// und keepConnected endet.
// ---------------------------------------------------------------------------

// Eine Nachricht des Testraums mit der ID als Text, z. B. message('3').
function message(id) {
    return { id: id, roomId: ROOM_ID, senderId: 'anna', content: 'Nachricht ' + id };
}

// Das Stream-Ereignis zu message(id), so wie es der Parser liefert.
function eventFor(id) {
    return { id: id, data: JSON.stringify(message(id)) };
}

// Drehbuch: Der Server antwortet mit 200, schickt die Ereignisse, und dann
// bricht die Verbindung ab, wie bei docker compose restart chat-service.
function connectThenBreak(ids) {
    return async (onEvent, options) => {
        options.onOpen();
        for (const id of ids) {
            onEvent(eventFor(id));
        }
        throw new ApiError(NETWORK_ERROR, 'Verbindung abgebrochen');
    };
}

// Drehbuch: Der Server antwortet gar nicht erst mit 200.
function answerWith(status) {
    return async () => {
        throw new ApiError(status, `HTTP ${status}`);
    };
}

// Baut den Ersatz für alles, was keepConnected von aussen braucht, und
// zeichnet auf: mit welcher Last-Event-ID verbunden wurde, welche Nachrichten
// neu angezeigt wurden, wie lange gewartet wurde, welche Status kamen und wie
// oft der Verlauf neu geladen wurde.
function createFakeConnection(roomState, scripts, history) {
    const connection = {
        sentCursors: [],
        shownIds: [],
        waitedSeconds: [],
        statuses: [],
        reloads: 0,
    };
    connection.openStream = async (roomId, lastEventId, onEvent, options) => {
        connection.sentCursors.push(lastEventId);
        const script = scripts[connection.sentCursors.length - 1];
        if (script === undefined) {
            roomState.abortController.abort();
            throw new ApiError(NETWORK_ERROR, 'Test zu Ende');
        }
        await script(onEvent, options);
    };
    connection.onEvent = (event) => {
        const accepted = acceptStreamEvent(roomState, event);
        if (accepted !== null) {
            connection.shownIds.push(accepted.id);
        }
    };
    connection.onStatus = (status) => connection.statuses.push(status.state);
    connection.reloadHistory = async (state) => {
        connection.reloads += 1;
        clearMessages(state);
        history.forEach((entry) => rememberMessage(state, entry));
    };
    connection.wait = async (milliseconds) => {
        connection.waitedSeconds.push(milliseconds / 1000);
    };
    return connection;
}

// Legt einen Raum an, dessen Verlauf die Nachrichten mit diesen IDs enthielt.
function roomWithHistory(ids) {
    const roomState = createRoomState(ROOM_ID);
    for (const id of ids) {
        rememberMessage(roomState, message(id));
    }
    return roomState;
}

// Pflichttest S5: Verlauf 1–3, die Verbindung bricht ab, die Neuverbindung
// holt mit der ID von 3 nach und liefert 3 nochmals und 4 neu. Danach steht
// jede Nachricht genau einmal da, und der Cursor ist 4.
test('Pflichttest S5: nach Neuverbindung steht jede Nachricht genau einmal da', async () => {
    const roomState = roomWithHistory(['1', '2', '3']);
    const scripts = [connectThenBreak([]), connectThenBreak(['3', '4'])];
    const connection = createFakeConnection(roomState, scripts, []);

    await keepConnected(roomState, connection);

    assert.equal(connection.sentCursors[1], '3');
    assert.deepEqual(connection.shownIds, ['4']);
    assert.deepEqual([...roomState.shownIds], ['1', '2', '3', '4']);
    assert.equal(roomState.lastEventId, '4');
});

// Jeder Versuch nimmt den Cursor, der in diesem Moment gilt.
test('jeder Versuch schickt den aktuellen Cursor als Last-Event-ID', async () => {
    const roomState = roomWithHistory(['1']);
    const scripts = [connectThenBreak(['2']), connectThenBreak(['3'])];
    const connection = createFakeConnection(roomState, scripts, []);

    await keepConnected(roomState, connection);

    assert.deepEqual(connection.sentCursors, ['1', '2', '3']);
});

// 409: Der Server kennt die ID nicht. Verlauf neu laden, sofort und ohne ID verbinden.
test('409 lädt den Verlauf neu und verbindet ohne Last-Event-ID', async () => {
    const roomState = roomWithHistory(['1', '2', '3']);
    const scripts = [answerWith(409), connectThenBreak([])];
    const connection = createFakeConnection(roomState, scripts, [message('1'), message('2')]);

    await keepConnected(roomState, connection);

    assert.equal(connection.reloads, 1);
    assert.deepEqual(connection.sentCursors.slice(0, 2), ['3', null]);
    assert.deepEqual(connection.waitedSeconds, [1]);
});

// 400 wird sicherheitshalber wie 409 behandelt.
test('400 mit Cursor wird wie 409 behandelt', async () => {
    const roomState = roomWithHistory(['1']);
    const scripts = [answerWith(400), connectThenBreak([])];
    const connection = createFakeConnection(roomState, scripts, []);

    await keepConnected(roomState, connection);

    assert.equal(connection.reloads, 1);
    assert.equal(connection.sentCursors[1], null);
});

// Ohne Cursor kann der Server ihn nicht ablehnen. Ein 400 dann ist ein anderer
// Fehler: normal warten, nicht ohne Pause immer wieder neu laden.
test('400 ohne Cursor wartet normal statt neu zu laden', async () => {
    const roomState = createRoomState(ROOM_ID);
    const connection = createFakeConnection(roomState, [answerWith(400)], []);

    await keepConnected(roomState, connection);

    assert.equal(connection.reloads, 0);
    assert.deepEqual(connection.waitedSeconds, [1]);
});

// Die Wartezeiten wachsen auf 10 s und bleiben dort, solange nichts gelingt.
test('Wartezeiten sind 1, 2, 4, 8, 10, 10 s', async () => {
    const roomState = createRoomState(ROOM_ID);
    const scripts = [502, 502, 503, 502, NETWORK_ERROR, 502].map(answerWith);
    const connection = createFakeConnection(roomState, scripts, []);

    await keepConnected(roomState, connection);

    assert.deepEqual(connection.waitedSeconds, [1, 2, 4, 8, 10, 10]);
});

// Nach einer gelungenen Verbindung beginnt die Wartezeit wieder bei 1 s.
test('nach einer Verbindung mit 200 beginnt die Wartezeit wieder bei 1 s', async () => {
    const roomState = createRoomState(ROOM_ID);
    const scripts = [answerWith(502), answerWith(502), connectThenBreak([]), answerWith(502)];
    const connection = createFakeConnection(roomState, scripts, []);

    await keepConnected(roomState, connection);

    assert.deepEqual(connection.waitedSeconds, [1, 2, 1, 2]);
});

// Die Anzeige wechselt: verbinden, verbunden, weg, wieder verbinden.
test('Status wechselt von verbunden zu weg und zurück zu verbinden', async () => {
    const roomState = createRoomState(ROOM_ID);
    const connection = createFakeConnection(roomState, [connectThenBreak([])], []);

    await keepConnected(roomState, connection);

    assert.deepEqual(connection.statuses.slice(0, 4), ['connecting', 'connected', 'lost', 'connecting']);
});

// Wird der Raum während des Wartens verlassen, startet kein weiterer Versuch.
test('Raumwechsel während des Wartens beendet die Neuverbindung', async () => {
    const roomState = createRoomState(ROOM_ID);
    const connection = createFakeConnection(roomState, [answerWith(502), answerWith(502)], []);
    connection.wait = async () => {
        switchRoom(roomState, OTHER_ROOM_ID);
    };

    await keepConnected(roomState, connection);

    assert.equal(connection.sentCursors.length, 1);
});

// Das echte Warten endet sofort, wenn der Raum verlassen wird.
test('waitMilliseconds endet sofort beim Abbruch', async () => {
    const controller = new AbortController();
    const start = Date.now();

    const waiting = waitMilliseconds(10000, controller.signal);
    controller.abort();
    await waiting;

    assert.ok(Date.now() - start < 1000);
});
