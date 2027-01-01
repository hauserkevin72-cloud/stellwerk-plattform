// Rechtstexte an einer Stelle. Entwürfe: Vor einer Veröffentlichung muss sie jemand Rechtskundiges prüfen.
import type { Stand } from '../server/quelle.ts';
export const BEDINGUNGEN = [
  'Entwurf, noch nicht rechtlich geprüft.',
  'Stellbezirk ist Trainings- und Unterhaltungssoftware. Sie ist nicht zum Steuern echter Bahnanlagen bestimmt und ersetzt keine Ausbildung. Es besteht keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.',
  'Ein Konto darf anlegen, wer mindestens 16 Jahre alt ist oder die Zustimmung der Eltern hat. Das Konto ist persönlich. Gib dein Passwort und deine Codes nicht weiter. Wer andere belästigt oder Technik und Spiel mutwillig stört, kann gesperrt werden.',
  'Gekaufte und freigeschaltete Stellwerke gehören zu deinem Konto. Du kannst sie auf jedem Rechner nutzen, auf dem du dich anmeldest.',
  'Die Stimmen im Funk sind künstlich erzeugt. Sie dürfen nicht benutzt werden, um andere zu täuschen oder ihnen zu schaden.',
];
export const datenschutz = (art: Stand['art']) => [
  'Entwurf, noch nicht rechtlich geprüft.',
  art === 'base44' ? 'Gespeichert werden E-Mail-Adresse, Passwort (nur als Prüfwert), Benutzername, der Zeitpunkt deiner Zustimmung, Rolle, freigeschaltete Stellwerke, Spielzeit und gefahrene Züge. Meldest du dich über einen Anbieter wie Google an, übermittelt er deine E-Mail-Adresse und deinen Namen.' : 'Gespeichert werden Benutzername, E-Mail-Adresse, ein Prüfwert deines Passworts, freigeschaltete Stellwerke, Spielstände, Spielzeit und gefahrene Züge. Im Testbetrieb bleibt alles auf diesem Rechner.',
  ...(art === 'base44' ? ['Die Konten liegen bei Base44, einem Unternehmen von Wix. Die Daten werden in den USA gespeichert. Spielstände bleiben auf deinem Rechner.'] : []),
  'Was du ins Mikrofon sprichst, wird nur auf deinem Rechner verarbeitet und nicht gespeichert.',
  'Du kannst deine Daten in den Einstellungen ansehen und dein Konto dort löschen. Eine Beschwerde ist bei jeder Datenschutzaufsicht möglich.',
];
