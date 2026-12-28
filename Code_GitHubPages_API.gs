/**
 * 10Star CMMS - Google Sheets API (Apps Script Web App) - for the GitHub Pages version
 * Sheets required (row 1 = headers): Branches, Screens, Logs, Movements
 * (The Movements tab is created automatically on first use; rows from an old Transfers tab are copied into it once.)
 * Set ADMIN_PASSWORD below. The portal asks for it when someone chooses IT Administrator.
 *
 * Actions: addLog, updateScreen, updateBranch, swap (exchange between two halls),
 *          install (new/spare unit installed in a hall), move (unit leaves a hall / moves between places),
 *          editScreen / addScreen (edit or add a row of the Screens tab from the portal),
 *          addTicket / updateTicket (problem reports; the Tickets tab is created on the first report)
 *
 * The Processed tab (created automatically) remembers which changes were already saved. Do not edit it.
 *
 * Problem reports are emailed to ALERT_EMAIL. After setting it, run testTicketEmail once from the
 * editor and approve the permission to send email. Do this BEFORE deploying the new version.
 */
// Shown at the bottom of the portal. Set it to the number Google gives the new deployment
// (Deploy > Manage deployments shows the last one; the next is one higher).
const SCRIPT_VERSION = '15';

const ADMIN_PASSWORD = ''; // password for the IT Administrator role, at least 8 characters
const ALERT_EMAIL = ''; // your Outlook address, e.g. 'name@company.com'. Separate two or more with a comma.

const SCREEN_EDITABLE = ['prjSerial', 'prjFw', 'srvSerial', 'srvFw', 'status', 'runtimeHrs', 'notes'];
const BRANCH_EDITABLE = ['kdmEmail', 'contact', 'phone', 'email', 'zip', 'tcn', 'address', 'country', 'kdmNotes'];

// Fleet editing (Screens tab). IDs, branch and screen number can not be changed after a screen is created.
const FLEET_EDITABLE = ['srvMake', 'srvModel', 'srvSerial', 'srvFw', 'prjMake', 'prjModel', 'prjSerial', 'prjFw',
  'lightType', 'ratedHrs', 'runtimeHrs', 'seats', 'ratio', 'installDate', 'notes', 'status',
  'audio', 'hfr', 'srvSw', 'prjSw', 'threeD', 'bright3D', 'screenType', 'dbox', 'masking', 'owner'];
const TEXT_FIELDS = ['srvSerial', 'srvFw', 'prjSerial', 'prjFw', 'installDate', 'notes', 'ratio',
  'audio', 'hfr', 'srvSw', 'prjSw', 'threeD', 'bright3D', 'screenType', 'dbox', 'masking', 'owner',
  'kdmEmail', 'contact', 'phone', 'email', 'zip', 'tcn', 'address', 'country', 'kdmNotes', 'solution', 'solvedBy',
  'type', 'severity', 'description', 'reporter'];
const NUM_FIELDS = ['ratedHrs', 'runtimeHrs', 'seats', 'screenNum'];
const LIGHT_TYPES = ['Laser', 'Xenon', 'Dual'];
const STATUSES = ['Active', 'Needs Attention', 'Down / Awaiting Parts'];

// Columns of the Screens tab that move between two halls in a Parts Swap
const SWAP_FIELDS = {
  projector: ['prjMake', 'prjModel', 'prjSerial', 'prjSw', 'prjFw', 'lightType', 'ratedHrs', 'runtimeHrs'],
  server: ['srvMake', 'srvModel', 'srvSerial', 'srvSw', 'srvFw'],
  lamp: ['runtimeHrs']
};

// ---------- Login and roles ----------
// Cinema Manager opens without a password. IT Administrator needs ADMIN_PASSWORD.
// What each role may do is checked here on every request, not only in the page.
const ROLE_ADMIN = 'IT Administrator';
const ROLE_MANAGER = 'Cinema Manager';
const SESSION_HOURS = {}; SESSION_HOURS[ROLE_ADMIN] = 12; SESSION_HOURS[ROLE_MANAGER] = 24 * 30;
const MAX_FAILS = 5, LOCK_MINUTES = 15;

// Returns '' when the role may do this action, or the reason why not.
function denied_(user, action, d) {
  if (user.role === ROLE_ADMIN) return '';
  const no = 'Your role is not allowed to do this';
  if (user.role !== ROLE_MANAGER) return no;
  if (action === 'addLog' && d.log && d.log.cat === 'Parts Swapping') return no; // swaps are for IT only
  if (['addLog', 'addTicket'].indexOf(action) >= 0) return '';
  const only = function (allowed) { const k = Object.keys(d.fields || {}); return k.length > 0 && k.every(function (x) { return allowed.indexOf(x) >= 0; }); };
  if (action === 'editScreen' && only(['status']) && d.fields.status === 'Active') return ''; // Mark Active on Fleet Overview
  return no;
}

