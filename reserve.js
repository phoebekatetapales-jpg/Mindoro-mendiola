/* Mendiola Lots — reservation request pop-up, shared by the home page and the site plan.
   With Supabase set up (supabase-config.js) requests are saved online; otherwise demo mode keeps
   them in this browser, where the staff dashboard picks them up. Needs plan-data.js for the lot list. */
window.MLReserve = (() => {
  const ONLINE = typeof SUPABASE !== 'undefined' && !!SUPABASE.url && !!SUPABASE.anonKey;
  const INBOX = 'mendiola-web-requests';
  const DRAFT = 'lot-inquiry-draft';   // shared with the inquiry form on the home page
  const LOTS = typeof PLAN !== 'undefined' ? PLAN.lots : [];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const peso = n => '₱' + Math.round(n).toLocaleString('en-PH');
  const hasPrice = l => !!(l.s && l.p && !l.q);
  const useName = l => l.u === 'C' ? 'Commercial' : 'Residential';
  const lotName = l => `Block ${l.b} · Lot ${l.l}`;
  const lotLine = l => `${l.a.toLocaleString('en-PH')} sq.m. · ${useName(l)} · ${hasPrice(l) ? 'spot cash ' + peso(l.p[0]) : 'price on request'}`;
  const lotText = l => `Block ${l.b}, Lot ${l.l} — ${useName(l)}${l.c ? ' (' + l.c + ')' : ''}, ${l.a} sq.m.${hasPrice(l) ? ', spot cash ' + peso(l.p[0]) : ''}`;
  const inquiryHref = text => 'index.html?lot=' + encodeURIComponent(text) + '#reserve';

  let rq, form, R, cur = null, sending = false;
  const build = () => {
    rq = document.createElement('dialog');
    rq.className = 'rq'; rq.id = 'rq'; rq.setAttribute('aria-labelledby', 'rqTitle');
    rq.innerHTML = `
  <form id="rqForm" novalidate>
    <div class="rq-h">
      <div><span class="rq-k">Reserve a lot</span><h2 id="rqTitle">Reserve a lot</h2><p id="rqLot"></p></div>
      <button type="button" class="rq-x" id="rqClose" aria-label="Close">×</button>
    </div>
    <div id="rqFill">
      <div class="fields">
        <div class="fld full" id="rqPick"><label for="rq-lot">Which lot?</label>
          <select id="rq-lot" name="lotsel"></select>
          <span class="rq-hint">Not sure? <a href="plan.html">See every lot on the site plan</a>, or leave it to our sales team.</span></div>
        <div class="fld full"><label for="rq-name">Full name *</label><input id="rq-name" name="name" type="text" autocomplete="name" maxlength="120"><span class="err" data-for="name"></span></div>
        <div class="fld"><label for="rq-tel">Mobile / Viber / WhatsApp *</label><input id="rq-tel" name="tel" type="tel" autocomplete="tel" inputmode="tel" maxlength="40"><span class="err" data-for="tel"></span></div>
        <div class="fld"><label for="rq-email">Email address</label><input id="rq-email" name="email" type="email" autocomplete="email" maxlength="160"><span class="err" data-for="email"></span></div>
        <fieldset class="fld full"><legend>I’d like to *</legend>
          <div class="opts">
            <label class="opt"><input type="checkbox" name="act" value="Ready to reserve"><span>Reserve a lot</span></label>
            <label class="opt"><input type="checkbox" name="act" value="Book a site tripping"><span>Book a site tripping</span></label>
            <label class="opt"><input type="checkbox" name="act" value="Request computation"><span>Get a payment computation</span></label>
          </div><span class="err" data-for="act"></span>
        </fieldset>
        <div class="fld full"><label for="rq-msg">Message <span class="opt-l">(optional)</span></label><textarea id="rq-msg" name="msg" rows="3" maxlength="1000" placeholder="Preferred payment term, best time to call, questions…"></textarea></div>
        <div class="rq-hp" aria-hidden="true"><label for="rq-web">Leave this empty</label><input id="rq-web" name="hpx" type="text" tabindex="-1" autocomplete="off" data-lpignore="true"></div>
        <label class="rq-ok fld full"><input type="checkbox" name="consent"><span>I agree that Mendiola Lots may keep these details and contact me about this lot, in line with the Data Privacy Act of 2012.</span></label>
        <span class="err rq-cerr" data-for="consent"></span>
      </div>
      <div class="fact">
        <small>Sending this doesn’t reserve the lot yet. Our sales team will contact you to confirm availability and the reservation fee. Nothing is charged online.</small>
        <button class="btn btn-lemon" type="submit" id="rqSend">Send request</button>
      </div>
      <p class="rq-fail" id="rqFail" role="alert" hidden></p>
    </div>
    <div class="rq-done" id="rqDone" hidden>
      <span class="rq-check" aria-hidden="true">✓</span>
      <h3>Request sent</h3>
      <p id="rqDoneTxt"></p>
      <p class="rq-demo" id="rqDemo" hidden><b>Demo mode:</b> this request is saved in this browser only. Open the <a href="dashboard.html" target="_blank" rel="noopener">staff dashboard</a> in this browser to see it arrive in Inquiries.</p>
      <button class="btn btn-lemon" type="button" id="rqDoneBtn">Done</button>
    </div>
  </form>`;
    document.body.appendChild(rq);
    form = rq.querySelector('#rqForm'); R = k => form.elements.namedItem(k);
    const q = s => rq.querySelector(s);
    q('#rqClose').addEventListener('click', () => rq.close());
    q('#rqDoneBtn').addEventListener('click', () => rq.close());
    rq.addEventListener('click', e => { if (e.target === rq) rq.close(); });   // click on the backdrop
    R('lotsel').addEventListener('change', () => {
      const l = LOTS[+R('lotsel').value];
      cur.lot = R('lotsel').value === '' ? null : l;
      q('#rqTitle').textContent = cur.lot ? lotName(l) : cur.title;
      q('#rqLot').textContent = cur.lot ? lotLine(l) : cur.sub;
    });
    form.addEventListener('submit', submit);
  };

  // the lot list for the chooser: available lots, by block (optionally only residential or commercial)
  const lotOptions = use => {
    const by = {};
    LOTS.forEach((l, i) => { if (l.s && (!use || l.u === use)) (by[l.b] = by[l.b] || []).push([l, i]); });
    return `<option value="">Not sure yet, please suggest one</option>` + Object.keys(by).sort((a, b) => a - b).map(b =>
      `<optgroup label="Block ${b}">${by[b].map(([l, i]) => `<option value="${i}">Lot ${l.l} · ${l.a} sq.m. · ${hasPrice(l) ? peso(l.p[0]) : 'price on request'}</option>`).join('')}</optgroup>`).join('');
  };

  /* open({ lot }) for a lot chosen on the site plan, or open({ use: 'R'|'C', title, sub, hint }) from the home page */
  const open = (o = {}) => {
    if (!rq) build();
    const q = s => rq.querySelector(s);
    cur = { lot: o.lot || null, title: o.title || 'Reserve a lot', sub: o.sub || 'Choose a lot below, or let our sales team suggest one.', hint: o.hint || '' };
    q('.rq-k').textContent = cur.lot ? 'Reserve this lot' : 'Reserve a lot';
    q('#rqTitle').textContent = cur.lot ? lotName(cur.lot) : cur.title;
    q('#rqLot').textContent = cur.lot ? lotLine(cur.lot) : cur.sub;
    const pick = !cur.lot && LOTS.length;
    q('#rqPick').hidden = !pick;
    if (pick) R('lotsel').innerHTML = lotOptions(o.use);
    form.querySelectorAll('[name=act]').forEach(c => { c.checked = c.value === (o.act || 'Ready to reserve'); });
    q('#rqFill').hidden = false; q('#rqDone').hidden = true; q('#rqFail').hidden = true;
    form.querySelectorAll('.err').forEach(x => { x.textContent = ''; });
    try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d) { if (d.name && !R('name').value) R('name').value = d.name; if (d.tel && !R('tel').value) R('tel').value = d.tel; if (d.email && !R('email').value) R('email').value = d.email; } } catch (e) {}
    rq.showModal();
    setTimeout(() => (pick ? R('lotsel') : R('name').value ? R('tel').value ? q('#rqSend') : R('tel') : R('name')).focus(), 30);
  };

  async function submit(e) {
    e.preventDefault(); if (sending || !cur) return;
    const q = s => rq.querySelector(s);
    const v = { name: R('name').value.trim(), tel: R('tel').value.trim(), email: R('email').value.trim(), msg: R('msg').value.trim(),
      act: [...form.querySelectorAll('[name=act]:checked')].map(c => c.value) }, err = {};
    if (v.name.length < 2) err.name = 'Please enter your full name.';
    if (v.tel.replace(/\D/g, '').length < 7) err.tel = 'Please enter a mobile, Viber or WhatsApp number.';
    if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) err.email = 'That email address looks incomplete.';
    if (!v.act.length) err.act = 'Choose at least one.';
    if (!R('consent').checked) err.consent = 'Please tick the box so we can contact you.';
    form.querySelectorAll('.err').forEach(x => { x.textContent = err[x.dataset.for] || ''; });
    if (Object.keys(err).length) { const k = Object.keys(err)[0]; (k === 'act' ? form.querySelector('[name=act]') : R(k)).focus(); return; }
    try { localStorage.setItem(DRAFT, JSON.stringify({ ...JSON.parse(localStorage.getItem(DRAFT) || '{}'), name: v.name, tel: v.tel, email: v.email })); } catch (e2) {}
    const l = cur.lot;
    const text = l ? lotText(l) : (cur.hint ? 'Not chosen yet — interested in ' + cur.hint : 'Not chosen yet — please suggest a lot');
    const done = () => {
      q('#rqDoneTxt').textContent = `Thank you, ${v.name.split(' ')[0]}. We’ve received your request${l ? ' for ' + lotName(l) : ''}. Our sales team will contact you on ${v.tel} to ${l ? 'confirm the lot and the reservation fee' : 'help you choose a lot'}.`;
      q('#rqDemo').hidden = ONLINE;
      q('#rqFill').hidden = true; q('#rqDone').hidden = false; q('#rqDoneBtn').focus();
    };
    const fail = html => { const f = q('#rqFail'); f.hidden = false; f.innerHTML = html; };
    if (R('hpx').value) { setTimeout(done, 600); return; }   // filled-in hidden field: a bot, drop quietly
    const row = { name: v.name, phone: v.tel, email: v.email || null, block: l ? l.b : null, lot_no: l ? l.l : null,
      lot: text, actions: v.act.join(', '), message: v.msg || null };
    const sent = () => { R('msg').value = ''; R('consent').checked = false; done(); };
    if (!ONLINE) {   // demo mode: keep the request in this browser; the staff dashboard picks it up from here
      try {
        const box = JSON.parse(localStorage.getItem(INBOX) || '[]');
        box.push({ id: 'demo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), created_at: new Date().toISOString(), ...row });
        localStorage.setItem(INBOX, JSON.stringify(box.slice(-200)));
        sent();
      } catch (e4) { fail(`We couldn’t save your request in this browser. Please <a href="${inquiryHref(text)}">use the inquiry form</a> instead.`); }
      return;
    }
    sending = true; q('#rqSend').disabled = true; q('#rqSend').textContent = 'Sending…'; q('#rqFail').hidden = true;
    try {
      const res = await fetch(SUPABASE.url.replace(/\/$/, '') + '/rest/v1/reservation_requests', {
        method: 'POST',
        headers: { apikey: SUPABASE.anonKey, Authorization: 'Bearer ' + SUPABASE.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(row)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      sent();
    } catch (e3) {
      fail(`We couldn’t send your request just now. Check your connection and try again, or <a href="${inquiryHref(text)}">use the inquiry form</a> instead.`);
    } finally { sending = false; q('#rqSend').disabled = false; q('#rqSend').textContent = 'Send request'; }
  }

  return { open, online: ONLINE };
})();
