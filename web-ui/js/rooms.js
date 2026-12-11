// Die festen Räume des Chats (Spezifikation 3.3).
//
// Räume anlegen gehört nicht zum Auftrag. Darum stehen sie hier fest im Code.
// Die UUID muss fest sein: Nur so landen alle Fenster im selben Raum und
// finden den Verlauf nach einem Neustart wieder.
export const ROOMS = [
    { id: '01a56587-61ef-4653-9d52-bcf77f5d2f1a', name: 'Raum 1' },
    { id: '6508d119-1c9a-49ea-877f-3d92880dc6cc', name: 'Raum 2' },
    { id: 'dcb643bc-5d86-4bbf-9e44-f79c19d715ce', name: 'Raum 3' },
];

// Sucht einen Raum anhand seiner UUID. Liefert undefined, wenn es ihn nicht gibt.
export function findRoom(roomId) {
    return ROOMS.find((room) => room.id === roomId);
}
