// Around 5 PM IST: email today's shayari through Resend.
// Vercel's scheduler calls this once a day (see "crons" in vercel.json).

import { isAuthorized } from './_lib/auth.js';
import { shayariForToday } from './_lib/shayaris.js';

const TO = ['priyanka.verse01@gmail.com'];
// Test sender until priyankalowanshi.com is verified in Resend. Then change to e.g. 'Daily Shayari <shayari@priyankalowanshi.com>'.
const FROM = 'Daily Shayari <onboarding@resend.dev>';

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lines = (text) => escape(text).replace(/\n/g, '<br>');

function buildEmail(s) {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f6f1e7">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e7;padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:40px 32px;font-family:Georgia,'Times New Roman',serif;color:#1f1f1f">
        <tr><td style="font-family:Arial,sans-serif;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#2e5c3e;padding-bottom:24px">Aaj ka Sher &middot; ${s.number} of ${s.total}</td></tr>
        <tr><td style="font-size:22px;line-height:1.7;padding-bottom:20px">${lines(s.devanagari)}</td></tr>
        <tr><td style="font-size:16px;line-height:1.7;font-style:italic;color:#444;padding-bottom:24px">${lines(s.roman)}</td></tr>
        <tr><td style="border-top:1px solid #e6dfd0;padding-top:20px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#333"><strong style="color:#2e5c3e">Meaning:</strong> ${escape(s.meaning)}</td></tr>
        <tr><td style="padding-top:24px;font-size:16px;color:#2e5c3e">&mdash; ${escape(s.poet)}</td></tr>
      </table>
      <p style="font-family:Arial,sans-serif;font-size:12px;color:#888;margin:16px 0 0">Sent daily by the automation on <a href="https://www.priyankalowanshi.com" style="color:#2e5c3e">priyankalowanshi.com</a></p>
    </td></tr>
  </table>
</body></html>`;
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });

  const s = shayariForToday();
  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: TO,
      subject: `Aaj ka Sher: ${s.poet}`,
      html: buildEmail(s),
      text: `${s.devanagari}\n\n${s.roman}\n\nMeaning: ${s.meaning}\n\n- ${s.poet}`,
    }),
  });
  const result = await send.json();
  if (!send.ok) return res.status(502).json({ error: result });
  return res.status(200).json({ sent: true, poet: s.poet, number: s.number, id: result.id });
}
