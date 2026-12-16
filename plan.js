/* Mendiola Lots — interactive site plan */
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // with Supabase set up (supabase-config.js) requests go online; otherwise demo mode keeps them in this browser for the dashboard
  const ONLINE = typeof SUPABASE !== 'undefined' && !!SUPABASE.url && !!SUPABASE.anonKey;
  const INBOX = 'mendiola-web-requests';

  // ---- menu ----
  const top = $('#top'), menuB = $('#menuB');
  const setMenu = open => { top.classList.toggle('open', open); menuB.setAttribute('aria-expanded', open); menuB.textContent = open ? 'Close' : 'Menu'; };
  menuB.addEventListener('click', () => setMenu(!top.classList.contains('open')));
  document.querySelectorAll('#drawer a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  // ---- data ----
  const LOTS = PLAN.lots.map((l, i) => ({ ...l, i, id: `B${l.b}-L${l.l}` }));
  const name = l => `Block ${l.b} · Lot ${l.l}`;
  const useName = l => l.u === 'C' ? 'Commercial' : 'Residential';
  const sqm = a => a.toLocaleString('en-PH') + ' sq.m.';
  const peso = n => '₱' + Math.round(n).toLocaleString('en-PH');
  // a price is shown only for available lots whose price-list entry matches the plan (q marks entries still being confirmed)
  const hasPrice = l => !!(l.s && l.p && !l.q);
  const priceTxt = l => hasPrice(l) ? peso(l.p[0]) : 'Price on request';
  const TERMS = [12, 24, 30];
  const avail = LOTS.filter(l => l.s);
  const minPrice = Math.min(...avail.filter(hasPrice).map(l => l.p[0]));
  $('#stats').innerHTML = [
    [avail.length, 'lots available'],
    [avail.filter(l => l.u === 'R').length, 'residential'],
    [avail.filter(l => l.u === 'C').length, 'commercial'],
    [peso(minPrice), 'starting cash price']
  ].map(([n, t]) => `<li><b>${n}</b>${t}</li>`).join('');

  // ---- draw the plan ----
  const svg = $('#map'), PAD = 14;
  svg.setAttribute('viewBox', `${-PAD} ${-PAD} ${PLAN.w + PAD * 2} ${PLAN.h + PAD * 2}`);
  const defs = el('defs', {}, svg);
  [['hatch', '#e3ded2', '#c9c1b0'], ['hatch2', '#d9d3c4', '#b5ad9a']].forEach(([id, bg, ln]) => {
    const p = el('pattern', { id, width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 4, height: 4, fill: bg }, p); el('rect', { width: 1.3, height: 4, fill: ln }, p);
  });
  el('path', { d: PLAN.ground, class: 'ground', stroke: '#ebe5d8', 'stroke-width': 12, 'stroke-linejoin': 'round' }, svg);
  const OPEN_NAMES = { 1539: 'Park & playground', 1242: 'Community facilities' };
  PLAN.open.forEach(o => {
    el('path', { d: o.d, class: 'open' }, svg);
    if (OPEN_NAMES[o.a]) {
      const nums = o.d.match(/-?[\d.]+/g).map(Number); const xs = nums.filter((_, k) => !(k % 2)), ys = nums.filter((_, k) => k % 2);
      const cx = xs.reduce((a, b) => a + b) / xs.length, cy = ys.reduce((a, b) => a + b) / ys.length;
      const t = el('text', { x: cx, y: cy, class: 'open-t' }, svg); t.textContent = OPEN_NAMES[o.a];
    }
  });
  const gLots = el('g', {}, svg), gTop = el('g', {}, svg), gNum = el('g', {}, svg), gBlk = el('g', {}, svg);
  const ring = el('path', { class: 'ring', d: '' }, gTop);
  const shapes = LOTS.map(l => {
    const p = el('path', { d: l.d, class: `lot ${l.u} ${l.s ? 'av' : 'tk'}`, 'data-i': l.i }, gLots);
    if (l.s) { p.setAttribute('tabindex', '0'); p.setAttribute('role', 'button'); p.setAttribute('aria-label', `${name(l)}, ${useName(l).toLowerCase()}, ${l.a} square metres, available`); }
    else p.setAttribute('aria-hidden', 'true');
    const t = el('text', { x: l.x, y: l.y, class: 'num' + (l.s ? '' : ' tk') }, gNum); t.textContent = l.l;
    return { p, t };
  });
  PLAN.blocks.forEach(b => {
    const g = el('g', { class: 'blk', transform: `translate(${b.x} ${b.y})` }, gBlk);
    const label = 'B' + b.b, w = label.length * 6.4 + 8;
    el('rect', { x: -w / 2, y: -7, width: w, height: 14, rx: 7 }, g);
    el('text', {}, g).textContent = label;
  });
  // north arrow (the plan's north points up and to the left)
  const north = el('g', { class: 'north', transform: `translate(${PLAN.w - 24} 30)`, 'aria-hidden': 'true' }, svg);
  el('circle', { r: 15, fill: '#fffdf8', stroke: '#c9c1b0' }, north);
  const arrow = el('g', { transform: 'rotate(-27)' }, north);
  el('path', { d: 'M0 -11 L3.6 0 L-3.6 0 Z', fill: '#1f4632' }, arrow);
  el('path', { d: 'M0 11 L3.6 0 L-3.6 0 Z', fill: '#fffdf8', stroke: '#1f4632', 'stroke-width': .8 }, arrow);
  el('text', { x: -10, y: -17 }, north).textContent = 'N';

  // ---- zoom & pan ----
  const scroll = $('#scroll'), ZOOMS = [1, 1.5, 2, 3, 4];
  let zi = 0;
  const VW = PLAN.w + PAD * 2, VH = PLAN.h + PAD * 2;
  const layout = (keep = true) => {
    const cw = scroll.clientWidth, ch = scroll.clientHeight;
    const cx = keep && scroll.scrollWidth ? (scroll.scrollLeft + cw / 2) / scroll.scrollWidth : 0.5;
    const cy = keep && scroll.scrollHeight ? (scroll.scrollTop + ch / 2) / scroll.scrollHeight : 0.5;
    const s = Math.min(cw / VW, ch / VH) * ZOOMS[zi];
    svg.style.width = VW * s + 'px'; svg.style.height = VH * s + 'px';
    svg.classList.toggle('z2', ZOOMS[zi] >= 2 || VH * s > 1500);
    scroll.scrollLeft = cx * scroll.scrollWidth - cw / 2; scroll.scrollTop = cy * scroll.scrollHeight - ch / 2;
    scroll.classList.toggle('pan', zi > 0);
    $('#zIn').disabled = zi === ZOOMS.length - 1; $('#zOut').disabled = zi === 0; $('#zFit').disabled = zi === 0;
  };
  const zoomTo = i => { zi = Math.max(0, Math.min(ZOOMS.length - 1, i)); layout(); };
  $('#zIn').addEventListener('click', () => zoomTo(zi + 1));
  $('#zOut').addEventListener('click', () => zoomTo(zi - 1));
  $('#zFit').addEventListener('click', () => zoomTo(0));
  addEventListener('resize', () => layout());
  layout(false);

  // mouse drag to pan (touch scrolls natively)
  let drag = null, dragged = false;
  scroll.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, l: scroll.scrollLeft, t: scroll.scrollTop }; dragged = false; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) > 5) { dragged = true; scroll.classList.add('dragging'); hideTip(); }
    if (dragged) { scroll.scrollLeft = drag.l - dx; scroll.scrollTop = drag.t - dy; }
  });
  addEventListener('pointerup', () => { drag = null; scroll.classList.remove('dragging'); setTimeout(() => { dragged = false; }, 0); });

  // ---- filters ----
  let useF = 'all', sizeF = 'all', budF = 'all', sortF = 'block', query = '';
  const inRange = (v, r) => { const [a, b] = r.split('-').map(Number); return v >= a && v <= b; };
  const fits = l => (useF === 'all' || l.u === useF) && (sizeF === 'all' || inRange(l.a, sizeF)) && (budF === 'all' || (hasPrice(l) && inRange(l.p[0], budF)));
  const applyFilters = () => {
    LOTS.forEach(l => {
      const on = fits(l), { p } = shapes[l.i];
      p.classList.toggle('dim', !on);
      if (l.s) p.setAttribute('tabindex', on ? '0' : '-1');
    });
    renderList();
  };
  document.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
    useF = c.dataset.use;
    document.querySelectorAll('.chip').forEach(x => { x.classList.toggle('on', x === c); x.setAttribute('aria-pressed', x === c); });
    applyFilters();
  }));
  $('#size').addEventListener('change', e => { sizeF = e.target.value; applyFilters(); });
  $('#budget').addEventListener('change', e => { budF = e.target.value; applyFilters(); });
  $('#sort').addEventListener('change', e => { sortF = e.target.value; renderList(); });
  $('#q').addEventListener('input', e => { query = e.target.value; renderList(); });

  // ---- list ----
  const matchQuery = l => {
    const q = query.trim().toLowerCase(); if (!q) return true;
    const b = q.match(/b(?:lock|lk)?\s*\.?\s*(\d+)/), lt = q.match(/l(?:ot)?\s*\.?\s*(\d+)/);
    if (b || lt) return (!b || l.b === +b[1]) && (!lt || l.l === +lt[1]);
    const nums = q.match(/\d+/g); if (!nums) return false;
    if (nums.length >= 2) return l.b === +nums[0] && l.l === +nums[1];
    const n = +nums[0]; return l.b === n || l.a === n;
  };
  const renderList = () => {
    const rows = avail.filter(l => fits(l) && matchQuery(l));
    $('#count').textContent = rows.length + (rows.length === 1 ? ' lot' : ' lots');
    if (!rows.length) { $('#list').innerHTML = '<p class="none">No available lots match. Try another size or type.</p>'; return; }
    const item = (l, label) => `<li><button type="button" data-i="${l.i}" aria-pressed="${sel === l}"><span>${label}<small>${sqm(l.a)} · ${useName(l)}</small></span><b class="${hasPrice(l) ? '' : 'ask'}">${priceTxt(l)}</b></button></li>`;
    if (sortF === 'block') {
      const by = {}; rows.forEach(l => (by[l.b] = by[l.b] || []).push(l));
      $('#list').innerHTML = Object.keys(by).sort((a, b) => a - b).map(b => `<h3>Block ${b}</h3><ul>${by[b].map(l => item(l, 'Lot ' + l.l)).join('')}</ul>`).join('');
      return;
    }
    const price = l => hasPrice(l) ? l.p[0] : (sortF === 'low' ? Infinity : -Infinity);
    const sorted = rows.slice().sort(sortF === 'size' ? (a, b) => b.a - a.a || a.b - b.b || a.l - b.l
      : (a, b) => (sortF === 'low' ? price(a) - price(b) : price(b) - price(a)) || a.b - b.b || a.l - b.l);
    $('#list').innerHTML = `<ul>${sorted.map(l => item(l, `Block ${l.b} · Lot ${l.l}`)).join('')}</ul>`;
  };
  $('#list').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) select(LOTS[+b.dataset.i], { reveal: true }); });
  $('#list').addEventListener('pointerover', e => { const b = e.target.closest('button[data-i]'); document.querySelectorAll('.lot.hov').forEach(x => x.classList.remove('hov')); if (b) shapes[+b.dataset.i].p.classList.add('hov'); });
  $('#list').addEventListener('pointerleave', () => document.querySelectorAll('.lot.hov').forEach(x => x.classList.remove('hov')));

  // ---- selection ----
  let sel = null;
  const reserveHref = l => 'index.html?lot=' + encodeURIComponent(`Block ${l.b}, Lot ${l.l} — ${useName(l)}${l.c ? ' (' + l.c + ')' : ''}, ${l.a} sq.m.${hasPrice(l) ? ', spot cash ' + peso(l.p[0]) : ''} (from site plan)`) + '#reserve';
  const priceBox = l => hasPrice(l)
    ? `<div class="price"><span class="pl">Spot cash price</span><b>${peso(l.p[0])}</b><span class="rate">${peso(l.p[0] / l.a)} per sq.m.</span>
        <table class="terms"><caption>Installment · total contract price</caption>${TERMS.map((m, k) => `<tr><th scope="row">${m} months</th><td>${peso(l.p[k + 1])}</td></tr>`).join('')}</table></div>`
    : `<div class="price ask"><span class="pl">Price</span><b>On request</b><span class="rate">Our sales team will confirm the price of this lot.</span></div>`;
  const renderPick = () => {
    const box = $('#pick');
    if (!sel) {
      box.innerHTML = `<span class="eyebrow">Your selection</span><h2>No lot selected yet</h2><p class="empty">Tap a green or gold lot on the plan, or choose one from the list of available lots.</p>`;
      return;
    }
    const l = sel;
    box.innerHTML = `<span class="eyebrow">Your selection</span>
      <h2>${esc(name(l))}</h2>
      <span class="badge ${l.s ? 'ok' : 'no'}">${l.s ? '✓ Available' : 'Not available'}</span>
      <span class="badge ${l.u === 'C' ? 'com' : 'ok'}" style="margin-left:6px">${useName(l)}</span>
      <dl>
        <dt>Lot area</dt><dd>${sqm(l.a)}</dd>
        <dt>Block</dt><dd>${l.b}</dd>
        <dt>Lot number</dt><dd>${l.l}</dd>
        ${l.c ? `<dt>Class on plan</dt><dd>${esc(l.c)}</dd>` : ''}
      </dl>
      ${l.s ? priceBox(l) : ''}
      ${l.s
        ? `<a class="btn btn-lemon" href="${reserveHref(l)}" data-reserve>Reserve this lot</a>
           <p class="small">Send us your details in a minute. Our sales team confirms availability and the final price before you pay.</p>`
        : l.e ? `<p class="empty">This lot is on hold while a structure on its boundary is sorted out. Please choose another lot, or ask our sales team about it.</p>`
        : `<p class="empty">This lot already has an owner or occupant. Please choose one of the available lots, or ask our sales team about similar lots nearby.</p>`}
      <p class="small"><button type="button" class="linkbtn" id="clearSel">Clear selection</button></p>`;
    $('#clearSel').addEventListener('click', () => select(null));
  };
  const select = (l, { reveal = false } = {}) => {
    if (sel) { shapes[sel.i].p.classList.remove('sel'); shapes[sel.i].t.classList.remove('sel'); }
    sel = l;
    if (l) { shapes[l.i].p.classList.add('sel'); shapes[l.i].t.classList.add('sel'); ring.setAttribute('d', l.d); }
    else ring.setAttribute('d', '');
    renderPick();
    document.querySelectorAll('#list button[data-i]').forEach(b => b.setAttribute('aria-pressed', !!l && +b.dataset.i === l.i));
    history.replaceState(null, '', l ? '#' + l.id : location.pathname);
    const bar = $('#selbar');
    if (l && l.s) { bar.hidden = false; $('#sbName').textContent = name(l); $('#sbMeta').textContent = `${sqm(l.a)} · ${priceTxt(l)}`; $('#sbGo').href = reserveHref(l); }
    else bar.hidden = true;
    document.body.classList.toggle('has-sel', !bar.hidden);
    if (l && reveal) {
      if (zi < 2) { zi = 2; layout(); }
      const r = shapes[l.i].p.getBoundingClientRect(), s = scroll.getBoundingClientRect();
      scroll.scrollBy({ left: r.left + r.width / 2 - (s.left + s.width / 2), top: r.top + r.height / 2 - (s.top + s.height / 2), behavior: reduce ? 'auto' : 'smooth' });
      if (s.top < 0 || s.top > innerHeight * 0.6) scroll.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  };
  gLots.addEventListener('click', e => {
    if (dragged) return;
    const p = e.target.closest('.lot'); if (!p || p.classList.contains('dim')) return;
    const l = LOTS[+p.dataset.i]; select(sel === l ? null : l);
  });
  gLots.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const p = e.target.closest('.lot.av'); if (!p) return;
    e.preventDefault(); select(LOTS[+p.dataset.i]);
  });

  // ---- tooltip ----
  const tip = $('#tip');
  const hideTip = () => { tip.hidden = true; };
  gLots.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || drag && dragged) return;
    const p = e.target.closest('.lot'); if (!p || p.classList.contains('dim')) { hideTip(); return; }
    const l = LOTS[+p.dataset.i];
    tip.innerHTML = `<b>${esc(name(l))}</b>${sqm(l.a)} · ${useName(l)}<br>${l.s ? `${hasPrice(l) ? 'Spot cash ' + peso(l.p[0]) : 'Price on request'}<br>Available — click to select` : l.e ? 'On hold' : 'Not available'}`;
    tip.hidden = false;
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8), y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 12 : e.clientY + 16;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
  gLots.addEventListener('pointerleave', hideTip);
  scroll.addEventListener('scroll', hideTip, { passive: true });

  // ---- reservation request pop-up (sent to Supabase; see supabase-config.js) ----
  const rq = $('#rq'), rqForm = $('#rqForm'), R = k => rqForm.elements.namedItem(k);
  let rqLot = null, sending = false;
  const DRAFT = 'lot-inquiry-draft';   // shared with the inquiry form on the home page
  const openRq = l => {
    rqLot = l;
    $('#rqTitle').textContent = name(l);
    $('#rqLot').textContent = `${sqm(l.a)} · ${useName(l)} · ${hasPrice(l) ? 'spot cash ' + peso(l.p[0]) : 'price on request'}`;
    $('#rqFill').hidden = false; $('#rqDone').hidden = true; $('#rqFail').hidden = true;
    rqForm.querySelectorAll('.err').forEach(x => { x.textContent = ''; });
    try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d) { if (d.name && !R('name').value) R('name').value = d.name; if (d.tel && !R('tel').value) R('tel').value = d.tel; if (d.email && !R('email').value) R('email').value = d.email; } } catch (e) {}
    hideTip(); rq.showModal();
    setTimeout(() => (R('name').value ? R('tel').value ? $('#rqSend') : R('tel') : R('name')).focus(), 30);
  };
  const closeRq = () => rq.close();
  $('#rqClose').addEventListener('click', closeRq);
  $('#rqDoneBtn').addEventListener('click', closeRq);
  rq.addEventListener('click', e => { if (e.target === rq) closeRq(); });   // click on the backdrop
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-reserve]'); if (!a || !sel || !sel.s) return;
    e.preventDefault(); openRq(sel);
  });
  rqForm.addEventListener('submit', async e => {
    e.preventDefault(); if (sending || !rqLot) return;
    const v = { name: R('name').value.trim(), tel: R('tel').value.trim(), email: R('email').value.trim(), msg: R('msg').value.trim(),
      act: [...rqForm.querySelectorAll('[name=act]:checked')].map(c => c.value) }, err = {};
    if (v.name.length < 2) err.name = 'Please enter your full name.';
    if (v.tel.replace(/\D/g, '').length < 7) err.tel = 'Please enter a mobile, Viber or WhatsApp number.';
    if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) err.email = 'That email address looks incomplete.';
    if (!v.act.length) err.act = 'Choose at least one.';
    if (!R('consent').checked) err.consent = 'Please tick the box so we can contact you.';
    rqForm.querySelectorAll('.err').forEach(x => { x.textContent = err[x.dataset.for] || ''; });
    if (Object.keys(err).length) { const k = Object.keys(err)[0]; (k === 'act' ? rqForm.querySelector('[name=act]') : R(k)).focus(); return; }
    try { localStorage.setItem(DRAFT, JSON.stringify({ ...JSON.parse(localStorage.getItem(DRAFT) || '{}'), name: v.name, tel: v.tel, email: v.email })); } catch (e2) {}
    const l = rqLot, done = () => {
      $('#rqDoneTxt').textContent = `Thank you, ${v.name.split(' ')[0]}. We’ve received your request for ${name(l)}. Our sales team will contact you on ${v.tel} to confirm the lot and the reservation fee.`;
      $('#rqDemo').hidden = ONLINE;
      $('#rqFill').hidden = true; $('#rqDone').hidden = false; $('#rqDoneBtn').focus();
    };
    if (R('hpx').value) { setTimeout(done, 600); return; }   // filled-in hidden field: a bot, drop quietly
    const row = { name: v.name, phone: v.tel, email: v.email || null, block: l.b, lot_no: l.l,
      lot: `Block ${l.b}, Lot ${l.l} — ${useName(l)}${l.c ? ' (' + l.c + ')' : ''}, ${l.a} sq.m.${hasPrice(l) ? ', spot cash ' + peso(l.p[0]) : ''}`,
      actions: v.act.join(', '), message: v.msg || null };
    if (!ONLINE) {   // demo mode: keep the request in this browser; the staff dashboard picks it up from here
      try {
        const box = JSON.parse(localStorage.getItem(INBOX) || '[]');
        box.push({ id: 'demo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), created_at: new Date().toISOString(), ...row });
        localStorage.setItem(INBOX, JSON.stringify(box.slice(-200)));
        R('msg').value = ''; R('consent').checked = false; done();
      } catch (e4) { const f = $('#rqFail'); f.hidden = false; f.innerHTML = `We couldn’t save your request in this browser. Please <a href="${reserveHref(l)}">use the inquiry form</a> instead.`; }
      return;
    }
    sending = true; $('#rqSend').disabled = true; $('#rqSend').textContent = 'Sending…'; $('#rqFail').hidden = true;
    try {
      const res = await fetch(SUPABASE.url.replace(/\/$/, '') + '/rest/v1/reservation_requests', {
        method: 'POST',
        headers: { apikey: SUPABASE.anonKey, Authorization: 'Bearer ' + SUPABASE.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(row)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      R('msg').value = ''; R('consent').checked = false;
      done();
    } catch (e3) {
      const f = $('#rqFail'); f.hidden = false;
      f.innerHTML = `We couldn’t send your request just now. Check your connection and try again, or <a href="${reserveHref(l)}">use the inquiry form</a> instead.`;
    } finally { sending = false; $('#rqSend').disabled = false; $('#rqSend').textContent = 'Send request'; }
  });

  // ---- start ----
  renderList(); renderPick();
  const fromHash = LOTS.find(l => '#' + l.id === decodeURIComponent(location.hash));
  if (fromHash) select(fromHash, { reveal: true });
}
