// Prüft die Namensprüfung und die senderId pro Tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSenderId, validateEntry } from '../js/identity.js';

const ROOM_ID = '01a56587-61ef-4653-9d52-bcf77f5d2f1a';

// Ein Speicher wie sessionStorage, aber nur im Test: ein einfaches Objekt.
function createFakeStorage() {
    const values = {};
    return {
        getItem: (key) => values[key] ?? null,
        setItem: (key, value) => {
            values[key] = value;
        },
    };
}

// Ein leerer Name kann keinem Absender zugeordnet werden.
test('leerer Name wird abgewiesen', () => {
    const error = validateEntry('', ROOM_ID);

    assert.equal(error, 'Bitte gib deinen Namen ein.');
});

// Nur Leerzeichen sind nach trim() ebenfalls leer.
test('Name nur aus Leerzeichen wird abgewiesen', () => {
    const error = validateEntry('    ', ROOM_ID);

    assert.equal(error, 'Bitte gib deinen Namen ein.');
});

// Genau 50 Zeichen sind noch erlaubt, die Grenze selbst gehört dazu.
test('Name mit 50 Zeichen ist gültig', () => {
    const name = 'a'.repeat(50);

    const error = validateEntry(name, ROOM_ID);

    assert.equal(error, null);
});

// 51 Zeichen sind eines zu viel.
test('Name mit 51 Zeichen wird abgewiesen', () => {
    const name = 'a'.repeat(51);

    const error = validateEntry(name, ROOM_ID);

    assert.equal(error, 'Der Name darf höchstens 50 Zeichen lang sein.');
});

// Leerzeichen am Rand zählen nicht zur Länge, weil sie nicht gesendet werden.
test('Leerzeichen am Rand zählen nicht zur Länge', () => {
    const name = '  ' + 'a'.repeat(50) + '  ';

    const error = validateEntry(name, ROOM_ID);

    assert.equal(error, null);
});

// Ohne Raum weiss die Seite nicht, welchen Verlauf sie laden soll.
test('ohne Raum wird abgewiesen', () => {
    const error = validateEntry('Tim', '');

    assert.equal(error, 'Bitte wähle einen Raum aus.');
});

// Ist schon eine senderId gespeichert, bleibt sie gleich (Neuladen im selben Tab).
test('vorhandene senderId bleibt gleich', () => {
    const storage = createFakeStorage();
    storage.setItem('chat.senderId', 'vorhandene-id');

    const senderId = getSenderId(storage);

    assert.equal(senderId, 'vorhandene-id');
});

// Ohne gespeicherte ID entsteht eine neue UUID, und sie wird gespeichert.
test('ohne Eintrag entsteht eine neue senderId und wird gespeichert', () => {
    const storage = createFakeStorage();

    const first = getSenderId(storage);
    const second = getSenderId(storage);

    assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.equal(second, first);
});

// Zwei Tabs haben je einen eigenen Speicher und damit verschiedene IDs.
test('zwei Tabs bekommen verschiedene senderIds', () => {
    const firstTab = createFakeStorage();
    const secondTab = createFakeStorage();

    const firstId = getSenderId(firstTab);
    const secondId = getSenderId(secondTab);

    assert.notEqual(firstId, secondId);
});
