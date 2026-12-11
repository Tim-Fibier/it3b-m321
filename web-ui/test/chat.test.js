// Prüft die Regeln gegen doppelte Nachrichten und den Cursor für den Stream.
// Der Pflichttest für S5 (Neuverbindung) kommt in Schritt 11 dazu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptStreamEvent, createRoomState, rememberMessage } from '../js/chat.js';

const ROOM_ID = '01a56587-61ef-4653-9d52-bcf77f5d2f1a';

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
