import { env } from '../../config/env.js';

/**
 * One branded layout for every PARTLINK email: table-based HTML with inline styles (what email
 * clients actually render), plus a matching plain-text version for clients that show text only.
 */
export interface EmailContent {
  /** Short line shown next to the subject in the inbox list. */
  preheader: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  /** Small print under the button, e.g. when the link expires. */
  note?: string;
}

const C = {
  ink: '#14161A',
  text: '#3A3D42',
  muted: '#6D7076',
  line: '#E4E2DC',
  page: '#F4F3EF',
  card: '#FFFFFF',
  green: '#1F6F4A',
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const year = new Date().getFullYear();
  const p = (t: string) => `<p style="margin:0 0 16px;font:15px/1.6 ${FONT};color:${C.text};">${esc(t)}</p>`;

  const button = c.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
        <tr><td style="border-radius:6px;background:${C.ink};">
          <a href="${esc(c.action.url)}" target="_blank" style="display:inline-block;padding:13px 24px;font:600 15px/1 ${FONT};color:#FFFFFF;text-decoration:none;border-radius:6px;">${esc(c.action.label)}</a>
        </td></tr>
      </table>
      <p style="margin:0 0 8px;font:13px/1.5 ${FONT};color:${C.muted};">If the button does not work, copy this link into your browser:</p>
      <p style="margin:0 0 20px;font:13px/1.5 ${FONT};word-break:break-all;"><a href="${esc(c.action.url)}" style="color:${C.green};">${esc(c.action.url)}</a></p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(c.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
      <tr><td style="background:${C.ink};border-radius:10px 10px 0 0;padding:20px 28px;">
        <a href="${esc(env.APP_URL)}" target="_blank" style="text-decoration:none;">
          <img src="${esc(`${env.APP_URL}/brand/email-logo.png`)}" width="149" height="24" alt="PARTLINK" style="display:block;border:0;outline:none;height:24px;width:149px;font:700 16px/24px ${FONT};letter-spacing:0.14em;color:#FFFFFF;">
        </a>
      </td></tr>
      <tr><td style="background:${C.card};border:1px solid ${C.line};border-top:0;border-radius:0 0 10px 10px;padding:32px 28px;">
        <h1 style="margin:0 0 20px;font:600 22px/1.3 ${FONT};color:${C.ink};">${esc(c.heading)}</h1>
        ${c.greeting ? p(c.greeting) : ''}
        ${c.paragraphs.map(p).join('\n        ')}
        ${button}
        ${c.note ? `<p style="margin:0;padding-top:16px;border-top:1px solid ${C.line};font:13px/1.5 ${FONT};color:${C.muted};">${esc(c.note)}</p>` : ''}
      </td></tr>
      <tr><td style="padding:20px 4px 0;font:12px/1.6 ${FONT};color:${C.muted};">
        PARTLINK · Industrial spare parts, found fast.<br>
        You received this email because of activity on your PARTLINK account. · <a href="${esc(env.APP_URL)}" style="color:${C.muted};">${esc(env.APP_URL.replace(/^https?:\/\//, ''))}</a><br>
        © ${year} PARTLINK
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    c.heading,
    '',
    ...(c.greeting ? [c.greeting, ''] : []),
    ...c.paragraphs.flatMap((t) => [t, '']),
    ...(c.action ? [`${c.action.label}: ${c.action.url}`, ''] : []),
    ...(c.note ? [c.note, ''] : []),
    '—',
    'PARTLINK · Industrial spare parts, found fast.',
    env.APP_URL,
  ].join('\n');

  return { html, text };
}