function secret_() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRET', s); }
  return s;
}
function hmac_(text, key) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8)).replace(/=+$/, ''); }
function same_(a, b) {
  a = String(a); b = String(b);
  let x = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return x === 0;
}
// Changing ADMIN_PASSWORD signs out every IT Administrator.
function sessionKey_(role) { return secret_() + (role === ROLE_ADMIN ? '|' + ADMIN_PASSWORD : ''); }
function verify_(token) {
  const p = String(token || '').split('.');
  if (p.length < 3 || p.length > 4) return null; // role.expiry.signature, or role.expiry.branch.signature
  const role = p[0] === 'A' ? ROLE_ADMIN : p[0] === 'M' ? ROLE_MANAGER : '';
  if (!role || (role === ROLE_ADMIN && ADMIN_PASSWORD.length < 8)) return null;
  if (!same_(p[p.length - 1], hmac_(p.slice(0, -1).join('.'), sessionKey_(role)))) return null;
  return Number(p[1]) > Date.now() ? { role: role, branch: p.length === 4 ? decodeURIComponent(p[2]) : '' } : null;
}
function login_(d) {
  if (d.role === ROLE_ADMIN) {
    if (ADMIN_PASSWORD.length < 8) return { ok: false, error: 'Set ADMIN_PASSWORD in the Apps Script first (at least 8 characters)' };
    const cache = CacheService.getScriptCache();
    const fails = Number(cache.get('adminFails') || 0);
    if (fails >= MAX_FAILS) return { ok: false, error: 'Too many wrong passwords. Wait ' + LOCK_MINUTES + ' minutes, then try again.' };
    if (!same_(hmac_(String(d.password || ''), secret_()), hmac_(ADMIN_PASSWORD, secret_()))) {
      cache.put('adminFails', String(fails + 1), LOCK_MINUTES * 60);
      return { ok: false, error: 'Wrong password' };
    }
    cache.remove('adminFails');
  } else if (d.role !== ROLE_MANAGER) return { ok: false, error: 'Choose a role' };
  const branch = d.role === ROLE_MANAGER ? String(d.branch || '') : '';
  if (branch && !branchList_().some(function (b) { return b.code === branch; })) return { ok: false, error: 'This cinema is no longer in the list. Choose again.' };
  const exp = Date.now() + SESSION_HOURS[d.role] * 3600000;
  const body = (d.role === ROLE_ADMIN ? 'A.' : 'M.') + exp + (branch ? '.' + encodeURIComponent(branch).replace(/\./g, '%2E') : '');
  return { ok: true, token: body + '.' + hmac_(body, sessionKey_(d.role)), exp: exp, role: d.role, branch: branch };
}
// Cinema names for the login page. This is the only data sent before someone signs in.
function branchList_() { return read_('Branches').map(function (b) { return { code: String(b.code), name: String(b.name) }; }); }

// Everything the signed-in person may see. Cinema Managers do not receive contacts, KDM emails or movements.
function load_(user) {
  const admin = user.role === ROLE_ADMIN;
  if (admin) Object.keys(EXTRA_COLUMNS).forEach(addColumns_);
  const tickets = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Tickets') ? read_('Tickets').reverse() : [];
  tickets.forEach(function (t) { delete t.ref; }); // who knows the ref can change the report, so it stays here
  const out = {
    ok: true,
    scriptVersion: SCRIPT_VERSION,
    role: user.role,
    branch: user.branch,
    branches: read_('Branches').map(function (b) { return admin ? b : { code: b.code, name: b.name, city: b.city, state: b.state, zip: b.zip }; }),
    screens: read_('Screens'),
    logs: read_('Logs').reverse(), // newest first
    movements: [],
    tickets: tickets,
    ticketResend: true // a report that is sent again with other words updates its ticket
  };
  if (admin) {
    movementSheet_();
    out.movements = read_('Movements');
  } else if (user.branch) { // a manager sees the cinema chosen at login
    const mine = function (x) { return String(x.branch) === user.branch; };
    out.branches = out.branches.filter(function (b) { return String(b.code) === user.branch; });
    out.screens = out.screens.filter(mine);
    out.tickets = out.tickets.filter(mine);
    const ids = {};
    out.screens.forEach(function (x) { ids[x.prjId] = true; });
    out.logs = out.logs.filter(function (l) { return ids[l.prjId] === true; });
  }
  return out;
}

