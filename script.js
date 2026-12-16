{
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = document.getElementById('top');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // ---- Data from the guide ----
  const LOTS = [
    { name:'Residential Lot A', photo:'images/lot-a.jpg', alt:'Farm road between green fields with homes in the distance, Calawag, Magsaysay, Occidental Mindoro', type:'Inner lot', sqm:100, fee:'[e.g., 5,000]', status:'Available',
      icon:'<rect x="10.5" y="10.5" width="35" height="35"/><rect x="2.5" y="10.5" width="8" height="35" opacity=".35"/><rect x="45.5" y="10.5" width="8" height="35" opacity=".35"/>' },
    { name:'Residential Lot B', photo:'images/lot-b.jpg', alt:'Open land with coconut palms and mountains, San Roque, San Jose, Occidental Mindoro', type:'Corner lot', sqm:150, fee:'[e.g., 10,000]', status:'Available',
      icon:'<rect x="2.5" y="12.5" width="41" height="41"/><line x1="2.5" y1="5.5" x2="53.5" y2="5.5"/><line x1="50.5" y1="5.5" x2="50.5" y2="53.5"/>' },
    { name:'Commercial Lot', photo:'images/lot-commercial.jpg', alt:'Tree-lined concrete main road, San Agustin, Sablayan, Occidental Mindoro', type:'Main road frontage', sqm:250, fee:'[e.g., 20,000]', status:'Limited slots',
      icon:'<rect x="2.5" y="2.5" width="51" height="34"/><line x1="0" y1="44.5" x2="56" y2="44.5"/><line x1="0" y1="53.5" x2="56" y2="53.5"/><line x1="4" y1="49" x2="52" y2="49" stroke-dasharray="4 4"/>' }
  ];
  document.getElementById('cards').innerHTML = LOTS.map(l => `
    <article class="card">
      <figure class="lot-photo"><img src="${esc(l.photo)}" alt="${esc(l.alt)}" loading="lazy" width="960" height="540"><span class="st${l.status === 'Available' ? '' : ' lim'}">${esc(l.status)}</span></figure>
      <div class="card-top"><svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${l.icon}</svg></div>
      <h3>${esc(l.name)}</h3><p class="type">${esc(l.type)}</p>
      <div class="size">${l.sqm}<small>sqm</small></div>
      <dl>
        <div><dt>Price per sqm</dt><dd><span class="blank">₱[Amount]</span></dd></div>
        <div><dt>Total contract price</dt><dd><span class="blank">₱[Total Amount]</span></dd></div>
        <div><dt>Reservation fee</dt><dd><span class="blank">₱${esc(l.fee)}</span></dd></div>
        <div><dt>Payment</dt><dd>Spot cash or installment</dd></div>
      </dl>
      <a class="btn btn-line" href="#reserve" data-lot="${esc(l.name + ' — ' + l.sqm + ' sqm')}">Reserve this lot</a>
    </article>`).join('');
  document.getElementById('lotlist').innerHTML = LOTS.map(l => `<option value="${esc(l.name + ' (' + l.type + ') — ' + l.sqm + ' sqm')}">`).join('');

  const DOCS = [
    { t:'Two valid government-issued IDs', d:'Passport, Driver’s License, UMID, PRC ID or National ID, together with three (3) specimen signatures.',
      g:'<circle cx="84" cy="84" r="80"/><rect x="34" y="52" width="72" height="48"/><rect x="62" y="70" width="72" height="48"/><circle cx="84" cy="94" r="10"/><path d="M74 112c4-8 16-8 20 0"/><line x1="104" y1="88" x2="124" y2="88"/><line x1="104" y1="98" x2="120" y2="98"/>' },
    { t:'Tax Identification Number (TIN)', d:'Your TIN ID, or BIR Form 1904 / 2316.',
      g:'<circle cx="84" cy="84" r="80"/><circle cx="84" cy="84" r="54" stroke-dasharray="2 4"/><rect x="56" y="40" width="56" height="88"/><line x1="66" y1="58" x2="102" y2="58"/><line x1="66" y1="72" x2="102" y2="72"/><line x1="66" y1="86" x2="92" y2="86"/><g class="sw"><line x1="84" y1="84" x2="84" y2="4"/></g>' },
    { t:'Proof of billing address', d:'Latest Meralco, water or internet bill. If it isn’t under your name, include a Barangay Certificate of Residency.',
      g:'<circle cx="84" cy="84" r="80"/><circle cx="84" cy="84" r="40"/><path d="M84 52a16 16 0 0 1 16 16c0 12-16 30-16 30S68 80 68 68a16 16 0 0 1 16-16z"/><circle cx="84" cy="68" r="5"/><path d="M4 84h40M124 84h40" stroke-dasharray="2 4"/>' },
    { t:'Marriage certificate', d:'Required if married. Your spouse’s valid IDs and signatures will also be required.',
      g:'<circle cx="84" cy="84" r="80"/><circle cx="68" cy="88" r="28"/><circle cx="100" cy="88" r="28"/><path d="M84 24v20M74 34h20"/>' },
    { t:'Special Power of Attorney (SPA)', d:'Required if buying through a representative, or if you are an Overseas Filipino Worker (OFW).',
      g:'<circle cx="84" cy="84" r="80"/><polygon points="84,16 152,124 16,124"/><circle cx="84" cy="16" r="3" fill="currentColor"/><circle cx="152" cy="124" r="3" fill="currentColor"/><circle cx="16" cy="124" r="3" fill="currentColor"/><path d="M60 92l16 14 32-34"/>' }
  ];
  const comp = document.getElementById('comp'), prog = document.getElementById('prog');
  comp.innerHTML = DOCS.map((x, i) => `
    <div class="cp" id="doc-${i}">
      <svg viewBox="0 0 168 168" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${x.g}<text x="140" y="34" fill="#c9a24f" stroke="none" font-size="14">✦</text></svg>
      <div><h3>${esc(x.t)}</h3><p>${esc(x.d)}</p>
      <label class="tick"><input type="checkbox" data-doc="${i}"><span>I have this ready</span></label></div>
    </div>`).join('');
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('lot-docs') || '[]'); } catch (e) {}
  const upd = () => {
    const boxes = [...comp.querySelectorAll('[data-doc]')];
    boxes.forEach(b => b.closest('.cp').classList.toggle('done', b.checked));
    const n = boxes.filter(b => b.checked).length;
    prog.innerHTML = `Checklist <b>${n} / ${boxes.length}</b> ready`;
    try { localStorage.setItem('lot-docs', JSON.stringify(boxes.filter(b => b.checked).map(b => +b.dataset.doc))); } catch (e) {}
  };
  comp.querySelectorAll('[data-doc]').forEach(b => { b.checked = saved.includes(+b.dataset.doc); b.addEventListener('change', upd); });
  upd();

  // ---- Strip + menu ----
  document.getElementById('closeStrip').addEventListener('click', () => top.classList.add('closed'));
  const menuB = document.getElementById('menuB');
  const setMenu = open => { top.classList.toggle('open', open); menuB.setAttribute('aria-expanded', open); menuB.textContent = open ? 'Close' : 'Menu'; };
  menuB.addEventListener('click', () => setMenu(!top.classList.contains('open')));
  document.querySelectorAll('#drawer a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  // ---- Hero character reveal ----
  let ci = 0;
  document.querySelectorAll('[data-split]').forEach(line => {
    line.setAttribute('aria-hidden', 'true');
    line.innerHTML = line.textContent.split(' ').map(w => '<span class="w">' + [...w].map(ch =>
      '<span class="c" style="animation-delay:' + (200 + (ci++) * 26) + 'ms">' + esc(ch) + '</span>').join('') + '</span>').join(' ');
  });

  // ---- Copy buttons ----
  document.addEventListener('click', async e => {
    const b = e.target.closest('.copy'); if (!b) return;
    const text = document.getElementById(b.dataset.copy).textContent.trim();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (err) {
      try { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch (err2) {}
    }
    b.textContent = ok ? 'Copied' : 'Select & copy'; b.classList.toggle('ok', ok);
    setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('ok'); }, 1600);
  });

  // ---- Form ----
  const form = document.getElementById('inq'), F = k => form.elements.namedItem(k), out = document.getElementById('out'), outTxt = document.getElementById('outTxt');
  document.querySelectorAll('[data-lot]').forEach(a => a.addEventListener('click', () => { F('lot').value = a.dataset.lot; }));
  const DKEY = 'lot-inquiry-draft';
  try { const d = JSON.parse(localStorage.getItem(DKEY) || 'null'); if (d) { ['name','email','tel','lot'].forEach(k => { if (d[k]) F(k).value = d[k]; });
    form.querySelectorAll('[name=act]').forEach(c => c.checked = (d.act || []).includes(c.value)); } } catch (e) {}
  const vals = () => ({ name: F('name').value.trim(), email: F('email').value.trim(), tel: F('tel').value.trim(), lot: F('lot').value.trim(),
    act: [...form.querySelectorAll('[name=act]:checked')].map(c => c.value) });
  form.addEventListener('input', () => { try { localStorage.setItem(DKEY, JSON.stringify(vals())); } catch (e) {} });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = vals(), err = {};
    if (!v.name) err.name = 'Please enter your full name.';
    if (!v.tel) err.tel = 'Please enter a mobile, Viber or WhatsApp number.';
    if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) err.email = 'That email address looks incomplete.';
    if (!v.act.length) err.act = 'Choose at least one action.';
    form.querySelectorAll('.err').forEach(s => s.textContent = err[s.dataset.for] || '');
    if (Object.keys(err).length) { out.classList.remove('on'); form.querySelector('[name=' + Object.keys(err)[0] + ']').focus(); return; }
    outTxt.textContent = [
      'BUYER INQUIRY & RESERVATION',
      'Full name: ' + v.name,
      'Email: ' + (v.email || '—'),
      'Mobile / Viber / WhatsApp: ' + v.tel,
      'Preferred lot / size: ' + (v.lot || 'Undecided — please advise availability'),
      'Preferred action: ' + v.act.join(', ')
    ].join('\n');
    out.classList.add('on'); out.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  });
}
