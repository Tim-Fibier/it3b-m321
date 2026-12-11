// Prüft das Eingabefeld: leeren nur nach Erfolg, Meldung bei Fehler, kein
// leerer Text. Der Server ist ein Ersatz für fetch, das DOM kommt von jsdom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { SERVER_UNAVAILABLE_MESSAGE, setupComposer } from '../js/composer.js';
import { sendMessage } from '../js/api.js';

// Baut ein Formular wie in index.html und verbindet es mit einem Ersatz für
// fetch, der immer mit status antwortet. Zählt, wie oft gesendet wurde.
function createComposer(status) {
    const dom = new JSDOM(`
        <form id="message-form">
            <p id="send-error"></p>
            <input id="message-input">
            <button id="send-button" type="submit">Senden</button>
        </form>`);
    const document = dom.window.document;
    const elements = {
        form: document.getElementById('message-form'),
        input: document.getElementById('message-input'),
        button: document.getElementById('send-button'),
        error: document.getElementById('send-error'),
    };
    const calls = [];
    // Antwortet wie fetch mit status und merkt sich den gesendeten Körper.
    const fakeFetch = async (url, options) => {
        calls.push(JSON.parse(options.body));
        return { ok: status === 202, status: status, json: async () => ({}) };
    };
    // So ruft main.js sendMessage auf, nur mit dem Ersatz für fetch.
    const sendContent = (content) => sendMessage({ content: content }, fakeFetch);
    setupComposer(elements, sendContent);
    return { window: dom.window, elements: elements, calls: calls };
}

// Tippt Text ins Feld, so dass das input-Ereignis wie beim Tippen kommt.
function typeText(composer, text) {
    composer.elements.input.value = text;
    const inputEvent = new composer.window.Event('input');
    composer.elements.input.dispatchEvent(inputEvent);
}

// Löst das Absenden aus, so wie Klick oder Enter es tun, und wartet, bis
// der Ersatz-Server geantwortet hat.
async function submitForm(composer) {
    const submitEvent = new composer.window.Event('submit', { cancelable: true });
    composer.elements.form.dispatchEvent(submitEvent);
    await new Promise((resolve) => setImmediate(resolve));
}

// Nach 202 ist die Nachricht angenommen: Das Feld wird leer.
test('202 leert das Feld', async () => {
    const composer = createComposer(202);
    typeText(composer, 'Hallo');

    await submitForm(composer);

    assert.equal(composer.calls.length, 1);
    assert.equal(composer.calls[0].content, 'Hallo');
    assert.equal(composer.elements.input.value, '');
    assert.equal(composer.elements.error.textContent, '');
});

// 502: Der Text bleibt stehen, und die Meldung aus S7 erscheint.
test('502 lässt den Text stehen und zeigt die Meldung', async () => {
    const composer = createComposer(502);
    typeText(composer, 'Hallo');

    await submitForm(composer);

    assert.equal(composer.elements.input.value, 'Hallo');
    assert.equal(composer.elements.error.textContent, SERVER_UNAVAILABLE_MESSAGE);
    assert.equal(composer.elements.button.disabled, false);
});

// 503 (Broker weg) zeigt dieselbe Meldung.
test('503 zeigt dieselbe Meldung', async () => {
    const composer = createComposer(503);
    typeText(composer, 'Hallo');

    await submitForm(composer);

    assert.equal(composer.elements.input.value, 'Hallo');
    assert.equal(composer.elements.error.textContent, SERVER_UNAVAILABLE_MESSAGE);
});

// Nur Leerzeichen: Der Knopf ist gesperrt.
test('nur Leerzeichen sperrt den Knopf', () => {
    const composer = createComposer(202);

    typeText(composer, '   ');

    assert.equal(composer.elements.button.disabled, true);
});

// Enter löst submit aus, auch wenn der Knopf gesperrt ist. Die Sende-Funktion
// prüft darum selbst nochmals und sendet nichts.
test('Enter mit nur Leerzeichen sendet nichts', async () => {
    const composer = createComposer(202);
    typeText(composer, '   ');

    await submitForm(composer);

    assert.equal(composer.calls.length, 0);
});

// Mit Text wird der Knopf frei.
test('Text gibt den Knopf frei', () => {
    const composer = createComposer(202);

    typeText(composer, 'Hallo');

    assert.equal(composer.elements.button.disabled, false);
});