// Columns added after the first version (KDM sheet details, what was done on a ticket, when a record was typed). They are added to the end of the tab the first time IT signs in. Other columns are not touched.
const EXTRA_COLUMNS = {
  Screens: ['audio', 'hfr', 'srvSw', 'prjSw', 'threeD', 'bright3D', 'screenType', 'dbox', 'masking', 'owner'],
  Branches: ['tcn', 'address', 'country', 'kdmNotes'],
  Tickets: ['solution', 'solvedBy'],
  Logs: ['typedAt']
};
function addColumns_(name) {
  if (name === 'Tickets' && !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name)) return; // made on the first report, with all columns
  const need = EXTRA_COLUMNS[name], sh = sheet_(name);
  const missing = function () { const h = headers_(sh).map(String); return need.filter(function (k) { return h.indexOf(k) < 0; }); };
  // Titles that are there twice (two sign-ins at the same moment could add them twice). Returns column numbers, last one first.
  const doubles = function () {
    const h = headers_(sh).map(String), out = [];
    for (let i = h.length - 1; i > 0; i--) if (need.indexOf(h[i]) >= 0 && h.indexOf(h[i]) < i) out.push(i + 1);
    return out;
  };
  if (!missing().length && !doubles().length) return;
  const lock = lock_();
  try {
    SpreadsheetApp.flush(); // read the titles again, not a copy from before the wait
    doubles().forEach(function (c) { // only a column with nothing under the title is removed
      const n = sh.getLastRow() - 1;
      const empty = n < 1 || sh.getRange(2, c, n, 1).getValues().every(function (r) { return String(r[0]) === ''; });
      if (empty) sh.deleteColumn(c);
    });
    SpreadsheetApp.flush();
    missing().forEach(function (k) {
      const c = sh.getLastColumn() + 1;
      if (sh.getMaxColumns() < c) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
      sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'); // text, so 7.1 is never read as a date or a number
      sh.getRange(1, c).setValue(k);
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}

function doGet() { return json_({ ok: false, error: 'Please sign in on the portal' }); }

const ACTIONS = {
  addLog: function (d) { return addLog_(d); },
  updateScreen: function (d) { return updateRow_('Screens', 'prjId', d.prjId, d.fields, SCREEN_EDITABLE); },
  updateBranch: function (d) { return updateRow_('Branches', 'code', d.code, d.fields, BRANCH_EDITABLE); },
  swap: function (d) { return swap_(d); },
  install: function (d) { return install_(d); },
  move: function (d) { return move_(d); },
  editScreen: function (d) { return editScreen_(d); },
  addScreen: function (d) { return addScreen_(d); },
  addTicket: function (d) { return addTicket_(d); },
  updateTicket: function (d) { return updateTicket_(d); }
};

// ---------- Changes that are sent twice ----------
// The portal gives every change its own opId. If the reply is lost, the portal sends the change again with the
// same opId, and gets the first result back instead of doing the change twice (a repeated swap would undo itself).
const OPS_TAB = 'Processed';
const OPS_KEEP = 3000; // rows kept in the Processed tab
let wrote_ = false; // true once this request has started to change the sheet

function opsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(OPS_TAB);
  if (sh) return sh;
  sh = ss.insertSheet(OPS_TAB);
  sh.getRange(1, 1, 1, 4).setValues([['opId', 'at', 'action', 'result']]);
  sh.setFrozenRows(1);
  return sh;
}
function findOp_(sh, opId) {
  const n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, 1, n, 1).getValues() : [];
  for (let i = vals.length - 1; i >= 0; i--) if (String(vals[i][0]) === opId) return i + 2;
  return 0;
}
// Runs one change at most once. Call it only while holding the lock.
function once_(opId, action, d) {
  if (!/^[\w-]{8,64}$/.test(opId)) return ACTIONS[action](d); // a page from before this version
  const sh = opsSheet_();
  const seen = findOp_(sh, opId);
  if (seen) {
    const saved = String(sh.getRange(seen, 4).getValue());
    if (saved) return Object.assign(JSON.parse(saved), { repeated: true });
    return { ok: false, partial: true, error: 'This change stopped halfway and may be partly saved' };
  }
  if (sh.getLastRow() > OPS_KEEP) sh.deleteRows(2, 1000);
  const row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 4).setNumberFormat('@').setValues([[opId, now_(), action, '']]);
  SpreadsheetApp.flush();
  let res;
  try { res = ACTIONS[action](d); }
  catch (err) {
    if (!wrote_) { sh.deleteRow(row); throw err; } // nothing was changed, so it is safe to send again
    return { ok: false, partial: true, error: String(err) };
  }
  if (res.ok) sh.getRange(row, 4).setValue(JSON.stringify(res));
  else sh.deleteRow(row); // refused: it may be sent again after the cause is fixed
  return res;
}

