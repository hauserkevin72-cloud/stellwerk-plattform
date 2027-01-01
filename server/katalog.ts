// Stellwerke, die es gibt. Ob eines kostenlos ist und was es kostet, legt die Verwaltung fest.
export const VERSION = '0.4.0';
export interface Katalogeintrag { id: string; name: string; art: string; text: string; /** Liegt nicht im Programm, sondern kommt nach der Prüfung des Kontos vom Dienst. */ geladen?: boolean; /** Nimmt der Administrator ein Stellwerk aus dem Angebot, behalten es nur die Besitzer. */ zurueck?: boolean }
export const KATALOG: Katalogeintrag[] = [{ id: 'rottenburg', name: 'Rottenburg (Neckar)', art: 'Bauart L90', text: 'Vier Bahnhöfe zwischen Tübingen und Horb: Kilchberg, Rottenburg, Bieringen und Eyach' }, { id: 'lindental', name: 'Lindental (Testbahnhof)', art: 'Bauart Siemens', text: 'Erfundener kleiner Bahnhof zum Üben' }, { id: 'uebung', name: 'Testhausen (Übungsstellwerk)', art: 'Bauart L90', text: 'Erfundener Bahnhof mit vier Gleisen, Bahnübergang, Gleisanschluss und eigenem Fahrplan' }];

/** Veröffentlichte Stellwerke von Erstellern. Sie kommen vom Dienst und stehen nicht im Programm. */
let zusatz: Katalogeintrag[] = [];
export const ZUSATZ_ID = /^w[a-z0-9]{10,24}$/;
export const setzeZusatz = (l: Katalogeintrag[]) => { zusatz = l.filter(s => ZUSATZ_ID.test(s.id)); };
export const alleStellwerke = () => [...KATALOG, ...zusatz];
