// Prüft openStream mit einem Ersatz für fetch, dessen Körper ein echter
// ReadableStream ist: so wie im Browser, nur ohne Server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, NETWORK_ERROR } from '../js/api.js';
import { openStream } from '../js/stream.js';

const ROOM_ID = '01a56587-61ef-4653-9d52-bcf77f5d2f1a';

// Baut einen Körper, der bei jedem Lesen das nächste Textstück als Bytes
// liefert und danach endet, oder mit einem Fehler abbricht, wenn failAtEnd
// gesetzt ist. Pro Lesen ein Stück: Ein Fehler verwirft alles, was noch in
// der Warteschlange liegt, darum darf er erst nach dem letzten Stück kommen.
function createBody(chunks, failAtEnd) {
    const encoder = new TextEncoder();
    const remaining = [...chunks];
    return new ReadableStream({
        // Wird bei jedem Lesen aufgerufen: nächstes Stück, Fehler oder Ende.
        pull(controller) {
            if (remaining.length > 0) {
                const bytes = encoder.encode(remaining.shift());
                controller.enqueue(bytes);
            } else if (failAtEnd) {
                controller.error(new TypeError('network error'));
            } else {
                controller.close();
            }
        },
    });
}

// Baut ein fetch, das mit status und dem Körper antwortet und sich die
// Anfrage merkt.
function createFakeFetch(status, body) {
    // Antwortet wie fetch und merkt sich Adresse und Header.
    const fakeFetch = async (url, options) => {
        fakeFetch.calledUrl = url;
        fakeFetch.headers = options.headers;
        return { status: status, body: body };
    };
    return fakeFetch;
}

// Öffnet den Stream und sammelt alle Ereignisse in einer Liste.
async function collectEvents(fakeFetch, lastEventId) {
    const events = [];
    // Sammelt jedes Ereignis in der Liste.
    const onEvent = (event) => events.push(event);
    await openStream(ROOM_ID, lastEventId, onEvent, { fetchFunction: fakeFetch });
    return events;
}

// Die Ereignisse kommen in der Reihenfolge an, Kommentare nicht.
test('liefert die Ereignisse des Körpers', async () => {
    const body = createBody([':verbunden\n\n', 'id:a\ndata:{"x":1}\n\n', ':ping\n\nid:b\nda', 'ta:{"x":2}\n\n']);
    const fakeFetch = createFakeFetch(200, body);

    const events = await collectEvents(fakeFetch, null);

    assert.deepEqual(events, [{ id: 'a', data: '{"x":1}' }, { id: 'b', data: '{"x":2}' }]);
    assert.equal(fakeFetch.calledUrl, `/api/stream?roomId=${ROOM_ID}`);
});

// Ein Umlaut besteht aus zwei Bytes. Liegen sie in zwei Stücken, muss er
// trotzdem ganz ankommen.
test('Umlaut über zwei Stücke verteilt kommt ganz an', async () => {
    const bytes = new TextEncoder().encode('id:a\ndata:Grüezi\n\n');
    const middleOfUmlaut = bytes.indexOf(0xc3) + 1;
    const body = new ReadableStream({
        // Liefert beide Hälften auf einmal und schliesst den Körper.
        start(controller) {
            controller.enqueue(bytes.slice(0, middleOfUmlaut));
            controller.enqueue(bytes.slice(middleOfUmlaut));
            controller.close();
        },
    });
    const fakeFetch = createFakeFetch(200, body);

    const events = await collectEvents(fakeFetch, null);

    assert.equal(events[0].data, 'Grüezi');
});

// Mit Cursor geht er als Last-Event-ID mit, damit der Server nachholt.
test('mit Cursor wird Last-Event-ID gesendet', async () => {
    const fakeFetch = createFakeFetch(200, createBody([], false));

    await collectEvents(fakeFetch, 'letzte-id');

    assert.equal(fakeFetch.headers['Last-Event-ID'], 'letzte-id');
});

// Ohne Cursor (leerer Raum) fehlt der Header ganz.
test('ohne Cursor fehlt der Header Last-Event-ID', async () => {
    const fakeFetch = createFakeFetch(200, createBody([], false));

    await collectEvents(fakeFetch, null);

    assert.equal('Last-Event-ID' in fakeFetch.headers, false);
});

// Jede Antwort ausser 200 wird als Fehler mit Statuscode gemeldet.
test('409 wird als Fehler mit Status 409 gemeldet', async () => {
    const fakeFetch = createFakeFetch(409, null);

    await assert.rejects(collectEvents(fakeFetch, 'unbekannt'), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 409);
        return true;
    });
});

// Bricht die Verbindung mitten im Stream ab, kommen die Ereignisse davor
// trotzdem an, und danach meldet openStream einen Fehler ohne Status.
test('Abbruch mitten im Stream meldet einen Fehler ohne Status', async () => {
    const body = createBody(['id:a\ndata:x\n\n'], true);
    const fakeFetch = createFakeFetch(200, body);
    const events = [];

    const streaming = openStream(ROOM_ID, null, (event) => events.push(event), { fetchFunction: fakeFetch });

    await assert.rejects(streaming, (error) => {
        assert.equal(error.status, NETWORK_ERROR);
        return true;
    });
    assert.equal(events.length, 1);
});

// onOpen meldet die gelungene Verbindung, aber nur bei 200.
test('onOpen wird nur bei 200 aufgerufen', async () => {
    let openedWith200 = 0;
    let openedWith502 = 0;
    // Die Ereignisse braucht dieser Test nicht.
    const onEvent = () => {};
    const okFetch = createFakeFetch(200, createBody([], false));
    const badFetch = createFakeFetch(502, null);

    await openStream(ROOM_ID, null, onEvent, { fetchFunction: okFetch, onOpen: () => openedWith200++ });
    const failing = openStream(ROOM_ID, null, onEvent, { fetchFunction: badFetch, onOpen: () => openedWith502++ });
    await assert.rejects(failing);

    assert.equal(openedWith200, 1);
    assert.equal(openedWith502, 0);
});