function doPost(e) {
  let lock = null;
  clock_ = { now: Date.now(), shift: 0 };
  try {
    const body = JSON.parse(e.postData.contents);
    const d = body.data || {};
    const action = String(body.action || '');
    if (action === 'branches') return json_({ ok: true, branches: branchList_() });
    if (action === 'login') { lock = lock_(); return json_(login_(d)); }
    const user = verify_(body.token);
    if (!user) return json_({ ok: false, auth: true, error: 'Please sign in again' });
    if (action === 'load') return json_(load_(user));
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) return json_({ ok: false, error: 'Unknown action' });
    const no = denied_(user, action, d);
    if (no) return json_({ ok: false, denied: true, error: no });
    clock_.shift = shift_(Number(body.sentAt), String(body.token));
    lock = lock_();
    return json_(once_(String(body.opId || ''), action, d));
  } catch (err) {
    return json_({ ok: false, retry: true, error: String(err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}
function lock_() { const l = LockService.getScriptLock(); l.waitLock(20000); return l; }

// One day of room, for phones whose clock is slightly ahead.
function futureDate_(date) { return String(date || '').slice(0, 10) > Utilities.formatDate(new Date(Date.now() + 86400000), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd'); }
function badHours_(v) { return v === null || String(v).trim() === '' || isNaN(Number(v)) || Number(v) < 0; }

function addLog_(d) {
  const l = d.log || {};
  if (futureDate_(l.date)) return { ok: false, error: 'The service date can not be in the future' };
  if (!findScreenRow_(d.prjId)) return { ok: false, error: 'Hall not found: ' + d.prjId };
  if (badHours_(l.hours) || (d.runtimeHrs !== undefined && badHours_(d.runtimeHrs))) return { ok: false, error: 'Hours must be a number (0 or more)' };
  if (d.status && STATUSES.indexOf(d.status) < 0) return { ok: false, error: 'Unknown status: ' + d.status };
  // A record that was typed offline and arrives late is kept in the history, but does not replace hours typed after it.
  const newer = d.runtimeHrs !== undefined && newerHours_(d.prjId, typedAt_(l.typedAt));
  const id = appendLog_(l);
  updateRow_('Screens', 'prjId', d.prjId, { runtimeHrs: newer ? undefined : d.runtimeHrs, status: d.status, prjFw: d.prjFw }, SCREEN_EDITABLE);
  if (newer) return { ok: true, id: id, hoursKept: true }; // the portal tells the person
  return { ok: true, id: id };
}

let clock_ = { now: 0, shift: 0 }; // when this request arrived here, and how much to add to the times of the phone
const CLOCK_ROOM = 120000; // a phone clock that is less than 2 minutes off is used as it is
// The phone sends the time on its own clock at every try (sentAt). The difference with the time of arrival also holds the
// travel time, which is not the same for every request. So one phone (one sign-in) keeps the same difference for 6 hours,
// and its own records stay in the order they were typed. A page from before v2.9.4 sends no sentAt.
function shift_(sent, token) {
  if (!(sent > 0)) return 0;
  let off = clock_.now - sent;
  try {
    const cache = CacheService.getScriptCache(), key = 'clock' + token.split('.').pop(), was = cache.get(key);
    if (was !== null && Math.abs(off - Number(was)) < CLOCK_ROOM) off = Number(was);
    cache.put(key, String(off), 21600);
  } catch (err) {} // only the order of quick corrections depends on it
  return Math.abs(off) > CLOCK_ROOM ? off : 0;
}
// When a record was typed, as text in Malaysian time. Never later than now.
function typedAt_(ms) {
  if (!(Number(ms) > 0)) return '';
  const at = Math.max(0, Math.min(Number(ms) + clock_.shift, clock_.now));
  return Utilities.formatDate(new Date(at), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
}

// True when hours for this hall were typed after the given time.
function newerHours_(prjId, typed) {
  return typed !== '' && read_('Logs').some(function (x) { return String(x.prjId) === String(prjId) && String(x.typedAt || '') > typed; });
}

// Adds one row to the Logs tab and returns its new ID
function appendLog_(l) {
  const sh = sheet_('Logs');
  const headers = headers_(sh);
  const year = new Date().getFullYear();
  // One more than the highest number used, so deleting a row by hand never gives the same ID twice.
  const n = sh.getLastRow() - 1;
  let max = 0;
  (n > 0 ? sh.getRange(2, headers.indexOf('id') + 1, n, 1).getValues() : []).forEach(function (r) {
    const m = /^MNT-\d{4}-(\d+)$/.exec(String(r[0]));
    if (m) max = Math.max(max, Number(m[1]));
  });
  const id = 'MNT-' + year + '-' + String(max + 1).padStart(4, '0');
  const rec = {
    id: id, date: l.date, prjId: l.prjId, hallId: l.hallId, model: l.model, cat: l.cat,
    hours: Number(l.hours), fl: l.fl, temp: l.temp, cost: Number(l.cost || 0), tech: l.tech,
    notes: l.notes, checklist: (l.checklist || []).join(' | '), typedAt: typedAt_(l.typedAt),
    loggedAt: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss')
  };
  const row = headers.map(function (h) { return rec[h] === undefined ? '' : rec[h]; });
  wrote_ = true;
  sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setNumberFormat('@').setValues([row]);
  const last = sh.getLastRow();
  ['hours', 'cost'].forEach(function (h) {
    sh.getRange(last, headers.indexOf(h) + 1).setNumberFormat('0.##').setValue(rec[h]);
  });
  return id;
}

// Parts Swapping: exchange equipment between two halls in the Screens tab,
// add one log row per hall, and record the movement in the Transfers tab.
function swap_(d) {
  const fields = SWAP_FIELDS[d.group];
  if (!fields) return { ok: false, error: 'Unknown swap type: ' + d.group };
  if (!d.a || !d.b || d.a === d.b) return { ok: false, error: 'Two different halls are required' };
  const logs = d.logs || [], given = function (v) { return v !== undefined && v !== null && v !== ''; };
  if (d.statusA && STATUSES.indexOf(d.statusA) < 0) return { ok: false, error: 'Unknown status: ' + d.statusA };
  if (futureDate_(d.date) || logs.some(function (l) { return futureDate_(l.date); })) return { ok: false, error: 'The service date can not be in the future' };
  if ([d.hoursA].concat(logs.map(function (l) { return l.hours; })).some(function (v) { return given(v) && badHours_(v); })) return { ok: false, error: 'Hours must be a number (0 or more)' };

  const sh = sheet_('Screens');
  const headers = headers_(sh);
  const values = sh.getDataRange().getValues();
  const col = function (h) { return headers.indexOf(h); };
  const keyIdx = col('prjId');
  let ra = -1, rb = -1;
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(d.a)) ra = r;
    if (String(values[r][keyIdx]) === String(d.b)) rb = r;
  }
  if (ra < 0) return { ok: false, error: 'prjId not found: ' + d.a };
  if (rb < 0) return { ok: false, error: 'prjId not found: ' + d.b };

  // A swap that was typed offline and arrives late: a hall whose hours were typed after it keeps those hours.
  const hrs = col('runtimeHrs'), move = fields.indexOf('runtimeHrs') >= 0; // a server swap does not move lamp hours
  const logOf = function (id) { return logs.filter(function (l) { return String(l.prjId) === String(id); })[0] || {}; };
  const la = logOf(d.a), typed = typedAt_(d.typedAt || la.typedAt || (/^TMP-(\d+)/.exec(String(la.id)) || [])[1]); // pages before v2.9.4 send a server swap without typedAt, but its temporary ID holds the time
  const nowA = values[ra][hrs], nowB = values[rb][hrs];
  const keepA = newerHours_(d.a, typed), keepB = move && newerHours_(d.b, typed);

  // hours readings taken at the two halls before the exchange
  if (given(d.hoursA)) values[ra][hrs] = Number(d.hoursA);
  if (keepB && given(logOf(d.b).hours)) values[rb][hrs] = Number(logOf(d.b).hours);
  const A0 = values[ra].slice(), B0 = values[rb].slice();

  fields.forEach(function (f) {
    const c = col(f);
    if (c < 0) return;
    const t = values[ra][c];
    values[ra][c] = values[rb][c];
    values[rb][c] = t;
  });
  if (keepA) values[ra][hrs] = nowA;
  if (keepB) values[rb][hrs] = nowB;
  if (d.statusA && col('status') >= 0) values[ra][col('status')] = d.statusA;

  const cols = fields.concat(['runtimeHrs', 'status']).filter(function (f, i, arr) { return arr.indexOf(f) === i; });
  wrote_ = true;
  [ra, rb].forEach(function (r) {
    cols.forEach(function (f) {
      const c = col(f);
      let v = values[r][c];
      if (v instanceof Date) v = Utilities.formatDate(v, 'Asia/Kuala_Lumpur', 'yyyy-MM-dd'); // firmware that Sheets took for a date
      if (c >= 0) writeCell_(sh, r + 1, c + 1, f, v);
    });
  });

  const ids = logs.map(function (l) { return appendLog_(l); });

  if (d.group === 'projector' || d.group === 'server') {
    const unit = function (row) {
      return d.group === 'projector'
        ? { make: row[col('prjMake')], model: row[col('prjModel')], serial: row[col('prjSerial')] }
        : { make: row[col('srvMake')], model: row[col('srvModel')], serial: row[col('srvSerial')] };
    };
    const base = {
      date: d.date, assetType: d.group === 'projector' ? 'Projector' : 'Media server',
      moveType: 'Exchange between halls', reason: d.reason || 'Parts swap', tech: d.tech, notes: d.moveNotes || ''
    };
    appendMovement_(Object.assign({}, base, unit(A0), {
      fromBranch: A0[col('branch')], fromLocation: A0[col('hallId')],
      toBranch: B0[col('branch')], toLocation: B0[col('hallId')]
    }));
    appendMovement_(Object.assign({}, base, unit(B0), {
      fromBranch: B0[col('branch')], fromLocation: B0[col('hallId')],
      toBranch: A0[col('branch')], toLocation: A0[col('hallId')]
    }));
  }
  if (keepA || keepB) return { ok: true, ids: ids, hoursKept: true }; // the portal tells the person
  return { ok: true, ids: ids };
}

// ---------- Movements ----------
const MOVEMENT_HEADERS = ['id', 'date', 'assetType', 'make', 'model', 'serial', 'fromBranch', 'fromLocation',
  'toBranch', 'toLocation', 'moveType', 'reason', 'tech', 'notes', 'loggedAt'];

const INSTALL_FIELDS = {
  projector: { make: 'prjMake', model: 'prjModel', serial: 'prjSerial', fw: 'prjFw', lightType: 'lightType', ratedHrs: 'ratedHrs', runtimeHrs: 'runtimeHrs' },
  server: { make: 'srvMake', model: 'srvModel', serial: 'srvSerial', fw: 'srvFw' }
};

// Returns the Movements tab; creates it (and copies rows from an old Transfers tab) the first time.
function movementSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Movements');
  if (sh) return sh;
  sh = ss.insertSheet('Movements');
  sh.getRange(1, 1, 1, MOVEMENT_HEADERS.length).setValues([MOVEMENT_HEADERS]);
  sh.setFrozenRows(1);
  const old = ss.getSheetByName('Transfers');
  if (old && old.getLastRow() > 1) {
    const codes = read_('Branches').map(function (b) { return String(b.code); });
    const branchOf = function (text) {
      const t = String(text || '').toUpperCase();
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i].toUpperCase();
        if (t === c || t.indexOf(c + '-') === 0 || t.indexOf(c + ' ') === 0) return codes[i];
      }
      return '';
    };
    const rows = old.getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]) !== ''; });
    rows.forEach(function (r) {
      const asset = String(r[1] || '');
      const hasP = asset.indexOf('PRJ-') >= 0, hasS = asset.indexOf('SRV-') >= 0;
      appendMovement_({
        id: String(r[0]), date: '', assetType: hasP && hasS ? 'Projector + Media server' : hasP ? 'Projector' : hasS ? 'Media server' : 'Other',
        make: '', model: '', serial: '',
        fromBranch: branchOf(r[2]), fromLocation: r[2], toBranch: branchOf(r[3]), toLocation: r[3],
        moveType: 'Replacement (legacy)', reason: 'Replacement', tech: '',
        notes: String(r[4] || '') + (asset ? ' | Asset ref: ' + asset : '')
      }, sh);
    });
  }
  return sh;
}

