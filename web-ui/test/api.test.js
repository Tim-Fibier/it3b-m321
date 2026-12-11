// Prüft fetchHistory mit einem Ersatz für fetch, ohne echten Server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, NETWORK_ERROR, fetchHistory } from '../js/api.js';

const ROOM_ID = '01a56587-61ef-4653-9d52-bcf77f5d2f1a';

// Baut ein fetch, das immer mit diesem Status und diesem Inhalt antwortet
// und sich die aufgerufene Adresse merkt.
function createFakeFetch(status, body) {
    // Antwortet wie fetch und merkt sich die Adresse.
    const fakeFetch = async (url) => {
        fakeFetch.calledUrl = url;
        return {
            ok: status >= 200 && status < 300,
            status: status,
            json: async () => body,
        };
    };
    return fakeFetch;
}

// Prüft, dass fetchHistory einen ApiError mit genau diesem Status wirft.
async function assertFailsWithStatus(fakeFetch, expectedStatus) {
    await assert.rejects(fetchHistory(ROOM_ID, fakeFetch), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, expectedStatus);
        return true;
    });
}

// Bei 200 kommt die Liste so zurück, wie der Server sie geschickt hat.
test('200 liefert die Liste des Verlaufs', async () => {
    const history = [{ id: 'a' }, { id: 'b' }];
    const fakeFetch = createFakeFetch(200, history);

    const messages = await fetchHistory(ROOM_ID, fakeFetch);

    assert.deepEqual(messages, history);
    assert.equal(fakeFetch.calledUrl, `/api/messages?roomId=${ROOM_ID}`);
});

// 503: Die Datenbank ist weg. Die Seite zeigt «Verlauf gerade nicht verfügbar».
test('503 wird als Fehler mit Status 503 gemeldet', async () => {
    const fakeFetch = createFakeFetch(503, null);

    await assertFailsWithStatus(fakeFetch, 503);
});

// 502: nginx erreicht den chat-service nicht.
test('502 wird als Fehler mit Status 502 gemeldet', async () => {
    const fakeFetch = createFakeFetch(502, null);

    await assertFailsWithStatus(fakeFetch, 502);
});

// Kommt gar keine Antwort, wirft fetch selbst. Das wird zu Status 0.
test('Netzfehler wird als Fehler mit Status 0 gemeldet', async () => {
    // Ein fetch, das wie bei einem Netzfehler gar keine Antwort bekommt.
    const failingFetch = async () => {
        throw new TypeError('Failed to fetch');
    };

    await assertFailsWithStatus(failingFetch, NETWORK_ERROR);
});
