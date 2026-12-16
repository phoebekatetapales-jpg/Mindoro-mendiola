{
  // ================= Accounts & encrypted storage =================
  // Each account's data is encrypted with AES-GCM using a key derived from its password (PBKDF2-SHA256).
  // Passwords are never stored; a wrong password simply fails to decrypt.
  const LEGACY_PLAIN = 'primelots-dashboard-v1';      // oldest: unencrypted (migrated, then removed)
  const LEGACY_ENC = 'primelots-dashboard-enc-v1';    // single-password version (migrated to an account, then removed)
  const USERS = 'primelots-dashboard-users';
  const acctKey = u => 'primelots-dashboard-acct:' + u;
  const DEMO_USER = 'demo', DEMO_PASS = 'demo1234';
  const ITER = 310000;
  const EMPTY = () => ({ lots: [], reservations: [], inquiries: [], payments: [], sample: false });
  const valid = d => d && ['lots', 'reservations', 'inquiries', 'payments'].every(k => Array.isArray(d[k]));
  let db = null, cryptoKey = null, salt = null, user = null, isDemo = false, saving = Promise.resolve(), saveFailed = false;
  const users = () => { try { const u = JSON.parse(localStorage.getItem(USERS)); return Array.isArray(u) ? u : []; } catch (e) { return []; } };
  const b64 = u8 => btoa(String.fromCharCode(...u8));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const deriveKey = async (pw, saltBytes) => {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: saltBytes, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  };
  const encryptWith = async (key, saltBytes, text) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
    return JSON.stringify({ v: 1, salt: b64(saltBytes), iv: b64(iv), data: b64(ct) });
  };
  const decryptBlob = async (storageKey, pw) => {
    const blob = JSON.parse(localStorage.getItem(storageKey));
    const s = unb64(blob.salt), key = await deriveKey(pw, s);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.data)); // throws on wrong password
    return { data: JSON.parse(new TextDecoder().decode(pt)), key, salt: s };
  };
  const save = () => {
    if (isDemo || !cryptoKey || !db || !user) return;   // the demo account never saves
    const snapshot = JSON.stringify(db), key = cryptoKey, s = salt, k = acctKey(user);
    saving = saving.then(() => encryptWith(key, s, snapshot)).then(out => { localStorage.setItem(k, out); saveFailed = false; })
      .catch(() => { saveFailed = true; toast('Could not save — browser storage is full or blocked.'); });
  };

  // ================= Helpers =================
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const peso = n => '₱' + (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 0 });
  const pesoShort = n => n >= 1e6 ? '₱' + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? '₱' + Math.round(n / 1e3) + 'k' : '₱' + Math.round(n);
  const iso = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  const fmtDate = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
  let toastT;
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); };

  const STATUS = {
    available: { label: 'Available', color: 'var(--s-available)' },
    reserved: { label: 'Reserved', color: 'var(--s-reserved)' },
    sold: { label: 'Sold', color: 'var(--s-sold)' }
  };
  const lotById = id => db.lots.find(l => l.id === id);
  const lotName = l => l ? `Block ${l.block} · Lot ${l.lot}` : 'Lot removed';
  const lotTotal = l => (Number(l.sqm) || 0) * (Number(l.price) || 0);
  const lotBadge = s => `<span class="badge"><span class="sw" style="background:${STATUS[s]?.color || '#999'}"></span>${esc(STATUS[s]?.label || s)}</span>`;
  const expiry = r => addDays(r.date, 30);
  const daysLeft = r => daysBetween(today(), expiry(r));
  const expiryBadge = r => {
    if (r.status !== 'active') return `<span class="badge neutral">${r.status === 'converted' ? 'Converted to sale' : 'Forfeited'}</span>`;
    const d = daysLeft(r);
    if (d < 0) return `<span class="badge critical">✕ Expired ${-d} day${d === -1 ? '' : 's'} ago</span>`;
    if (d <= 7) return `<span class="badge warning">! ${d === 0 ? 'Expires today' : d + ' day' + (d === 1 ? '' : 's') + ' left'}</span>`;
    return `<span class="badge good">✓ ${d} days left</span>`;
  };

  // price per sqm by class, as used in the developer's lot schedule (price list)
  const LIST_RATE = { C1: 2000, C2: 1500, R1: 1500, R2: 1000 };

  // ================= Sample data =================
  const sampleData = () => {
    const t = today(), d = n => addDays(t, n);
    const lots = [];
    const planSqm = (b, n, fallback) => { const p = typeof PLAN !== 'undefined' && PLAN.lots.find(x => x.b === b && x.l === n); return p ? p.a : fallback; };
    const planRate = (b, n, fallback) => { const p = typeof PLAN !== 'undefined' && PLAN.lots.find(x => x.b === b && x.l === n); return p && LIST_RATE[p.c] || fallback; };
    const mk = (block, n, type, category, sqm, price, status) => lots.push({ id: uid(), block: String(block), lot: String(n), type, category, sqm: planSqm(block, n, sqm), price: planRate(block, n, price), status, notes: '' });
    const st1 = ['sold', 'sold', 'reserved', 'available', 'available', 'sold', 'available', 'reserved'];
    const st2 = ['sold', 'available', 'reserved', 'available', 'sold', 'available', 'available', 'available'];
    const st3 = ['reserved', 'sold', 'available', 'available', 'available', 'available'];
    // sample blocks follow the Mendiola site plan: Block 3 and Block 9 residential, Block 1 commercial
    st1.forEach((s, i) => mk(3, i + 1, 'Residential', 'Inner lot', 100, 3500, s));
    st2.forEach((s, i) => mk(9, i + 1, 'Residential', 'Corner lot', 150, 3800, s));
    st3.forEach((s, i) => mk(1, i + 1, 'Commercial', 'Main road frontage', 250, 6000, s));
    const MAP = { 1: 3, 2: 9, 3: 1 };
    const L = (b, n) => lots.find(l => l.block === String(MAP[b]) && l.lot === String(n)).id;
    const reservations = [
      { id: uid(), lotId: L(1, 3), buyer: 'Maria Santos', phone: '0917 555 0123', email: 'maria.santos@example.com', date: d(-26), fee: 5000, status: 'active' },
      { id: uid(), lotId: L(1, 8), buyer: 'Jose Ramirez', phone: '0918 555 0456', email: '', date: d(-12), fee: 5000, status: 'active' },
      { id: uid(), lotId: L(2, 3), buyer: 'Ana Dela Cruz (OFW, Dubai)', phone: '+971 50 555 0789', email: 'ana.dc@example.com', date: d(-33), fee: 10000, status: 'active' },
      { id: uid(), lotId: L(3, 1), buyer: 'Reyes Trading', phone: '0920 555 0321', email: 'info@example.com', date: d(-4), fee: 20000, status: 'active' },
      { id: uid(), lotId: L(1, 1), buyer: 'Carlo Mendoza', phone: '0915 555 0654', email: '', date: d(-95), fee: 5000, status: 'converted' }
    ];
    const pays = [
      [-150, 'Carlo Mendoza', L(1, 1), 'Reservation fee', 5000, 'GCash'], [-140, 'Carlo Mendoza', L(1, 1), 'Down payment', 70000, 'Bank transfer'],
      [-120, 'Liza Garcia', L(1, 2), 'Spot cash', 189000, 'Bank transfer'], [-100, 'Paolo Cruz', L(2, 1), 'Down payment', 114000, 'Bank transfer'],
      [-75, 'Gina Torres', L(3, 2), 'Spot cash', 279000, 'Bank transfer'], [-60, 'Carlo Mendoza', L(1, 1), 'Amortization', 12500, 'Over the counter'],
      [-45, 'Ramon Villanueva', L(2, 5), 'Down payment', 114000, 'Maya'], [-33, 'Ana Dela Cruz (OFW, Dubai)', L(2, 3), 'Reservation fee', 10000, 'Bank transfer'],
      [-30, 'Carlo Mendoza', L(1, 1), 'Amortization', 12500, 'GCash'], [-26, 'Maria Santos', L(1, 3), 'Reservation fee', 5000, 'GCash'],
      [-20, 'Ben Aquino', L(1, 6), 'Down payment', 70000, 'Bank transfer'], [-12, 'Jose Ramirez', L(1, 8), 'Reservation fee', 5000, 'Over the counter'],
      [-4, 'Reyes Trading', L(3, 1), 'Reservation fee', 20000, 'Bank transfer'], [-1, 'Carlo Mendoza', L(1, 1), 'Amortization', 12500, 'GCash']
    ];
    const payments = pays.map(([o, buyer, lotId, kind, amount, method], i) => ({ id: uid(), date: d(o), buyer, lotId, kind, amount, method, receipt: 'OR-' + String(1001 + i) }));
    const inquiries = [
      { id: uid(), date: d(0), name: 'Kristine Lopez', phone: '0917 555 0987', email: 'kristine@example.com', lot: 'Residential Lot B (Corner lot) — 150 sqm', actions: 'Book a site tripping', status: 'new', notes: '' },
      { id: uid(), date: d(-1), name: 'Mark Bautista (OFW, Qatar)', phone: '+974 5555 0111', email: '', lot: 'Commercial Lot — 250 sqm', actions: 'Request computation', status: 'new', notes: '' },
      { id: uid(), date: d(-2), name: 'Teresa Navarro', phone: '0919 555 0222', email: 'teresa.n@example.com', lot: 'Undecided', actions: 'Book a site tripping, Request computation', status: 'contacted', notes: 'Site visit set for Saturday 9 AM' },
      { id: uid(), date: d(-6), name: 'Dennis Flores', phone: '0921 555 0333', email: '', lot: 'Residential Lot A (Inner lot) — 100 sqm', actions: 'Ready to reserve', status: 'contacted', notes: '' },
      { id: uid(), date: d(-15), name: 'Grace Morales', phone: '0916 555 0444', email: 'grace.m@example.com', lot: 'Residential Lot A (Inner lot) — 100 sqm', actions: 'Request computation', status: 'closed', notes: 'Chose another project' }
    ];
    return { lots, reservations, inquiries, payments, sample: true };
  };


  // ================= Entity schemas =================
  const lotOptions = () => db.lots.slice().sort((a, b) => a.block.localeCompare(b.block, undefined, { numeric: true }) || a.lot.localeCompare(b.lot, undefined, { numeric: true }))
    .map(l => [l.id, `${lotName(l)} — ${l.type}, ${l.sqm} sqm (${STATUS[l.status]?.label || l.status})`]);
  const SCHEMA = {
    lots: {
      one: 'lot', title: 'Lots', addLabel: 'Add lot',
      fields: () => [
        { k: 'block', l: 'Block', t: 'text', req: true },
        { k: 'lot', l: 'Lot no.', t: 'text', req: true },
        { k: 'type', l: 'Type', t: 'select', o: [['Residential', 'Residential'], ['Commercial', 'Commercial']] },
        { k: 'category', l: 'Category', t: 'select', o: [['Inner lot', 'Inner lot'], ['Corner lot', 'Corner lot'], ['Main road frontage', 'Main road frontage']] },
        { k: 'sqm', l: 'Size (sqm)', t: 'number', req: true, min: 1 },
        { k: 'price', l: 'Price per sqm (₱)', t: 'number', min: 0 },
        { k: 'status', l: 'Status', t: 'select', o: Object.entries(STATUS).map(([k, v]) => [k, v.label]) },
        { k: 'notes', l: 'Notes', t: 'textarea', full: true }
      ],
      defaults: () => ({ type: 'Residential', category: 'Inner lot', status: 'available' })
    },
    reservations: {
      one: 'reservation', title: 'Reservations', addLabel: 'New reservation',
      fields: () => [
        { k: 'buyer', l: 'Buyer name', t: 'text', req: true, full: true },
        { k: 'phone', l: 'Mobile / Viber / WhatsApp', t: 'text' },
        { k: 'email', l: 'Email', t: 'email' },
        { k: 'lotId', l: 'Lot', t: 'select', o: lotOptions(), req: true, full: true },
        { k: 'date', l: 'Date reserved', t: 'date', req: true, hint: 'Expires 30 calendar days after this date.' },
        { k: 'fee', l: 'Reservation fee (₱)', t: 'number', min: 0 },
        { k: 'status', l: 'Status', t: 'select', o: [['active', 'Active (holding the lot)'], ['converted', 'Converted to sale'], ['forfeited', 'Forfeited']], full: true }
      ],
      defaults: () => ({ date: today(), status: 'active' })
    },
    inquiries: {
      one: 'inquiry', title: 'Inquiries', addLabel: 'Add inquiry',
      fields: () => [
        { k: 'name', l: 'Full name', t: 'text', req: true, full: true },
        { k: 'phone', l: 'Mobile / Viber / WhatsApp', t: 'text' },
        { k: 'email', l: 'Email', t: 'email' },
        { k: 'lot', l: 'Preferred lot / size', t: 'text', full: true },
        { k: 'actions', l: 'Requested', t: 'text', full: true, hint: 'e.g. Book a site tripping, Request computation' },
        { k: 'date', l: 'Date received', t: 'date', req: true },
        { k: 'status', l: 'Status', t: 'select', o: [['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed']] },
        { k: 'notes', l: 'Notes', t: 'textarea', full: true }
      ],
      defaults: () => ({ date: today(), status: 'new' })
    },
    payments: {
      one: 'payment', title: 'Payments', addLabel: 'Record payment',
      fields: () => [
        { k: 'date', l: 'Date paid', t: 'date', req: true },
        { k: 'amount', l: 'Amount (₱)', t: 'number', req: true, min: 1 },
        { k: 'buyer', l: 'Paid by', t: 'text', req: true, full: true },
        { k: 'lotId', l: 'Lot', t: 'select', o: [['', '— Not linked to a lot —'], ...lotOptions()], full: true },
        { k: 'kind', l: 'Payment for', t: 'select', o: ['Reservation fee', 'Down payment', 'Amortization', 'Spot cash', 'Other'].map(x => [x, x]) },
        { k: 'method', l: 'Method', t: 'select', o: ['Bank transfer', 'GCash', 'Maya', 'Over the counter', 'Check'].map(x => [x, x]) },
        { k: 'receipt', l: 'OR / AR number', t: 'text', full: true, hint: 'Official Receipt or Acknowledgment Receipt issued.' }
      ],
      defaults: () => ({ date: today(), kind: 'Reservation fee', method: 'Bank transfer' })
    }
  };

  // keep lot status in step with its reservation
  const syncLot = (r, removed) => {
    const l = lotById(r.lotId); if (!l) return;
    if (removed) { if (r.status === 'active' && l.status === 'reserved') l.status = 'available'; return; }
    if (r.status === 'active') l.status = 'reserved';
    else if (r.status === 'converted') l.status = 'sold';
    else if (r.status === 'forfeited' && l.status === 'reserved') l.status = 'available';
  };

  // ================= Dialog form =================
  const dlg = $('#dlg'), dlgBody = $('#dlgBody'), dlgForm = $('#dlgForm');
  let dlgSubmit = null;
  const openForm = (type, id, preset, after) => {
    const S = SCHEMA[type], rec = id ? db[type].find(x => x.id === id) : { ...S.defaults(), ...preset };
    if (type === 'reservations' && !db.lots.length) { toast('Add a lot first, then reserve it.'); return; }
    $('#dlgTitle').textContent = (id ? 'Edit ' : 'New ') + S.one;
    $('#dlgSave').textContent = id ? 'Save changes' : 'Save';
    dlgBody.innerHTML = S.fields().map(f => {
      const v = rec[f.k] ?? '';
      const input = f.t === 'select'
        ? `<select id="f-${f.k}" name="${f.k}">${f.o.map(([val, lab]) => `<option value="${esc(val)}"${String(v) === String(val) ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select>`
        : f.t === 'textarea' ? `<textarea id="f-${f.k}" name="${f.k}">${esc(v)}</textarea>`
        : `<input id="f-${f.k}" name="${f.k}" type="${f.t}" value="${esc(v)}"${f.min != null ? ` min="${f.min}"` : ''}${f.t === 'number' ? ' inputmode="decimal" step="any"' : ''}>`;
      return `<div class="fld${f.full ? ' full' : ''}"><label for="f-${f.k}">${esc(f.l)}${f.req ? ' *' : ''}</label>${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}<span class="err" data-for="${f.k}"></span></div>`;
    }).join('');
    dlgSubmit = () => {
      const fs = S.fields(), out = { ...rec }, errs = {};
      fs.forEach(f => {
        let v = dlgForm.elements.namedItem(f.k).value.trim();
        if (f.t === 'number') v = v === '' ? '' : Number(v);
        if (f.req && (v === '' || v == null)) errs[f.k] = 'Required.';
        else if (f.t === 'number' && v !== '' && (isNaN(v) || (f.min != null && v < f.min))) errs[f.k] = 'Enter a valid number.';
        else if (f.t === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) errs[f.k] = 'Check this email address.';
        out[f.k] = v;
      });
      if (type === 'lots' && !errs.lot && db.lots.some(l => l.id !== rec.id && l.block === out.block && l.lot === out.lot)) errs.lot = 'This block and lot already exists.';
      dlgBody.querySelectorAll('.err').forEach(e => e.textContent = errs[e.dataset.for] || '');
      if (Object.keys(errs).length) { dlgForm.elements.namedItem(Object.keys(errs)[0]).focus(); return false; }
      if (id) {
        const i = db[type].findIndex(x => x.id === id);
        if (type === 'reservations' && db[type][i].lotId !== out.lotId) syncLot(db[type][i], true);
        db[type][i] = out;
      } else { out.id = uid(); db[type].unshift(out); if (after) after(out); }
      if (type === 'reservations') syncLot(out);
      save(); render(); toast(id ? 'Changes saved.' : `${S.one[0].toUpperCase() + S.one.slice(1)} added.`);
      return true;
    };
    dlg.showModal();
    const first = dlgBody.querySelector('input,select,textarea'); if (first) first.focus();
  };
  dlgForm.addEventListener('submit', e => { e.preventDefault(); if (dlgSubmit && dlgSubmit()) dlg.close(); });
  $('#dlgCancel').addEventListener('click', () => dlg.close());
  $('#dlgClose').addEventListener('click', () => dlg.close());

  // paste the inquiry text the website's form prepares
  const openPaste = () => {
    $('#dlgTitle').textContent = 'Paste inquiry from website';
    $('#dlgSave').textContent = 'Add inquiry';
    dlgBody.innerHTML = `<div class="fld full"><label for="f-paste">Inquiry text</label><textarea id="f-paste" name="paste" style="min-height:180px" placeholder="BUYER INQUIRY &amp; RESERVATION&#10;Full name: ...&#10;Email: ...&#10;Mobile / Viber / WhatsApp: ...&#10;Preferred lot / size: ...&#10;Preferred action: ..."></textarea><span class="hint">Paste the message a buyer sent from the website’s inquiry form.</span><span class="err" data-for="paste"></span></div>`;
    dlgSubmit = () => {
      const txt = dlgForm.elements.namedItem('paste').value;
      const get = label => { const m = txt.match(new RegExp('^\\s*' + label + '\\s*:\\s*(.+)$', 'im')); return m ? m[1].trim() : ''; };
      const rec = { id: uid(), date: today(), status: 'new', notes: '',
        name: get('Full name'), email: get('Email').replace(/^—$/, ''), phone: get('Mobile / Viber / WhatsApp'),
        lot: get('Preferred lot / size'), actions: get('Preferred action') };
      if (!rec.name) { dlgBody.querySelector('.err').textContent = 'Couldn’t find “Full name:” in the text. Check it was copied in full.'; return false; }
      db.inquiries.unshift(rec); save(); render(); toast('Inquiry added.'); return true;
    };
    dlg.showModal(); $('#f-paste').focus();
  };

  // ================= Table tabs =================
  const view = { lots: { q: '', f: '' }, reservations: { q: '', f: '' }, inquiries: { q: '', f: '' }, payments: { q: '', f: '' } };
  const TABLES = {
    lots: {
      filter: [['', 'All statuses'], ...Object.entries(STATUS).map(([k, v]) => [k, v.label])],
      rows: () => db.lots.slice().sort((a, b) => a.block.localeCompare(b.block, undefined, { numeric: true }) || a.lot.localeCompare(b.lot, undefined, { numeric: true })),
      match: (l, q, f) => (!f || l.status === f) && (!q || `block ${l.block} lot ${l.lot} ${l.type} ${l.category} ${l.notes}`.toLowerCase().includes(q)),
      head: ['Lot', 'Type', 'Size', 'Price / sqm', 'Total price', 'Status', ''],
      right: [2, 3, 4],
      cells: l => [`<span class="strong">${esc(lotName(l))}</span>${l.notes ? `<div class="sm">${esc(l.notes)}</div>` : ''}`,
        `${esc(l.type)}<div class="sm">${esc(l.category)}</div>`, `${esc(l.sqm)} sqm`, l.price ? peso(l.price) : '<span class="sm">Not set</span>',
        l.price ? peso(lotTotal(l)) : '—', lotBadge(l.status)],
      foot: rows => `${rows.length} lot${rows.length === 1 ? '' : 's'} · ${rows.reduce((s, l) => s + (Number(l.sqm) || 0), 0).toLocaleString()} sqm · ${peso(rows.reduce((s, l) => s + lotTotal(l), 0))} total value`
    },
    reservations: {
      filter: [['', 'All'], ['active', 'Active'], ['expiring', 'Expiring in 7 days'], ['expired', 'Expired'], ['converted', 'Converted'], ['forfeited', 'Forfeited']],
      rows: () => db.reservations.slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || expiry(a).localeCompare(expiry(b))),
      match: (r, q, f) => {
        if (f === 'expiring') { if (r.status !== 'active' || daysLeft(r) < 0 || daysLeft(r) > 7) return false; }
        else if (f === 'expired') { if (r.status !== 'active' || daysLeft(r) >= 0) return false; }
        else if (f && r.status !== f) return false;
        return !q || `${r.buyer} ${r.phone} ${r.email} ${lotName(lotById(r.lotId))}`.toLowerCase().includes(q);
      },
      head: ['Buyer', 'Lot', 'Reserved', 'Expires', 'Fee', 'Status', ''],
      right: [4],
      cells: r => [`<span class="strong">${esc(r.buyer)}</span><div class="sm">${esc([r.phone, r.email].filter(Boolean).join(' · '))}</div>`,
        esc(lotName(lotById(r.lotId))), fmtDate(r.date), r.status === 'active' ? fmtDate(expiry(r)) : '—', r.fee ? peso(r.fee) : '—', expiryBadge(r)],
      foot: rows => `${rows.length} reservation${rows.length === 1 ? '' : 's'} · ${rows.filter(r => r.status === 'active').length} active`
    },
    inquiries: {
      filter: [['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed']],
      rows: () => db.inquiries.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      match: (x, q, f) => (!f || x.status === f) && (!q || `${x.name} ${x.phone} ${x.email} ${x.lot} ${x.actions} ${x.notes}`.toLowerCase().includes(q)),
      head: ['Received', 'Name', 'Interested in', 'Requested', 'Status', ''],
      right: [],
      cells: x => [fmtDate(x.date), `<span class="strong">${esc(x.name)}</span>${x.source === 'website' ? ' <span class="badge good web-b">Website</span>' : ''}<div class="sm">${esc([x.phone, x.email].filter(Boolean).join(' · '))}</div>`,
        esc(x.lot || '—') + (x.notes ? `<div class="sm">${esc(x.notes)}</div>` : ''), esc(x.actions || '—'),
        `<select class="inline" data-inq="${x.id}" aria-label="Status for ${esc(x.name)}">${[['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed']].map(([v, l]) => `<option value="${v}"${x.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`],
      foot: rows => `${rows.length} inquir${rows.length === 1 ? 'y' : 'ies'} · ${rows.filter(x => x.status === 'new').length} new`,
      act: x => x.req && x.status !== 'closed' ? `<button class="btn btn-green btn-sm" type="button" data-resv="${x.id}">Reserve</button>` : '',
      extra: '<button class="btn btn-ghost" type="button" id="btnWebSync" hidden>Check website</button><button class="btn btn-ghost" type="button" id="btnPaste">Paste from website</button>'
    },
    payments: {
      filter: [['', 'All types'], ...['Reservation fee', 'Down payment', 'Amortization', 'Spot cash', 'Other'].map(x => [x, x])],
      rows: () => db.payments.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      match: (p, q, f) => (!f || p.kind === f) && (!q || `${p.buyer} ${p.receipt} ${p.method} ${lotName(lotById(p.lotId))}`.toLowerCase().includes(q)),
      head: ['Date', 'Paid by', 'Lot', 'For', 'Method', 'OR / AR no.', 'Amount', ''],
      right: [6],
      cells: p => [fmtDate(p.date), `<span class="strong">${esc(p.buyer)}</span>`, p.lotId ? esc(lotName(lotById(p.lotId))) : '<span class="sm">—</span>',
        esc(p.kind), esc(p.method), esc(p.receipt || '—'), `<span class="strong">${peso(p.amount)}</span>`],
      foot: rows => `${rows.length} payment${rows.length === 1 ? '' : 's'} · ${peso(rows.reduce((s, p) => s + (Number(p.amount) || 0), 0))} total`
    }
  };

  const renderTable = type => {
    const T = TABLES[type], S = SCHEMA[type], v = view[type], el = $('#tab-' + type);
    if (!el.dataset.built) {
      el.innerHTML = `<div class="th"><h1>${S.title}</h1></div>
        <div class="toolbar">
          <input type="search" placeholder="Search ${S.title.toLowerCase()}…" aria-label="Search ${S.title.toLowerCase()}" data-q>
          <select aria-label="Filter ${S.title.toLowerCase()}" data-f>${T.filter.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
          <span class="sp"></span>${T.extra || ''}
          <button class="btn btn-green" type="button" data-add>+ ${S.addLabel}</button>
        </div>
        <div class="tbl-wrap" data-body></div>`;
      el.dataset.built = '1';
      el.querySelector('[data-q]').addEventListener('input', e => { v.q = e.target.value.trim().toLowerCase(); renderTable(type); });
      el.querySelector('[data-f]').addEventListener('change', e => { v.f = e.target.value; renderTable(type); });
      el.querySelector('[data-add]').addEventListener('click', () => openForm(type));
      const paste = el.querySelector('#btnPaste'); if (paste) paste.addEventListener('click', openPaste);
      const ws = el.querySelector('#btnWebSync'); if (ws) ws.addEventListener('click', () => checkWeb(false));
    }
    const ws = el.querySelector('#btnWebSync'); if (ws) ws.hidden = !webAvailable();
    const all = T.rows(), rows = all.filter(r => T.match(r, v.q, v.f)), body = el.querySelector('[data-body]');
    if (!all.length) { body.innerHTML = `<div class="empty"><b>No ${S.title.toLowerCase()} yet</b>Use “${S.addLabel}” to add the first one.</div>`; return; }
    if (!rows.length) { body.innerHTML = `<div class="empty"><b>Nothing matches</b>Try a different search or filter.</div>`; return; }
    body.innerHTML = `<table class="data"><thead><tr>${T.head.map((h, i) => `<th${T.right.includes(i) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${
      rows.map(r => `<tr>${T.cells(r).map((c, i) => `<td${T.right.includes(i) ? ' class="r"' : ''}>${c}</td>`).join('')}<td class="acts">${T.act ? T.act(r) : ''}<button class="btn btn-ghost btn-sm" type="button" data-edit="${r.id}">Edit</button><button class="btn btn-ghost btn-sm" type="button" data-del="${r.id}">Delete</button></td></tr>`).join('')
    }</tbody></table><div class="tbl-foot"><span>${T.foot(rows)}</span>${rows.length !== all.length ? `<span>Showing ${rows.length} of ${all.length}</span>` : ''}</div>`;
  };

  document.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    const type = (e.target.closest('.tab') || {}).id?.replace('tab-', '');
    if (ed && SCHEMA[type]) openForm(type, ed.dataset.edit);
    if (del && SCHEMA[type]) {
      const rec = db[type].find(x => x.id === del.dataset.del); if (!rec) return;
      const name = type === 'lots' ? lotName(rec) : rec.buyer || rec.name || SCHEMA[type].one;
      const linked = type === 'lots' && (db.reservations.some(r => r.lotId === rec.id) || db.payments.some(p => p.lotId === rec.id));
      const msg = linked ? `${name} has reservations or payments linked to it. They will show “Lot removed”. Delete anyway?`
        : type === 'lots' ? `Delete ${name}? This can’t be undone.` : `Delete this ${SCHEMA[type].one} (${name})? This can’t be undone.`;
      if (!confirm(msg)) return;
      if (type === 'reservations') syncLot(rec, true);
      db[type] = db[type].filter(x => x.id !== rec.id); save(); render(); toast('Deleted.');
    }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-resv]'); if (!b) return;
    const x = db.inquiries.find(i => i.id === b.dataset.resv); if (x) reserveFromInquiry(x);
  });
  // turn a website reservation request into a reservation (adds the lot from the site plan if needed)
  const reserveFromInquiry = x => {
    let lot = db.lots.find(l => String(l.block).trim() === String(x.req.b) && String(l.lot).trim() === String(x.req.l));
    if (!lot) {
      const p = planLots().find(q => q.b === x.req.b && q.l === x.req.l);
      if (!p) { toast('That lot isn’t on the site plan. Add it under Lots first.'); return; }
      lot = { id: uid(), ...newLotFromPlan(p), status: 'available' }; db.lots.push(lot); save(); toast(`${lotName(lot)} added to your inventory.`);
    }
    if (lot.status !== 'available' && !confirm(`${lotName(lot)} is marked ${(STATUS[lot.status] || {}).label || lot.status}. Create a reservation for ${x.name} anyway?`)) return;
    openForm('reservations', null, { lotId: lot.id, buyer: x.name, phone: x.phone, email: x.email }, () => {
      x.status = 'closed'; x.notes = [x.notes, `Reservation created ${fmtDate(today())}.`].filter(Boolean).join(' ');
    });
  };
  document.addEventListener('change', e => {
    const s = e.target.closest('[data-inq]'); if (!s) return;
    const x = db.inquiries.find(i => i.id === s.dataset.inq); if (x) { x.status = s.value; save(); render(); toast('Inquiry marked ' + s.selectedOptions[0].text.toLowerCase() + '.'); }
  });

  // ================= Overview =================
  const tip = $('#tip');
  const showTip = (e, html) => { tip.innerHTML = html; tip.hidden = false; const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY - r.height - 10; if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y < 8) y = e.clientY + 16; tip.style.left = x + 'px'; tip.style.top = y + 'px'; };
  const hideTip = () => { tip.hidden = true; };

  const renderOverview = () => {
    const t = today();
    $('#today').textContent = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const cnt = s => db.lots.filter(l => l.status === s).length;
    const active = db.reservations.filter(r => r.status === 'active');
    const due = active.filter(r => daysLeft(r) <= 7);
    const monthKey = t.slice(0, 7);
    const monthTotal = db.payments.filter(p => (p.date || '').startsWith(monthKey)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const allTotal = db.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const newInq = db.inquiries.filter(x => x.status === 'new').length;
    const tiles = [
      ['Total lots', db.lots.length, `${db.lots.reduce((s, l) => s + (Number(l.sqm) || 0), 0).toLocaleString()} sqm`],
      ['Available', cnt('available'), db.lots.length ? Math.round(cnt('available') / db.lots.length * 100) + '% of lots' : ''],
      ['Active reservations', active.length, due.length ? `${due.length} need follow-up` : 'None expiring soon', due.length > 0],
      ['Sold', cnt('sold'), db.lots.length ? Math.round(cnt('sold') / db.lots.length * 100) + '% of lots' : ''],
      ['Collected this month', peso(monthTotal), `${peso(allTotal)} all time`],
      ['New inquiries', newInq, `${db.inquiries.length} total`]
    ];
    $('#tiles').innerHTML = tiles.map(([k, v, d, alert]) => `<div class="tile${alert ? ' alert' : ''}"><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="d">${alert ? '<span style="color:#9c2627;font-weight:600">! </span>' : ''}${esc(d)}</div></div>`).join('');

    // inventory stacked bar
    const total = db.lots.length;
    $('#invTotal').textContent = total ? `${total} lots` : '';
    const parts = Object.entries(STATUS).map(([k, s]) => ({ k, ...s, n: cnt(k) }));
    const bar = $('#invBar');
    bar.setAttribute('aria-label', parts.map(p => `${p.label} ${p.n}`).join(', '));
    bar.innerHTML = total ? parts.filter(p => p.n).map(p => `<i style="flex:${p.n};background:${p.color}" data-tip="${esc(p.label)}|${p.n} lot${p.n === 1 ? '' : 's'} · ${Math.round(p.n / total * 100)}%"></i>`).join('') : '';
    $('#invLegend').innerHTML = parts.map(p => `<li><span class="sw" style="background:${p.color}"></span>${p.label} <b class="num">${p.n}</b><span class="muted">${total ? Math.round(p.n / total * 100) + '%' : ''}</span></li>`).join('');
    const types = [...new Set(db.lots.map(l => l.type))];
    $('#invByType').innerHTML = total ? `<thead><tr><th>Type</th><th>Available</th><th>Reserved</th><th>Sold</th><th>Total</th></tr></thead><tbody>${types.map(ty => {
      const ls = db.lots.filter(l => l.type === ty), c = s => ls.filter(l => l.status === s).length;
      return `<tr><td>${esc(ty)}</td><td>${c('available')}</td><td>${c('reserved')}</td><td>${c('sold')}</td><td>${ls.length}</td></tr>`;
    }).join('')}</tbody>` : '';

    // payments by month (last 6)
    const months = [];
    const d0 = new Date(); d0.setDate(1);
    for (let i = 5; i >= 0; i--) { const d = new Date(d0.getFullYear(), d0.getMonth() - i, 1); months.push({ key: iso(d).slice(0, 7), label: d.toLocaleDateString('en-PH', { month: 'short' }), full: d.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }) }); }
    months.forEach(m => { const ps = db.payments.filter(p => (p.date || '').startsWith(m.key)); m.sum = ps.reduce((s, p) => s + (Number(p.amount) || 0), 0); m.n = ps.length; });
    const max = Math.max(...months.map(m => m.sum));
    const chart = $('#payChart');
    if (!max) { chart.innerHTML = '<div class="empty-chart" style="grid-column:1/-1">No payments recorded in the last 6 months.</div>'; }
    else {
      const step = (() => { const raw = max / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; })();
      const top = step * Math.ceil(max / step), ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
      chart.innerHTML = `<div class="yax">${ticks.map(v => `<span style="bottom:${v / top * 100}%">${pesoShort(v)}</span>`).join('')}</div>
        <div class="plot">${ticks.slice(1).map(v => `<div class="gl" style="bottom:${v / top * 100}%"></div>`).join('')}
        ${months.map(m => `<div class="col" data-tip="${esc(m.full)}|${peso(m.sum)} · ${m.n} payment${m.n === 1 ? '' : 's'}"><div class="bar" style="height:${m.sum / top * 100}%"></div></div>`).join('')}</div>
        <div class="xl">${months.map(m => `<span>${m.label}</span>`).join('')}</div>`;
      chart.setAttribute('role', 'img');
      chart.setAttribute('aria-label', 'Payments collected per month: ' + months.map(m => `${m.full} ${peso(m.sum)}`).join(', '));
    }

    // follow-ups
    const fu = active.slice().sort((a, b) => daysLeft(a) - daysLeft(b)).slice(0, 5);
    $('#followUps').innerHTML = fu.length ? fu.map(r => `<li><div><div class="who">${esc(r.buyer)}</div><div class="meta">${esc(lotName(lotById(r.lotId)))} · reserved ${fmtDate(r.date)}</div></div>${expiryBadge(r)}</li>`).join('')
      : '<li class="none">No active reservations.</li>';
    const ri = db.inquiries.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
    const inqBadge = s => s === 'new' ? '<span class="badge warning">● New</span>' : s === 'contacted' ? '<span class="badge good">✓ Contacted</span>' : '<span class="badge neutral">Closed</span>';
    $('#recentInq').innerHTML = ri.length ? ri.map(x => `<li><div><div class="who">${esc(x.name)}</div><div class="meta">${esc(x.lot || 'No lot specified')} · ${fmtDate(x.date)}</div></div>${inqBadge(x.status)}</li>`).join('')
      : '<li class="none">No inquiries yet.</li>';
  };
  document.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'); if (!t) return hideTip(); const [a, b] = t.dataset.tip.split('|'); showTip(e, `<b>${esc(a)}</b>${esc(b)}`); });
  document.addEventListener('scroll', hideTip, true);

  // ================= Site plan =================
  // Map of the Mendiola subdivision (plan-data.js). Each plan lot is matched to an inventory lot by block + lot number.
  const SP = { built: false, zi: 0, sel: null, q: '', f: '' };
  const SP_ZOOMS = [1, 1.5, 2, 3, 4];
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  const planLots = () => (typeof PLAN === 'undefined' ? [] : PLAN.lots);
  const recFor = p => db.lots.find(l => String(l.block).trim() === String(p.b) && String(l.lot).trim() === String(p.l));
  const planState = p => { const r = recFor(p); return r ? (STATUS[r.status] ? r.status : 'available') : p.e ? 'hold' : (p.s ? 'none' : 'occupied'); };
  const SP_LABEL = { available: 'Available', reserved: 'Reserved', sold: 'Sold', none: 'Not in inventory', hold: 'On hold (price list)', occupied: 'Occupied (on plan)' };
  // price list figures carried in plan-data.js: p = [spot cash, 12, 24, 30-month TCP]; q = entry doesn't match the plan yet
  const listOk = p => !!(p.p && !p.q);
  const listRate = p => listOk(p) ? Math.round(p.p[0] / p.a) : '';
  const planName = p => `Block ${p.b} · Lot ${p.l}`;
  const planUse = p => p.u === 'C' ? 'Commercial' : 'Residential';
  const newLotFromPlan = p => ({ block: String(p.b), lot: String(p.l), type: planUse(p), category: p.u === 'C' ? 'Main road frontage' : 'Inner lot', sqm: p.a,
    price: listRate(p),
    status: p.s || p.e ? 'available' : 'sold',
    notes: [p.e ? 'On hold: the price list says a structure is encroaching on this lot’s edge.' : p.s ? '' : 'Has an existing owner/occupant on the site plan.',
      p.q ? 'Price not set: the price list entry doesn’t match the site plan (' + p.n + ').' : ''].filter(Boolean).join(' ') });

  const buildSitePlan = () => {
    const el = $('#tab-siteplan');
    if (typeof PLAN === 'undefined') { el.innerHTML = '<div class="th"><h1>Site plan</h1></div><div class="panel empty"><b>Site plan unavailable</b>The plan file couldn’t be loaded. Refresh the page to try again.</div>'; return; }
    el.innerHTML = `<div class="th"><div><h1>Site plan</h1><p class="sub">Mendiola subdivision · ${PLAN.lots.length} lots on the plan. Colours show each lot’s status in your inventory.</p></div></div>
      <div class="toolbar">
        <input type="search" placeholder="Find a lot, e.g. B3 L5" aria-label="Find a lot on the site plan" id="spQ">
        <select id="spF" aria-label="Highlight lots">
          <option value="">All lots</option><option value="available">Available</option><option value="reserved">Reserved</option><option value="sold">Sold</option><option value="none">Not in inventory</option><option value="hold">On hold (price list)</option><option value="occupied">Occupied (on plan)</option>
        </select>
        <span class="sp"></span>
        <div class="sp-zoom" role="group" aria-label="Zoom"><button type="button" id="spOut" aria-label="Zoom out">−</button><button type="button" id="spFit">Fit</button><button type="button" id="spIn" aria-label="Zoom in">+</button></div>
        <button class="btn btn-ghost" type="button" id="spAddAll">Add plan lots to inventory</button>
      </div>
      <div class="sp-grid">
        <div class="panel sp-map-card">
          <div class="sp-scroll" id="spScroll"><svg id="spMap" role="group" aria-label="Site plan map"></svg></div>
          <ul class="legend sp-legend" id="spLegend"></ul>
        </div>
        <div class="panel sp-side" id="spSide" aria-live="polite"></div>
      </div>`;
    const svg = $('#spMap'), PAD = 14, VW = PLAN.w + PAD * 2, VH = PLAN.h + PAD * 2;
    svg.setAttribute('viewBox', `${-PAD} ${-PAD} ${VW} ${VH}`);
    const defs = svgEl('defs', {}, svg), pat = svgEl('pattern', { id: 'spHatch', width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    svgEl('rect', { width: 4, height: 4, fill: '#e6e0d3' }, pat); svgEl('rect', { width: 1.3, height: 4, fill: '#bdb5a3' }, pat);
    svgEl('path', { d: PLAN.ground, fill: '#ebe5d8', stroke: '#ebe5d8', 'stroke-width': 12, 'stroke-linejoin': 'round' }, svg);
    PLAN.open.forEach(o => svgEl('path', { d: o.d, fill: '#bcdcae' }, svg));
    const gL = svgEl('g', {}, svg), gR = svgEl('g', {}, svg), gN = svgEl('g', {}, svg), gB = svgEl('g', {}, svg);
    SP.ring = svgEl('path', { class: 'sp-ring', d: '' }, gR);
    SP.shapes = PLAN.lots.map((p, i) => {
      const path = svgEl('path', { d: p.d, class: 'sp-lot', 'data-i': i, tabindex: 0, role: 'button' }, gL);
      const t = svgEl('text', { x: p.x, y: p.y, class: 'sp-num' }, gN); t.textContent = p.l;
      return { path, t };
    });
    PLAN.blocks.forEach(b => {
      const g = svgEl('g', { class: 'sp-blk', transform: `translate(${b.x} ${b.y})` }, gB), w = String(b.b).length * 6.4 + 14;
      svgEl('rect', { x: -w / 2, y: -7, width: w, height: 14, rx: 7 }, g); svgEl('text', {}, g).textContent = 'B' + b.b;
    });
    const scroll = $('#spScroll');
    SP.layout = (keep = true) => {
      const cw = scroll.clientWidth, ch = scroll.clientHeight; if (!cw) return;
      const cx = keep && scroll.scrollWidth ? (scroll.scrollLeft + cw / 2) / scroll.scrollWidth : 0.5, cy = keep && scroll.scrollHeight ? (scroll.scrollTop + ch / 2) / scroll.scrollHeight : 0.5;
      const s = Math.min(cw / VW, ch / VH) * SP_ZOOMS[SP.zi];
      svg.style.width = VW * s + 'px'; svg.style.height = VH * s + 'px';
      svg.classList.toggle('z2', SP_ZOOMS[SP.zi] >= 2 || VH * s > 1500);
      scroll.scrollLeft = cx * scroll.scrollWidth - cw / 2; scroll.scrollTop = cy * scroll.scrollHeight - ch / 2;
      $('#spIn').disabled = SP.zi === SP_ZOOMS.length - 1; $('#spOut').disabled = SP.zi === 0; $('#spFit').disabled = SP.zi === 0;
    };
    const zoom = i => { SP.zi = Math.max(0, Math.min(SP_ZOOMS.length - 1, i)); SP.layout(); };
    $('#spIn').addEventListener('click', () => zoom(SP.zi + 1));
    $('#spOut').addEventListener('click', () => zoom(SP.zi - 1));
    $('#spFit').addEventListener('click', () => zoom(0));
    addEventListener('resize', () => { if (current() === 'siteplan') SP.layout(); });
    $('#spQ').addEventListener('input', e => { SP.q = e.target.value; findLot(); });
    $('#spF').addEventListener('change', e => { SP.f = e.target.value; paintPlan(); });
    gL.addEventListener('click', e => { const p = e.target.closest('.sp-lot'); if (p) pickLot(SP.sel === +p.dataset.i ? null : +p.dataset.i); });
    gL.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const p = e.target.closest('.sp-lot'); if (!p) return; e.preventDefault(); pickLot(+p.dataset.i); });
    $('#spAddAll').addEventListener('click', () => {
      const missing = PLAN.lots.filter(p => !recFor(p));
      if (!missing.length) { toast('Every site plan lot is already in your inventory.'); return; }
      const occ = missing.filter(p => !p.s).length;
      const unpriced = missing.filter(p => !listOk(p)).length;
      if (!confirm(`Add ${missing.length} lot${missing.length === 1 ? '' : 's'} from the site plan to your inventory?\n\n• Sizes and types come from the plan. The price per sqm comes from the price list${unpriced ? ` (${unpriced} lot${unpriced === 1 ? '' : 's'} whose price list entry doesn’t match the plan ${unpriced === 1 ? 'is' : 'are'} left blank)` : ''}.\n• ${occ} lot${occ === 1 ? ' that has' : 's that have'} an existing owner/occupant on the plan will be added as Sold.\n• Lots already in your inventory are not changed.`)) return;
      missing.forEach(p => db.lots.push({ id: uid(), ...newLotFromPlan(p) }));
      save(); render(); toast(`${missing.length} lots added from the site plan.`);
    });
    $('#spSide').addEventListener('click', e => {
      const b = e.target.closest('[data-sp]'); if (!b || SP.sel == null) return;
      const p = PLAN.lots[SP.sel], r = recFor(p);
      if (b.dataset.sp === 'add') openForm('lots', null, newLotFromPlan(p));
      if (b.dataset.sp === 'edit' && r) openForm('lots', r.id);
      if (b.dataset.sp === 'reserve' && r) openForm('reservations', null, { lotId: r.id });
      if (b.dataset.sp === 'clear') pickLot(null);
    });
    SP.built = true;
  };

  const findLot = () => {
    const q = SP.q.trim().toLowerCase(); if (!q) return;
    const b = q.match(/b(?:lock|lk)?\s*\.?\s*(\d+)/), l = q.match(/l(?:ot)?\s*\.?\s*(\d+)/), n = q.match(/\d+/g);
    const blk = b ? +b[1] : n && n.length >= 2 ? +n[0] : null, lot = l ? +l[1] : n && n.length >= 2 ? +n[1] : null;
    if (blk == null || lot == null) return;
    const i = PLAN.lots.findIndex(p => p.b === blk && p.l === lot);
    if (i >= 0) pickLot(i, true);
  };

  const paintPlan = () => {
    const counts = { available: 0, reserved: 0, sold: 0, none: 0, hold: 0, occupied: 0 };
    PLAN.lots.forEach((p, i) => {
      const st = planState(p), { path, t } = SP.shapes[i]; counts[st]++;
      path.setAttribute('class', `sp-lot st-${st}${SP.f && SP.f !== st ? ' dim' : ''}${SP.sel === i ? ' sel' : ''}`);
      path.setAttribute('aria-label', `${planName(p)}, ${p.a} square metres, ${SP_LABEL[st]}`);
      const r = recFor(p); path.dataset.tip = `${planName(p)}|${p.a} sqm · ${planUse(p)} · ${SP_LABEL[st]}${r && r.price ? ' · ' + peso(lotTotal(r)) : listOk(p) ? ' · list ' + peso(p.p[0]) : ''}`;
      t.setAttribute('class', `sp-num${st === 'available' || st === 'reserved' || st === 'sold' ? ' on-color' : ''}`);
    });
    $('#spLegend').innerHTML = [['available', 'var(--s-available)'], ['reserved', 'var(--s-reserved)'], ['sold', 'var(--s-sold)'], ['none', '#e9e3d6'], ['hold', '#efd9a6'], ['occupied', 'repeating-linear-gradient(135deg,#e6e0d3 0 3px,#bdb5a3 3px 4.5px)']]
      .map(([k, c]) => `<li><span class="sw" style="background:${c}${k === 'none' ? ';box-shadow:inset 0 0 0 1px #c9c1b0' : ''}"></span>${SP_LABEL[k]} <b class="num">${counts[k]}</b></li>`).join('');
  };

  const pickLot = (i, reveal) => {
    SP.sel = i; paintPlan();
    const side = $('#spSide');
    SP.ring.setAttribute('d', i == null ? '' : PLAN.lots[i].d);
    if (i == null) {
      side.innerHTML = `<h2 class="sp-h">Select a lot</h2><p class="muted">Click any lot on the plan to see its details, add it to your inventory, or start a reservation.</p>
        <div class="sp-help"><b>How it works</b><p>Lots are matched to your inventory by block and lot number. Lots that aren’t in your inventory yet are shown in beige; use <b>Add plan lots to inventory</b> to add them all at once.</p><p>The public site plan at <a href="plan.html" target="_blank" rel="noopener">/plan</a> isn’t updated from here; ask your web developer to update it when lots sell.</p></div>`;
      return;
    }
    const p = PLAN.lots[i], r = recFor(p), st = planState(p);
    const res = r ? db.reservations.filter(x => x.lotId === r.id).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
    const act = res.find(x => x.status === 'active');
    const paid = r ? db.payments.filter(x => x.lotId === r.id).reduce((s, x) => s + (Number(x.amount) || 0), 0) : 0;
    const sizeWarn = r && Number(r.sqm) && Number(r.sqm) !== p.a ? `<p class="sp-warn">! Inventory says ${esc(r.sqm)} sqm but the site plan says ${p.a} sqm. Check which is correct.</p>` : '';
    const rate = listRate(p);
    const priceWarn = r && rate && Number(r.price) && Math.round(Number(r.price)) !== rate ? `<p class="sp-warn">! Inventory price is ${peso(r.price)}/sqm but the price list rate is ${peso(rate)}/sqm.</p>` : '';
    const list = !p.p ? '' : p.q
      ? `<div class="sp-list"><b>Price list</b><p class="sp-warn">! Not used: ${esc(p.n)}. The price list shows ${peso(p.p[0])} spot cash; confirm the area and class, then set the price yourself.</p></div>`
      : `<div class="sp-list"><b>Price list</b><dl class="sp-dl"><dt>Spot cash</dt><dd>${peso(p.p[0])}</dd><dt>Rate</dt><dd>${peso(rate)}/sqm</dd><dt>12 months TCP</dt><dd>${peso(p.p[1])}</dd><dt>24 months TCP</dt><dd>${peso(p.p[2])}</dd><dt>30 months TCP</dt><dd>${peso(p.p[3])}</dd></dl></div>`;
    const badge = r ? lotBadge(r.status) : `<span class="badge neutral">${esc(SP_LABEL[st])}</span>`;
    side.innerHTML = `<h2 class="sp-h">${esc(planName(p))}</h2><div class="sp-badges">${badge}<span class="badge neutral">${planUse(p)}${p.c ? ' · ' + esc(p.c) : ''}</span></div>
      <dl class="sp-dl">
        <dt>Area on plan</dt><dd>${p.a.toLocaleString()} sqm</dd>
        ${r ? `<dt>Price / sqm</dt><dd>${r.price ? peso(r.price) : 'Not set'}</dd><dt>Total price</dt><dd>${r.price ? peso(lotTotal(r)) : '—'}</dd><dt>Category</dt><dd>${esc(r.category || '—')}</dd>` : ''}
        ${act ? `<dt>Reserved by</dt><dd>${esc(act.buyer)}</dd><dt>Expires</dt><dd>${fmtDate(expiry(act))}</dd>` : ''}
        ${r ? `<dt>Payments</dt><dd>${paid ? peso(paid) : '—'}</dd>` : ''}
        ${!r && p.e ? `<dt>Price list</dt><dd>Structure on the lot edge</dd>` : !r && !p.s ? `<dt>On the plan</dt><dd>Existing owner / occupant</dd>` : ''}
      </dl>
      ${sizeWarn}${priceWarn}${list}${r && r.notes ? `<p class="muted sp-notes">${esc(r.notes)}</p>` : ''}
      <div class="sp-acts">
        ${r ? `<button class="btn btn-green" type="button" data-sp="edit">Edit lot</button>${r.status === 'available' ? '<button class="btn btn-ghost" type="button" data-sp="reserve">New reservation</button>' : ''}`
            : `<button class="btn btn-green" type="button" data-sp="add">Add to inventory</button>`}
        <button class="btn btn-ghost" type="button" data-sp="clear">Close</button>
      </div>`;
    if (reveal) {
      if (SP.zi < 2) { SP.zi = 2; SP.layout(); }
      const scroll = $('#spScroll'), a = SP.shapes[i].path.getBoundingClientRect(), b = scroll.getBoundingClientRect();
      scroll.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), top: a.top + a.height / 2 - (b.top + b.height / 2) });
    }
  };

  const renderSitePlan = () => {
    if (!SP.built) { buildSitePlan(); if (typeof PLAN === 'undefined') return; SP.layout(false); }
    else SP.layout();
    if (SP.sel != null) pickLot(SP.sel); else pickLot(null);
  };

  // ================= Navigation =================
  const TABS = ['overview', 'lots', 'siteplan', 'reservations', 'inquiries', 'payments'];
  const current = () => { const h = location.hash.slice(1); return TABS.includes(h) ? h : 'overview'; };
  const render = () => {
    const tab = current();
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + tab));
    document.querySelectorAll('.side a').forEach(a => {
      a.classList.toggle('on', a.dataset.tab === tab);
      if (a.dataset.tab !== 'overview' && a.dataset.tab !== 'siteplan') {
        const n = a.dataset.tab === 'inquiries' ? db.inquiries.filter(x => x.status === 'new').length : a.dataset.tab === 'reservations' ? db.reservations.filter(r => r.status === 'active').length : db[a.dataset.tab].length;
        a.innerHTML = `${a.textContent.replace(/\d+$/, '').trim()}${n ? `<span class="count">${n}</span>` : ''}`;
      }
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('#sampleBanner').hidden = !db.sample || isDemo;
    $('#demoBanner').hidden = !isDemo;
    if (tab === 'overview') renderOverview(); else if (tab === 'siteplan') renderSitePlan(); else renderTable(tab);
  };
  addEventListener('hashchange', () => { if (!db) return; render(); scrollTo(0, 0); });

  // ================= Data tools =================
  $('#btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ ...db, web: undefined }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `mendiola-lots-dashboard-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Backup downloaded. The file isn’t password-protected, so keep it somewhere safe.');
  });
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!valid(d)) throw new Error('bad');
      if (!confirm('Replace all dashboard data in this browser with the imported file?')) return;
      db = { ...EMPTY(), ...d, web: db.web }; save(); render(); toast('Data imported.');
    } catch (err) { alert('That file isn’t a Mendiola Lots dashboard backup.'); }
  });
  $('#btnSample').addEventListener('click', () => { if (confirm('Replace all current data with sample data?')) { db = { ...sampleData(), web: db.web }; save(); render(); toast('Sample data loaded.'); } });
  const clearAll = msg => { if (confirm(msg)) { db = { ...EMPTY(), web: db.web }; save(); render(); toast('All data cleared.'); } };
  $('#btnClear').addEventListener('click', () => clearAll('Delete ALL lots, reservations, inquiries and payments from this browser? Export a backup first if you need it.'));
  $('#btnFresh').addEventListener('click', () => clearAll('Remove the sample data and start with an empty dashboard?'));

  // ================= Website reservation requests (Supabase) =================
  // The site plan's pop-up saves requests to Supabase (see supabase-config.js and supabase/setup.sql).
  // A connected account pulls them into Inquiries, saves, then deletes them from Supabase.
  const WEB_ON = typeof SUPABASE !== 'undefined' && !!SUPABASE.url && !!SUPABASE.anonKey;
  const SB = WEB_ON ? SUPABASE.url.replace(/\/$/, '') : '';
  let webToken = null, webExp = 0, webBusy = false;
  const webConnected = () => WEB_ON && !isDemo && !!db && !!db.web && !!db.web.refresh;
  // demo mode (no Supabase yet): the site plan's pop-up keeps requests in this browser under INBOX
  const INBOX = 'mendiola-web-requests';
  const webAvailable = () => !!db && (WEB_ON ? webConnected() : true);
  const addRequests = rows => {
    const have = new Set(db.inquiries.map(x => x.remoteId).filter(Boolean));
    const fresh = rows.filter(x => x && x.id && !have.has(x.id));
    fresh.forEach(x => db.inquiries.unshift({
      id: uid(), remoteId: x.id, source: 'website', date: iso(x.created_at || new Date()), status: 'new',
      name: x.name || '', phone: x.phone || '', email: x.email || '', lot: x.lot || '',
      req: x.block && x.lot_no ? { b: Number(x.block), l: Number(x.lot_no) } : null,
      actions: ['Reservation request', ...String(x.actions || '').split(', ').filter(a => a && a !== 'Ready to reserve')].join(', '),
      notes: x.message || ''
    }));
    return fresh.length;
  };
  const syncLocal = async () => {
    let rows = []; try { rows = JSON.parse(localStorage.getItem(INBOX) || '[]'); } catch (e) {}
    if (!Array.isArray(rows) || !rows.length) return 0;
    const n = addRequests(rows);
    if (isDemo) return n;   // the demo account isn't saved, so leave the requests for a real account too
    save(); await saving;
    if (saveFailed) throw new Error('Couldn’t save the new requests in this browser.');
    const ids = new Set(rows.map(x => x.id));
    try { const now = JSON.parse(localStorage.getItem(INBOX) || '[]'); localStorage.setItem(INBOX, JSON.stringify(now.filter(x => !ids.has(x.id)))); } catch (e) {}
    return n;
  };
  addEventListener('storage', e => { if (e.key === INBOX && db && !WEB_ON) checkWeb(true); });
  const sb = (path, opts = {}, token) => fetch(SB + path, { ...opts,
    headers: { apikey: SUPABASE.anonKey, Authorization: 'Bearer ' + (token || SUPABASE.anonKey), 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const sbAuth = async (grant, body) => {
    const r = await sb('/auth/v1/token?grant_type=' + grant, { method: 'POST', body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || 'Sign-in failed.'), { status: r.status });
    webToken = j.access_token; webExp = Date.now() + ((j.expires_in || 3600) - 60) * 1000;
    return j;
  };
  const syncWeb = async () => {
    if (!webConnected() || webBusy) return 0;
    webBusy = true;
    try {
      if (!webToken || Date.now() > webExp) {
        try { const j = await sbAuth('refresh_token', { refresh_token: db.web.refresh }); db.web.refresh = j.refresh_token; save(); }
        catch (e) {
          if (e.status && e.status < 500) { db.web.refresh = ''; save(); throw new Error('The website connection has expired. Reconnect it under “Website requests”.'); }
          throw e;
        }
      }
      const r = await sb('/rest/v1/reservation_requests?select=*&order=created_at.asc', {}, webToken);
      if (!r.ok) throw new Error('Supabase answered ' + r.status + '.');
      const rows = await r.json();
      const fresh = addRequests(rows);
      db.web.last = new Date().toISOString();
      save(); await saving;
      if (saveFailed) throw new Error('Couldn’t save the new requests in this browser, so they were left on the server.');
      if (rows.length) {
        const d = await sb('/rest/v1/reservation_requests?id=in.(' + rows.map(x => x.id).join(',') + ')', { method: 'DELETE' }, webToken);
        if (!d.ok) console.warn('Could not remove imported requests from Supabase', d.status);
      }
      return fresh;
    } finally { webBusy = false; }
  };
  const checkWeb = async quiet => {
    try {
      const n = WEB_ON ? await syncWeb() : await syncLocal();
      if (n) { render(); toast(`${n} new reservation request${n === 1 ? '' : 's'} from the website.`); }
      else if (!quiet) toast('No new requests from the website.');
    } catch (e) { render(); toast(e.message || 'Couldn’t reach the website. Try again later.'); }
  };
  setInterval(() => { if (webAvailable() && document.visibilityState === 'visible') checkWeb(true); }, WEB_ON ? 2 * 60 * 1000 : 15 * 1000);

  const openWeb = () => {
    $('#dlgTitle').textContent = 'Website requests';
    const msg = h => { dlgBody.innerHTML = `<div class="dlg-msg">${h}</div>`; $('#dlgSave').textContent = 'OK'; dlgSubmit = () => true; dlg.showModal(); $('#dlgSave').focus(); };
    if (!WEB_ON) return msg('<p><b>Demo mode.</b> Reservation requests sent from the site plan’s pop-up in <b>this browser</b> appear in <b>Inquiries</b> automatically, marked “Website”. Try it: open the <a href="plan.html" target="_blank" rel="noopener">site plan</a> in another tab, pick a lot and send a request.</p><p class="muted">Requests from buyers’ own phones need the online connection (Supabase). Add its details to supabase-config.js to switch it on.</p>');
    if (isDemo && WEB_ON) return msg('<p>The demo account can’t connect to the website. Sign in to your own account to receive reservation requests.</p>');
    if (webConnected()) {
      dlgBody.innerHTML = `<div class="dlg-msg"><p>Connected as <b>${esc(db.web.email)}</b>. New reservation requests from the site plan appear in <b>Inquiries</b> when you sign in and every 2 minutes while the dashboard is open, then are removed from Supabase.</p>
        <p class="muted">Last checked: ${db.web.last ? new Date(db.web.last).toLocaleString('en-PH') : 'not yet'}</p>
        <p><button class="link danger" type="button" id="webOff">Disconnect this account</button></p></div>`;
      $('#dlgSave').textContent = 'Check now';
      dlgSubmit = () => { checkWeb(false); return true; };
      $('#webOff').addEventListener('click', () => { db.web = null; webToken = null; save(); dlg.close(); render(); toast('Website requests disconnected.'); });
      dlg.showModal(); $('#dlgSave').focus(); return;
    }
    dlgBody.innerHTML = `<p class="dlg-msg">Sign in with your <b>Supabase owner login</b> (not your dashboard password). It’s the user you added in Supabase → Authentication and made an owner with step 4 of setup.sql.</p>
      <div class="fld full"><label for="f-wemail">Owner email</label><input id="f-wemail" name="wemail" type="email" autocomplete="username"><span class="err" data-for="wemail"></span></div>
      <div class="fld full"><label for="f-wpw">Owner password</label><input id="f-wpw" name="wpw" type="password" autocomplete="current-password"><span class="err" data-for="wpw"></span></div>`;
    $('#dlgSave').textContent = 'Connect';
    dlgSubmit = () => {
      const em = dlgForm.elements.namedItem('wemail').value.trim(), pw = dlgForm.elements.namedItem('wpw').value;
      const err = (k, m) => { dlgBody.querySelector(`[data-for="${k}"]`).textContent = m; };
      dlgBody.querySelectorAll('.err').forEach(x => { x.textContent = ''; });
      if (!/^\S+@\S+\.\S+$/.test(em)) { err('wemail', 'Enter the owner email.'); return false; }
      if (!pw) { err('wpw', 'Enter the owner password.'); return false; }
      $('#dlgSave').disabled = true;
      (async () => {
        try {
          let j; try { j = await sbAuth('password', { email: em, password: pw }); } catch (e) { err('wpw', e.status && e.status < 500 ? 'Wrong email or password for Supabase.' : 'Couldn’t reach Supabase. Try again.'); return; }
          const a = await sb('/rest/v1/dashboard_admins?select=user_id', {}, webToken);
          const rows = a.ok ? await a.json() : [];
          if (!rows.length) { webToken = null; err('wemail', 'This login isn’t a dashboard owner yet. Run step 4 of supabase/setup.sql for this email.'); return; }
          db.web = { email: em, refresh: j.refresh_token, last: '' }; save(); await saving;
          dlg.close(); toast('Connected. Checking for requests…'); checkWeb(false);
        } finally { $('#dlgSave').disabled = false; }
      })();
      return false;
    };
    dlg.showModal(); $('#f-wemail').focus();
  };
  $('#btnWeb').addEventListener('click', openWeb);

  // ================= Sign in =================
  const lock = $('#lock'), lockForm = $('#lockForm'), uname = $('#uname'), pw1 = $('#pw1'), pw2 = $('#pw2'), lockErr = $('#lockErr'), lockBtn = $('#lockBtn');
  const MIN = 8, UNAME = /^[a-z0-9._-]{3,30}$/;
  let mode = 'signin';
  const norm = s => s.trim().toLowerCase();
  const showLock = m => {
    mode = m || (users().length || localStorage.getItem(LEGACY_ENC) ? 'signin' : 'create');
    const create = mode === 'create';
    document.body.classList.add('locked'); lock.hidden = false;
    $('#lockTitle').textContent = create ? 'Create an account' : 'Sign in';
    $('#lockText').textContent = create
      ? `Pick a username and a password of at least ${MIN} characters. Your password encrypts your dashboard data in this browser and can’t be recovered, so keep it somewhere safe.`
      : (localStorage.getItem(LEGACY_ENC) && !users().length
        ? 'Choose a username and enter your existing dashboard password. Your saved data will move to that username.'
        : 'Sign in to the Mendiola Lots sales dashboard.');
    $('#pw2wrap').hidden = !create;
    pw1.autocomplete = create ? 'new-password' : 'current-password';
    lockBtn.textContent = create ? 'Create account' : 'Sign in';
    $('#lockSwitch').textContent = create ? '← Back to sign in' : 'Create an account';
    $('#lockReset').hidden = create;
    lockErr.textContent = ''; pw1.value = ''; pw2.value = '';
    setTimeout(() => (uname.value ? pw1 : uname).focus(), 50);
  };
  const openApp = () => {
    document.body.classList.remove('locked'); lock.hidden = true;
    $('#whoName').textContent = user;
    $('#btnPw').hidden = isDemo;
    render();
    if (webAvailable()) checkWeb(true);
  };
  const begin = (u, data, key, s) => { user = u; db = valid(data) ? { ...EMPTY(), ...data } : EMPTY(); cryptoKey = key; salt = s; };
  const addUser = u => { const list = users(); if (!list.includes(u)) { list.push(u); localStorage.setItem(USERS, JSON.stringify(list)); } };

  lockForm.addEventListener('submit', async e => {
    e.preventDefault();
    const u = norm(uname.value), p = pw1.value;
    lockErr.textContent = '';
    if (!u) { lockErr.textContent = 'Enter a username.'; uname.focus(); return; }
    // demo account: sample data, kept in memory only
    if (mode === 'signin' && u === DEMO_USER) {
      if (p !== DEMO_PASS) { lockErr.textContent = 'Wrong password for the demo account. It’s ' + DEMO_PASS + '.'; return; }
      isDemo = true; user = DEMO_USER; db = sampleData(); cryptoKey = null; salt = null;
      openApp(); toast('Signed in to the demo account.'); return;
    }
    if (!window.crypto || !crypto.subtle) { lockErr.textContent = 'This browser can’t encrypt data here. Open the dashboard over https (the live site).'; return; }
    lockBtn.disabled = true;
    try {
      if (mode === 'create') {
        if (!UNAME.test(u)) throw new Error('Usernames are 3–30 characters: letters, numbers, dots, dashes or underscores.');
        if (u === DEMO_USER) throw new Error('“demo” is reserved for the demo account. Choose another username.');
        if (users().includes(u)) throw new Error('That username already exists in this browser. Sign in instead.');
        if (p.length < MIN) throw new Error(`Use a password of at least ${MIN} characters.`);
        if (p !== pw2.value) throw new Error('The two passwords don’t match.');
        let plain = null; try { plain = JSON.parse(localStorage.getItem(LEGACY_PLAIN)); } catch (err) {}
        const s = crypto.getRandomValues(new Uint8Array(16));
        begin(u, valid(plain) && !users().length ? plain : EMPTY(), await deriveKey(p, s), s);
        save(); await saving; addUser(u); localStorage.removeItem(LEGACY_PLAIN);
        openApp(); toast(`Account “${u}” created.`);
      } else if (users().includes(u)) {
        let res; try { res = await decryptBlob(acctKey(u), p); } catch (err) { throw new Error('Wrong username or password.'); }
        begin(u, res.data, res.key, res.salt); openApp();
      } else if (localStorage.getItem(LEGACY_ENC)) {
        // move the earlier single-password dashboard into this username
        if (!UNAME.test(u) || u === DEMO_USER) throw new Error('Choose a username of 3–30 letters, numbers, dots, dashes or underscores (not “demo”).');
        let res; try { res = await decryptBlob(LEGACY_ENC, p); } catch (err) { throw new Error('Wrong password for your existing dashboard data.'); }
        begin(u, res.data, res.key, res.salt);
        save(); await saving; addUser(u); localStorage.removeItem(LEGACY_ENC);
        openApp(); toast(`Your existing data is now under the username “${u}”.`);
      } else {
        throw new Error('No account with that username in this browser. Check the spelling or create an account.');
      }
    } catch (err) { lockErr.textContent = err.message; pw1.select(); }
    finally { lockBtn.disabled = false; }
  });

  $('#lockSwitch').addEventListener('click', () => showLock(mode === 'create' ? 'signin' : 'create'));
  $('#demoBtn').addEventListener('click', () => { showLock('signin'); uname.value = DEMO_USER; pw1.value = DEMO_PASS; lockForm.requestSubmit(); });
  $('#lockReset').addEventListener('click', () => {
    const u = norm(uname.value);
    if (!u || !users().includes(u)) { lockErr.textContent = 'Type the username you forgot the password for, then click “Forgot password?” again.'; uname.focus(); return; }
    if (!confirm(`Without the password, “${u}”’s data can’t be opened. Delete the account “${u}” and ALL its dashboard data from this browser?\n\nYou can then create it again and import a backup file if you have one.`)) return;
    localStorage.removeItem(acctKey(u)); localStorage.setItem(USERS, JSON.stringify(users().filter(x => x !== u)));
    showLock(); toast(`Account “${u}” deleted.`);
  });

  const signOut = async () => { await saving; webToken = null; db = null; cryptoKey = null; salt = null; user = null; location.reload(); };
  const confirmSignOut = () => {
    $('#dlgTitle').textContent = 'Sign out?';
    dlgBody.innerHTML = isDemo
      ? '<p class="dlg-msg">You’re signed in to the <b>demo account</b>. Any changes you made will be discarded.</p>'
      : `<p class="dlg-msg">You’re signed in as <b>${esc(user)}</b>. Your data stays saved and encrypted in this browser. You’ll need your username and password to open it again.</p>`;
    $('#dlgSave').textContent = 'Sign out';
    $('#dlgCancel').textContent = 'Stay signed in';
    dlgSubmit = () => { signOut(); return true; };
    dlg.showModal(); $('#dlgCancel').focus();
  };
  dlg.addEventListener('close', () => { $('#dlgCancel').textContent = 'Cancel'; });
  $('#btnLock').addEventListener('click', confirmSignOut);
  $('#btnDemoOut').addEventListener('click', () => { isDemo = false; db = null; user = null; uname.value = ''; showLock('create'); });
  $('#btnLock2').addEventListener('click', confirmSignOut);

  // sign out after 30 minutes without activity
  let last = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach(ev => addEventListener(ev, () => { last = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (db && Date.now() - last > 30 * 60 * 1000) signOut(); }, 30 * 1000);

  // change password (real accounts only)
  $('#btnPw').addEventListener('click', () => {
    if (isDemo) return;
    $('#dlgTitle').textContent = 'Change password';
    $('#dlgSave').textContent = 'Change password';
    dlgBody.innerHTML = [['cur', 'Current password', 'current-password'], ['nw', 'New password', 'new-password'], ['nw2', 'Confirm new password', 'new-password']]
      .map(([k, l, ac]) => `<div class="fld full"><label for="f-${k}">${l}</label><input id="f-${k}" name="${k}" type="password" autocomplete="${ac}"><span class="err" data-for="${k}"></span></div>`).join('')
      + `<p class="hint fld full">At least ${MIN} characters. Your data is re-encrypted with the new password.</p>`;
    dlgSubmit = () => {
      const g = k => dlgForm.elements.namedItem(k).value, err = (k, m) => { dlgBody.querySelector(`[data-for="${k}"]`).textContent = m; };
      dlgBody.querySelectorAll('.err').forEach(x => x.textContent = '');
      if (g('nw').length < MIN) { err('nw', `Use at least ${MIN} characters.`); return false; }
      if (g('nw') !== g('nw2')) { err('nw2', 'The two passwords don’t match.'); return false; }
      $('#dlgSave').disabled = true;
      (async () => {
        try {
          await saving;
          try { await decryptBlob(acctKey(user), g('cur')); } catch (e) { err('cur', 'Current password is wrong.'); return; }
          salt = crypto.getRandomValues(new Uint8Array(16));
          cryptoKey = await deriveKey(g('nw'), salt);
          save(); await saving;
          dlg.close(); toast('Password changed.');
        } finally { $('#dlgSave').disabled = false; }
      })();
      return false; // the dialog closes itself once the async check passes
    };
    dlg.showModal(); $('#f-cur').focus();
  });

  showLock();
}
