// Stellwerke, die es gibt. Ob eines kostenlos ist und was es kostet, legt die Verwaltung fest.
export const VERSION = '0.4.0';
export interface Katalogeintrag { id: string; name: string; art: string; text: string }
export const KATALOG: Katalogeintrag[] = [{ id: 'rottenburg', name: 'Rottenburg (Neckar)', art: 'Bauart L90', text: 'Vier Bahnhöfe zwischen Tübingen und Horb: Kilchberg, Rottenburg, Bieringen und Eyach' }, { id: 'lindental', name: 'Lindental (Testbahnhof)', art: 'Bauart Siemens', text: 'Erfundener kleiner Bahnhof zum Üben' }];
