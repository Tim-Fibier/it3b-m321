// Prüft zwei Regeln am Quelltext selbst, damit sie nicht still verloren gehen:
// 1. Über jeder Funktion, Klasse und Methode steht ein Kommentar (S8, CLAUDE.md).
// 2. Nirgends wird HTML aus Text gebaut (S6): kein innerHTML, outerHTML,
//    insertAdjacentHTML oder document.write.
//
// Der Test liest die Dateien als Text, Zeile für Zeile. Er versteht kein
// JavaScript; er erkennt die Formen, die in diesem Projekt vorkommen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));
const SOURCE_DIRECTORY = fileURLToPath(new URL('../js/', import.meta.url));
const THIS_FILE = basename(fileURLToPath(import.meta.url));

// Zeilen, die eine Funktion, Klasse oder Methode beginnen:
// function name(  |  async function name(  |  export function name(
const FUNCTION_DECLARATION = /^(export\s+)?(async\s+)?function\s+\w+/;
// const name = (...) =>  |  const name = async (...) =>  |  const name = x =>
const ARROW_CONSTANT = /^(export\s+)?const\s+\w+\s*=\s*(async\s+)?(\([^)]*\)|\w+)\s*=>/;
// class Name  |  export class Name
const CLASS_DECLARATION = /^(export\s+)?class\s+\w+/;
// Methode in einer Klasse oder einem Objekt: name(...) {  (ohne if, for, ...)
const METHOD = /^(async\s+)?(\w+)\s*\([^)]*\)\s*\{$/;
const NOT_METHODS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function']);

// Was HTML aus Text bauen würde. Weil diese Zeile die Wörter selbst enthält,
// nimmt der zweite Test diese Datei aus.
const HTML_SINKS = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write'];

// Liefert alle .js-Dateien eines Ordners mit vollem Pfad.
function listScripts(directory) {
    const names = readdirSync(directory).filter((name) => name.endsWith('.js'));
    return names.map((name) => join(directory, name));
}

// Alle Dateien, die geprüft werden: die Oberfläche und ihre Tests.
function allScripts() {
    const sources = listScripts(SOURCE_DIRECTORY);
    const tests = listScripts(TEST_DIRECTORY);
    return [...sources, ...tests];
}

// Sagt, ob eine Zeile eine Funktion, Klasse oder Methode beginnt.
function startsFunction(trimmedLine) {
    if (FUNCTION_DECLARATION.test(trimmedLine)) {
        return true;
    }
    if (ARROW_CONSTANT.test(trimmedLine) || CLASS_DECLARATION.test(trimmedLine)) {
        return true;
    }
    const method = METHOD.exec(trimmedLine);
    return method !== null && !NOT_METHODS.has(method[2]);
}

// Sagt, ob eine Zeile das Ende eines Kommentars ist: eine //-Zeile oder das
// Ende eines /* ... */-Blocks.
function isComment(trimmedLine) {
    return trimmedLine.startsWith('//') || trimmedLine.endsWith('*/');
}

// Sucht in einer Datei alle Funktionen ohne Kommentar in der Zeile direkt
// darüber und liefert sie als "datei:zeile: text".
function findUncommentedFunctions(path) {
    const lines = readFileSync(path, 'utf8').split('\n');
    const findings = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index].trim();
        const lineAbove = index > 0 ? lines[index - 1].trim() : '';
        if (startsFunction(line) && !isComment(lineAbove)) {
            findings.push(`${basename(path)}:${index + 1}: ${line}`);
        }
    }
    return findings;
}

// Sucht in einer Datei Code, der HTML aus Text baut. Kommentarzeilen zählen
// nicht: Dort darf erklärt werden, warum es innerHTML hier nicht gibt.
function findHtmlSinks(path) {
    const lines = readFileSync(path, 'utf8').split('\n');
    const findings = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index].trim();
        const usesSink = HTML_SINKS.some((sink) => line.includes(sink));
        if (usesSink && !isComment(line)) {
            findings.push(`${basename(path)}:${index + 1}: ${line}`);
        }
    }
    return findings;
}

// Regel 1: Jede Funktion, Klasse und Methode hat einen Kommentar direkt darüber.
test('über jeder Funktion steht ein Kommentar', () => {
    const findings = allScripts().flatMap(findUncommentedFunctions);

    assert.deepEqual(findings, []);
});

// Regel 2: Kein Code baut HTML aus Text. Diese Datei selbst ist ausgenommen,
// weil HTML_SINKS die verbotenen Wörter als Text enthält.
test('nirgends wird HTML aus Text gebaut', () => {
    const scripts = allScripts().filter((path) => basename(path) !== THIS_FILE);
    const findings = scripts.flatMap(findHtmlSinks);

    assert.deepEqual(findings, []);
});

// Der Test selbst muss etwas finden können, sonst wäre «keine Funde»
// wertlos. Darum ein Beispiel mit und eines ohne Kommentar.
test('die Erkennung findet eine Funktion ohne Kommentar', () => {
    assert.equal(startsFunction('function withoutComment() {'), true);
    assert.equal(startsFunction('export async function load(roomId) {'), true);
    assert.equal(startsFunction('const handler = (event) => {'), true);
    assert.equal(startsFunction('constructor(status, message) {'), true);
    assert.equal(startsFunction('if (ready) {'), false);
    assert.equal(isComment('// erklärt die Funktion'), true);
    assert.equal(isComment('const value = 1;'), false);
});
