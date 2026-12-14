/*
 * Cloudflare Pages Function: GET /api/licence?session_id=cs_...
 *
 * Stripe sends a buyer to /thanks/?session_id=... after they pay. The thank-you page asks this
 * function for their key. It checks the payment with Stripe, then signs a key exactly the way
 * `npm run license -- issue` does, so the app accepts it with no server of its own.
 *
 * Secrets, set in Cloudflare (never in this file):
 *   STRIPE_KEY            a Stripe restricted key that can read Checkout Sessions
 *   LICENCE_SIGNING_KEY   the contents of ~/.myelin/license-signing-key.pem
 * Only purchases of a product listed in brand.json "stripeProducts" (prod_...) get a key.
 * Stripe gives a product a different id in test mode and live mode: list both.
 * Optional:
 *   STRIPE_PAYMENT_LINK   your Payment Link's id (plink_...). Only purchases through it get a key.
 *
 * The same session always gets the same key, so reloading the page is safe.
 */
import brand from '../../brand.json';

const PREFIX = 'MYELIN-';
const PRODUCTS = brand.stripeProducts || [];

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});

async function signingKey(pem) {
  const der = Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
}

export async function issueKey(pem, name, date) {
  const payload = new TextEncoder().encode(JSON.stringify({ n: String(name), d: date }));
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, await signingKey(pem), payload);
  return PREFIX + b64u(payload) + '.' + b64u(sig);
}

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return json(400, { error: 'That link is missing its order number.' });
  if (!env.STRIPE_KEY || !env.LICENCE_SIGNING_KEY) return json(500, { error: 'The shop is not set up yet.' });

  const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + id + '?expand[]=line_items', { headers: { authorization: 'Bearer ' + env.STRIPE_KEY } });
  if (r.status === 404) return json(404, { error: 'We couldn’t find that order.' });
  if (!r.ok) return json(502, { error: 'Stripe didn’t answer. Try again in a minute.' });
  const s = await r.json();

  if (env.STRIPE_PAYMENT_LINK && s.payment_link !== env.STRIPE_PAYMENT_LINK) return json(404, { error: 'We couldn’t find that order.' });
  const bought = ((s.line_items && s.line_items.data) || []).map((li) => li.price && (li.price.product && li.price.product.id || li.price.product));
  if (PRODUCTS.length && !bought.some((p) => PRODUCTS.includes(p))) return json(404, { error: 'We couldn’t find that order.' });
  if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') return json(402, { error: 'This order hasn’t been paid yet. If you just paid, wait a moment and reload.' });

  const who = (s.customer_details && (s.customer_details.name || s.customer_details.email)) || 'Myelin user';
  const date = new Date(s.created * 1000).toISOString().slice(0, 10);
  return json(200, { key: await issueKey(env.LICENCE_SIGNING_KEY, who, date), name: who });
}
