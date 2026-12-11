// Prüft den SSE-Parser mit Text, wie ihn der chat-service schickt.
// Spring schreibt "id:" und "data:" ohne Leerzeichen nach dem Doppelpunkt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser, parseChunk } from '../js/sse-parser.js';

const EVENT_A = 'id:a\ndata:{"content":"Hallo"}\n\n';
const EVENT_B = 'id:b\ndata:{"content":"Welt"}\n\n';

// Gibt alle Stücke nacheinander in einen neuen Parser und sammelt die Ereignisse.
function parseAll(chunks) {
    const parser = createSseParser();
    const events = [];
    for (const chunk of chunks) {
        const finished = parseChunk(parser, chunk);
        events.push(...finished);
    }
    return events;
}

// Der einfachste Fall: ein Ereignis in einem Stück.
test('ein ganzes Ereignis', () => {
    const events = parseAll([EVENT_A]);

    assert.deepEqual(events, [{ id: 'a', data: '{"content":"Hallo"}' }]);
});

// Zwei Ereignisse können im selben Stück ankommen.
test('zwei Ereignisse in einem Stück', () => {
    const events = parseAll([EVENT_A + EVENT_B]);

    assert.equal(events.length, 2);
    assert.equal(events[0].id, 'a');
    assert.equal(events[1].id, 'b');
});

// Ein Stück endet mitten in der data-Zeile. Das Ereignis kommt erst, wenn
// der Rest da ist, und dann vollständig.
test('Ereignis, das mitten in der data-Zeile geteilt ankommt', () => {
    const parser = createSseParser();

    const afterFirstPart = parseChunk(parser, 'id:a\ndata:{"conte');
    const afterSecondPart = parseChunk(parser, 'nt":"Hallo"}\n\n');

    assert.deepEqual(afterFirstPart, []);
    assert.deepEqual(afterSecondPart, [{ id: 'a', data: '{"content":"Hallo"}' }]);
});

// Jedes Zeichen einzeln: das schlimmste Zerstückeln, das fetch liefern kann.
test('Ereignis Zeichen für Zeichen', () => {
    const characters = EVENT_A.split('');

    const events = parseAll(characters);

    assert.deepEqual(events, [{ id: 'a', data: '{"content":"Hallo"}' }]);
});

// Kommentare zeigen nur, dass die Verbindung lebt. Sie sind keine Nachricht.
test(':verbunden und :ping ergeben kein Ereignis', () => {
    const events = parseAll([':verbunden\n\n', ':ping\n\n', EVENT_A, ':ping\n\n']);

    assert.equal(events.length, 1);
    assert.equal(events[0].id, 'a');
});

// retry und event braucht die Seite nicht. Sie dürfen das Ereignis nicht stören.
test('retry und event werden ignoriert', () => {
    const events = parseAll(['retry:3000\nevent:message\nid:a\ndata:x\n\n']);

    assert.deepEqual(events, [{ id: 'a', data: 'x' }]);
});

// Ein Ereignis ohne data enthält keine Nachricht und wird nicht gemeldet.
test('Ereignis ohne data wird nicht gemeldet', () => {
    const events = parseAll(['id:a\n\n', EVENT_B]);

    assert.deepEqual(events, [{ id: 'b', data: '{"content":"Welt"}' }]);
});

// Ein Leerzeichen nach dem Doppelpunkt gehört nach dem Standard nicht zum Wert.
test('Leerzeichen nach dem Doppelpunkt wird entfernt', () => {
    const events = parseAll(['id: a\ndata: x\n\n']);

    assert.deepEqual(events, [{ id: 'a', data: 'x' }]);
});

// Zeilenende "\r\n" ist nach dem Standard ebenfalls erlaubt.
test('Zeilenende mit \\r\\n', () => {
    const events = parseAll(['id:a\r\ndata:x\r\n\r\n']);

    assert.deepEqual(events, [{ id: 'a', data: 'x' }]);
});

// Die id gilt nur für ihr eigenes Ereignis. Das nächste ohne id hat keine.
test('id wird nach jedem Ereignis zurückgesetzt', () => {
    const events = parseAll([EVENT_A, 'data:ohne id\n\n']);

    assert.equal(events[1].id, null);
});
