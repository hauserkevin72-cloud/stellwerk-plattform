// Kleiner Nachbau der Base44-Schnittstelle für Tests. Antworten und Rechteprüfung folgen dem Entwicklungsserver aus dem Paket `base44` 0.3.17,
// die Regeln kommen aus base44/entities. Das ersetzt keine Probe mit der echten App.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
type S = Record<string, any>;
const ordner = new URL('../base44/entities/', import.meta.url), schemata: Record<string, S> = Object.fromEntries(readdirSync(ordner).map(f => JSON.parse(readFileSync(new URL(f, ordner), 'utf8'))).map(s => [s.name, s]));
const feld = (k: string, x: S) => x[k.replace(/^data\./, '')];
function passt(regel: any, satz: S, u: S | undefined): boolean {
  if (regel === undefined) return true; if (typeof regel === 'boolean') return regel; if (!u) return false;
  return Object.entries(regel).every(([k, v]: [string, any]) => k === '$or' ? v.some((r: S) => passt(r, satz, u)) : k === 'user_condition' ? Object.entries(v).every(([a, b]) => feld(a, u) === b) : feld(k, satz) === String(v).replace(/\{\{user\.(\w+)\}\}/g, (_, a) => u[a]));
}
/** Echte Zugänge von Base44 sind mehrere hundert Zeichen lang. Kurze im Nachbau haben einen Fehler verdeckt. */
export const zugang = (id: string) => `token-${id}.${'Ab1-'.repeat(300)}`;
export async function base44Nachbau() {
  const nutzer: S[] = [], daten: Record<string, S[]> = Object.fromEntries(Object.keys(schemata).map(n => [n, []])), codes = new Map<string, string>(), pw = new Map<string, string>(); let uhr = 0, aus = false, stoerung = 0; const gesperrt = new Set<string>();
  const jetzt = () => new Date(Date.UTC(2027, 0, 1) + ++uhr * 1000).toISOString().replace('Z', '000'), anlegen = (email: string, role = 'user') => { const u = { id: randomUUID().replaceAll('-', '').slice(0, 24), email, role, disabled: null, is_verified: true, created_date: jetzt() }; nutzer.push(u); return u; };
  const s = createServer((q, a) => { let t = ''; q.on('data', d => { t += d; }); q.on('end', () => {
    const sende = (n: number, x: object) => { a.writeHead(n, { 'content-type': 'application/json' }).end(JSON.stringify(x)); }; if (aus) { q.socket.destroy(); return; }
    const url = new URL(q.url!, 'http://x'), b: S = t ? JSON.parse(t) : {}, token = q.headers.authorization?.slice(7), u = nutzer.find(x => zugang(x.id) === token);
    if (!url.pathname.startsWith('/api/apps/app1/')) return sende(404, {});
    const [was, id] = url.pathname.split('/').slice(4) as string[], rest = url.pathname.split('/').slice(5);
    if (was === 'auth') switch (id) {
      case 'register': if (nutzer.some(x => x.email === b.email)) return sende(400, { message: 'A user with this email already exists' }); codes.set(b.email, '123456'); pw.set(b.email, b.password); return sende(200, {});
      case 'resend-otp': codes.set(b.email, '654321'); return sende(200, {});
      case 'verify-otp': if (codes.get(b.email) !== b.otp_code) return sende(400, { message: 'Invalid or expired verification code' }); codes.delete(b.email); return sende(200, { access_token: zugang(anlegen(b.email).id), success: true });
      case 'login': { const x = nutzer.find(y => y.email === b.email); if (!x && pw.get(b.email) === b.password) return sende(403, {}); return x && pw.get(b.email) === b.password ? sende(200, { access_token: zugang(x.id) }) : sende(401, {}); }
      case 'change-password': if (u?.id !== b.user_id || pw.get(u!.email) !== b.current_password) return sende(400, {}); pw.set(u!.email, b.new_password); return sende(200, {});
      default: return sende(200, {});
    }
    if (u && stoerung > 0) { stoerung--; return sende(401, {}); }
    const name = rest[0]!, satzId = rest[1]; if (!u || gesperrt.has(token!)) return sende(401, { error: 'Unauthorized' });
    if (name === 'User') return satzId === 'me' ? sende(200, u) : q.method === 'GET' ? sende(200, u.role === 'admin' ? [...nutzer].reverse() : [u]) : sende(403, {});
    const sch = schemata[name], l = daten[name]; if (!sch || !l) return sende(404, {});
    const verboten = (op: string, satz: S) => Object.entries(b).some(([k, v]) => { const r = sch.properties[k]?.rls; return r && satz[k] !== v && !passt(r[op] ?? r.write, satz, u); });
    if (q.method === 'GET') { const f = JSON.parse(url.searchParams.get('q') ?? '{}'); return sende(200, l.filter(x => Object.entries(f).every(([k, v]) => x[k] === v) && passt(sch.rls.read, x, u)).sort((x, y) => (x.created_date < y.created_date ? -1 : 1) * (url.searchParams.get('sort')?.startsWith('-') ? -1 : 1)).slice(0, Number(url.searchParams.get('limit') ?? 50))); }
    if (q.method === 'POST') { const e = { created_by_id: u.id }; if (!passt(sch.rls.create, { ...b, ...e }, u) || verboten('create', e)) return sende(403, {}); if (sch.required.some((k: string) => b[k] === undefined)) return sende(422, {}); const n = { ...b, ...e, id: randomUUID(), created_date: jetzt(), updated_date: jetzt() }; l.push(n); return sende(201, n); }
    const x = l.find(y => y.id === satzId); if (!x || !passt(sch.rls[q.method === 'PUT' ? 'update' : 'delete'], x, u)) return sende(404, {});
    if (q.method === 'PUT') { if (verboten('update', x)) return sende(403, {}); Object.assign(x, b, { updated_date: jetzt() }); return sende(200, x); } l.splice(l.indexOf(x), 1); return sende(200, {});
  }); });
  await new Promise<void>(g => s.listen(0, '127.0.0.1', g));
  return { adresse: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, schemata, nutzer, daten, pw, anlegen, /** Die nächsten n Anfragen scheitern mit 401, obwohl der Zugang gilt. */ stoere: (n: number) => { stoerung = n; }, /** Der Zugang gilt ab jetzt nicht mehr. */ beende: (t: string) => { gesperrt.add(t); }, schalte: (an: boolean) => { aus = !an; }, zu: () => { s.closeAllConnections(); s.close(); } };
}
