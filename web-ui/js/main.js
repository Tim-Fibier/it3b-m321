// Startpunkt der Seite: verbindet die Bildschirme mit den einzelnen Modulen.
import { ROOMS, findRoom } from './rooms.js';
import { getSenderId, validateEntry } from './identity.js';
import { ApiError, fetchHistory, sendMessage } from './api.js';
import { createRoomState, rememberMessage } from './chat.js';
import { createMessageElement } from './render.js';
import { setupComposer } from './composer.js';

// Der Zustand dieses Tabs: wer schreibt und in welchem Raum.
const session = {
    senderId: getSenderId(),
    senderName: '',
    room: null,
    roomState: null,
};

const entryScreen = document.getElementById('entry-screen');
const entryForm = document.getElementById('entry-form');
const nameInput = document.getElementById('name-input');
const roomChoice = document.getElementById('room-choice');
const entryError = document.getElementById('entry-error');
const chatScreen = document.getElementById('chat-screen');
const roomTitle = document.getElementById('room-title');
const ownName = document.getElementById('own-name');
const messageList = document.getElementById('message-list');
const historyNotice = document.getElementById('history-notice');
const composerElements = {
    form: document.getElementById('message-form'),
    input: document.getElementById('message-input'),
    button: document.getElementById('send-button'),
    error: document.getElementById('send-error'),
};

// Baut für jeden Raum aus rooms.js eine Auswahl mit Radio-Knopf.
// Die Liste entsteht im Code, damit Räume nur an einer Stelle stehen.
function renderRoomChoice() {
    for (const room of ROOMS) {
        const label = document.createElement('label');
        label.className = 'room-option';

        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'room';
        radio.value = room.id;
        label.appendChild(radio);

        const roomName = document.createTextNode(room.name);
        label.appendChild(roomName);

        roomChoice.appendChild(label);
    }
}

// Liest die UUID des gewählten Raums. Leer, wenn noch keiner gewählt ist.
function readSelectedRoomId() {
    const selected = entryForm.querySelector('input[name="room"]:checked');
    if (selected === null) {
        return '';
    }
    return selected.value;
}

// Prüft die Eingaben beim Klick auf «Betreten» oder bei Enter. Bei einem
// Fehler bleibt Bildschirm 1 stehen und zeigt die Meldung.
function handleEntrySubmit(event) {
    event.preventDefault();
    const roomId = readSelectedRoomId();
    const error = validateEntry(nameInput.value, roomId);
    if (error !== null) {
        entryError.textContent = error;
        return;
    }
    entryError.textContent = '';
    session.senderName = nameInput.value.trim();
    showChatScreen();
    enterRoom(roomId);
}

// Wechselt zu Bildschirm 2 und zeigt den eigenen Namen in der Kopfzeile.
function showChatScreen() {
    ownName.textContent = session.senderName;
    entryScreen.hidden = true;
    chatScreen.hidden = false;
    composerElements.input.focus();
}

// Betritt einen Raum: leert die Liste, setzt den Titel und lädt den Verlauf.
function enterRoom(roomId) {
    session.room = findRoom(roomId);
    session.roomState = createRoomState(roomId);
    roomTitle.textContent = session.room.name;
    messageList.replaceChildren();
    historyNotice.textContent = '';
    loadHistory(session.roomState);
}

// Lädt den Verlauf und zeigt ihn an, älteste oben. Schlägt das fehl, bleibt
// die Liste leer und eine Meldung sagt warum.
async function loadHistory(roomState) {
    try {
        const messages = await fetchHistory(roomState.roomId);
        showMessages(roomState, messages);
    } catch (error) {
        historyNotice.textContent = describeHistoryError(error);
    }
}

// Hängt Nachrichten unten an die Liste an, jede nur einmal, und scrollt ans
// Ende, damit die neueste sichtbar ist.
function showMessages(roomState, messages) {
    for (const message of messages) {
        const isNew = rememberMessage(roomState, message);
        if (isNew) {
            const element = createMessageElement(message, session.senderId);
            messageList.appendChild(element);
        }
    }
    messageList.scrollTop = messageList.scrollHeight;
}

// Übersetzt einen Fehler beim Laden des Verlaufs in eine Meldung für den
// Benutzer. 503: Datenbank weg. 502 oder keine Antwort: chat-service weg.
function describeHistoryError(error) {
    if (!(error instanceof ApiError)) {
        return 'Verlauf konnte nicht geladen werden.';
    }
    if (error.status === 503) {
        return 'Verlauf gerade nicht verfügbar.';
    }
    if (error.status === 502 || error.status === 0) {
        return 'Chat-Server nicht erreichbar. Der Verlauf konnte nicht geladen werden.';
    }
    return `Verlauf konnte nicht geladen werden (Fehler ${error.status}).`;
}

// Sendet den Text in den aktuellen Raum, mit Absender aus diesem Tab.
// Die Nachricht erscheint nicht sofort in der Liste, sondern erst, wenn sie
// über den Stream zurückkommt: So gibt es nur einen Weg in die Liste.
function sendToCurrentRoom(content) {
    const message = {
        roomId: session.roomState.roomId,
        senderId: session.senderId,
        senderName: session.senderName,
        content: content,
    };
    return sendMessage(message);
}

renderRoomChoice();
entryForm.addEventListener('submit', handleEntrySubmit);
setupComposer(composerElements, sendToCurrentRoom);