function nextMovementId_(sh, headers) {
  const idIdx = headers.indexOf('id');
  const n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, idIdx + 1, n, 1).getValues() : [];
  let max = 0;
  vals.forEach(function (r) {
    const m = /^MOV-(\d+)$/.exec(String(r[0]));
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'MOV-' + String(max + 1).padStart(4, '0');
}

function appendMovement_(m, shArg) {
  const sh = shArg || movementSheet_();
  const headers = headers_(sh);
  const rec = {
    id: m.id || nextMovementId_(sh, headers), date: m.date, assetType: m.assetType, make: m.make, model: m.model,
    serial: m.serial, fromBranch: m.fromBranch, fromLocation: m.fromLocation, toBranch: m.toBranch, toLocation: m.toLocation,
    moveType: m.moveType, reason: m.reason, tech: m.tech, notes: m.notes,
    loggedAt: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss')
  };
  const row = headers.map(function (h) { return rec[h] === undefined || rec[h] === null ? '' : rec[h]; });
  wrote_ = true;
  sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setNumberFormat('@').setValues([row]);
  return rec.id;
}

function findScreenRow_(prjId) {
  const sh = sheet_('Screens');
  const headers = headers_(sh);
  const values = sh.getDataRange().getValues();
  const keyIdx = headers.indexOf('prjId');
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(prjId)) return { sh: sh, headers: headers, row: values[r], r: r };
  }
  return null;
}

function cell_(f, field) { return f.row[f.headers.indexOf(field)]; }
function setCell_(f, field, value) {
  const c = f.headers.indexOf(field);
  if (c >= 0) { writeCell_(f.sh, f.r + 1, c + 1, field, value); f.row[c] = value; }
}

