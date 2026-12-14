/* The thank-you page: fetch this order's licence key and show it. */
(async function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('session_id');
  const fail = (msg) => { $('wait').hidden = true; $('err').hidden = false; $('errmsg').textContent = msg; };
  if (!id) return fail('This page needs the link Stripe sent you to after paying.');
  let j;
  for (let tries = 0; tries < 5; tries++) {
    try {
      const r = await fetch('/api/licence?session_id=' + encodeURIComponent(id), { cache: 'no-store' });
      j = await r.json();
      if (r.status !== 402 && r.status !== 502) break; // not paid yet, or Stripe busy: try again shortly
    } catch (e) { j = { error: 'Couldn’t reach the server. Check your connection and reload.' }; }
    await new Promise((res) => setTimeout(res, 2500));
  }
  if (!j || !j.key) return fail(j && j.error ? j.error : 'Something went wrong.');
  $('wait').hidden = true;
  $('ok').hidden = false;
  $('who').textContent = j.name;
  $('key').textContent = j.key;
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(j.key); $('copy').textContent = 'Copied'; }
    catch (e) { getSelection().selectAllChildren($('key')); }
    setTimeout(() => { $('copy').textContent = 'Copy key'; }, 2000);
  });
})();
