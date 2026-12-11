// Die Aufrufe an den chat-service. Der Browser spricht nur mit dem gateway:
// Alles unter /api/ leitet nginx an den chat-service weiter (gleicher Ursprung,
// darum kein CORS).

// Statuscode für «gar keine Antwort», z. B. wenn der gateway nicht läuft.
export const NETWORK_ERROR = 0;

// Ein Aufruf, der nicht mit Erfolg endete. status ist der HTTP-Statuscode
// oder NETWORK_ERROR. Daran entscheidet die Oberfläche, welche Meldung sie
// zeigt und ob sich ein neuer Versuch lohnt.
export class ApiError extends Error {
    // Merkt sich den Statuscode neben der technischen Meldung.
    constructor(status, message) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

// Lädt den Verlauf eines Raums: höchstens 50 Nachrichten, älteste zuerst.
// Wirft einen ApiError, wenn der Server nicht mit 200 antwortet oder gar
// nicht erreichbar ist. fetchFunction ist austauschbar, damit der Test ohne
// Server läuft.
export async function fetchHistory(roomId, fetchFunction = fetch) {
    const roomParameter = encodeURIComponent(roomId);
    const url = `/api/messages?roomId=${roomParameter}`;
    const response = await callServer(fetchFunction, url);
    if (!response.ok) {
        throw new ApiError(response.status, `Verlauf: HTTP ${response.status}`);
    }
    return response.json();
}

// Sendet eine Nachricht. message enthält roomId, senderId, senderName und
// content. Der Server antwortet mit 202: angenommen, aber noch nicht
// gespeichert. Die Nachricht selbst kommt danach über den Stream zurück.
// Wirft einen ApiError bei jeder anderen Antwort oder ohne Antwort.
export async function sendMessage(message, fetchFunction = fetch) {
    const options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
    };
    const response = await callServer(fetchFunction, '/api/messages', options);
    if (response.status !== 202) {
        throw new ApiError(response.status, `Senden: HTTP ${response.status}`);
    }
    return response.json();
}

// Führt den Aufruf aus und macht aus einem Netzfehler einen ApiError.
// fetch selbst wirft nur, wenn gar keine Antwort kommt; ein 502 oder 503 ist
// für fetch eine normale Antwort. Exportiert, weil auch stream.js sie braucht.
export async function callServer(fetchFunction, url, options) {
    try {
        return await fetchFunction(url, options);
    } catch (error) {
        throw new ApiError(NETWORK_ERROR, `Keine Antwort: ${error.message}`);
    }
}