// Serial numbers, firmware, dates and notes are always stored as text so Sheets never turns them into numbers or dates.
function writeCell_(sh, row, col, field, value) {
  const range = sh.getRange(row, col);
  wrote_ = true;
  if (TEXT_FIELDS.indexOf(field) >= 0) range.setNumberFormat('@').setValue(String(value));
  else range.setValue(value);
}

function fleetError_(f, requireAll) {
  const keys = Object.keys(f || {});
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], v = f[k];
    if (NUM_FIELDS.indexOf(k) >= 0 && (v === '' || isNaN(Number(v)) || Number(v) < 0)) return k + ' must be a number (0 or more)';
  }
  if (f.lightType !== undefined && LIGHT_TYPES.indexOf(f.lightType) < 0) return 'lightType must be Laser, Xenon or Dual';
  if (f.status !== undefined && STATUSES.indexOf(f.status) < 0) return 'Unknown status: ' + f.status;
  if (requireAll) {
    const need = ['prjMake', 'prjModel', 'lightType', 'ratedHrs', 'seats'];
    for (let j = 0; j < need.length; j++) if (f[need[j]] === undefined || f[need[j]] === '') return need[j] + ' is required';
  }
  return '';
}

// Edit one hall's details in the Screens tab (only the fields that are sent are changed).
function editScreen_(d) {
  const fields = {};
  Object.keys(d.fields || {}).forEach(function (k) {
    if (FLEET_EDITABLE.indexOf(k) >= 0) fields[k] = NUM_FIELDS.indexOf(k) >= 0 ? Number(d.fields[k]) : d.fields[k];
  });
  if (!Object.keys(fields).length) return { ok: false, error: 'Nothing to change' };
  const err = fleetError_(fields, false);
  if (err) return { ok: false, error: err };
  return updateRow_('Screens', 'prjId', d.prjId, fields, FLEET_EDITABLE);
}

// Add a new hall (a new row) to the Screens tab.
function addScreen_(d) {
  const x = d.screen || {};
  const branches = read_('Branches').map(function (b) { return String(b.code); });
  if (branches.indexOf(String(x.branch)) < 0) return { ok: false, error: 'Unknown branch: ' + x.branch };
  const n = Number(x.screenNum);
  if (!(n >= 1) || Math.floor(n) !== n) return { ok: false, error: 'Screen number must be 1 or more' };
  const err = fleetError_(x, true);
  if (err) return { ok: false, error: err };
  const sh = sheet_('Screens');
  const headers = headers_(sh);
  const pad = String(n).length < 2 ? ('0' + n) : String(n);
  const hallId = x.branch + '-H' + pad;
  const prjId = 'PRJ-' + hallId;
  const existing = sh.getDataRange().getValues();
  const pi = headers.indexOf('prjId');
  for (let r = 1; r < existing.length; r++) if (String(existing[r][pi]) === prjId) return { ok: false, error: 'Hall already exists: ' + hallId };
  const rec = Object.assign({ status: 'Active', notes: '', installDate: '', ratio: 'Scope', runtimeHrs: 0, seats: 0 }, x,
    { branch: x.branch, screenNum: n, hallId: hallId, prjId: prjId, srvId: 'SRV-' + hallId });
  const row = headers.map(function (h) { return rec[h] === undefined || rec[h] === null ? '' : rec[h]; });
  wrote_ = true;
  const last = sh.getLastRow() + 1;
  sh.getRange(last, 1, 1, headers.length).setNumberFormat('@').setValues([row]);
  NUM_FIELDS.forEach(function (h) {
    const c = headers.indexOf(h);
    if (c >= 0) sh.getRange(last, c + 1).setNumberFormat('0.##').setValue(Number(rec[h]));
  });
  return { ok: true, prjId: prjId, hallId: hallId };
}

// A new / spare / repaired unit is installed in a hall. The registry row of that hall gets the new unit's details.
function install_(d) {
  const map = INSTALL_FIELDS[d.group];
  if (!map) return { ok: false, error: 'Unknown asset type: ' + d.group };
  const f = findScreenRow_(d.prjId);
  if (!f) return { ok: false, error: 'prjId not found: ' + d.prjId };
  const u = d.unit || {};
  if (!String(u.serial || '').trim()) return { ok: false, error: 'Serial number is required' };

  const old = {};
  Object.keys(map).forEach(function (k) { old[k] = cell_(f, map[k]); });
  Object.keys(map).forEach(function (k) {
    if (u[k] !== undefined && u[k] !== null && u[k] !== '') setCell_(f, map[k], (k === 'ratedHrs' || k === 'runtimeHrs') ? Number(u[k]) : u[k]);
  });
  // The software version of the old unit does not belong to a different new unit.
  if (String(old.serial).trim().toLowerCase() !== String(u.serial).trim().toLowerCase()) setCell_(f, d.group === 'projector' ? 'prjSw' : 'srvSw', '');
  if (d.status) setCell_(f, 'status', d.status);

  const hallId = cell_(f, 'hallId'), branch = cell_(f, 'branch');
  const label = d.group === 'projector' ? 'Projector' : 'Media server';
  const common = { date: d.date, assetType: label, reason: d.reason, tech: d.tech, notes: d.notes };
  const ids = [];
  ids.push(appendMovement_(Object.assign({}, common, {
    make: u.make, model: u.model, serial: u.serial,
    fromBranch: (d.from || {}).branch, fromLocation: (d.from || {}).location, toBranch: branch, toLocation: hallId,
    moveType: 'Install / Replacement'
  })));
  const sameUnit = String(old.serial).trim().toLowerCase() === String(u.serial).trim().toLowerCase();
  if (!sameUnit && d.oldTo && d.oldTo.location) {
    ids.push(appendMovement_(Object.assign({}, common, {
      make: old.make, model: old.model, serial: old.serial,
      fromBranch: branch, fromLocation: hallId, toBranch: d.oldTo.branch, toLocation: d.oldTo.location,
      moveType: 'Removed from hall'
    })));
  }
  return { ok: true, ids: ids };
}

