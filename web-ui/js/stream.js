// Der Live-Stream eines Raums: GET /api/stream mit fetch statt EventSource.
//
// fetch zeigt den Statuscode (409, 503, 502) und erlaubt, den Header
// Last-Event-ID selbst zu setzen. EventSource kann beides nicht
// (Spezifikation 2.3). Dafür liest die Seite den Körper selbst und gibt ihn
// an den Parser aus sse-parser.js.
import { ApiError, NETWORK_ERROR, callServer } from './api.js';
import { createSseParser, parseChunk } from './sse-parser.js';

// Öffnet den Stream eines Raums und ruft onEvent für jedes fertige Ereignis
// auf ({ id, data }). lastEventId ist der Cursor: Ist er gesetzt, schickt der
// Server zuerst alles, was nach dieser Nachricht kam. Ohne Cursor (leerer
// Raum) geht die Anfrage ohne den Header.
//
// Das Promise erfüllt sich, wenn der Server den Stream ordentlich beendet,
// und wird mit einem ApiError verworfen, wenn er nicht mit 200 antwortet oder
// die Verbindung abbricht. Die Neuverbindung entscheidet der Aufrufer.
// options.onOpen wird aufgerufen, sobald der Server mit 200 geantwortet hat:
// Erst dann gilt die Verbindung als wiederhergestellt.
// options.fetchFunction ist austauschbar für den Test.
export async function openStream(roomId, lastEventId, onEvent, options = {}) {
    const fetchFunction = options.fetchFunction ?? fetch;
    const roomParameter = encodeURIComponent(roomId);
    const url = `/api/stream?roomId=${roomParameter}`;
    const requestOptions = {
        headers: buildHeaders(lastEventId),
        signal: options.signal,
    };
    const response = await callServer(fetchFunction, url, requestOptions);
    if (response.status !== 200) {
        throw new ApiError(response.status, `Stream: HTTP ${response.status}`);
    }
    if (options.onOpen) {
        options.onOpen();
    }
    await readEvents(response.body, onEvent);
}

// Baut die Header der Anfrage. Last-Event-ID nur, wenn es einen Cursor gibt:
// Ein leerer Header wäre für den Server keine gültige UUID und ergäbe 400.
function buildHeaders(lastEventId) {
    const headers = { Accept: 'text/event-stream' };
    if (lastEventId) {
        headers['Last-Event-ID'] = lastEventId;
    }
    return headers;
}

// Liest den Körper Stück für Stück, bis der Server ihn schliesst.
// TextDecoder mit stream: true hält ein Zeichen zurück, dessen Bytes auf zwei
// Stücke verteilt sind (z. B. ein Umlaut), statt es kaputt auszugeben.
async function readEvents(body, onEvent) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser();
    let finished = false;
    while (!finished) {
        const chunk = await readChunk(reader);
        finished = chunk.done;
        if (!finished) {
            const text = decoder.decode(chunk.value, { stream: true });
            const events = parseChunk(parser, text);
            events.forEach(onEvent);
        }
    }
}

// Liest ein Stück. Bricht die Verbindung mitten im Stream ab (z. B. weil der
// chat-service neu startet), wirft read() einen Fehler; daraus wird ein
// ApiError ohne Status, wie bei einem Netzfehler.
async function readChunk(reader) {
    try {
        return await reader.read();
    } catch (error) {
        throw new ApiError(NETWORK_ERROR, `Stream abgebrochen: ${error.message}`);
    }
}
