// Startpunkt der Seite: verbindet die Bildschirme mit den einzelnen Modulen.
import { ROOMS, findRoom } from './rooms.js';
import { getSenderId, validateEntry } from './identity.js';
import { ApiError, fetchHistory, sendMessage } from './api.js';
import {
    acceptStreamEvent,
    clearMessages,
    isLeft,
    keepConnected,
    rememberMessage,
    switchRoom,
    waitMilliseconds,
} from './chat.js';
import { createMessageElement } from './render.js';
import { setupComposer } from './composer.js';
import { openStream } from './stream.js';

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
const roomSelect = document.getElementById('room-select');
const connectionStatus = document.getElementById('connection-status');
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

// Füllt die Raumwahl oben auf Bildschirm 2 mit denselben Räumen.
function renderRoomSelect() {
    for (const room of ROOMS) {
        const option = document.createElement('option');
        option.value = room.id;
        option.textContent = room.name;
        roomSelect.appendChild(option);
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

// Betritt einen Raum, beim ersten Mal und bei jedem Wechsel (S4): bricht
// Stream und Verlauf des alten Raums ab, leert die Liste, lädt den Verlauf
// und öffnet danach den Stream. Erst der Verlauf, damit der Stream mit
// dessen neuester Nachricht als Cursor nachholen kann, was dazwischen kam.
async function enterRoom(roomId) {
    const roomState = switchRoom(session.roomState, roomId);
    session.roomState = roomState;
    session.room = findRoom(roomId);
    roomTitle.textContent = session.room.name;
    roomSelect.value = roomId;
    messageList.replaceChildren();
    historyNotice.textContent = '';
    await loadHistory(roomState);
    if (isLeft(roomState)) {
        return;
    }
    keepConnected(roomState, streamConnection);
}

// Wird aufgerufen, wenn der Benutzer oben einen anderen Raum wählt.
function handleRoomSelectChange() {
    enterRoom(roomSelect.value);
    composerElements.input.focus();
}

// Zeigt oben den Zustand der Verbindung (S5). status kommt aus keepConnected:
// connecting, connected oder lost mit der Wartezeit bis zum nächsten Versuch.
function showConnectionStatus(status) {
    connectionStatus.dataset.state = status.state;
    if (status.state === 'connected') {
        connectionStatus.textContent = '● Verbunden';
    } else if (status.state === 'lost') {
        connectionStatus.textContent = `Verbindung weg – neuer Versuch in ${status.retryInSeconds} s`;
    } else {
        connectionStatus.textContent = 'Verbinde …';
    }
}

// Lädt den Verlauf von vorn, wenn der Server den Cursor abgelehnt hat
// (409 oder 400). Liste, Set und Cursor werden zuerst geleert.
async function reloadHistory(roomState) {
    clearMessages(roomState);
    messageList.replaceChildren();
    historyNotice.textContent = '';
    await loadHistory(roomState);
}

// Zeigt eine Nachricht aus dem Stream an, wenn sie neu ist und in den Raum
// gehört, der gerade angezeigt wird. Darum immer session.roomState und nicht
// der Zustand, mit dem der Stream geöffnet wurde.
function handleStreamEvent(event) {
    const message = acceptStreamEvent(session.roomState, event);
    if (message !== null) {
        appendMessage(message);
    }
}

// Lädt den Verlauf und zeigt ihn an, älteste oben. Schlägt das fehl, bleibt
// die Liste leer und eine Meldung sagt warum. Wurde der Raum inzwischen
// verlassen, wird die Antwort verworfen: Sie gehört nicht in die neue Liste.
async function loadHistory(roomState) {
    try {
        const messages = await fetchHistory(roomState.roomId);
        if (!isLeft(roomState)) {
            showMessages(roomState, messages);
        }
    } catch (error) {
        if (!isLeft(roomState)) {
            historyNotice.textContent = describeHistoryError(error);
        }
    }
}

// Zeigt die Nachrichten aus dem Verlauf an, jede nur einmal.
function showMessages(roomState, messages) {
    for (const message of messages) {
        const isNew = rememberMessage(roomState, message);
        if (isNew) {
            appendMessage(message);
        }
    }
}

// Hängt eine Nachricht unten an die Liste an und scrollt ans Ende, damit
// die neueste sichtbar ist.
function appendMessage(message) {
    const element = createMessageElement(message, session.senderId);
    messageList.appendChild(element);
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

// Was keepConnected von der Seite braucht. Im Test ersetzt chat.test.js
// diese Teile durch eigene, damit nichts wirklich wartet oder verbindet.
const streamConnection = {
    openStream: openStream,
    onEvent: handleStreamEvent,
    onStatus: showConnectionStatus,
    reloadHistory: reloadHistory,
    wait: waitMilliseconds,
};

renderRoomChoice();
renderRoomSelect();
entryForm.addEventListener('submit', handleEntrySubmit);
roomSelect.addEventListener('change', handleRoomSelectChange);
setupComposer(composerElements, sendToCurrentRoom);
