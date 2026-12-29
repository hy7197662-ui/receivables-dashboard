// Cash book tab (Yasin 26 Dec 2026): web app only. Cash receipt/payment vouchers per company and currency, daily opening/received/paid/closing,
// daily cash count (his CASH COUNT sheet layout), prints (voucher, closing cash report, cash count, cash book, all companies), CSV.
// Storage + login: Google Firebase (Firestore + Email/Password auth) in Yasin's own Firebase project; records are protected by Firestore rules
// (cashbook_rules.txt next to this file), not by the page password. Fill CB_CFG.firebase with the web app config from the Firebase console.
// Data: users/{uid} {email,name,companies[],active}; config/setup {companies[], opening{"Company|CUR":{date,amount}}};
//       vouchers/{id} {company,cur,date,type R|P,no,party,details,ref,amount,by,byName,at,edBy,edAt}; counts/{companySlug_date} {company,date,AED{den:pcs},USD{..},c1n,c1d,c1t,c2n,c2d,c2t,by,at}
const CB_CFG = {
  firebase: { apiKey: 'AIzaSyBP-7QpQBVzeOoIKSf5Bz28u9LBfR_i6Ak', authDomain: 'cash-d8bfa.firebaseapp.com', projectId: 'cash-d8bfa', storageBucket: 'cash-d8bfa.firebasestorage.app', messagingSenderId: '357445483816', appId: '1:357445483816:web:7e3fc8d7add0a8ea01e41d' }, // Firebase project 'Cash' (cash-d8bfa), set up 26 Dec 2026
  adminHash: ['35774241b2a325baf10e240c1e6ade504693fe214da399594666ab834c4143cc'], // SHA-256 of each admin email (lower case); the emails themselves are in cashbook_rules.txt (this file is public on cash.html)
  sdk: '10.14.1'
};
(() => {
  if (window.RX_ONLY) return;
  const root = document.querySelector('.rx-app'), bar = document.getElementById('rx-tabbar');
  const SOLO = !!window.CB_STANDALONE; // cash.html: Cash book only, no dashboard around it
  if (!root || (!bar && !SOLO) || document.getElementById('cash-card')) return;
  const DEF_CO = Array.isArray(window.CB_DEF_CO) ? window.CB_DEF_CO : []; // company list comes from Firestore config/setup; CB_DEF_CO is set only inside the encrypted dashboard (cashbook_cos.json) for the first save
  const DEN = { AED: [1000, 500, 200, 100, 50, 20, 10, 5, 1, 0.5, 0.25], USD: [100, 50, 20, 10, 5, 2, 1] }, CURS = ['AED', 'USD'];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r2 = (x) => Math.round((+x || 0) * 100) / 100;
  const fm = (x) => { x = r2(x); return x === 0 ? '-' : (x < 0 ? '(' : '') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (x < 0 ? ')' : ''); };
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addDay = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dmy = (s) => { if (!s) return ''; const [y, m, d] = s.split('-'); return d + '-' + MN[+m - 1] + '-' + y.slice(2); };
  const slug = (s) => String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 6h18v12H3V6zm2 2v8h14V8H5zm7 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6 9h2v2H6V9zm10 4h2v2h-2v-2z"/></svg>';

  /* ---------- tab + panel ---------- */
  if (bar) bar.querySelectorAll('.rx-cash').forEach((b) => b.remove()); // older button that opened the separate Claude page
  const tb = document.createElement('button'); tb.type = 'button'; tb.dataset.go = 'cash'; tb.setAttribute('role', 'tab'); tb.setAttribute('aria-selected', 'false'); tb.innerHTML = ICON + '<span>Cash book</span>'; if (!SOLO) bar.append(tb);
  function pwEyes(root){root.querySelectorAll('input[type=password]:not([data-eye])').forEach(function(i){i.setAttribute('data-eye','1');var w=document.createElement('span');w.className='pw-w';i.parentNode.insertBefore(w,i);w.appendChild(i);var b=document.createElement('button');b.type='button';b.className='pw-eye';b.title='Show password';b.setAttribute('aria-label','Show password');b.innerHTML="<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M12 5C6.5 5 2.7 9.1 1.5 12c1.2 2.9 5 7 10.5 7s9.3-4.1 10.5-7C21.3 9.1 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z\"/></svg>";b.addEventListener('click',function(){var s=i.type==='password';i.type=s?'text':'password';b.title=s?'Hide password':'Show password';b.setAttribute('aria-label',b.title);b.innerHTML=s?"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M2.3 3.7 3.7 2.3l18 18-1.4 1.4-3.2-3.2A11.6 11.6 0 0 1 12 19C6.5 19 2.7 14.9 1.5 12c.7-1.6 2-3.5 3.9-5L2.3 3.7zM7.5 9a4.5 4.5 0 0 0 6.1 6.1l-1.6-1.6a2.5 2.5 0 0 1-2.9-2.9L7.5 9zM12 5c5.5 0 9.3 4.1 10.5 7-.5 1.2-1.4 2.6-2.6 3.9l-3.5-3.5A4.5 4.5 0 0 0 11.6 7.5L9.2 5.4C10.1 5.1 11 5 12 5z\"/></svg>":"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M12 5C6.5 5 2.7 9.1 1.5 12c1.2 2.9 5 7 10.5 7s9.3-4.1 10.5-7C21.3 9.1 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z\"/></svg>";});w.appendChild(b);});}
  const sec = document.createElement('section'); sec.className = 'rx-card cb' + (SOLO ? '' : ' rx-off'); sec.id = 'cash-card'; sec.dataset.tab = 'cash'; root.append(sec);
  sec.innerHTML = `<div class="cb-top"><div><h2>Cash book</h2><p>Daily cash receipts, payments, closing balance and cash count for every company.</p></div><div class="cb-who" id="cb-who"></div></div>
  <div id="cb-gate"></div>
  <div id="cb-app" hidden>
    <div class="cb-ctl"><label>Company<select id="cb-co"></select></label>
      <label>Currency<span class="cb-seg" id="cb-cur"><button type="button" data-c="AED">AED</button><button type="button" data-c="USD">USD</button></span></label>
      <label>Date<span class="cb-day"><button type="button" class="cb-btn" id="cb-prev" aria-label="Previous day">‹</button><input type="date" id="cb-date"><button type="button" class="cb-btn" id="cb-next" aria-label="Next day">›</button><button type="button" class="cb-btn" id="cb-today">Today</button></span></label></div>
    <div class="cb-kpis" id="cb-kpis"></div>
    <div class="cb-tabs" id="cb-tabs" role="tablist"><button type="button" data-t="day">Vouchers of the day</button><button type="button" data-t="count">Cash count</button><button type="button" data-t="book">Cash book</button><button type="button" data-t="all">All companies</button><button type="button" data-t="set" id="cb-tset" hidden>Setup</button></div>
    <div id="cb-p-day">
      <form class="cb-form" id="cb-vf" hidden><h3 id="cb-vfT">New cash voucher</h3>
        <label>Type<span class="cb-seg" id="cb-vtype"><button type="button" data-v="R">Receipt (cash in)</button><button type="button" data-v="P">Payment (cash out)</button></span></label>
        <label class="cb-wide"><span id="cb-partyL">Received from</span><input id="cb-vparty" required autocomplete="off"></label>
        <label>Amount<input id="cb-vamt" type="number" step="0.01" min="0.01" inputmode="decimal" required></label>
        <label class="cb-wide">Details / purpose<input id="cb-vdet" autocomplete="off"></label>
        <label>Reference (optional)<input id="cb-vref" autocomplete="off"></label>
        <span class="cb-acts"><button class="cb-btn cb-pri" id="cb-vsave">Save voucher</button><button type="button" class="cb-btn" id="cb-vcancel" hidden>Cancel edit</button></span>
        <span class="cb-msg" id="cb-vmsg"></span></form>
      <div class="cb-acts"><button type="button" class="cb-btn" id="cb-prDay">Print closing cash report</button></div>
      <div class="cb-scroll"><table class="cb-t"><thead><tr><th>Voucher no</th><th>Type</th><th>From / to</th><th>Details</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Balance</th><th>Entered by</th><th></th></tr></thead><tbody id="cb-dayT"></tbody></table></div>
    </div>
    <div id="cb-p-count" hidden>
      <p class="cb-msg">Count the cash in the box, enter the pieces of each note, then save. Checking compares the count with the cash book closing balance.</p>
      <div class="cb-cnt" id="cb-cntT"></div>
      <div class="cb-sig"><fieldset><legend>Cash counted by</legend><label>Name<input id="cb-c1n" autocomplete="off" readonly title="Filled from the login that saves the count"></label><label>Designation<input id="cb-c1d" autocomplete="off"></label><label>Date<input id="cb-c1t" type="date"></label></fieldset>
        <fieldset><legend>Confirmed by</legend><p class="cb-cf" id="cb-cfi"></p><label>Designation<input id="cb-c2d" autocomplete="off"></label><button type="button" class="cb-btn cb-pri cb-sm" id="cb-cconf">Confirm this cash count</button></fieldset></div>
      <div class="cb-acts"><button type="button" class="cb-btn cb-pri" id="cb-csave">Save cash count</button><button type="button" class="cb-btn" id="cb-cprint">Print cash count</button><span class="cb-msg" id="cb-cmsg"></span></div>
    </div>
    <div id="cb-p-book" hidden>
      <div class="cb-ctl"><label>From<input type="date" id="cb-bf"></label><label>To<input type="date" id="cb-bt"></label><button type="button" class="cb-btn" id="cb-bprint">Print cash book</button><button type="button" class="cb-btn" id="cb-bcsv">Download Excel (CSV)</button></div>
      <div class="cb-scroll"><table class="cb-t"><thead><tr><th>Date</th><th>Voucher no</th><th>From / to</th><th>Details</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Balance</th></tr></thead><tbody id="cb-bookT"></tbody></table></div>
    </div>
    <div id="cb-p-all" hidden>
      <p class="cb-msg">Every company you can see, on the chosen date. Click a company to open it.</p>
      <div class="cb-scroll"><table class="cb-t"><thead><tr><th>Company</th><th>Currency</th><th class="n">Opening</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Closing</th><th class="n">Counted</th><th class="n">Difference</th></tr></thead><tbody id="cb-allT"></tbody></table></div>
      <div class="cb-acts"><button type="button" class="cb-btn" id="cb-aprint">Print all companies</button></div>
    </div>
    <div id="cb-p-set" hidden>
      <div class="cb-box"><h3>Companies</h3><p class="cb-msg">One company per line, as it should print on vouchers.</p><textarea id="cb-sco"></textarea></div>
      <div class="cb-box"><h3>Opening balances</h3><p class="cb-msg">Cash in hand on the start date. Every later day's opening balance is worked out from this and the vouchers.</p><div class="cb-scroll"><table class="cb-t cb-ob"><thead><tr><th>Company</th><th>AED from date</th><th>AED amount</th><th>USD from date</th><th>USD amount</th></tr></thead><tbody id="cb-obT"></tbody></table></div></div>
      <div class="cb-acts"><button type="button" class="cb-btn cb-pri" id="cb-ssave">Save companies and opening balances</button><span class="cb-msg" id="cb-smsg"></span></div>
      <div class="cb-box" id="cb-wbox"><h3>Website keys</h3><p class="cb-msg">Each dashboard section has its own lock. A user only gets the keys of the sections ticked for them. The keys are saved here automatically when you open the dashboard with the admin password and are signed in on this page.</p><p class="cb-msg" id="cb-wmsg"></p><input id="cb-wpw" type="hidden"><button type="button" id="cb-wsave" hidden></button></div>
      <div class="cb-box" id="cb-ubox"><h3>Users</h3><p class="cb-msg">Create a login for each person and tick what they may open. They sign in on the website with this user ID (or email) and password.</p>
        <div class="cb-nu"><label>Name<input id="cb-nn" autocomplete="off"></label><label>User ID or email<input id="cb-ne" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. ahmed"></label><label>Password (min 6)<input id="cb-np" type="text" autocomplete="new-password"></label></div>
        <fieldset class="cb-nco"><legend>Companies, sections and rights</legend><p class="cb-msg">Tick a company, then the sections it may open, then the rights in each section.</p><div id="cb-ncos"></div></fieldset>
        <div class="cb-acts"><button type="button" class="cb-btn cb-pri" id="cb-nadd">Create user</button><span class="cb-msg" id="cb-nmsg"></span></div>
        <div class="cb-ppl" id="cb-ppl"></div></div>
    </div>
  </div>`;
  const $ = (id) => document.getElementById('cb-' + id);

  /* ---------- storage ---------- */
  async function firebaseStore(cfg) {
    const B = 'https://www.gstatic.com/firebasejs/' + CB_CFG.sdk + '/';
    const [A, Au, F] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
    const app = A.getApps().find((x) => x.name === 'cashbook') || A.initializeApp(cfg, 'cashbook'), auth = Au.getAuth(app), db = F.getFirestore(app);
    try { await Au.setPersistence(auth, Au.browserLocalPersistence); } catch (e) {}
    const docs = (s) => s.docs.map((d) => ({ id: d.id, data: d.data() }));
    return {
      onAuth: (cb) => Au.onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid, email: (u.email || '').toLowerCase() })),
      signIn: (e, p) => Au.signInWithEmailAndPassword(auth, e, p),
      signOut: () => Au.signOut(auth),
      reset: (e) => Au.sendPasswordResetEmail(auth, e),
      changePw: async (cur, nw) => { const u = auth.currentUser; if (!u) throw new Error('not signed in'); await Au.reauthenticateWithCredential(u, Au.EmailAuthProvider.credential(u.email, cur)); await Au.updatePassword(u, nw); },
      watchDoc: (p, cb, err) => F.onSnapshot(F.doc(db, p), (s) => cb(s.exists() ? s.data() : null), err),
      watch: (c, co, cb, err) => F.onSnapshot(co ? F.query(F.collection(db, c), F.where('company', '==', co)) : F.collection(db, c), (s) => cb(docs(s)), err),
      set: (p, d) => F.setDoc(F.doc(db, p), d),
      del: (p) => F.deleteDoc(F.doc(db, p)),
      createUser: async (e, p) => { const a2 = A.initializeApp(cfg, 'cb-new-' + Date.now()), au2 = Au.getAuth(a2); try { const c = await Au.createUserWithEmailAndPassword(au2, e, p); return c.user.uid; } finally { try { await Au.signOut(au2); await A.deleteApp(a2); } catch (x) {} } }
    };
  }

  /* ---------- state ---------- */
  let cfgMissing = false, S = null, me = null, prof = null, admin = false, cfg = { companies: DEF_CO.slice(), opening: {} }, users = [];
  let V = {}, C = {}, subs = [], edit = null, vtype = 'R', tab = 'day', draft = null, cntDraft = null;
  let co = ls('cb-co') || DEF_CO[0], cur = ls('cb-cur') || 'AED', date = ymd(new Date());
  $('bf').value = date.slice(0, 8) + '01'; $('bt').value = date;
  const allCos = () => (cfg.companies && cfg.companies.length ? cfg.companies : DEF_CO);
  const myCos = () => admin ? allCos() : allCos().filter((c) => prof && prof.active !== false && (prof.companies || []).includes(c));
  // rights per company (Yasin 26 Dec): users/{uid}.companies = companies the user can VIEW; users/{uid}.rights {company: letters}
  // a add entry, e edit entry, d delete entry, b back-dated entries, c cash count, k confirm cash count, p print and export.
  // No rights entry for a company (users made before 26 Dec) = 'aedcp'. Admin (master user) has everything.
  const RIGHTS = [['a', 'Add entry'], ['e', 'Edit entry'], ['d', 'Delete entry'], ['b', 'Back-dated entries'], ['c', 'Cash count'], ['k', 'Confirm cash count'], ['p', 'Print and export']];
  const OLD_RT = 'aedcp', NEW_RT = 'acp';
  const rt = (c) => { const r = ((prof && prof.rights) || {})[c]; return typeof r === 'string' ? r : OLD_RT; };
  const has = (c, x) => !!me && (admin || (myCos().includes(c) && rt(c).includes(x)));
  const canAdd = (c) => has(c, 'a'), canEd = (c) => has(c, 'e'), canDel = (c) => has(c, 'd'), canPr = (c) => has(c, 'p');
  const mayWrite = (c) => has(c, 'c');
  const live = (d) => admin || d === ymd(new Date()) || has(co, 'b'); // entries not dated today need the back-dated right
  const coRow = (c, on, r) => { r = typeof r === 'string' ? r : (on ? OLD_RT : NEW_RT); return `<div class="cb-cor${on ? ' cb-on' : ''}" data-row="${esc(c)}"><label class="cb-cv"><input type="checkbox" data-c="${esc(c)}"${on ? ' checked' : ''}> <b>${esc(c)}</b></label><div class="cb-rts">${RIGHTS.map(([k, t]) => `<label><input type="checkbox" data-rt="${k}"${r.includes(k) ? ' checked' : ''}> ${t}</label>`).join('')}</div></div>`; };
  pwEyes(sec); new MutationObserver(() => pwEyes(sec)).observe(sec, { childList: true, subtree: true });
  sec.addEventListener('change', (e) => { const i = e.target.closest('.cb-cor .cb-cv input[data-c]'); if (i) i.closest('.cb-cor').classList.toggle('cb-on', i.checked); const j = e.target.closest('.cb-sr .cb-sv input[data-s]'); if (j) j.closest('.cb-sr').classList.toggle('cb-on', j.checked);
    // Select all (Yasin 28 Dec): ticks or clears every section and right of that company (clients stay as they are: none ticked = all)
    const a = e.target.closest('.cb-cor input[data-all]'); if (a) { const row = a.closest('.cb-cor'); row.querySelectorAll('input[data-s], input[data-rt]').forEach((x) => { x.checked = a.checked; }); row.querySelectorAll('.cb-sr').forEach((x) => x.classList.toggle('cb-on', a.checked)); }
    else if (e.target.closest('.cb-cor input[data-s], .cb-cor input[data-rt]')) { const row = e.target.closest('.cb-cor'), all = row.querySelector('input[data-all]'); if (all) all.checked = ![...row.querySelectorAll('input[data-s], input[data-rt]')].some((x) => !x.checked); } });
  const readCos = (box) => { const companies = [], rights = {}; box.querySelectorAll('.cb-cor').forEach((row) => { const i = row.querySelector('input[data-c]'); if (i.checked) { companies.push(i.dataset.c); rights[i.dataset.c] = [...row.querySelectorAll('input[data-rt]:checked')].map((x) => x.dataset.rt).join(''); } }); return { companies, rights }; };
  // dashboard sections a user may open (Yasin 28 Dec: Users page for the whole dashboard)
  const SECS = [['rx', 'Receivables (Home totals, Clients, Companies, Statement)'], ['ur', 'Un-recorded receipts'], ['bk', 'Bank accounts'], ['docs', 'Documents'], ['pj', 'Project']];
  const secsOf = (u) => Array.isArray(u && u.sections) ? u.sections : (u && u.dash ? SECS.map((x) => x[0]) : []);
  const secRow = (on) => SECS.map(([k, t]) => `<label><input type="checkbox" data-sec="${k}"${on.includes(k) ? ' checked' : ''}> ${t}</label>`).join('');
  const readSecs = (box) => [...box.querySelectorAll('input[data-sec]:checked')].map((i) => i.dataset.sec);
  // Yasin 28 Dec: company -> section -> rights. users/{uid}.perms {company: {section: letters}}; companies/rights (Cash book, used by
  // the Firestore rules) and sections/dash (dashboard) are derived from it when saving.
  const SEC2 = [['rx', 'Receivables'], ['ur', 'Un-recorded receipts'], ['bk', 'Bank accounts'], ['docs', 'Documents'], ['pj', 'Project'], ['dt', 'Important dates'], ['cash', 'Cash book']];
  const RT_DT = [['v', 'View'], ['e', 'Update dates and mark completed']];
  const RT_ALL = [['v', 'View'], ['a', 'Add entry'], ['e', 'Edit entry'], ['d', 'Delete entry'], ['b', 'Back-dated entries'], ['p', 'Print and export'], ['y', 'Copy']];
  const RT_CASH = [['v', 'View']].concat(RIGHTS);
  const PJC = [['Candour', 'Candour Tankers'], ['AICL', 'AICL'], ['Kiara', 'Kiara Petroleum'], ['Silverline', 'Silverline Corporation'], ['Petrolem', 'Petrolem Gulf Energ'], ['RK', 'RK Corp FZE'], ['Ecomax', 'Ecomax'], ['Individual', 'Individual Vessels'], ['EnergyWaves', 'Energy Waves']];
  let treePjc = []; // project clients of the user being drawn (empty = all)
  const permsOf = (u) => {
    if (u && u.perms && typeof u.perms === 'object') { if (u.permsV >= 3) return u.perms; const o = {}; for (const c in u.perms) { o[c] = {}; for (const k in u.perms[c]) { const r = u.perms[c][k]; o[c][k] = (u.permsV >= 2 ? r : 'v' + r) + (k === 'cash' ? '' : 'y'); } } return o; }
    const o = {}, sc = secsOf(u), cs = (u && u.companies) || [];
    (sc.length ? (cs.length ? cs : allCos()) : cs).forEach((c) => { o[c] = {}; sc.forEach((k) => { o[c][k] = 'vpy'; }); if (cs.includes(c)) o[c].cash = 'v' + (typeof ((u.rights || {})[c]) === 'string' ? u.rights[c] : OLD_RT); });
    return o;
  };
  const coTree = (c, pm) => { const on = !!pm; pm = pm || {}; return `<div class="cb-cor${on ? ' cb-on' : ''}" data-row="${esc(c)}"><label class="cb-cv"><input type="checkbox" data-c="${esc(c)}"${on ? ' checked' : ''}> <b>${esc(c)}</b></label><div class="cb-secl"><label class="cb-all"><input type="checkbox" data-all> <b>Select all</b> (every section and right in this company)</label>${SEC2.map(([k, t]) => { const so = typeof pm[k] === 'string', r = so ? pm[k] : (k === 'cash' ? 'v' + NEW_RT : k === 'dt' ? 'v' : 'vpy'); return `<div class="cb-sr${so ? ' cb-on' : ''}"><label class="cb-sv"><input type="checkbox" data-s="${k}"${so ? ' checked' : ''}> ${t}</label><div class="cb-rr">${(k === 'cash' ? RT_CASH : k === 'dt' ? RT_DT : RT_ALL).map(([x, l]) => `<label><input type="checkbox" data-rt="${x}"${r.includes(x) ? ' checked' : ''}> ${l}</label>`).join('')}</div>${k === 'pj' ? `<div class="cb-rr cb-pjc"><span class="cb-pjl">Clients (none ticked = all):</span>${PJC.map(([x, l]) => `<label><input type="checkbox" data-pc="${x}"${treePjc.includes(x) ? ' checked' : ''}> ${l}</label>`).join('')}</div>` : ''}</div>`; }).join('')}</div></div>`; };
  const readPerms = (box) => {
    const perms = {}; box.querySelectorAll('.cb-cor').forEach((row) => { const i = row.querySelector('input[data-c]'); if (!i.checked) return; const o = {}; row.querySelectorAll('.cb-sr').forEach((sr) => { const si = sr.querySelector('input[data-s]'); if (si.checked) o[si.dataset.s] = [...sr.querySelectorAll('input[data-rt]:checked')].map((x) => x.dataset.rt).join(''); }); perms[i.dataset.c] = o; });
    const companies = Object.keys(perms).filter((c) => typeof perms[c].cash === 'string' && perms[c].cash.includes('v')), rights = {}; companies.forEach((c) => { rights[c] = perms[c].cash.replace('v', ''); });
    const sections = [...new Set(Object.values(perms).flatMap((o) => Object.keys(o).filter((k) => k !== 'cash' && o[k].includes('v'))))];
    const pjc = [...new Set([...box.querySelectorAll('.cb-cor')].filter((row) => row.querySelector('input[data-c]').checked).flatMap((row) => [...row.querySelectorAll('input[data-pc]:checked')].map((x) => x.dataset.pc)))];
    return { perms, companies, rights, sections, pjc, dash: sections.length > 0 };
  };
  let umode = false; // Users page = the Cash book card showing only the Users and Website login boxes
  const list = (c, k) => Object.values(V).filter((v) => v.company === c && v.cur === k).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0)));
  const net = (v) => (v.type === 'R' ? +v.amount : -v.amount);
  const cid = (c, d) => slug(c) + '_' + d;
  function opening(c, k, d) {
    const o = cfg.opening[c + '|' + k] || { date: '0000-00-00', amount: 0 }; let s = +o.amount || 0;
    for (const v of list(c, k)) { if (v.date < d) s += net(v); if (v.date < o.date) s -= net(v); }
    return r2(s);
  }
  function stats(c, k, d) {
    const op = opening(c, k, d); let rec = 0, pay = 0;
    for (const v of list(c, k)) if (v.date === d) { if (v.type === 'R') rec += +v.amount; else pay += +v.amount; }
    const cn = C[cid(c, d)], counted = cn && cn[k] ? DEN[k].reduce((s, n) => s + n * (+cn[k][String(n)] || 0), 0) : null;
    return { op, rec: r2(rec), pay: r2(pay), cl: r2(op + rec - pay), counted: counted == null ? null : r2(counted) };
  }
  function nextNo(c, type, d) {
    const pre = (type === 'R' ? 'CR' : 'CP') + '-' + d.slice(2, 4) + '-'; let mx = 0;
    for (const v of Object.values(V)) if (v.company === c && v.no && v.no.startsWith(pre)) mx = Math.max(mx, parseInt(v.no.slice(pre.length)) || 0);
    return pre + String(mx + 1).padStart(4, '0');
  }
  // user IDs (Yasin 28 Dec): a login typed without '@' is stored in Firebase as <id>@user.cashbook (no real inbox, so no reset email)
  const ID_DOM = '@user.cashbook';
  const toLogin = (x) => { x = String(x || '').trim().toLowerCase(); return x.includes('@') ? x : x.replace(/[^a-z0-9._-]+/g, '') + ID_DOM; };
  const showId = (e) => { e = String(e || ''); return e.endsWith(ID_DOM) ? e.slice(0, -ID_DOM.length) : e; };
  const isId = (e) => String(e || '').endsWith(ID_DOM);
  const myName = () => (prof && prof.name) || (me && showId(me.email)) || '';

  /* ---------- gate (sign in) ---------- */
  function gate(state, msg) {
    $('app').hidden = state !== 'in'; const g = $('gate');
    if (state === 'in') { g.innerHTML = ''; return; }
    if (state === 'off') { g.innerHTML = '<p class="cb-note">The Cash book is not connected to its secure storage yet. It will work here as soon as it is.</p>'; return; }
    if (state === 'load') { g.innerHTML = `<p class="cb-note">${esc(msg || 'Connecting…')}</p>`; return; }
    g.innerHTML = `<form class="cb-login" id="cb-lf"><h3>Sign in to the Cash book</h3><label>User ID or email<input id="cb-le" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></label><label>Password<input id="cb-lp" type="password" autocomplete="current-password" required></label><button class="cb-btn cb-pri">Sign in</button><button type="button" class="cb-link" id="cb-lr">Forgot password?</button><span class="cb-msg ${msg ? 'cb-err' : ''}" id="cb-lm">${esc(msg || '')}</span></form>`;
    $('lf').addEventListener('submit', async (e) => { e.preventDefault(); $('lm').className = 'cb-msg'; $('lm').textContent = 'Signing in…'; try { await S.signIn(toLogin($('le').value), $('lp').value); } catch (x) { $('lm').className = 'cb-msg cb-err'; $('lm').textContent = /invalid|wrong|not-found|credential/i.test(x && x.code || '') ? 'Email or password is wrong.' : 'Could not sign in. Try again.'; } });
    $('lr').addEventListener('click', async () => { const e = $('le').value.trim(); if (!e) { $('lm').textContent = 'Type your email first.'; return; } if (!e.includes('@')) { $('lm').textContent = 'A user ID has no email for a reset link. Ask the admin for a new login.'; return; } try { await S.reset(e); $('lm').textContent = 'A reset link was sent to ' + e + '.'; } catch (x) { $('lm').textContent = 'Could not send the reset link.'; } });
  }
  function who() {
    $('who').innerHTML = me ? `<span>Signed in as <b>${esc(myName())}</b>${admin ? ' · admin' : ''}</span><button type="button" class="cb-btn cb-sm" id="cb-pwb">Change password</button><button type="button" class="cb-btn cb-sm" id="cb-out">Sign out</button>` : '';
    if (me) { $('out').addEventListener('click', () => S.signOut()); $('pwb').addEventListener('click', chpw); }
    // also a button in the top bar (dashboard app bar, or the Cash book page header) while an email login is signed in
    const bar = document.querySelector('.rx-appbar') || document.querySelector('.cb-bar'); let tb = document.getElementById('cb-pwtop');
    if (me && bar && !tb && S && S.changePw) { tb = document.createElement('button'); tb.type = 'button'; tb.id = 'cb-pwtop'; tb.className = 'cb-pwtop'; tb.title = 'Change password'; tb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z"/></svg><span>Change password</span>'; tb.addEventListener('click', chpw); const so = bar.querySelector('.rx-so'); if (so) bar.insertBefore(tb, so); else bar.append(tb); }
    if (!me && tb) tb.remove();
  }

  /* ---------- drawing ---------- */
  function drawCtl() {
    const cs = myCos(); if (cs.length && !cs.includes(co)) co = cs[0];
    $('co').innerHTML = cs.map((c) => `<option${c === co ? ' selected' : ''}>${esc(c)}</option>`).join('');
    sec.querySelectorAll('#cb-cur button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === cur)));
    $('date').value = date;
  }
  function drawKpis() {
    const s = stats(co, cur, date), d = s.counted == null ? null : r2(s.counted - s.cl);
    $('kpis').innerHTML = `<div class="cb-kpi"><span>Opening balance ${esc(dmy(date))}</span><b>${fm(s.op)}</b></div><div class="cb-kpi cb-in"><span>Cash received</span><b>${fm(s.rec)}</b></div><div class="cb-kpi cb-out"><span>Cash paid</span><b>${fm(s.pay)}</b></div><div class="cb-kpi cb-close"><span>Closing balance ${esc(cur)}</span><b>${fm(s.cl)}</b></div>` +
      `<div class="cb-kpi ${d == null ? '' : d === 0 ? 'cb-ok' : 'cb-bad'}"><span>${d == null ? 'Cash count not saved yet' : d === 0 ? 'Cash count matches' : 'Cash count difference'}</span><b>${d == null ? '-' : d === 0 ? fm(s.counted) : fm(d)}</b></div>`;
  }
  function drawDay() {
    $('vf').hidden = !live(date) || !(canAdd(co) || (edit && canEd(co)));
    const rows = list(co, cur).filter((v) => v.date === date), s = stats(co, cur, date);
    let bal = s.op, h = `<tr class="cb-op"><td colspan="6">Opening balance</td><td class="n">${fm(bal)}</td><td></td><td></td></tr>`;
    for (const v of rows) {
      bal = r2(bal + net(v)); const okd = live(v.date), ce = canEd(co) && okd, cd = canDel(co) && okd;
      h += `<tr><td>${esc(v.no)}</td><td><span class="cb-tag cb-${v.type}">${v.type === 'R' ? 'Receipt' : 'Payment'}</span></td><td>${esc(v.party)}</td><td>${esc(v.details)}${v.ref ? '<br><small>Ref ' + esc(v.ref) + '</small>' : ''}</td><td class="n cb-rin">${v.type === 'R' ? fm(v.amount) : ''}</td><td class="n cb-rout">${v.type === 'P' ? fm(v.amount) : ''}</td><td class="n">${fm(bal)}</td><td>${esc(v.byName)}</td><td class="cb-nw">${canPr(co) ? `<button type="button" class="cb-btn cb-sm" data-pr="${esc(v.id)}">Print</button>` : ''}${ce ? ` <button type="button" class="cb-btn cb-sm" data-ed="${esc(v.id)}">Edit</button>` : ''}${cd ? ` <button type="button" class="cb-btn cb-sm" data-del="${esc(v.id)}">Delete</button>` : ''}</td></tr>`;
    }
    if (!rows.length) h += '<tr><td colspan="9" class="cb-empty">No vouchers on this day.</td></tr>';
    h += `<tr class="cb-tot"><td colspan="4">Closing balance</td><td class="n">${fm(s.rec)}</td><td class="n">${fm(s.pay)}</td><td class="n">${fm(s.cl)}</td><td></td><td></td></tr>`;
    $('dayT').innerHTML = h;
  }
  function drawCount(keep) {
    const c = C[cid(co, date)] || {};
    if (!keep || !cntDraft) cntDraft = JSON.parse(JSON.stringify({ AED: c.AED || {}, USD: c.USD || {}, c1n: c.c1n || '', c1d: c.c1d || '', c1t: c.c1t || date }));
    const w = mayWrite(co) && live(date);
    $('cntT').innerHTML = CURS.map((k) => {
      const s = stats(co, k, date); let tot = 0;
      const rows = DEN[k].map((n) => { const p = +cntDraft[k][String(n)] || 0; tot += n * p; return `<tr><td class="n">${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td><td class="n"><input type="number" min="0" step="1" inputmode="numeric" data-k="${k}" data-n="${n}" value="${p || ''}"${w ? '' : ' disabled'} aria-label="${k} ${n} pieces"></td><td class="n" data-amt="${k}-${n}">${fm(n * p)}</td></tr>`; }).join('');
      tot = r2(tot); const df = r2(tot - s.cl);
      return `<div class="cb-scroll"><table class="cb-t"><thead><tr><th class="n">Denomination ${k}</th><th class="n">Pcs</th><th class="n">Amount ${k}</th></tr></thead><tbody>${rows}<tr class="cb-tot"><td colspan="2">TOTAL</td><td class="n" data-tot="${k}">${fm(tot)}</td></tr><tr class="cb-chk"><td colspan="2">CHECKING (cash book closing)</td><td class="n">${fm(s.cl)}</td></tr><tr class="cb-diff${df ? ' cb-dbad' : ''}" data-df="${k}"><td colspan="2">${df ? 'DIFFERENCE' : 'Matches'}</td><td class="n">${fm(df)}</td></tr></tbody></table></div>`;
    }).join('');
    for (const f of ['c1n', 'c1d', 'c1t']) { $(f).value = cntDraft[f]; $(f).disabled = !w; }
    if (w && !$('c1n').value) $('c1n').value = cntDraft.c1n = myName();
    $('csave').hidden = !w; $('cprint').hidden = !canPr(co);
    const saved = C[cid(co, date)], cf = saved && saved.cfBy;
    $('cfi').textContent = cf ? 'Confirmed by ' + (saved.cfName || '') + ' on ' + dmy(ymd(new Date(saved.cfAt))) + ' ' + new Date(saved.cfAt).toTimeString().slice(0, 5) : saved ? 'Not confirmed yet.' : 'Save the cash count first.';
    if (document.activeElement !== $('c2d')) $('c2d').value = (saved && saved.cfDes) || '';
    const mayCf = !!saved && !cf && has(co, 'k') && live(date) && (admin || saved.by !== me.uid);
    $('c2d').disabled = !mayCf; $('cconf').hidden = !mayCf;
  }
  function bookRows() {
    const f = $('bf').value || date, t = $('bt').value || date; let bal = opening(co, cur, f), R = 0, P = 0;
    const rows = [['', '', 'Opening balance ' + dmy(f), '', '', '', bal]];
    for (const v of list(co, cur)) if (v.date >= f && v.date <= t) { bal = r2(bal + net(v)); if (v.type === 'R') R += +v.amount; else P += +v.amount; rows.push([v.date, v.no, v.party, v.details, v.type === 'R' ? v.amount : '', v.type === 'P' ? v.amount : '', bal]); }
    rows.push(['', '', 'Closing balance ' + dmy(t), '', r2(R), r2(P), bal]);
    return { f, t, rows };
  }
  const bookHtml = (rows, cls) => rows.map((r, i) => `<tr class="${i === 0 ? cls[0] : i === rows.length - 1 ? cls[1] : ''}"><td>${esc(dmy(r[0]))}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td class="n">${r[4] === '' ? '' : fm(r[4])}</td><td class="n">${r[5] === '' ? '' : fm(r[5])}</td><td class="n">${fm(r[6])}</td></tr>`).join('');
  function drawBook() { const { rows } = bookRows(); $('bookT').innerHTML = bookHtml(rows, ['cb-op', 'cb-tot']) + (rows.length === 2 ? '' : ''); }
  function allRows() {
    const out = [], T = { AED: [0, 0, 0, 0], USD: [0, 0, 0, 0] };
    for (const c of myCos()) for (const k of CURS) {
      const s = stats(c, k, date);
      if (!s.op && !s.rec && !s.pay && s.counted == null && !cfg.opening[c + '|' + k]) continue;
      out.push({ c, k, s }); const t = T[k]; t[0] += s.op; t[1] += s.rec; t[2] += s.pay; t[3] += s.cl;
    }
    return { out, T };
  }
  function drawAll() {
    const { out, T } = allRows();
    let h = out.map(({ c, k, s }) => { const d = s.counted == null ? null : r2(s.counted - s.cl); return `<tr data-go2="${esc(c)}" data-k="${k}" class="cb-click"><td>${esc(c)}</td><td>${k}</td><td class="n">${fm(s.op)}</td><td class="n cb-rin">${fm(s.rec)}</td><td class="n cb-rout">${fm(s.pay)}</td><td class="n"><b>${fm(s.cl)}</b></td><td class="n">${s.counted == null ? 'not counted' : fm(s.counted)}</td><td class="n ${d ? 'cb-rout' : ''}">${d == null ? '' : fm(d)}</td></tr>`; }).join('');
    if (!out.length) h = '<tr><td colspan="8" class="cb-empty">No cash entries yet.</td></tr>';
    for (const k of CURS) if (out.some((x) => x.k === k)) h += `<tr class="cb-tot"><td>TOTAL</td><td>${k}</td>${T[k].map((x) => `<td class="n">${fm(x)}</td>`).join('')}<td></td><td></td></tr>`;
    $('allT').innerHTML = h;
  }
  let openU = null;
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-utog]'); if (!b) return; const id = b.closest('.cb-pc').dataset.uid; openU = openU === id ? null : id; document.querySelectorAll('#cb-ppl .cb-pc, [id$="ppl"] .cb-pc').forEach((c) => c.classList.toggle('cb-open', c.dataset.uid === openU)); });
  function drawSet() {
    if (!admin) return;
    $('smsg').textContent = cfgMissing ? 'The company list is not saved yet. Check it and press Save.' : $('smsg').textContent;
    if (!draft) draft = { companies: allCos().slice(), opening: JSON.parse(JSON.stringify(cfg.opening || {})) };
    if (document.activeElement !== $('sco')) $('sco').value = draft.companies.join('\n');
    $('obT').innerHTML = draft.companies.map((c) => `<tr><td>${esc(c)}</td>${CURS.map((k) => { const o = draft.opening[c + '|' + k] || {}; return `<td><input type="date" data-oc="${esc(c)}" data-ok="${k}" data-of="date" value="${esc(o.date || '')}"></td><td><input type="number" step="0.01" data-oc="${esc(c)}" data-ok="${k}" data-of="amount" value="${o.amount ?? ''}"></td>`; }).join('')}</tr>`).join('');
    { const o = $('ncos').children.length ? readPerms($('ncos')).perms : {}; $('ncos').innerHTML = allCos().map((c) => coTree(c, o[c])).join(''); }
    const live = users.filter((u) => !u.deleted);
    $('ppl').innerHTML = live.length ? live.map((u) => `<div class="cb-pc${openU === u.id ? ' cb-open' : ''}" data-uid="${esc(u.id)}"><button type="button" class="cb-ph" data-utog><b>${esc(u.name || showId(u.email))}</b><small>${esc(isId(u.email) ? showId(u.email) : u.email)}${u.active === false ? ' · cannot sign in' : ''}</small><span class="cb-chv"></span></button><div class="cb-pbody"><header><label class="cb-un">Name<input data-name value="${esc(u.name || '')}" autocomplete="off"></label><small>${isId(u.email) ? 'User ID: <b>' + esc(showId(u.email)) + '</b>' : esc(u.email)}</small></header><label class="cb-act"><input type="checkbox" data-active${u.active !== false ? ' checked' : ''}> Can sign in</label><div class="cb-sub">Companies, sections and rights</div><div class="cb-cos">${(() => { const pm = permsOf(u); treePjc = Array.isArray(u.pjc) ? u.pjc : []; const h = allCos().map((c) => coTree(c, pm[c])).join(''); treePjc = []; return h; })()}</div><div class="cb-pa"><button type="button" class="cb-btn cb-sm cb-pri" data-usave>Save changes</button><button type="button" class="cb-btn cb-sm" data-ureset>Send password reset email</button><button type="button" class="cb-btn cb-sm cb-del" data-udel>Delete user</button></div><span class="cb-msg"></span></div></div>`).join('') : '<p class="cb-msg">No users yet.</p>';
  }
  function draw() {
    if (!me) return;
    sec.classList.toggle('cb-umode', umode);
    if (umode) { for (const t of ['day', 'count', 'book', 'all', 'set']) $('p-' + t).hidden = t !== 'set'; if (admin) drawSet(); else { $('p-set').hidden = true; } return; }
    if (!myCos().includes(co)) co = myCos()[0];
    if (!co) { for (const t of ['day', 'count', 'book', 'all', 'set']) $('p-' + t).hidden = !(admin && t === 'set'); if (admin) { tab = 'set'; drawSet(); } return; }
    drawCtl(); drawKpis();
    for (const b of ['prDay', 'cprint', 'bprint', 'bcsv', 'aprint']) $(b).hidden = !canPr(co);
    for (const t of ['day', 'count', 'book', 'all', 'set']) $('p-' + t).hidden = t !== tab;
    sec.querySelectorAll('#cb-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.t === tab)));
    if (tab === 'day') drawDay(); else if (tab === 'count') drawCount(true); else if (tab === 'book') drawBook(); else if (tab === 'all') drawAll(); else drawSet();
  }

  /* ---------- printing (hidden frame, real print dialog) ---------- */
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const w3 = (n) => { let s = ''; if (n >= 100) { s += ONES[Math.floor(n / 100)] + ' Hundred'; n %= 100; if (n) s += ' and '; } if (n >= 20) { s += TENS[Math.floor(n / 10)]; if (n % 10) s += '-' + ONES[n % 10]; } else s += ONES[n]; return s; };
  function words(x, k) {
    x = r2(x); let n = Math.floor(x); const f = Math.round((x - n) * 100), parts = [];
    for (const [v, l] of [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand'], [1, '']]) if (n >= v) { parts.push(w3(Math.floor(n / v)) + (l ? ' ' + l : '')); n %= v; }
    let s = (k === 'AED' ? 'UAE Dirhams ' : 'US Dollars ') + (parts.join(' ') || 'Zero'); if (f) s += ' and ' + w3(f) + (k === 'AED' ? ' Fils' : ' Cents');
    return s + ' Only';
  }
  const PCSS = 'body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#111;margin:0}.pg{max-width:780px;margin:0 auto;padding:12px}h1{font:italic 700 22px Arial;color:#2b3a8f;margin:0}h2{font:italic 700 18px Arial;color:#2b3a8f;margin:2px 0 10px}table{border-collapse:collapse;width:100%;margin:6px 0}th{background:#2f4fa8;color:#fff;font-style:italic;padding:5px 7px;text-align:left;border:1px solid #2f4fa8}td{border:1px solid #9aa6c8;padding:4px 7px}.n{text-align:right;white-space:nowrap}.t td{font-weight:700;background:#2f4fa8;color:#fff}.c td{background:#c8102e;color:#fff;font-style:italic;font-weight:700}.o td{background:#eef1fa;font-weight:700}.meta{display:flex;gap:30px;font:italic 700 14px Arial;color:#2b3a8f;margin-bottom:8px}.amt{font-size:20px;font-weight:700}.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:46px;text-align:center}.sg div{border-top:1px solid #111;padding-top:4px}.two{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}.sm{font-size:11px;color:#555}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{margin:12mm}';
  function printIt(title, body) {
    const f = document.createElement('iframe'); f.title = title; f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'; document.body.append(f);
    const d = f.contentDocument; d.open(); d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PCSS}</style></head><body><div class="pg">${body}</div></body></html>`); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 60000); }, 250);
  }
  const voucherBody = (v) => { const R = v.type === 'R'; return `<h1>${esc(v.company).toUpperCase()}</h1><h2>${R ? 'CASH RECEIPT VOUCHER' : 'CASH PAYMENT VOUCHER'}</h2><div class="meta"><span>No: ${esc(v.no)}</span><span>Date: ${esc(dmy(v.date))}</span><span>${esc(v.cur)}</span></div>
    <table><tr><td style="width:32%">${R ? 'Received from' : 'Paid to'}</td><td><b>${esc(v.party)}</b></td></tr><tr><td>Amount (${esc(v.cur)})</td><td class="amt">${fm(v.amount)}</td></tr><tr><td>Amount in words</td><td>${esc(words(v.amount, v.cur))}</td></tr><tr><td>Being / details</td><td>${esc(v.details)}</td></tr>${v.ref ? `<tr><td>Reference</td><td>${esc(v.ref)}</td></tr>` : ''}<tr><td>Mode</td><td>Cash</td></tr></table>
    <div class="sg"><div>Prepared by<br><span class="sm">${esc(v.byName)}</span></div><div>${R ? 'Received by' : 'Approved by'}</div><div>${R ? 'Paid by (signature)' : 'Receiver signature'}</div></div>`; };
  function countTables(c, d) {
    const cn = C[cid(c, d)] || {};
    return `<div class="two">${CURS.map((k) => { const s = stats(c, k, d); let tot = 0; const rows = DEN[k].map((n) => { const p = +((cn[k] || {})[String(n)]) || 0; tot += n * p; return `<tr><td class="n">${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td><td class="n">${p}</td><td class="n">${fm(n * p)}</td></tr>`; }).join(''); tot = r2(tot); const df = r2(tot - s.cl);
      return `<table><tr><th class="n">DENOMINATION</th><th class="n">PCS</th><th class="n">AMOUNT ${k}</th></tr>${rows}<tr class="t"><td colspan="2">TOTAL</td><td class="n">${fm(tot)}</td></tr><tr class="c"><td colspan="2">*CHECKING</td><td class="n">${fm(s.cl)}</td></tr><tr><td colspan="2"><b>Difference</b></td><td class="n"><b>${fm(df)}</b></td></tr></table>`; }).join('')}</div>
    <table style="margin-top:14px"><tr><th></th><th>Designation</th><th>Name</th><th>Date</th><th style="width:22%">Signature</th></tr><tr><td>Cash counted by</td><td>${esc(cn.c1d)}</td><td>${esc(cn.c1n)}</td><td>${esc(dmy(cn.c1t))}</td><td style="height:38px"></td></tr><tr><td>Confirmed by</td><td>${esc(cn.cfDes || cn.c2d)}</td><td>${esc(cn.cfName || cn.c2n)}</td><td>${esc(cn.cfAt ? dmy(ymd(new Date(cn.cfAt))) : dmy(cn.c2t))}</td><td style="height:38px"></td></tr></table>`;
  }
  function closingBody(c, d) {
    let h = `<h1>${esc(c).toUpperCase()}</h1><h2>CLOSING CASH REPORT</h2><div class="meta"><span>Date: ${esc(dmy(d))}</span></div>`;
    for (const k of CURS) {
      const s = stats(c, k, d), rows = list(c, k).filter((v) => v.date === d); if (!rows.length && !s.op && !s.cl) continue; let bal = s.op;
      h += `<table><tr><th colspan="6">${k}</th></tr><tr><th>Voucher</th><th>From / to</th><th>Details</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Balance</th></tr><tr class="o"><td colspan="5">Opening balance</td><td class="n">${fm(s.op)}</td></tr>` +
        rows.map((v) => { bal = r2(bal + net(v)); return `<tr><td>${esc(v.no)}</td><td>${esc(v.party)}</td><td>${esc(v.details)}</td><td class="n">${v.type === 'R' ? fm(v.amount) : ''}</td><td class="n">${v.type === 'P' ? fm(v.amount) : ''}</td><td class="n">${fm(bal)}</td></tr>`; }).join('') +
        `<tr class="t"><td colspan="3">Closing balance</td><td class="n">${fm(s.rec)}</td><td class="n">${fm(s.pay)}</td><td class="n">${fm(s.cl)}</td></tr></table>`;
    }
    return h + '<h2 style="margin-top:16px">CASH COUNT</h2>' + countTables(c, d);
  }

  /* ---------- events ---------- */
  const setMsg = (id, t, err) => { $(id).className = 'cb-msg' + (err ? ' cb-err' : ''); $(id).textContent = t; };
  const errText = (e) => (/permission/i.test((e && (e.code || e.message)) || '') ? 'you do not have access to this company' : (e && e.message) || 'try again');
  $('co').addEventListener('change', () => { co = $('co').value; ls('cb-co', co); cntDraft = null; cancelEdit(); draw(); });
  $('cur').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { cur = b.dataset.c; ls('cb-cur', cur); draw(); } });
  $('date').addEventListener('change', () => { if ($('date').value) { date = $('date').value; cntDraft = null; draw(); } });
  $('prev').addEventListener('click', () => { date = addDay(date, -1); cntDraft = null; draw(); });
  $('next').addEventListener('click', () => { date = addDay(date, 1); cntDraft = null; draw(); });
  $('today').addEventListener('click', () => { date = ymd(new Date()); cntDraft = null; draw(); });
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
  const setType = (t) => { vtype = t; sec.querySelectorAll('#cb-vtype button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === t))); $('partyL').textContent = t === 'R' ? 'Received from' : 'Paid to'; };
  $('vtype').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setType(b.dataset.v); });
  function cancelEdit() { edit = null; $('vfT').textContent = 'New cash voucher'; $('vsave').textContent = 'Save voucher'; $('vcancel').hidden = true; $('vf').reset(); setType(vtype); }
  $('vcancel').addEventListener('click', () => { cancelEdit(); draw(); });
  $('vf').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!S || !live(date) || !(edit ? canEd(co) && live(V[edit].date) : canAdd(co))) return;
    const amt = r2($('vamt').value); if (!(amt > 0)) return;
    const base = edit ? V[edit] : null, id = edit || ('v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const keepNo = base && base.type === vtype && base.company === co && base.date.slice(0, 4) === date.slice(0, 4);
    const v = { company: co, cur, date, type: vtype, no: keepNo ? base.no : nextNo(co, vtype, date), party: $('vparty').value.trim(), details: $('vdet').value.trim(), ref: $('vref').value.trim(), amount: amt, by: base ? base.by : me.uid, byName: base ? base.byName : myName(), at: base ? base.at : Date.now(), edBy: me.uid, edAt: Date.now() };
    setMsg('vmsg', 'Saving…'); $('vsave').disabled = true;
    try { await S.set('vouchers/' + id, v); V[id] = Object.assign({ id }, v); setMsg('vmsg', 'Saved ' + v.no); cancelEdit(); draw(); } catch (x) { setMsg('vmsg', 'Not saved: ' + errText(x), 1); }
    $('vsave').disabled = false;
  });
  $('dayT').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pr) { const v = V[b.dataset.pr]; printIt((v.type === 'R' ? 'Cash receipt ' : 'Cash payment ') + v.no, voucherBody(v)); }
    else if (b.dataset.ed) { const v = V[b.dataset.ed]; edit = v.id; setType(v.type); $('vparty').value = v.party; $('vamt').value = v.amount; $('vdet').value = v.details || ''; $('vref').value = v.ref || ''; $('vfT').textContent = 'Edit voucher ' + v.no; $('vsave').textContent = 'Save changes'; $('vcancel').hidden = false; $('vparty').focus(); }
    else if (b.dataset.del) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure? Delete'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Delete'; } }, 4000); return; }
      if (!canDel(co) || !live(V[b.dataset.del].date)) return;
      try { await S.del('vouchers/' + b.dataset.del); delete V[b.dataset.del]; draw(); } catch (x) { setMsg('vmsg', 'Not deleted: ' + errText(x), 1); }
    }
  });
  $('prDay').addEventListener('click', () => printIt('Closing cash ' + co + ' ' + date, closingBody(co, date)));
  $('cntT').addEventListener('input', (e) => {
    const t = e.target; if (!t.dataset.k) return; const k = t.dataset.k, n = t.dataset.n;
    cntDraft[k][n] = Math.max(0, parseInt(t.value) || 0);
    const s = stats(co, k, date), tot = r2(DEN[k].reduce((a, x) => a + x * (+cntDraft[k][String(x)] || 0), 0)), df = r2(tot - s.cl);
    sec.querySelector(`[data-amt="${k}-${n}"]`).textContent = fm(+n * cntDraft[k][n]); sec.querySelector(`[data-tot="${k}"]`).textContent = fm(tot);
    const r = sec.querySelector(`[data-df="${k}"]`); r.className = 'cb-diff' + (df ? ' cb-dbad' : ''); r.cells[0].textContent = df ? 'DIFFERENCE' : 'Matches'; r.cells[1].textContent = fm(df);
  });
  for (const f of ['c1n', 'c1d', 'c1t']) $(f).addEventListener('input', () => { if (cntDraft) cntDraft[f] = $(f).value; });
  $('csave').addEventListener('click', async () => {
    if (!S || !mayWrite(co) || !live(date)) return; const doc = Object.assign({ company: co, date, by: me.uid, at: Date.now() }, cntDraft, { c1n: myName() });
    if (C[cid(co, date)] && C[cid(co, date)].cfBy && $('csave').dataset.sure !== '1') { $('csave').dataset.sure = '1'; setMsg('cmsg', 'This count is confirmed. Saving again removes the confirmation. Press Save again to go on.', 1); setTimeout(() => { $('csave').dataset.sure = ''; }, 6000); return; }
    $('csave').dataset.sure = '';
    setMsg('cmsg', 'Saving…');
    try { await S.set('counts/' + cid(co, date), doc); C[cid(co, date)] = doc; setMsg('cmsg', 'Cash count saved'); drawKpis(); } catch (x) { setMsg('cmsg', 'Not saved: ' + errText(x), 1); }
  });
  $('cconf').addEventListener('click', async () => {
    const id = cid(co, date), old = C[id]; if (!S || !old || old.cfBy || !has(co, 'k') || !live(date)) return;
    const doc = Object.assign({}, old, { cfBy: me.uid, cfName: myName(), cfDes: $('c2d').value.trim(), cfAt: Date.now() }); delete doc.id;
    setMsg('cmsg', 'Confirming…');
    try { await S.set('counts/' + id, doc); C[id] = Object.assign({ id }, doc); setMsg('cmsg', 'Cash count confirmed'); drawCount(true); } catch (x) { setMsg('cmsg', 'Not confirmed: ' + errText(x), 1); }
  });
  $('cprint').addEventListener('click', () => printIt('Cash count ' + co + ' ' + date, `<h1>${esc(co).toUpperCase()}</h1><h2>CASH COUNT</h2><div class="meta"><span>As of</span><span>${esc(dmy(date))}</span></div>` + countTables(co, date) + (C[cid(co, date)] ? '' : '<p class="sm">This count is not saved yet.</p>')));
  $('bf').addEventListener('change', drawBook); $('bt').addEventListener('change', drawBook);
  $('bprint').addEventListener('click', () => { const { f, t, rows } = bookRows(); printIt('Cash book ' + co + ' ' + cur, `<h1>${esc(co).toUpperCase()}</h1><h2>CASH BOOK (${cur})</h2><div class="meta"><span>From ${esc(dmy(f))} to ${esc(dmy(t))}</span></div><table><tr><th>Date</th><th>Voucher</th><th>From / to</th><th>Details</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Balance</th></tr>${bookHtml(rows, ['o', 't'])}</table>`); });
  $('bcsv').addEventListener('click', () => {
    const { f, t, rows } = bookRows();
    const q = (x) => { x = String(x ?? ''); if (/^[=+\-@]/.test(x) && isNaN(+x)) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const csv = [[co + ' cash book ' + cur], ['Date', 'Voucher no', 'From / to', 'Details', 'Received', 'Paid', 'Balance'], ...rows].map((r) => r.map(q).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'Cash book ' + slug(co) + ' ' + cur + ' ' + f + ' to ' + t + '.csv'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
  $('allT').addEventListener('click', (e) => { const r = e.target.closest('tr[data-go2]'); if (r) { co = r.dataset.go2; cur = r.dataset.k; ls('cb-co', co); ls('cb-cur', cur); tab = 'day'; cntDraft = null; draw(); } });
  $('aprint').addEventListener('click', () => {
    const { out, T } = allRows();
    printIt('All companies cash ' + date, `<h1>CASH POSITION, ALL COMPANIES</h1><div class="meta"><span>Date: ${esc(dmy(date))}</span></div><table><tr><th>Company</th><th>Cur</th><th class="n">Opening</th><th class="n">Received</th><th class="n">Paid</th><th class="n">Closing</th><th class="n">Counted</th></tr>` +
      out.map(({ c, k, s }) => `<tr><td>${esc(c)}</td><td>${k}</td><td class="n">${fm(s.op)}</td><td class="n">${fm(s.rec)}</td><td class="n">${fm(s.pay)}</td><td class="n">${fm(s.cl)}</td><td class="n">${s.counted == null ? '' : fm(s.counted)}</td></tr>`).join('') +
      CURS.filter((k) => out.some((x) => x.k === k)).map((k) => `<tr class="t"><td>TOTAL</td><td>${k}</td>${T[k].map((x) => `<td class="n">${fm(x)}</td>`).join('')}<td></td></tr>`).join('') + '</table>');
  });
  $('sco').addEventListener('input', () => { draft.companies = $('sco').value.split('\n').map((s) => s.trim()).filter(Boolean); drawSet(); });
  $('obT').addEventListener('input', (e) => { const t = e.target; if (!t.dataset.oc) return; const key = t.dataset.oc + '|' + t.dataset.ok, o = draft.opening[key] = draft.opening[key] || { date: '', amount: 0 }; o[t.dataset.of] = t.dataset.of === 'amount' ? r2(t.value) : t.value; });
  $('ssave').addEventListener('click', async () => {
    const op = {}; for (const k in draft.opening) { const o = draft.opening[k]; if (o.date) op[k] = { date: o.date, amount: r2(o.amount) }; }
    setMsg('smsg', 'Saving…');
    try { await S.set('config/setup', { companies: draft.companies, opening: op }); setMsg('smsg', 'Saved'); } catch (x) { setMsg('smsg', 'Not saved: ' + errText(x), 1); }
  });
  $('nadd').addEventListener('click', async () => {
    const n = $('nn').value.trim(), e = toLogin($('ne').value), p = $('np').value;
    const { companies: cos, rights, sections, dash, perms, pjc } = readPerms($('ncos'));
    if (!e || e === ID_DOM || e.startsWith('@') || p.length < 6) { setMsg('nmsg', 'Type a user ID (letters and numbers) or an email, and a password of 6 or more characters.', 1); return; }
    
    if (!cos.length && !dash) { setMsg('nmsg', 'Tick a company and at least one section in it.', 1); return; }
    setMsg('nmsg', 'Creating…');
    try { const uid = await S.createUser(e, p); await S.set('users/' + uid, { email: e, name: n || showId(e), companies: cos, rights, sections, perms, pjc, permsV: 3, active: true, dash }); $('nn').value = $('ne').value = $('np').value = ''; sec.querySelectorAll('#cb-ncos input').forEach((i) => { i.checked = false; }); $('ncos').innerHTML = ''; setMsg('nmsg', 'Created ' + showId(e) + (dash ? ' with ' + sections.length + ' dashboard section' + (sections.length > 1 ? 's' : '') : '') + (cos.length ? (dash ? ' and ' : ' for ') + cos.length + (cos.length > 1 ? ' Cash book companies' : ' Cash book company') : '') + '. Give them the ' + (isId(e) ? 'user ID' : 'email') + ' and password.'); }
    catch (x) {
      const gone = users.find((u) => u.deleted && u.email === e);
      if (/email-already/.test((x && x.code) || '') && gone) {
        try { await S.set('users/' + gone.id, { email: e, name: n || gone.name || showId(e), companies: cos, rights, sections, perms, pjc, permsV: 3, active: true, dash }); $('nn').value = $('ne').value = $('np').value = ''; sec.querySelectorAll('#cb-ncos input').forEach((i) => { i.checked = false; }); $('ncos').innerHTML = ''; setMsg('nmsg', 'This email had a login before, so it is restored with these companies. Its old password still works; use "Send password reset email" on its card to set a new one.'); }
        catch (y) { setMsg('nmsg', 'Not restored: ' + errText(y), 1); }
      } else setMsg('nmsg', /email-already/.test((x && x.code) || '') ? 'That email already has a login (see its card below).' : 'Not created: ' + errText(x), 1);
    }
  });
  $('ppl').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const card = b.closest('.cb-pc'), uid = card.dataset.uid, u = users.find((x) => x.id === uid); if (!u) return;
    const m = card.querySelector('.cb-msg');
    if (b.hasAttribute('data-usave')) {
      const { companies, rights, sections, dash, perms, pjc } = readPerms(card), active = card.querySelector('input[data-active]').checked, name = card.querySelector('input[data-name]').value.trim() || u.email;
      if (active && !companies.length && !dash) { m.textContent = 'Tick a company and a section in it, or untick "Can sign in".'; return; }
      m.textContent = 'Saving…';
      try { await S.set('users/' + uid, { email: u.email, name, companies, rights, sections, perms, pjc, permsV: 3, active, dash }); m.textContent = 'Saved'; } catch (x) { m.textContent = 'Not saved: ' + errText(x); }
    } else if (b.hasAttribute('data-ureset')) {
      m.textContent = 'Sending…';
      if (isId(u.email)) { m.textContent = 'This login is a user ID with no email, so no reset link can be sent. If they forgot the password, delete this user and create a new user ID for them.'; return; }
      try { await S.reset(u.email); m.textContent = 'A link to set a new password was sent to ' + u.email + '.'; } catch (x) { m.textContent = 'Could not send: ' + errText(x); }
    } else if (b.hasAttribute('data-udel')) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure? Delete ' + (u.name || u.email); setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Delete user'; } }, 5000); return; }
      m.textContent = 'Deleting…';
      try { await S.set('users/' + uid, { email: u.email, name: u.name || u.email, companies: [], rights: {}, sections: [], perms: {}, active: false, dash: false, deleted: true }); } catch (x) { m.textContent = 'Not deleted: ' + errText(x); }
    }
  });


  $('wsave').addEventListener('click', async () => {
    const v = $('wpw').value; if (!v) { setMsg('wmsg', 'Type the password first.', 1); return; }
    setMsg('wmsg', 'Saving…');
    try { await S.set('site/key', { pw: v, at: Date.now() }); $('wpw').value = ''; setMsg('wmsg', 'Saved. Dashboard users can now sign in with their email.'); } catch (x) { setMsg('wmsg', 'Not saved: ' + errText(x), 1); }
  });
  /* ---------- start ---------- */
  function unsub() { subs.forEach((f) => { try { f(); } catch (e) {} }); subs = []; }
  const failed = (e) => { console.warn('cash book', e); };
  let coSubs = {};
  function watchData() {
    // admins watch every record; others one listener per allowed company (Firestore rules check each query)
    for (const k in coSubs) if (admin || !myCos().includes(k)) { coSubs[k].forEach((f) => f()); delete coSubs[k]; for (const id in V) if (V[id].company === k) delete V[id]; for (const id in C) if (C[id].company === k) delete C[id]; }
    const add = (key, c) => { if (coSubs[key]) return; const mk = (coll, store) => S.watch(coll, c, (rows) => { for (const id in store) if (c == null || store[id].company === c) delete store[id]; rows.forEach((r) => { store[r.id] = Object.assign({ id: r.id }, r.data); }); if (tab === 'count' && coll === 'counts') drawCount(false); draw(); }, failed); coSubs[key] = [mk('vouchers', V), mk('counts', C)]; };
    if (admin) add('*', null); else myCos().forEach((c) => add(c, c));
  }
  async function start() {
    if (!CB_CFG.firebase || !CB_CFG.firebase.apiKey) { gate(window.CB_TEST_STORE ? 'load' : 'off'); if (!window.CB_TEST_STORE) return; }
    gate('load');
    try { S = window.CB_TEST_STORE || await firebaseStore(CB_CFG.firebase); } catch (e) { gate('load', 'The Cash book could not load. Check the internet connection and open the tab again.'); return; }
    S.onAuth((u) => {
      unsub(); for (const k in coSubs) coSubs[k].forEach((f) => f()); coSubs = {}; V = {}; C = {}; draft = null; users = [];
      me = u; prof = null; admin = false; who();
      if (u) handle(u); else gate('login');
    });
  }
  function chpw() {
    if (!S || !S.changePw || document.getElementById('cb-dlg')) return;
    const d = document.createElement('div'); d.id = 'cb-dlg'; d.className = 'cb-dlg';
    d.innerHTML = `<form class="cb-dlgb"><h3>Change your password</h3><p>Signed in as ${esc(me ? showId(me.email) : '')}</p><label>Current password<input type="password" id="cb-pw0" autocomplete="current-password" required></label><label>New password (6 or more characters)<input type="password" id="cb-pw1" autocomplete="new-password" minlength="6" required></label><label>Type the new password again<input type="password" id="cb-pw2" autocomplete="new-password" minlength="6" required></label><div class="cb-dlga"><button type="submit" class="cb-btn cb-pri">Change password</button><button type="button" class="cb-btn" data-x>Cancel</button></div><p class="cb-msg" id="cb-pwm"></p></form>`;
    document.body.append(d); pwEyes(d); const m = d.querySelector('#cb-pwm'); d.querySelector('#cb-pw0').focus();
    const close = () => d.remove();
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) close(); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault(); const a = d.querySelector('#cb-pw0').value, b = d.querySelector('#cb-pw1').value, c = d.querySelector('#cb-pw2').value;
      if (b.length < 6) { m.textContent = 'The new password needs 6 or more characters.'; return; }
      if (b !== c) { m.textContent = 'The two new passwords are not the same.'; return; }
      if (a === b) { m.textContent = 'The new password is the same as the current one.'; return; }
      m.textContent = 'Changing…';
      try { await S.changePw(a, b); m.textContent = 'Done. Use the new password next time you sign in.'; m.style.color = '#047857'; d.querySelector('button[type=submit]').hidden = true; d.querySelector('[data-x]').textContent = 'Close'; }
      catch (x) { const c2 = (x && x.code) || ''; m.textContent = /wrong-password|invalid-credential|invalid-login/.test(c2) ? 'The current password is wrong.' : /too-many/.test(c2) ? 'Too many tries. Wait a few minutes and try again.' : /weak-password/.test(c2) ? 'The new password is too weak. Use 6 or more characters.' : 'Not changed: ' + errText(x); }
    });
  }
  // "Users" button on the front page (Yasin 28 Dec): right of the tiles, Home only, for the admin
  // (admin = signed in with the admin email, or the page opened with the admin password, i.e. no email login).
  // hide dashboard sections a signed-in user was not given (admin and the admin-password page see everything)
  // Project clients limit (Yasin 28 Dec): user sees only the ticked clients; the vessel list and Project home are hidden and the first client opens
  let pjAllow = null, pjObs = null;
  function pjLimit(list) {
    pjAllow = list; const H = document.documentElement; H.classList.toggle('cb-pjlim', !!list);
    let st = document.getElementById('cb-pjst'); if (!st) { st = document.createElement('style'); st.id = 'cb-pjst'; document.head.append(st); }
    st.textContent = list ? `html.cb-pjlim #project-card .pj-b[data-t]${list.map((x) => `:not([data-t="${x.replace(/"/g, '')}"])`).join('')}{display:none!important}` : '';
    if (list && !pjObs) { pjObs = new MutationObserver(pjFix); pjObs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected'] }); }
    pjFix();
  }
  function pjFix() {
    if (!pjAllow) return; const card = document.getElementById('project-card'); if (!card) return;
    const btns = pjAllow.map((x) => card.querySelector(`.pj-b[data-t="${x}"]`)).filter(Boolean);
    if (btns.length && !btns.some((b) => b.getAttribute('aria-pressed') === 'true')) btns[0].click();
  }
  // top-bar Sign out also ends the saved user login, so the next visit asks again instead of opening as that user
  document.addEventListener('click', async (e) => { const b = e.target.closest && e.target.closest('.rx-so'); if (!b || b.dataset.cbso) return; if (!S || !me) return; e.preventDefault(); e.stopImmediatePropagation(); try { await S.signOut(); } catch (x) {} b.dataset.cbso = '1'; b.click(); }, true);
  function applySecs() {
    const H = document.documentElement, on = SOLO || !me || admin || !prof ? null : secsOf(prof);
    const all = ['rx', 'ur', 'bk', 'docs', 'pj', 'dt'];
    all.forEach((k) => H.classList.toggle('cb-no-' + k, !!on && !on.includes(k)));
    H.classList.toggle('cb-no-cash', !!on && !(prof.companies || []).length);
    const pm = on ? permsOf(prof) : null;
    pjLimit(on && Array.isArray(prof.pjc) && prof.pjc.length ? prof.pjc : null);
    all.forEach((k) => H.classList.toggle('cb-nocopy-' + k, !!pm && !Object.values(pm).some((o) => typeof o[k] === 'string' && o[k].includes('y'))));
  }
  // admin opened the page with the admin password (window.__RXK = all section keys) and is signed in: store the keys for email logins
  async function syncKeys() {
    const K = window.__RXK; if (!K || !S || !admin) { if (admin && $('wmsg')) $('wmsg').textContent = window.__RXK ? '' : 'To save the keys, open the dashboard with the admin password, then sign in here.'; return; }
    try { for (const n of Object.keys(K)) await S.set('site/k_' + n, { k: K[n], at: Date.now() }); try { await S.del('site/key'); } catch (x) {} if ($('wmsg')) $('wmsg').textContent = 'Keys are saved. Users can open the sections ticked for them.'; }
    catch (x) { if ($('wmsg')) $('wmsg').textContent = 'Keys not saved: ' + errText(x); }
  }
  let fromUsers = false;
  function setMode(on) {
    umode = on; sec.classList.toggle('cb-umode', on);
    const h = sec.querySelector('.cb-top h2'), p = sec.querySelector('.cb-top p');
    h.textContent = on ? 'Users' : 'Cash book';
    p.textContent = on ? 'Logins for the dashboard: create users, tick the sections and Cash book companies each one may open.' : 'Daily cash receipts, payments, closing balance and cash count for every company.';
    let n = sec.querySelector('.cb-unote'); if (on && me && !admin) { if (!n) { n = document.createElement('p'); n.className = 'cb-msg cb-unote'; sec.querySelector('.cb-top').after(n); } n.textContent = 'Only the admin can manage users.'; } else if (n) n.remove();
    if (on) setTimeout(() => { const t = document.querySelector('#rx-tabbar .fb-ttl'); if (t) t.textContent = 'Users'; }, 50);
    if (me) draw();
  }
  function usersBtn() {
    const bar = document.getElementById('rx-tabbar'); if (SOLO || !bar) return;
    let col = document.getElementById('cb-ucol');
    if (!col) {
      col = document.createElement('div'); col.id = 'cb-ucol'; col.className = 'cb-ucol';
      col.innerHTML = '<a href="#" role="button" class="cb-ubtn" id="cb-ubtn"><span>USERS</span><i><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-7 1.7-7 4v2h11.5a6.5 6.5 0 0 1 1-5.6A13 13 0 0 0 9 13zm10.4 2.3.9-.9-1.4-1.4-.9.9a3 3 0 0 0-1-.4V12h-2v1.5a3 3 0 0 0-1 .4l-.9-.9-1.4 1.4.9.9a3 3 0 0 0-.4 1H12v2h1.5c.1.4.2.7.4 1l-.9.9 1.4 1.4.9-.9c.3.2.6.3 1 .4V22h2v-1.5c.4-.1.7-.2 1-.4l.9.9 1.4-1.4-.9-.9c.2-.3.3-.6.4-1H22v-2h-1.5a3 3 0 0 0-.4-1zM17 19a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg></i></a>';
      col.querySelector('a').addEventListener('click', (e) => {
        e.preventDefault(); const cb = bar.querySelector('button[data-go="cash"]');
        fromUsers = true; if (cb) cb.click(); fromUsers = false; setMode(true);
        setTimeout(() => { const t = document.getElementById('cb-ppl'); const box = t && t.closest('.cb-box'); (box || sec).scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
      });
    }
    if (col.parentNode !== bar) bar.append(col);
    const cb = bar.querySelector('button[data-go="cash"]'); if (cb && !cb.dataset.um) { cb.dataset.um = '1'; cb.addEventListener('click', () => { if (!fromUsers && umode) setMode(false); }); }
    // keep the page title right while on the Users page
    const t = bar.querySelector('.fb-ttl'); if (t && !t.dataset.um) { t.dataset.um = '1'; new MutationObserver(() => { if (umode && t.textContent !== 'Users' && cb && cb.getAttribute('aria-selected') === 'true') t.textContent = 'Users'; }).observe(t, { childList: true, characterData: true, subtree: true }); }
    applySecs();
    document.documentElement.classList.toggle('cb-isadm', !me || admin);
  }
  if (!SOLO) { usersBtn(); new MutationObserver(() => { const c = document.getElementById('cb-ucol'), b = document.getElementById('rx-tabbar'); if (b && c && c !== b.lastElementChild) b.append(c); }).observe(document.getElementById('rx-tabbar') || document.body, { childList: true }); }
  async function handle(u) {
    { let hx = ''; try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(u.email)); hx = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); } catch (e) {} admin = CB_CFG.adminHash.includes(hx); } if (me !== u) return;
      // opened with the admin password: a saved user login must not take over (Yasin 28 Dec)
      if (u && !admin && window.__RXK) { try { await S.signOut(); } catch (e) {} return; } who(); usersBtn();
      if (!u) { gate('login'); return; }
      gate('in'); $('tset').hidden = !admin; if (!admin && tab === 'set') tab = 'day';
      subs.push(S.watchDoc('config/setup', (d) => { cfgMissing = !d; cfg = { companies: d && d.companies && d.companies.length ? [...d.companies] : DEF_CO.slice(), opening: Object.assign({}, (d && d.opening) || {}) }; draft = null; draw(); }, failed));
      if (admin) syncKeys();
      subs.push(S.watchDoc('users/' + u.uid, (d) => { prof = d; who(); applySecs(); if (!admin && (!d || d.active === false || !(d.companies || []).length)) { gate('load', d && d.active !== false ? 'No Cash book company is given to your login. Ask the admin if you need one.' : 'Your login works, but it has no access yet. Ask the admin to tick your companies.'); } else gate('in'); watchData(); draw(); }, failed));
      if (admin) subs.push(S.watch('users', null, (rows) => { users = rows.map((r) => Object.assign({ id: r.id }, r.data)).sort((a, b) => String(a.name).localeCompare(String(b.name))); if (tab === 'set' || umode) drawSet(); }, failed));
      draw();
  }
  // CASH IN HAND box on Home (Yasin 29 Dec): same framed style as RECEIVABLES, buttons Cash - AED, Cash - USD, Details (cash per company, today)
  function cashNow() {
    const d = ymd(new Date()), rows = []; const T = { AED: 0, USD: 0 };
    for (const c of myCos()) { const r = { c }; let any = false; for (const k of CURS) { const x = stats(c, k, d).cl; r[k] = x; T[k] += x; if (x || cfg.opening[c + '|' + k]) any = true; } if (any) rows.push(r); }
    return { d, rows, T: { AED: r2(T.AED), USD: r2(T.USD) } };
  }
  // Details (Yasin 29 Dec "all the detail under CASH IN HAND"): opens the full Cash book page on its All companies tab; a company row there opens that company's book
  function openBook(t = 'all') {
    const b = document.querySelector('#rx-tabbar button[data-go="cash"]'); if (umode) setMode(false);
    if (me && myCos().length) { tab = t; draw(); }
    if (b) b.click(); window.scrollTo(0, 0);
  }
  function cashDlg(kind) {
    const old = document.getElementById('cb-cih'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'cb-cih'; d.className = 'cb-dlg';
    let body;
    if (!me) body = '<p>Sign in on the Cash book page with your user ID or email to see the cash in hand.</p>';
    else if (!myCos().length) body = '<p>No Cash book company is given to your login.</p>';
    else {
      const { d: day, rows, T } = cashNow();
      if (kind === 'det') body = `<p>Closing cash today, ${esc(dmy(day))}, by company.</p><div class="cb-scroll"><table class="cb-t cb-cih-t"><thead><tr><th>Company</th><th class="n">AED</th><th class="n">USD</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.c)}</td><td class="n">${fm(r.AED)}</td><td class="n">${fm(r.USD)}</td></tr>`).join('')}<tr class="cb-tot"><td>TOTAL</td><td class="n">${fm(T.AED)}</td><td class="n">${fm(T.USD)}</td></tr></tbody></table></div>`;
      else body = `<p>Total cash in hand today, ${esc(dmy(day))}, all your companies.</p><div class="cb-cih-two"><div><small>Total cash AED</small><b>${fm(T.AED)}</b></div><div><small>Total cash USD</small><b>${fm(T.USD)}</b></div></div>`;
    }
    d.innerHTML = `<div class="cb-dlgb${kind === 'det' ? ' cb-cih-wide' : ''}"><h3>${kind === 'det' ? 'Cash in hand by company' : 'Cash balance'}</h3>${body}<div class="cb-cih-acts"><button type="button" class="cb-cih-o" data-open>Open Cash book</button><button type="button" class="cb-cih-x" data-x>Close</button></div></div>`;
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.remove(); else if (e.target.closest('[data-open]')) { d.remove(); const b = document.querySelector('#rx-tabbar button[data-go="cash"]'); if (b) b.click(); } });
    document.body.append(d);
  }
  if (!SOLO) {
    const ICO = {
      bal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 6h20v12H2V6zm2 2v8h16V8H4zm8 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM5 9h2v2H5V9zm12 4h2v2h-2v-2z"/></svg>',
      vou: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 11v2h8v-2H8zm0 4v2h8v-2H8zm0-8v2h4V7H8z"/></svg>',
      _usd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 2h2v2.1c2 .3 3.5 1.6 3.7 3.4h-2.1c-.2-.9-1.1-1.5-2.6-1.5-1.6 0-2.5.7-2.5 1.7 0 1 .8 1.4 3 1.9 2.7.6 4.4 1.5 4.4 3.8 0 1.9-1.5 3.2-3.9 3.5V19h-2v-2.1c-2.3-.3-3.9-1.7-4-3.7h2.1c.2 1.1 1.3 1.8 2.9 1.8 1.7 0 2.7-.7 2.7-1.8 0-1-.8-1.5-3.1-2-2.6-.6-4.3-1.5-4.3-3.7 0-1.7 1.4-3 3.7-3.3V2z"/></svg>',
      det: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 4h18v16H3V4zm2 2v3h14V6H5zm0 5v3h6v-3H5zm8 0v3h6v-3h-6zm-8 5v2h6v-2H5zm8 0v2h6v-2h-6z"/></svg>' };
    const put = () => {
      const panel = document.querySelector('#rx-tabbar .fb-panel'); if (!panel) return false;
      if (panel.querySelector('.cb-cash-grp')) return true;
      const g = document.createElement('div'); g.className = 'fb-grp cb-cash-grp';
      const h = document.createElement('div'); h.className = 'fb-head'; h.setAttribute('aria-hidden', 'true'); 'CASH IN HAND'.split('').forEach((c) => { const sp = document.createElement('span'); sp.textContent = c === ' ' ? '\u00a0' : c; h.append(sp); });
      const row = document.createElement('div'); row.className = 'fb-row fb-rx';
      [['bal', 'Cash balance'], ['vou', 'Voucher'], ['det', 'Details']].forEach(([k, t]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cb-cih-b'; b.innerHTML = ICO[k] + '<span>' + t + '</span>'; b.addEventListener('click', () => (k === 'det' ? openBook('all') : k === 'vou' ? openBook('day') : cashDlg('bal'))); row.append(b); });
      g.append(h, row);
      const rxg = panel.querySelector('.fb-grp'); if (rxg) rxg.after(g); else panel.append(g);
      return true;
    };
    if (!put()) { let n = 0; const t = setInterval(() => { if (put() || ++n > 100) clearInterval(t); }, 100); }
  }
  setType('R'); start();
})();
