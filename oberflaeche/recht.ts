// Rechtstexte an einer Stelle. Entwürfe: Vor einer Veröffentlichung muss sie jemand Rechtskundiges prüfen.
import type { Stand } from '../server/quelle.ts';
export const BEDINGUNGEN = [
  'Entwurf, noch nicht rechtlich geprüft.',
  'Stellbezirk ist Trainings- und Unterhaltungssoftware. Sie ist nicht zum Steuern echter Bahnanlagen bestimmt und ersetzt keine Ausbildung. Es besteht keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.',
  'Ein Konto darf anlegen, wer mindestens 16 Jahre alt ist oder die Zustimmung der Eltern hat. Das Konto ist persönlich. Gib dein Passwort und deine Codes nicht weiter. Wer andere belästigt oder Technik und Spiel mutwillig stört, kann gesperrt werden.',
  'Gekaufte und freigeschaltete Stellwerke gehören zu deinem Konto. Du kannst sie auf jedem Rechner nutzen, auf dem du dich anmeldest. Ein Schlüssel gilt einmal. Konto, Schlüssel und Stellwerksdateien dürfen nicht weitergegeben oder verkauft werden.',
  'Die Stimmen im Funk sind künstlich erzeugt. Sie dürfen nicht benutzt werden, um andere zu täuschen oder ihnen zu schaden.',
];
export const datenschutz = (art: Stand['art']) => [
  'Entwurf, noch nicht rechtlich geprüft.',
  'Gespeichert werden Benutzername, E-Mail-Adresse, ein Prüfwert deines Passworts, Rolle, freigeschaltete Stellwerke, Bestellungen, eingelöste Schlüssel, Spielzeit und gefahrene Züge. Spielstände bleiben auf deinem Rechner.',
  art === 'base44' ? 'Das Konto liegt bei Base44, einem Unternehmen von Wix. Base44 speichert die Daten in den USA und verschickt die Codes. Meldest du dich über einen Anbieter wie Google an, übermittelt er deine E-Mail-Adresse und deinen Namen.' : art === 'zentral' ? 'Das Konto liegt auf unserem Server. Deine Internetadresse wird nur als Prüfwert und höchstens einen Tag gespeichert, um Angriffe abzuwehren. Codes verschicken wir per E-Mail. Verbindest du Google, Discord oder Microsoft, speichern wir die Kennung, die uns der Anbieter dafür nennt.' : 'Im Testbetrieb bleibt alles auf diesem Rechner.',
  'Was du ins Mikrofon sprichst, wird nur auf deinem Rechner verarbeitet und nicht gespeichert.',
  'Du kannst deine Daten in den Einstellungen ansehen und dein Konto dort löschen. In Sicherungen verschwinden sie nach 14 Tagen. Eine Beschwerde ist bei jeder Datenschutzaufsicht möglich.',
];
