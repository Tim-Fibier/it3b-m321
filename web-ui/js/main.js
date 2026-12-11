// Startpunkt der Seite: verbindet die Bildschirme mit den einzelnen Modulen.
import { ROOMS, findRoom } from './rooms.js';
import { getSenderId, validateEntry } from './identity.js';

// Der Zustand dieses Tabs: wer schreibt und in welchem Raum.
const session = {
    senderId: getSenderId(),
    senderName: '',
    room: null,
};

const entryScreen = document.getElementById('entry-screen');
const entryForm = document.getElementById('entry-form');
const nameInput = document.getElementById('name-input');
const roomChoice = document.getElementById('room-choice');
const entryError = document.getElementById('entry-error');
const chatScreen = document.getElementById('chat-screen');
const roomTitle = document.getElementById('room-title');
const ownName = document.getElementById('own-name');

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
    session.room = findRoom(roomId);
    showChatScreen();
}

// Wechselt zu Bildschirm 2 und zeigt Raum und eigenen Namen in der Kopfzeile.
function showChatScreen() {
    roomTitle.textContent = session.room.name;
    ownName.textContent = session.senderName;
    entryScreen.hidden = true;
    chatScreen.hidden = false;
}

renderRoomChoice();
entryForm.addEventListener('submit', handleEntrySubmit);
