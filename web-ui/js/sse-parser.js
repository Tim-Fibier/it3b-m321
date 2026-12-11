// Zerlegt einen Server-Sent-Events-Stream in einzelne Ereignisse.
//
// EventSource im Browser kann das selbst, gibt aber bei 502 auf und zeigt
// keinen Statuscode. Darum liest die Seite den Stream mit fetch und braucht
// diesen eigenen Parser (Spezifikation 2.3).
//
// Das Format (Spezifikation 2.4): Zeilen "feld:wert", eine Leerzeile beendet
// ein Ereignis. Zeilen mit ":" am Anfang sind Kommentare (:verbunden, :ping).
// Gebraucht werden nur id und data; alles andere wird übersprungen.
//
// fetch liefert den Text in Stücken beliebiger Grösse. Ein Stück kann mitten
// in einer Zeile enden. Darum hält der Parser den Rest bis zum nächsten
// Zeilenende zurück.

// Legt einen leeren Parser an. buffer: angefangene Zeile ohne Zeilenende.
// id und dataLines: das Ereignis, das gerade gelesen wird.
export function createSseParser() {
    return {
        buffer: '',
        id: null,
        dataLines: [],
    };
}

// Nimmt ein Textstück an und liefert die Ereignisse, die damit fertig
// geworden sind, als Liste von { id, data }. Oft ist die Liste leer, weil
// das Stück nur einen Teil eines Ereignisses enthielt.
export function parseChunk(parser, chunk) {
    const events = [];
    parser.buffer += chunk;
    let lineEnd = parser.buffer.indexOf('\n');
    while (lineEnd !== -1) {
        const line = parser.buffer.slice(0, lineEnd);
        parser.buffer = parser.buffer.slice(lineEnd + 1);
        const event = processLine(parser, removeCarriageReturn(line));
        if (event !== null) {
            events.push(event);
        }
        lineEnd = parser.buffer.indexOf('\n');
    }
    return events;
}

// Der Standard erlaubt auch "\r\n" als Zeilenende. Das "\r" bleibt beim
// Trennen an "\n" am Ende der Zeile hängen und wird hier entfernt.
function removeCarriageReturn(line) {
    if (line.endsWith('\r')) {
        return line.slice(0, -1);
    }
    return line;
}

// Verarbeitet eine vollständige Zeile. Liefert ein Ereignis, wenn die Zeile
// leer ist und damit ein Ereignis abschliesst, sonst null.
function processLine(parser, line) {
    if (line === '') {
        return finishEvent(parser);
    }
    if (line.startsWith(':')) {
        return null;
    }
    const field = readField(line);
    if (field.name === 'id') {
        parser.id = field.value;
    } else if (field.name === 'data') {
        parser.dataLines.push(field.value);
    }
    return null;
}

// Trennt "name:wert" am ersten Doppelpunkt. Ein einzelnes Leerzeichen nach
// dem Doppelpunkt gehört nicht zum Wert. Spring schreibt "id:abc" ohne
// Leerzeichen, andere Server "id: abc"; beides ergibt "abc".
function readField(line) {
    const colon = line.indexOf(':');
    if (colon === -1) {
        return { name: line, value: '' };
    }
    const name = line.slice(0, colon);
    let value = line.slice(colon + 1);
    if (value.startsWith(' ')) {
        value = value.slice(1);
    }
    return { name: name, value: value };
}

// Schliesst das aktuelle Ereignis ab und setzt den Parser für das nächste
// zurück. Ohne data-Zeile gibt es nichts zu melden. Mehrere data-Zeilen
// gehören zusammen und werden mit Zeilenumbruch verbunden.
function finishEvent(parser) {
    const hasData = parser.dataLines.length > 0;
    const event = {
        id: parser.id,
        data: parser.dataLines.join('\n'),
    };
    parser.id = null;
    parser.dataLines = [];
    if (!hasData) {
        return null;
    }
    return event;
}
