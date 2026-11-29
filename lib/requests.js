/*
 * Quote requests from the website form.
 * Visitors send them with POST /api/requests; the owner reads and updates them on the Manage page.
 * Spam guards: a hidden field bots fill in, a minimum time on the form, and a per-visitor limit.
 * Each request is also emailed (see notify below).
 */
const crypto = require('crypto');

const STATUSES = ['new', 'contacted', 'won', 'closed'];
const FIELDS = { service: 80, plan: 120, type: 80, budget: 60, timeline: 60, branches: 10, users: 10, about: 3000, name: 100, business: 120, phone: 40, email: 120, city: 60 };

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

/* Returns { request } or { error, field } */
function fromVisitor(body) {
  if (!body || typeof body !== 'object') return { error: 'Bad request.' };
  const r = {};
  Object.keys(FIELDS).forEach((k) => { r[k] = clean(body[k], FIELDS[k]); });
  r.modules = (Array.isArray(body.modules) ? body.modules : []).slice(0, 12).map((m) => clean(m, 40)).filter(Boolean);
  if (!r.service) return { error: 'Choose a service.', field: 'service' };
  if (!r.name) return { error: 'Please add your name.', field: 'name' };
  if ((r.phone.match(/\d/g) || []).length < 7) return { error: 'Add a phone or WhatsApp number so we can reply.', field: 'phone' };
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return { error: 'That email address doesn\'t look right.', field: 'email' };
  r.id = new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + crypto.randomBytes(9).toString('hex');
  r.ref = 'LR-' + r.id.slice(2, 8) + '-' + r.id.slice(-4).toUpperCase();
  r.at = new Date().toISOString();
  r.status = 'new';
  r.note = '';
  return { request: r };
}

/* Spam: hidden field filled, or the form was sent within 3 seconds of opening it. */
function looksLikeBot(body) {
  if (body && String(body.website || '').trim()) return true;
  const t = Number(body && body.elapsed);
  return !(t >= 3000);
}

/* At most 5 requests per visitor every 10 minutes (per server instance). */
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
}

function summary(r) {
  const L = ['New quote request ' + r.ref, '', 'Service: ' + r.service + (r.plan ? ' (' + r.plan + ')' : '')];
  if (r.type) L.push('Business type: ' + r.type);
  if (r.modules && r.modules.length) L.push('Modules: ' + r.modules.join(', '));
  if (r.branches) L.push('Branches: ' + r.branches);
  if (r.users) L.push('Users: ' + r.users);
  if (r.budget) L.push('Budget: ' + r.budget);
  if (r.timeline) L.push('Timeline: ' + r.timeline);
  if (r.about) L.push('', r.about);
  L.push('', 'Name: ' + r.name);
  if (r.business) L.push('Business: ' + r.business);
  L.push('Phone: ' + r.phone);
  if (r.email) L.push('Email: ' + r.email);
  if (r.city) L.push('City: ' + r.city);
  return L.join('\n');
}

/*
 * Email alert for every new request. Never blocks or fails the request itself.
 *   - Sent to NOTIFY_EMAIL if set, otherwise to the email on the website (Manage → General).
 *   - With RESEND_API_KEY set, it goes through Resend (your own sender).
 *   - Otherwise through FormSubmit (formsubmit.co), which needs no account: the very first request
 *     triggers a one-time "Activate" email to that inbox; click it once and alerts flow from then on.
 *   - Set NOTIFY_EMAIL=off to turn email alerts off.
 */
async function notify(r, siteUrl, siteEmail) {
  const to = (process.env.NOTIFY_EMAIL || siteEmail || '').trim();
  if (!to || to === 'off' || !/@/.test(to)) return false;
  const subject = 'New quote request: ' + r.service + ' · ' + r.name;
  const text = summary(r) + '\n\nSee all requests: ' + siteUrl + '/manage';
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.NOTIFY_FROM || 'Laurent website <onboarding@resend.dev>', to: to.split(',').map((x) => x.trim()), reply_to: r.email || undefined, subject, text }),
        signal: AbortSignal.timeout(6000)
      });
      return res.ok;
    }
    const fields = { _subject: subject, _template: 'table', _captcha: 'false', Reference: r.ref, Service: r.service + (r.plan ? ' (' + r.plan + ')' : ''), Name: r.name, Phone: r.phone };
    if (r.email) { fields.Email = r.email; fields._replyto = r.email; }
    [['Business', r.business], ['City', r.city], ['Business type', r.type], ['Modules', (r.modules || []).join(', ')], ['Branches', r.branches], ['Users', r.users], ['Budget', r.budget], ['Timeline', r.timeline], ['About the project', r.about]]
      .forEach(([k, v]) => { if (v) fields[k] = v; });
    fields['Open in Manage'] = siteUrl + '/manage';
    const res = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(to.split(',')[0].trim()), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: siteUrl, Referer: siteUrl + '/' },
      body: JSON.stringify(fields),
      signal: AbortSignal.timeout(6000)
    });
    return res.ok;
  } catch (e) { console.error('notify', e.message); return false; }
}

module.exports = { STATUSES, fromVisitor, looksLikeBot, limited, summary, notify, clean };
