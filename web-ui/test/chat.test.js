// Prüft die Regeln gegen doppelte Nachrichten und den Cursor für den Stream.
// Der Pflichttest für S5 (Neuverbindung) kommt in Schritt 11 dazu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomState, rememberMessage } from '../js/chat.js';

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
