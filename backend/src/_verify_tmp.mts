import { createApp } from './app.ts';
const s = createApp().listen(8100);
const B = 'http://localhost:8100', H = { 'Content-Type': 'application/json', 'X-PartLink-Client': 'web' };
let r = await fetch(B + '/api/auth/me', { headers: H }); console.log('anonymous      ->', r.status, await r.text());
const c = (await fetch(B + '/api/auth/login', { method: 'POST', headers: H, body: JSON.stringify({ email: 'factory-a@demo.partlink.local', password: 'PartlinkDemo2026' }) })).headers.get('set-cookie')!.split(';')[0]!;
r = await fetch(B + '/api/auth/me', { headers: { ...H, cookie: c } }); console.log('signed in      ->', r.status, (await r.json()).data.user.email);
r = await fetch(B + '/api/auth/me', { headers: { ...H, cookie: 'pl_session=' + 'x'.repeat(40) } }); console.log('expired cookie ->', r.status, await r.text());
r = await fetch(B + '/api/requests', { headers: H }); console.log('protected anon ->', r.status);
s.close(); process.exit(0);
