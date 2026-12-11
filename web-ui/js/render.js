// Baut aus einer Nachricht das Element, das in der Liste des Chats steht.
//
// Sicherheitsregel (Spezifikation S6): Text, der von einem anderen Benutzer
// kommt (Name und Nachricht), gelangt nur über textContent in die Seite, nie
// über innerHTML. textContent setzt reinen Text: Der Browser liest
// "<img src=x onerror=alert(1)>" dann als Zeichen und nicht als HTML-Code.

// Zeigt die Uhrzeit einer Nachricht als HH:MM in der Zeitzone des Browsers.
// sentAt kommt vom Server als UTC-Zeitpunkt, z. B. "2026-12-11T08:05:00Z".
export function formatTime(sentAt) {
    const date = new Date(sentAt);
    const options = { hour: '2-digit', minute: '2-digit' };
    return date.toLocaleTimeString('de-CH', options);
}

// Baut das Listenelement für eine Nachricht. ownSenderId ist die senderId
// dieses Tabs: Stimmt sie mit der der Nachricht überein, ist es eine eigene
// Nachricht und bekommt eine andere Klasse (rechts, andere Farbe).
export function createMessageElement(message, ownSenderId) {
    const item = document.createElement('li');
    item.className = chooseMessageClass(message, ownSenderId);
    item.dataset.messageId = message.id;

    const meta = createMetaLine(message);
    item.appendChild(meta);

    const text = document.createElement('p');
    text.className = 'message-text';
    text.textContent = message.content;
    item.appendChild(text);

    return item;
}

// Entscheidet, ob die Nachricht als eigene oder als fremde angezeigt wird.
function chooseMessageClass(message, ownSenderId) {
    if (message.senderId === ownSenderId) {
        return 'message message-own';
    }
    return 'message message-foreign';
}

// Baut die Zeile über dem Text: Absender und Uhrzeit.
function createMetaLine(message) {
    const meta = document.createElement('div');
    meta.className = 'message-meta';

    const sender = document.createElement('span');
    sender.className = 'message-sender';
    sender.textContent = message.senderName;
    meta.appendChild(sender);

    const time = document.createElement('span');
    time.className = 'message-time';
    time.textContent = formatTime(message.sentAt);
    meta.appendChild(time);

    return meta;
}
