// Pflichttest S6: Fremder Text erscheint als Text, nie als HTML.
// jsdom stellt ein DOM wie im Browser bereit, damit render.js ohne Browser
// laufen kann.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createMessageElement, formatTime } from '../js/render.js';

const dom = new JSDOM('<!DOCTYPE html><body></body>');
globalThis.document = dom.window.document;

const OWN_SENDER_ID = 'eigene-id';
const ATTACK = '<img src=x onerror=alert(1)>';

// Baut eine Nachricht mit Standardwerten; der Test überschreibt nur, was er prüft.
function buildMessage(overrides) {
    const message = {
        id: 'nachricht-1',
        roomId: 'raum-1',
        senderId: 'fremde-id',
        senderName: 'Anna',
        content: 'Hallo',
        sentAt: '2026-12-11T08:05:00Z',
    };
    return Object.assign(message, overrides);
}

// HTML im Nachrichtentext wird nicht zu einem Element, sondern bleibt Text.
test('HTML im Text erscheint als Text, nicht als Bild', () => {
    const message = buildMessage({ content: ATTACK });

    const element = createMessageElement(message, OWN_SENDER_ID);

    const image = element.querySelector('img');
    const text = element.querySelector('.message-text');
    assert.equal(image, null);
    assert.equal(text.textContent, ATTACK);
});

// Auch der Name kommt von einem anderen Benutzer und darf kein HTML werden.
test('HTML im Absendernamen erscheint als Text, nicht als Bild', () => {
    const message = buildMessage({ senderName: ATTACK });

    const element = createMessageElement(message, OWN_SENDER_ID);

    const image = element.querySelector('img');
    const sender = element.querySelector('.message-sender');
    assert.equal(image, null);
    assert.equal(sender.textContent, ATTACK);
});

// Eigene und fremde Nachrichten sind auf einen Blick zu unterscheiden (S3).
test('eigene und fremde Nachricht haben verschiedene Klassen', () => {
    const own = buildMessage({ senderId: OWN_SENDER_ID });
    const foreign = buildMessage({ senderId: 'fremde-id' });

    const ownElement = createMessageElement(own, OWN_SENDER_ID);
    const foreignElement = createMessageElement(foreign, OWN_SENDER_ID);

    assert.ok(ownElement.classList.contains('message-own'));
    assert.ok(foreignElement.classList.contains('message-foreign'));
});

// Die Uhrzeit steht als HH:MM da. Der Test-Container läuft in UTC (TZ=UTC
// im Dockerfile.test), darum ist 08:05Z hier 08:05.
test('Uhrzeit wird als HH:MM angezeigt', () => {
    const time = formatTime('2026-12-11T08:05:00Z');

    assert.equal(time, '08:05');
});
