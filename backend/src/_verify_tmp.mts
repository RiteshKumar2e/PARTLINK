import { createApp } from './app.ts';
const s = createApp().listen(8100);
const B = 'http://localhost:8100', H = { 'Content-Type': 'application/json', 'X-PartLink-Client': 'web' };
const login = (email: string, password: string) => fetch(B + '/api/auth/login', { method: 'POST', headers: H, body: JSON.stringify({ email, password }) });
let r = await login('factory-a@demo.partlink.local', 'Wrong-pass-123'); console.log('wrong password ->', r.status, await r.text(), '| cookie set:', !!r.headers.get('set-cookie'));
r = await login('nobody@example.test', 'Wrong-pass-123'); console.log('unknown email  ->', r.status, await r.text());
r = await login('factory-a@demo.partlink.local', 'PartlinkDemo2026'); console.log('correct        ->', r.status, (await r.json()).data.user.email, '| cookie set:', !!r.headers.get('set-cookie'));
r = await fetch(B + '/api/auth/me', { headers: H }); console.log('me anonymous   ->', r.status, await r.text());
s.close(); process.exit(0);
