// Mailversand über SMTP. Ohne Einstellung läuft der Server im Testbetrieb und verschickt nichts.
import { createTransport } from 'nodemailer';
import type { Mail } from './konten.ts';

/** SMTP_URL, zum Beispiel smtps://benutzer:schluessel@server:465, und SMTP_ABSENDER. Beides gehört nur auf den Server, nie ins Programm. */
export function versand(url = process.env.SMTP_URL, absender = process.env.SMTP_ABSENDER): ((m: Mail) => Promise<void>) | null {
  if (!url && !absender) return null; if (!url || !absender) throw new Error('SMTP_URL und SMTP_ABSENDER müssen beide gesetzt sein');
  // Zugangsdaten und Codes gehen nur verschlüsselt hinaus. Ausnahme ist ein Prüfserver auf diesem Rechner.
  const lokal = ['127.0.0.1', 'localhost'].includes(new URL(url).hostname);
  const t = createTransport({ url, requireTLS: !lokal, ignoreTLS: lokal, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000, disableFileAccess: true, disableUrlAccess: true } as object);
  return async m => { await t.sendMail({ from: absender, to: { name: '', address: m.an }, subject: m.betreff, text: m.text, headers: { 'Auto-Submitted': 'auto-generated' } }); };
}
