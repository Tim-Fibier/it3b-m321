// Das Eingabefeld unten im Chat: Text eingeben und senden.
//
// Knopf und Enter lösen beide das submit-Ereignis des Formulars aus und
// landen so in derselben Funktion. Leerer Text wird zweimal abgefangen: Der
// Knopf ist gesperrt, und die Sende-Funktion prüft nochmals (Spezifikation S6).

// Die Meldung, wenn der chat-service nicht erreichbar ist (Spezifikation S7).
export const SERVER_UNAVAILABLE_MESSAGE =
    'Nachricht konnte nicht gesendet werden. Der Chat-Server ist momentan nicht erreichbar. ' +
    'Bitte versuche es später erneut.';

// Verbindet Formular, Feld, Knopf und Fehlerzeile mit der Sende-Funktion.
// elements: { form, input, button, error }. sendContent bekommt den Text und
// liefert ein Promise, das bei Erfolg erfüllt und bei Fehler verworfen wird.
export function setupComposer(elements, sendContent) {
    const composer = { elements: elements, sendContent: sendContent, sending: false };
    elements.input.addEventListener('input', () => updateSendButton(composer));
    elements.form.addEventListener('submit', (event) => handleSubmit(composer, event));
    updateSendButton(composer);
}

// Sperrt den Knopf, solange kein Text da ist oder gerade gesendet wird.
// Während des Sendens gesperrt: Ein Doppelklick schickt sonst zweimal.
function updateSendButton(composer) {
    const isEmpty = composer.elements.input.value.trim() === '';
    composer.elements.button.disabled = isEmpty || composer.sending;
}

// Wird bei Klick auf «Senden» und bei Enter aufgerufen. Verhindert das
// Neuladen der Seite, das ein Formular sonst auslösen würde.
function handleSubmit(composer, event) {
    event.preventDefault();
    submitMessage(composer);
}

// Sendet den Text. Nur nach Erfolg wird das Feld geleert. Bei einem Fehler
// bleibt der Text stehen, damit der Benutzer ihn später selbst nochmals
// senden kann; automatisch wiederholt wird nichts.
async function submitMessage(composer) {
    const { input, error } = composer.elements;
    const content = input.value.trim();
    if (content === '' || composer.sending) {
        return;
    }
    composer.sending = true;
    updateSendButton(composer);
    try {
        await composer.sendContent(content);
        input.value = '';
        error.textContent = '';
    } catch (sendError) {
        error.textContent = describeSendError(sendError);
    } finally {
        composer.sending = false;
        updateSendButton(composer);
    }
}

// Übersetzt einen Fehler beim Senden in eine Meldung für den Benutzer.
// 502: chat-service weg. 503: Broker weg. 0: gar keine Antwort.
function describeSendError(sendError) {
    const status = sendError.status;
    if (status === 502 || status === 503 || status === 0) {
        return SERVER_UNAVAILABLE_MESSAGE;
    }
    if (status === 400) {
        return 'Der Server hat die Nachricht abgelehnt. Bitte prüfe den Text.';
    }
    return 'Nachricht konnte nicht gesendet werden.';
}
