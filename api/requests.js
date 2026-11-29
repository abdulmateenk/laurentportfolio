/*
 * /api/requests
 *   POST              → a visitor sends a quote request from the website form (public)
 *   GET               → list requests (signed in)
 *   PATCH ?id=…       → change status or note (signed in)
 *   DELETE ?id=…      → delete a request (signed in)
 */
const auth = require('../lib/auth');
const store = require('../lib/store');
const site = require('../lib/site');
const R = require('../lib/requests');
const { send, fail, readJson, sameOrigin } = require('../lib/http');

const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

module.exports = async (req, res) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id') || '';

  if (req.method === 'POST') {
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'forbidden', 'Send the form from the website.'); } catch (e) { return fail(res, 403, 'forbidden', 'Bad origin.'); } }
    let body;
    try { body = await readJson(req, 20 * 1024); } catch (e) { return fail(res, 400, 'bad_request', 'The request is too large.'); }
    if (R.limited(ipOf(req))) return fail(res, 429, 'rate_limited', 'Too many requests in a short time. Please wait a few minutes or message us on WhatsApp.');
    if (R.looksLikeBot(body)) return send(res, 200, { ok: true, ref: 'LR-RECEIVED' }); // quietly ignore bots
    const out = R.fromVisitor(body);
    if (out.error) return fail(res, 422, 'invalid', out.error);
    if (process.env.VERCEL && !store.USE_BLOB) return fail(res, 500, 'not_configured', 'The form isn\'t connected to storage yet. Please message us on WhatsApp.');
    try { await store.saveRequest(out.request); } catch (e) { console.error('request save', e.message); return fail(res, 500, 'save_failed', 'We couldn\'t send your request just now. Please try again or message us on WhatsApp.'); }
    let siteEmail = ''; try { siteEmail = ((await site.content()).brand || {}).email || ''; } catch (e) {}
    const emailed = await R.notify(out.request, site.siteUrl(req), siteEmail);
    return send(res, 200, { ok: true, ref: out.request.ref, emailed });
  }

  if (!(await auth.isSignedIn(req))) return fail(res, 401, 'unauthorized', 'Sign in again.');

  if (req.method === 'GET') {
    try { return send(res, 200, { requests: await store.listRequests(300) }); }
    catch (e) { return fail(res, 500, 'read_failed', 'Could not load requests: ' + e.message); }
  }
  if (!sameOrigin(req)) return fail(res, 403, 'forbidden', 'Use the Manage page.');

  if (req.method === 'PATCH') {
    let body; try { body = await readJson(req, 10 * 1024); } catch (e) { return fail(res, 400, 'bad_request', 'Bad request.'); }
    const r = await store.getRequest(id).catch(() => null);
    if (!r) return fail(res, 404, 'not_found', 'That request no longer exists.');
    if (body.status != null) { if (!R.STATUSES.includes(body.status)) return fail(res, 422, 'invalid', 'Unknown status.'); r.status = body.status; }
    if (body.note != null) r.note = R.clean(body.note, 2000);
    r.updated = new Date().toISOString();
    try { await store.saveRequest(r); } catch (e) { return fail(res, 500, 'save_failed', 'Saving failed: ' + e.message); }
    return send(res, 200, { ok: true, request: r });
  }
  if (req.method === 'DELETE') {
    try { await store.deleteRequest(id); } catch (e) { return fail(res, 500, 'delete_failed', 'Delete failed: ' + e.message); }
    return send(res, 200, { ok: true });
  }
  fail(res, 405, 'method', 'Method not allowed.');
};