// A unit leaves a hall (or moves between places such as storage, a vendor or another branch). Log only,
// plus an optional "Down / Awaiting Parts" status on the hall it left.
function move_(d) {
  const m = {
    date: d.date, assetType: d.assetType, make: d.make, model: d.model, serial: d.serial,
    fromBranch: (d.from || {}).branch, fromLocation: (d.from || {}).location,
    toBranch: (d.to || {}).branch, toLocation: (d.to || {}).location,
    moveType: 'Move / Transfer', reason: d.reason, tech: d.tech, notes: d.notes
  };
  if (!m.toLocation) return { ok: false, error: 'Destination is required' };
  if (d.fromPrjId) {
    const f = findScreenRow_(d.fromPrjId);
    if (!f) return { ok: false, error: 'prjId not found: ' + d.fromPrjId };
    const map = INSTALL_FIELDS[d.group];
    if (map) { m.make = cell_(f, map.make); m.model = cell_(f, map.model); m.serial = cell_(f, map.serial); }
    m.fromBranch = cell_(f, 'branch'); m.fromLocation = cell_(f, 'hallId');
    if (d.markDown) setCell_(f, 'status', 'Down / Awaiting Parts');
  }
  return { ok: true, id: appendMovement_(m) };
}

// ---------- Problem tickets ----------
const TICKET_HEADERS = ['id', 'createdAt', 'branch', 'hallId', 'prjId', 'type', 'severity', 'description',
  'reporter', 'phone', 'status', 'updatedAt', 'solvedAt', 'emailed', 'ref', 'solution', 'solvedBy'];
const TICKET_SEVERITY = ['Show stopped', 'Show affected', 'Not urgent'];
const TICKET_STATUS = ['Open', 'In progress', 'Solved'];

function now_() { return Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm'); }

function ticketSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Tickets');
  if (sh) return sh;
  sh = ss.insertSheet('Tickets');
  sh.getRange(1, 1, 1, TICKET_HEADERS.length).setValues([TICKET_HEADERS]);
  sh.setFrozenRows(1);
  return sh;
}

// Saves the report first, then emails it. A failed email never loses the ticket.
function addTicket_(d) {
  const clean = function (v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max); };
  const t = {
    type: clean(d.type, 80), severity: clean(d.severity, 40), description: clean(d.description, 2000),
    reporter: clean(d.reporter, 80), phone: clean(d.phone, 40), ref: clean(d.ref, 60)
  };
  if (!t.type || !t.description || !t.reporter || !t.phone) return { ok: false, error: 'Please fill in every field' };
  if (TICKET_SEVERITY.indexOf(t.severity) < 0) return { ok: false, error: 'Unknown urgency: ' + t.severity };
  const f = findScreenRow_(d.prjId);
  if (!f) return { ok: false, error: 'Hall not found: ' + d.prjId };

  const sh = ticketSheet_();
  const headers = headers_(sh);
  const rows = read_('Tickets');
  // The same report sent twice (for example after a lost connection) returns the first ticket. When something was changed
  // before it was sent again, the ticket gets the new content, unless IT has already started on it: then it is a new ticket.
  const same = t.ref ? rows.filter(function (r) { return String(r.ref) === t.ref && String(r.prjId) === String(d.prjId); }).pop() : null;
  if (same) {
    const parts = ['type', 'severity', 'description', 'reporter', 'phone'];
    if (parts.every(function (k) { return String(same[k]) === t[k]; })) return { ok: true, id: same.id, emailed: same.emailed === 'Yes', markedDown: hallDown_(f) };
    if (same.status === 'Open' && !same.solution && !same.solvedBy) return changeTicket_(same, t, f, parts);
  }
  let max = 0;
  rows.forEach(function (r) { const m = /^TKT-(\d+)$/.exec(String(r.id)); if (m) max = Math.max(max, Number(m[1])); });
  t.id = 'TKT-' + String(max + 1).padStart(4, '0');
  t.createdAt = now_(); t.updatedAt = t.createdAt; t.solvedAt = '';
  t.branch = cell_(f, 'branch'); t.hallId = cell_(f, 'hallId'); t.prjId = d.prjId;
  t.status = 'Open'; t.emailed = 'No';
  const row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, headers.length).setNumberFormat('@').setValues([headers.map(function (h) { return t[h] === undefined ? '' : t[h]; })]);

  const markedDown = t.severity === 'Show stopped';
  if (markedDown) setCell_(f, 'status', 'Down / Awaiting Parts');

  let emailError = '';
  try { sendTicketEmail_(t, f); t.emailed = 'Yes'; } catch (err) { emailError = String(err); }
  if (t.emailed === 'Yes') sh.getRange(row, headers.indexOf('emailed') + 1).setValue('Yes');
  return { ok: true, id: t.id, emailed: t.emailed === 'Yes', emailError: emailError, markedDown: markedDown };
}

function hallDown_(f) { return /^down/i.test(String(cell_(f, 'status'))); }

// Puts the new content of a report in its ticket and emails it. A lower urgency never makes the hall Active: a person does that.
function changeTicket_(old, t, f, parts) {
  const fields = { updatedAt: now_(), emailed: 'No' };
  parts.forEach(function (k) { fields[k] = t[k]; });
  updateRow_('Tickets', 'id', old.id, fields, parts.concat(['updatedAt', 'emailed']));
  if (t.severity === 'Show stopped' && old.severity !== 'Show stopped') setCell_(f, 'status', 'Down / Awaiting Parts');
  let emailError = '';
  try {
    sendTicketEmail_(Object.assign({}, old, t, { id: old.id, changed: true }), f);
    updateRow_('Tickets', 'id', old.id, { emailed: 'Yes' }, ['emailed']);
  } catch (err) { emailError = String(err); }
  return { ok: true, id: old.id, emailed: !emailError, emailError: emailError, markedDown: hallDown_(f) };
}

function updateTicket_(d) {
  const time = now_(), f = { updatedAt: time };
  if (d.status !== undefined) { // without a status only the note is changed
    if (TICKET_STATUS.indexOf(d.status) < 0) return { ok: false, error: 'Unknown ticket status: ' + d.status };
    f.status = d.status;
    f.solvedAt = d.status === 'Solved' ? time : '';
  }
  if (d.solution !== undefined) f.solution = String(d.solution).trim().slice(0, 1000);
  if (d.solvedBy !== undefined) f.solvedBy = String(d.solvedBy).trim().slice(0, 80);
  ticketSheet_();
  return updateRow_('Tickets', 'id', d.id, f, ['status', 'updatedAt', 'solvedAt', 'solution', 'solvedBy']);
}

function html_(v) {
  return String(v === undefined || v === null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sendTicketEmail_(t, f) {
  if (!ALERT_EMAIL) throw new Error('ALERT_EMAIL is not set in the Apps Script');
  const b = read_('Branches').filter(function (x) { return String(x.code) === String(t.branch); })[0] || {};
  const stopped = t.severity === 'Show stopped';
  const rows = [
    ['Hall', t.hallId + ' (' + (b.name || t.branch) + ')'], ['Problem', t.type], ['Urgency', t.severity],
    ['What happened', t.description], ['Reported by', t.reporter + ', ' + t.phone], ['Time', t.createdAt],
    ['Projector', cell_(f, 'prjMake') + ' ' + cell_(f, 'prjModel') + ', S/N ' + cell_(f, 'prjSerial') + ', ' + cell_(f, 'runtimeHrs') + ' of ' + cell_(f, 'ratedHrs') + ' h'],
    ['Media server', cell_(f, 'srvMake') + ' ' + cell_(f, 'srvModel') + ', S/N ' + cell_(f, 'srvSerial')]
  ];
  const last = 'Call ' + t.reporter + ' on ' + t.phone + '.' + (stopped && hallDown_(f) ? ' The screen is now marked as down in the CMMS.' : '');
  const color = stopped ? '#b3261e' : t.severity === 'Show affected' ? '#a85a00' : '#33476b';
  MailApp.sendEmail({
    to: ALERT_EMAIL,
    name: '10Star CMMS',
    subject: ('[' + t.severity.toUpperCase() + '] ' + t.hallId + ': ' + t.type + ' (' + t.id + (t.changed ? ', changed' : '') + ')').replace(/[\r\n]+/g, ' '),
    body: rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + '\n\n' + last,
    htmlBody: '<div style="max-width:640px;font-family:Segoe UI,Arial,sans-serif;color:#1c2536;border:1px solid #d5dbe5">' +
      '<div style="background:' + color + ';color:#ffffff;padding:16px 22px;font-size:20px;font-weight:600">' + html_(t.hallId + ': ' + t.type) + '</div>' +
      '<table style="width:100%;border-collapse:collapse;font-size:15px">' + rows.map(function (r) {
        return '<tr><td style="padding:10px 22px;color:#5b6780;width:130px;vertical-align:top;border-bottom:1px solid #edf0f5">' + html_(r[0]) +
          '</td><td style="padding:10px 22px 10px 0;border-bottom:1px solid #edf0f5">' + html_(r[1]).replace(/\n/g, '<br>') + '</td></tr>';
      }).join('') + '</table><div style="padding:16px 22px;font-size:15px">' + html_(last) + '</div></div>'
  });
}

// Run this once from the Apps Script editor: it asks for permission to send email and sends you a test.
function testTicketEmail() {
  if (!ALERT_EMAIL) throw new Error('Set ALERT_EMAIL at the top of the script first');
  MailApp.sendEmail({ to: ALERT_EMAIL, name: '10Star CMMS', subject: '10Star CMMS test email', body: 'Problem reports from the CMMS will arrive at this address.' });
}

function updateRow_(name, keyCol, keyVal, fields, allowed) {
  const sh = sheet_(name);
  const headers = headers_(sh);
  const keyIdx = headers.indexOf(keyCol);
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(keyVal)) {
      Object.keys(fields || {}).forEach(function (k) {
        const c = headers.indexOf(k);
        if (c >= 0 && allowed.indexOf(k) >= 0 && fields[k] !== undefined && fields[k] !== null) {
          writeCell_(sh, r + 1, c + 1, k, fields[k]);
        }
      });
      return { ok: true };
    }
  }
  return { ok: false, error: keyCol + ' not found: ' + keyVal };
}

function read_(name) {
  const sh = sheet_(name);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1)
    .filter(function (r) { return String(r[0]) !== ''; })
    .map(function (r) {
      const o = {};
      headers.forEach(function (h, i) {
        let v = r[i];
        if (v instanceof Date) v = Utilities.formatDate(v, 'Asia/Kuala_Lumpur', 'yyyy-MM-dd');
        if (!Object.prototype.hasOwnProperty.call(o, h)) o[h] = v; // if a title is there twice, the first column counts, as when saving
      });
      return o;
    });
}

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Missing sheet tab: ' + name);
  return sh;
}
function headers_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
