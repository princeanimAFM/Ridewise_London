/* Church Care team app: pastor, welcome team and group leaders.
   What each person can see is decided by the database; this file only lays it out. */
(function () {
  'use strict';
  var C = window.CARE_CONFIG, Care = window.Care, Store = window.Store, esc = Care.esc;
  function $(id) { return document.getElementById(id); }

  var S = {
    me: null, tab: 'overview', kind: null, attMap: {}, missDay: null, vFilter: 'open', pFilter: 'open', groupId: null, day: Care.today(),
    groups: C.groups, staff: [], visitors: [], notes: [], members: [], prayers: [], sheet: null, loaded: false
  };

  /* ---------- small helpers ---------- */
  function role() { return S.me ? S.me.role : ''; }
  function isPastor() { return role() === 'pastor'; }
  function isLeader() { return role() === 'leader'; }
  function isMember() { return role() === 'member'; }
  /** The pastor has every area; a PA has the ones the pastor ticked. */
  function can(area) { return isPastor() || (role() === 'pa' && (S.me.areas || []).indexOf(area) >= 0); }
  function canPrayer() { return can('prayer_groups') || can('prayer_pastor'); }
  var AREAS = [['visitors', 'Visitors', 'See all visitors and give them a group leader'], ['groups', 'Groups', 'Every group\'s members, attendance and the Away list'],
    ['prayer_groups', 'Group prayer requests', 'Prayer requests meant for group leaders'], ['prayer_pastor', 'Prayer requests to the pastor', 'Requests people sent to the pastor only'],
    ['programs', 'Special programs', 'Add and change special services and programs']];
  function group(id) { return S.groups.filter(function (g) { return g.id === id; })[0]; }
  function groupName(id) { var g = group(id); return g ? g.name : ''; }
  function leaderOf(id) { var g = group(id); return g ? g.leader_name : ''; }
  function day(ts) { return ts ? String(ts).slice(0, 10) : ''; }
  /* ---------- attendance helpers ---------- */
  var KINDS = [['sunday', 'Sunday service'], ['tuesday', 'Time with the Rabbi'], ['friday', 'Friday Miracle'], ['online', 'Online prayer'], ['meeting', 'Group meeting'], ['special', 'Special program']];
  var WEEKLY = { sunday: 0, tuesday: 2, friday: 5 };
  function kindName(k) { return (KINDS.filter(function (x) { return x[0] === k; })[0] || [k, k])[1]; }
  function kindPhrase(k) { return { sunday: 'Sunday service', tuesday: 'Time with the Rabbi', friday: 'Friday Miracle Service', online: 'online prayer', meeting: 'group meeting', special: 'program' }[k] || k; }
  function program(id) { return (S.programs || []).filter(function (p) { return p.id === id; })[0]; }
  function pastPrograms() { var t = Care.today(); return (S.programs || []).filter(function (p) { return p.starts_on <= t; }).sort(function (a, b) { return a.starts_on < b.starts_on ? 1 : -1; }); }
  function progDays(p) { var out = [], t = Care.today(); for (var d = p.starts_on; d <= p.ends_on && d <= t; d = Care.addDays(d, 1)) out.push(d); return out; }
  function progWhen(p) { return Care.fmt(p.starts_on) + (p.ends_on !== p.starts_on ? ' – ' + Care.fmt(p.ends_on) : '') + (p.time_text ? ' · ' + p.time_text : ''); }
  function defaultKind() { var d = new Date().getDay(); return d === 0 ? 'sunday' : d === 2 ? 'tuesday' : d === 5 ? 'friday' : 'meeting'; }
  function serviceDay(kind) {
    var t = Care.today(), d = new Date().getDay();
    if (kind === 'online') kind = 'sunday';
    if (kind in WEEKLY) return Care.addDays(t, -((d - WEEKLY[kind] + 7) % 7));
    if (kind === 'special') { var p = program(S.progId) || pastPrograms()[0]; if (p) { var ds = progDays(p); return ds[ds.length - 1]; } }
    return t;
  }
  function lastServices(kind, n) { var s0 = serviceDay(kind), out = []; for (var i = 0; i < n; i++) out.push(Care.addDays(s0, -7 * i)); return out; }
  function lastSundays(n) { return lastServices('sunday', n); }
  function attended(mid, day, kind, prog) { return S.attMap[mid + '|' + day + '|' + kind + '|' + (prog || '')]; }
  /** The reason a member gave for missing a service, if they did. */
  function absence(mid, day, kind, prog) { return (S.absMap || {})[mid + '|' + day + '|' + kind + '|' + (prog || '')]; }
  var REASONS = [['sick', '🤒 I was sick'], ['travelling', '🧳 I was travelling'], ['work', '💼 Work'], ['family', '🏠 A family matter'], ['transport', '🚌 Transport'], ['other', '✏️ Something else']];
  function reasonText(r) { return { sick: 'sick', travelling: 'travelling', work: 'work', family: 'family matter', transport: 'transport', other: 'other reason' }[r] || r; }
  function reasonLine(a) { return a ? '💬 Couldn\'t come: <b>' + esc(reasonText(a.reason)) + '</b>' + (a.note ? ' · “' + esc(a.note) + '”' : '') : ''; }
  function sundayStats(m, kind) {
    kind = kind || 'sunday';
    var joined = m.joined_at || day(m.created_at) || '2000-01-01';
    var suns = lastServices(kind, 8).filter(function (d) { return d >= joined; });
    var came = suns.filter(function (d) { return attended(m.id, d, kind); }).length, row = 0;
    for (var i = 0; i < suns.length; i++) { if (attended(m.id, suns[i], kind)) break; row++; }
    return { total: suns.length, came: came, missed: suns.length - came, row: row };
  }
  function statsText(m, kind) {
    kind = kind || 'sunday';
    var st = sundayStats(m, kind), word = { sunday: 'Sunday', tuesday: 'Tuesday', friday: 'Friday' }[kind];
    if (!st.total) return 'New';
    return 'Came ' + st.came + ' of the last ' + st.total + ' ' + word + (st.total === 1 ? '' : 's') + (st.row >= 2 ? ' · <b style="color:var(--red)">missed ' + st.row + ' in a row</b>' : '');
  }
  function missedMsg(m, d, kind) {
    return 'Hello ' + Care.first(m.name) + ', this is ' + S.me.name + ' from ' + C.church + '. We missed you at ' + (kind === 'tuesday' ? 'Time with the Rabbi' : kind === 'friday' ? 'the Friday Miracle Service' : 'church') + ' on ' +
      Care.parse(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + '. We hope you and your family are well. Is there anything we can pray with you about? God bless you.';
  }

  function weeksAway(m) { var ref = m.last_seen || m.joined_at || Care.today(); return Math.max(0, Math.floor(Care.daysBetween(ref, Care.today()) / 7)); }
  function isAway(m) { return weeksAway(m) >= C.awayWeeks; }
  function isOverdue(v) { return v.status === 'new' && v.due && v.due < Care.today(); }
  function notesOf(id) { return S.notes.filter(function (n) { return n.visitor_id === id; }); }
  function fail(e) { Care.toast(Care.errText(e)); }

  function welcomeMsg(v) { return window.CareWords.whatsapp(Care.first(v.name), day(v.created_at), S.me.name); }
  var COLORS = ['#1552B5', '#2D6A3E', '#C9A227', '#56A3FF', '#0A3A80', '#C62828', '#7A4DFF'];
  function avatar(name) {
    var n = String(name || '?').trim(), h = 0;
    for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    var ini = n.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
    return '<span class="avatar" style="background:' + COLORS[h % COLORS.length] + '">' + esc(ini || '?') + '</span>';
  }
  function greeting() { var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
  function welcomeButton(v) {
    if (!v.phone) return '';
    return '<a class="btn sm wa" data-welcome="' + v.id + '" href="' + esc(Care.waLink(v.phone, welcomeMsg(v))) + '" target="_blank" rel="noopener">' +
      (v.welcomed_at ? '💬 Send welcome again' : '💬 Send welcome message') + '</a>';
  }
  function awayMsg(m) {
    return 'Hello ' + Care.first(m.name) + ', this is ' + S.me.name + ' from ' + C.church + '. We have missed you at church and just wanted to check on you. ' +
      'How are you and your family? We are praying for you. God bless you.';
  }
  function prayerMsg(p) {
    return 'Hello ' + Care.first(p.name) + ', this is ' + S.me.name + ' from ' + C.church + '. We received your prayer request and we are standing with you in prayer. God bless you.';
  }
  function contactButtons(phone, msg) {
    if (!phone) return '';
    return '<a class="btn sm alt" href="' + Care.telLink(phone) + '">📞 Call</a>' +
      '<a class="btn sm wa" href="' + esc(Care.waLink(phone, msg)) + '" target="_blank" rel="noopener">WhatsApp</a>';
  }
  function groupOptions(sel, blank) {
    return (blank ? '<option value="">' + esc(blank) + '</option>' : '') + S.groups.map(function (g) {
      return '<option value="' + g.id + '"' + (g.id === sel ? ' selected' : '') + '>' + esc((g.leader_name ? g.leader_name + ' (' + g.name + ')' : g.name)) + '</option>';
    }).join('');
  }

  /* ---------- data ---------- */
  var reloading = null;
  function reload() {
    clearTimeout(reloading);
    reloading = setTimeout(function () {
      if (isMember()) return loadMember();
      var wantGrowth = isPastor() || isLeader() || role() === 'pa';
      Promise.all([Store.loadAll(), wantGrowth ? Store.growth().catch(function () { return null; }) : null]).then(function (r) {
        var d = r[0]; S.growth = r[1];
        S.groups = d.groups; S.staff = d.staff; S.visitors = d.visitors; S.notes = d.visitor_notes; S.members = d.members; S.prayers = d.prayers;
        S.programs = d.programs || [];
        S.attMap = {}; (d.attendance || []).forEach(function (a) { S.attMap[a.member_id + '|' + a.seen_on + '|' + a.kind + '|' + (a.program_id || '')] = a; });
        S.reports = d.reports || [];
        S.absMap = {}; (d.absences || []).forEach(function (a) { S.absMap[a.member_id + '|' + a.seen_on + '|' + a.kind + '|' + (a.program_id || '')] = a; });
        S.loaded = true;
        if (Store.mode === 'demo') demoRoles();
        render();
        if (S.openAfterLoad) { var k = S.openAfterLoad; S.openAfterLoad = null; openSheet(k); }
      }, fail);
    }, 150);
  }
  function act(p, ok) { return p.then(function (r) { if (ok) Care.toast(ok); reload(); return r; }, fail); }

  function demoRoles() {
    var cur = Store.role();
    $('role').innerHTML = Store.roles().map(function (r) { return '<option value="' + esc(r[0]) + '"' + (r[0] === cur ? ' selected' : '') + '>' + esc(r[1]) + '</option>'; }).join('');
  }

  /* ---------- start / sign in ---------- */
  function start() {
    $('signout').onclick = function () {
      var done = function () { Store.signOut().then(function () { location.reload(); }, function () { location.reload(); }); };
      // Switch this phone's notifications off first, so the next person to use it doesn't get this person's updates.
      if (Store.mode === 'demo' || !('serviceWorker' in navigator)) return done();
      swReg().then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) { return sub ? Store.dropPush(sub.endpoint).then(function () { return sub.unsubscribe(); }) : null; })
        .then(done, done);
    };
    if (Store.mode === 'demo') {
      $('demo-roles').hidden = false;
      $('banner').innerHTML = '<div class="banner"><b>Preview</b> with sample people. Nothing leaves this phone. <button class="back" id="reset">Reset</button> · <a href="team.html?signin=1">See the sign-in screen</a></div>';
      $('reset').onclick = function () { Store.reset(); Care.toast('Sample data reset.'); };
      demoRoles();
      $('role').onchange = function () { Store.setRole(this.value); S.tab = 'overview'; S.groupId = null; S.missed = null; closeSheet(); signedIn(); };
      Store.subscribe(reload);
      if (inviteToken()) { $('demo-roles').hidden = true; $('banner').innerHTML = '<div class="banner"><b>Preview</b> of an invite link. No real code is sent; type any digits.</div>'; return inviteFlow(inviteToken()); }
      if (/[?&]signin/.test(location.search)) { $('demo-roles').hidden = true; return signInScreen(); }
      return signedIn();
    }
    if (inviteToken()) return inviteFlow(inviteToken());
    Store.onAuth(function () { if (!S.me) boot(); });
    boot();
  }
  function boot() {
    Store.session().then(function (session) {
      if (!session) return signInScreen();
      $('signout').hidden = false;
      return Store.twoStep().then(function (two) {
        return Store.me(session).then(function (me) {
          // only the pastor and the PA: the authenticator app's code, or setting the app up first.
          // Everyone else goes straight in, even if their account has an authenticator (the AFM HUB's admins have one).
          if (me && me.kind === 'second_step') return two.factor ? twoStepCode(two.factor, boot) : twoStepSetup({ required: true });
          if (!me) return notOnTeam(session.user.email || (session.user.phone ? '+' + session.user.phone : 'This account'));
          // team members who haven't set it up yet are asked each time the app opens, until the date it becomes needed
          if (me.kind === 'staff' && me.second_step === 'due' && !S.twoStepLater) return twoStepSetup({ required: false, until: me.second_step_from });
          if (!S.me) Store.subscribe(reload);
          signedIn(me);
        });
      });
    }).catch(fail);
  }

  /* ---------- two-step sign-in (an authenticator app) ---------- */
  function codeField(id) {
    return '<div class="field"><label for="' + id + '">6-digit code from the app</label><input id="' + id + '" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" ' +
      'style="font-size:1.4rem;letter-spacing:.3em;text-align:center" required></div>';
  }
  function codeValue(id) { return $(id).value.replace(/\D/g, ''); }
  /** After the email code or Google: the code from the authenticator app. */
  function twoStepCode(factor, then) {
    $('nav').hidden = true; $('fab').hidden = true;
    $('hello').textContent = 'One more step'; $('sub').textContent = C.church;
    $('main').innerHTML = '<div class="card top" style="margin-top:16px"><div class="kicker">2-step sign-in</div>' +
      '<p>Open your authenticator app (Google Authenticator or Microsoft Authenticator) and type the code it shows for <b>AFM Church Care</b> ' +
      '(or <b>AFM HUB</b>, if you set it up in the HUB app).</p>' +
      '<form id="f-2s">' + codeField('code-2s') + '<button class="btn wide blue" type="submit">Continue</button></form><div id="msg-2s"></div>' +
      '<p class="meta" style="margin-top:14px">Lost your phone or deleted the app? Ask ' + esc(C.pastor) + ' to reset your 2-step sign-in, then sign in again ' +
      '(the pastor asks the person who looks after the app). <button class="back" type="button" id="out-2s">Sign out</button></p></div>';
    $('code-2s').focus();
    $('f-2s').onsubmit = function (e) {
      e.preventDefault();
      var c = codeValue('code-2s'), b = this.querySelector('button');
      if (c.length !== 6) return Care.toast('Type the 6 digits the app shows.');
      b.disabled = true;
      Store.twoStepVerify(factor, c).then(function () { (then || boot)(); }, function () {
        b.disabled = false; $('code-2s').value = '';
        $('msg-2s').innerHTML = '<div class="banner bad">That code didn\'t work. The code changes every 30 seconds: type the one showing now.</div>';
      });
    };
    $('out-2s').onclick = function () { $('signout').click(); };
  }
  function dayText(iso) { return iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : 'soon'; }
  /** Setting up the authenticator app. required: no "Not now". */
  function twoStepSetup(opts) {
    $('nav').hidden = true; $('fab').hidden = true;
    $('hello').textContent = 'Protect your account'; $('sub').textContent = C.church;
    var demo = Store.mode === 'demo', key = null;
    $('main').innerHTML = '<div class="card top gold" style="margin-top:16px"><div class="kicker">2-step sign-in</div>' +
      '<h3 style="font-size:1.15rem;color:var(--navy-800);margin:4px 0">Add a second step to your sign-in</h3>' +
      '<p style="margin:6px 0 0">Church Care holds people\'s names, phone numbers and prayer requests. With 2-step sign-in you also type a code from an app on your phone, ' +
      'so no one else can open your account, even if they get into your email.</p>' +
      (opts.required ? '<p class="meta" style="margin:8px 0 0">The pastor and the PA need this to open Church Care, because they see prayer requests and private messages. It takes about 2 minutes, once.</p>' : '') + '</div>' +
      '<div class="card"><b>1. Install a free authenticator app</b><p class="meta" style="margin:4px 0 8px">Google Authenticator or Microsoft Authenticator. Skip this if you already have one.</p>' +
      '<div class="actions" style="margin:0"><a class="btn sm alt" href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2" target="_blank" rel="noopener">Android</a>' +
      '<a class="btn sm alt" href="https://apps.apple.com/app/google-authenticator/id388497605" target="_blank" rel="noopener">iPhone</a></div></div>' +
      '<div class="card" id="add-2s"><b>2. Add Church Care to the app</b><p class="meta">Making your key…</p></div>' +
      '<form class="card" id="f-2s"><b>3. Type the code the app now shows</b>' + codeField('code-2s') +
      '<button class="btn wide blue" type="submit">Turn on 2-step sign-in</button><div id="msg-2s"></div></form>' +
      (opts.required ? '<p class="meta" style="text-align:center"><button class="back" type="button" id="out-2s">Sign out</button></p>'
        : '<div class="actions" style="justify-content:center"><button class="btn alt" type="button" id="later-2s">Not now</button></div>' +
          '<p class="meta" style="text-align:center">From ' + esc(dayText(opts.until)) + ' you will need it to open Church Care.</p>');
    Store.twoStepStart().then(function (k) {
      key = k;
      var spaced = k.secret.replace(/(.{4})/g, '$1 ').trim();
      $('add-2s').innerHTML = '<b>2. Add Church Care to the app</b>' +
        '<div class="actions"><a class="btn sm blue" ' + (k.uri && !demo ? 'href="' + esc(k.uri) + '"' : 'href="#" data-practice-2s') + '>➕ Add to my authenticator app</a>' +
        '<button class="btn sm alt" type="button" data-copy-key="' + esc(k.secret) + '">📋 Copy key</button></div>' +
        '<p class="meta" style="margin:0">If the button doesn\'t open the app: in the app tap <b>+</b>, choose <b>Enter a setup key</b>, paste the key and choose <b>Time based</b>. Your key:</p>' +
        '<p style="margin:4px 0 0;font:600 1.05rem/1.5 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;user-select:all">' + esc(spaced) + '</p>' +
        (k.qr ? '<details style="margin-top:8px"><summary class="meta">Setting it up on another phone? Scan this</summary>' +
          '<img src="' + esc(k.qr) + '" alt="QR code for the authenticator app" width="200" height="200" style="background:#fff;padding:8px;border-radius:8px;margin-top:8px"></details>' : '');
    }, function (e) { $('add-2s').innerHTML = '<b>2. Add Church Care to the app</b><div class="banner bad">' + esc(Care.errText(e)) + '</div>'; });
    $('f-2s').onsubmit = function (e) {
      e.preventDefault();
      if (!key) return Care.toast('One moment, the key is still being made.');
      var c = codeValue('code-2s'), b = this.querySelector('button');
      if (c.length !== 6) return Care.toast('Type the 6 digits the app shows.');
      b.disabled = true;
      Store.twoStepVerify(key.id, c).then(function () {
        Care.toast('2-step sign-in is on. Thank you!');
        if (opts.done) return opts.done();
        boot();
      }, function () {
        b.disabled = false; $('code-2s').value = '';
        $('msg-2s').innerHTML = '<div class="banner bad">That code didn\'t work. Check that you added Church Care in the app, then type the code showing now (it changes every 30 seconds).</div>';
      });
    };
    if ($('later-2s')) $('later-2s').onclick = function () { S.twoStepLater = true; if (opts.done) return opts.done(); boot(); };
    if ($('out-2s')) $('out-2s').onclick = function () { $('signout').click(); };
    $('main').onclick = function (e) {
      var c = e.target.closest('[data-copy-key]'), p = e.target.closest('[data-practice-2s]');
      if (p) { e.preventDefault(); Care.toast('Practice mode: in the real app this opens your authenticator app.'); }
      if (c) {
        var ok = function () { Care.toast('Key copied. Paste it in the authenticator app.'); };
        try { navigator.clipboard.writeText(c.dataset.copyKey).then(ok, function () { Care.toast('Press and hold the key to copy it.'); }); } catch (x) { Care.toast('Press and hold the key to copy it.'); }
      }
    };
  }
  function signInScreen(opts) {
    opts = opts || {};
    if (!opts.intro) { $('hello').textContent = 'Sign in'; $('sub').textContent = 'For the church team and group members'; }
    $('nav').hidden = true; $('fab').hidden = true;
    var ways = C.signIn || { whatsapp: true, email: true }, how = ways.whatsapp ? 'whatsapp' : 'email', target = '';
    $('main').innerHTML = (opts.intro || '') +
      '<div class="card top" style="margin-top:16px">' +
      (ways.whatsapp && ways.email ? '<div class="chips"><button class="chip" data-how="whatsapp" aria-pressed="true">💬 WhatsApp</button><button class="chip" data-how="email" aria-pressed="false">✉️ Email</button></div>' : '') +
      '<form id="f-start"><p class="meta" id="how-note"></p><div class="field"><label for="who" id="who-label"></label><input id="who" required></div>' +
      '<button class="btn wide blue" type="submit">Send me a sign-in code</button></form>' +
      (ways.google && Store.google ? '<div id="g-wrap"><p class="meta" style="text-align:center;margin:12px 0 8px">or</p><button class="btn wide alt" type="button" id="g-btn">' +
        '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Continue with Google</button></div>' : '') +
      '<form id="f-code" hidden><p>We sent a sign-in code to <b id="sent-to"></b>.</p>' +
      '<div class="field"><label for="code">Code</label><input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" style="font-size:1.4rem;letter-spacing:.3em;text-align:center"></div>' +
      '<button class="btn wide blue" type="submit">Sign in</button> <button class="back" type="button" id="again">Send to a different number or email</button></form>' +
      '<div id="sign-msg"></div></div>';
    function setHow(h) {
      how = h;
      Array.prototype.forEach.call(document.querySelectorAll('[data-how]'), function (b) { b.setAttribute('aria-pressed', b.dataset.how === h); });
      var w = $('who');
      if (h === 'whatsapp') {
        $('how-note').textContent = opts.intro ? 'Enter your WhatsApp number. We\'ll send a code to it on WhatsApp.' : 'Use your WhatsApp number. The code arrives as a WhatsApp message.';
        $('who-label').textContent = 'Your WhatsApp number'; w.type = 'tel'; w.inputMode = 'tel'; w.autocomplete = 'tel'; w.placeholder = '024 123 4567';
      } else {
        $('how-note').textContent = 'We\'ll email you a code.';
        $('who-label').textContent = 'Your email'; w.type = 'email'; w.inputMode = 'email'; w.autocomplete = 'email'; w.placeholder = '';
      }
      w.value = '';
    }
    setHow(how);
    if ($('g-btn')) $('g-btn').onclick = function () { this.disabled = true; Store.google().catch(function (e) { $('g-btn').disabled = false; fail(e); }); };
    $('main').onclick = function (e) { var b = e.target.closest('[data-how]'); if (b) setHow(b.dataset.how); };
    $('f-start').onsubmit = function (e) {
      e.preventDefault();
      var v = $('who').value.trim();
      if (how === 'whatsapp') {
        var n = v.replace(/\D/g, '').length;
        if (n < 9 || n > 15) return Care.toast('Please enter your WhatsApp number.');
        target = '+' + Care.intl(v);
      } else {
        if (!/^\S+@\S+\.\S+$/.test(v)) return Care.toast('Please enter your email.');
        target = v.toLowerCase();
      }
      var b = this.querySelector('button'); b.disabled = true; $('sign-msg').innerHTML = '';
      Store.sendCode(how, target).then(function () {
        $('f-start').hidden = true; $('f-code').hidden = false; $('sent-to').textContent = target; $('code').focus();
        var ch = document.querySelector('.chips'); if (ch) ch.hidden = true;
      }, function (err) { b.disabled = false; $('sign-msg').innerHTML = '<div class="banner bad">' + esc(Care.errText(err)) + '</div>'; });
    };
    $('f-code').onsubmit = function (e) {
      e.preventDefault();
      Store.verify(how, target, $('code').value.trim()).then(opts.onDone ? function () { opts.onDone(target); } : Store.mode === 'demo' ? function () {
        // practice: show the two-step set-up screen the team will see, then the app
        twoStepSetup({ required: false, until: new Date(Date.now() + 7 * 864e5).toISOString(), done: function () { location.href = 'team.html'; } });
      } : boot, function () { $('sign-msg').innerHTML = '<div class="banner bad">That code didn\'t work. Check it, or send a new one.</div>'; });
    };
    $('again').onclick = function () {
      $('f-start').hidden = false; $('f-code').hidden = true; $('f-start').querySelector('button').disabled = false;
      var ch = document.querySelector('.chips'); if (ch) ch.hidden = false;
    };
  }
  function notOnTeam(email) {
    $('hello').textContent = 'Almost there'; $('sub').textContent = C.church;
    $('main').innerHTML = '<div class="card empty"><p><b>' + esc(email) + '</b> hasn\'t joined yet.</p><p>Ask your group leader for your group\'s join link, or ask ' + esc(C.pastor) + ' to add you to the team.</p></div>';
  }
  function signedIn(me) {
    var p = me ? Promise.resolve(me) : Store.me();
    p.then(function (m) {
      S.me = m;
      var label = m.role === 'pastor' ? 'Overseeing pastor' : m.role === 'welcome' ? 'Welcome team' : m.role === 'pa' ? 'PA to the pastor' : m.role === 'member' ? 'Member' : 'Leader · ' + groupName(m.group_id);
      if (m.role === 'member') S.groupId = m.group_id;
      $('hello').textContent = greeting() + ', ' + m.name.split(/\s+/).slice(0, 2).join(' ');
      $('sub').textContent = label + ' · ' + C.church;
      $('nav').hidden = false;
      if (isLeader()) S.groupId = m.group_id;
      openFromLink();
      S.missedLink = missedLink();
      checkPush();
      reload();
    });
  }

  /** A notification opens team.html#after=kind|day|program: show that service's summary on Home. */
  function openFromLink() {
    var rp = /#report=(\d{4}-\d\d)/.exec(location.hash);
    if (rp || /#reports/.test(location.hash)) {
      var key = rp ? 'report:' + rp[1] + '-01' : 'reports';
      history.replaceState(null, '', location.pathname + location.search);
      S.openAfterLoad = key; return;
    }
    var m = /#after=([a-z]+)\|(\d{4}-\d\d-\d\d)\|?([0-9a-z-]*)/i.exec(location.hash);
    if (!m) return;
    S.after = { kind: m[1], day: m[2], prog: m[3] || '' }; S.tab = 'overview';
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(function () { var el = $('after'); if (el) el.scrollIntoView({ block: 'start' }); }, 700);
  }
  window.addEventListener('hashchange', function () {
    if (S.me && /#(after|report)/.test(location.hash)) { openFromLink(); render(); if (S.openAfterLoad && S.loaded) { var k = S.openAfterLoad; S.openAfterLoad = null; openSheet(k); } }
    if (S.me && /#missed=/.test(location.hash)) { var id = missedLink(); if (S.missed) askMissed(id); else S.missedLink = id; }
  });
  function missedLink() { var m = /#missed=([^&]+)/.exec(location.hash); if (!m) return null; history.replaceState(null, '', location.pathname + location.search); return decodeURIComponent(m[1]); }

  /* ---------- layout ---------- */
  function tabs() {
    if (isMember()) return [['overview', 'My group', '👥'], ['prayer', 'Prayer', '🙏']];
    if (role() === 'welcome') return [['overview', 'Home', '🏠'], ['visitors', 'Visitors', '👋']];
    if (role() === 'pa') {
      var t = [['overview', 'Home', '🏠']];
      if (can('visitors')) t.push(['visitors', 'Visitors', '👋']);
      if (can('groups')) t.push(['groups', 'Groups', '👥'], ['away', 'Follow up', '💛']);
      if (canPrayer()) t.push(['prayer', 'Prayer', '🙏']);
      t.push(['growth', 'Growth', '📈']);
      return t;
    }
    if (isLeader()) return [['overview', 'Home', '🏠'], ['visitors', 'Visitors', '👋'], ['groups', 'My group', '👥'], ['away', 'Follow up', '💛'], ['prayer', 'Prayer', '🙏'], ['growth', 'Growth', '📈']];
    return [['overview', 'Home', '🏠'], ['visitors', 'Visitors', '👋'], ['groups', 'Groups', '👥'], ['away', 'Follow up', '💛'], ['prayer', 'Prayer', '🙏'], ['growth', 'Growth', '📈']];
  }
  function badge(t) {
    if (t === 'visitors') {
      var n = isLeader() ? S.visitors.filter(function (v) { return v.status === 'new' && !v.seen_by_leader; }).length
        : can('visitors') ? S.visitors.filter(function (v) { return v.status === 'new' && !v.assigned_to; }).length : 0;
      return n ? '<span class="dot">' + n + '</span>' : '';
    }
    if (t === 'prayer') { var p = S.prayers.filter(function (x) { return x.status === 'open'; }).length; return p ? '<span class="dot">' + p + '</span>' : ''; }
    return '';
  }
  function render() {
    if (!S.me) return;
    var ts = tabs();
    if (!ts.some(function (t) { return t[0] === S.tab; })) S.tab = 'overview';
    $('tabs').innerHTML = ts.map(function (t) {
      return '<button data-tab="' + t[0] + '"' + (S.tab === t[0] ? ' aria-current="page"' : '') + '><i>' + t[2] + '</i>' + t[1] + badge(t[0]) + '</button>';
    }).join('');
    var fab = $('fab');
    fab.hidden = false;
    if (isMember()) fab.hidden = true;
    if (S.tab === 'groups' && (can('groups') || isLeader())) { fab.textContent = '+ Add member'; fab.dataset.act = 'new-member'; }
    else if (S.tab === 'prayer') { fab.textContent = '+ Prayer request'; fab.dataset.act = 'new-prayer'; }
    else if (S.tab === 'away' || S.tab === 'growth') { fab.hidden = true; }
    else if (role() === 'pa' && !can('visitors')) { fab.hidden = true; }
    else { fab.textContent = '+ New visitor'; fab.dataset.act = 'new-visitor'; }
    if (!S.loaded) { $('main').innerHTML = '<p class="empty">Loading…</p>'; return; }
    $('main').innerHTML = isMember() ? (S.tab === 'prayer' ? viewMemberPrayer() : viewMemberHome())
      : ({ overview: viewOverview, visitors: viewVisitors, groups: viewGroups, away: viewAway, prayer: viewPrayer, growth: viewGrowth })[S.tab]();
    if (S.sheet) openSheet(S.sheet, true);
  }

  /* ---------- one person, more than one group ---------- */
  /** The same person in two groups (choir and a fellowship) shares a sign-in or phone number. */
  function personKey(m) { return m.login_phone || m.login_email || m.login || Care.intl(m.phone) || m.id; }
  function people(list) { var k = {}; list.forEach(function (m) { k[personKey(m)] = 1; }); return Object.keys(k).length; }

  /* ---------- phone notifications ---------- */
  S.push = 'checking';
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function pushReady() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function swReg() { return navigator.serviceWorker.register('sw.js'); }
  function keyBytes(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4), raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function checkPush() {
    if (!(isPastor() || isLeader() || isMember() || role() === 'pa')) { S.push = 'none'; return; }
    if (Store.mode === 'demo') { S.push = S.push === 'on' ? 'on' : 'off'; return; }
    if (!C.pushKey) { S.push = 'none'; return; }
    if (!pushReady()) { S.push = isIOS() && !standalone() ? 'ios' : 'unsupported'; render(); return; }
    if (Notification.permission === 'denied') { S.push = 'blocked'; render(); return; }
    swReg().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) { S.push = sub ? 'on' : 'off'; render(); }, function () { S.push = 'unsupported'; render(); });
  }
  function pushOn() {
    if (Store.mode === 'demo') { S.push = 'on'; Care.toast('Preview: notifications would now be on for this phone.'); return render(); }
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { S.push = p === 'denied' ? 'blocked' : 'off'; render(); throw new Error('Notifications weren\'t allowed.'); }
      return swReg();
    }).then(function (reg) {
      return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(C.pushKey) }).then(function (sub) {
        var j = sub.toJSON();
        return Store.savePush(j.endpoint, j.keys.p256dh, j.keys.auth).then(function () {
          S.push = 'on'; render();
          reg.showNotification('Church Care', { body: isMember() ? 'Reminders are on. God bless you!' : 'Notifications are on. You\'ll get a short update after each service.', icon: 'assets/icon-192.png' });
        });
      });
    }).catch(fail);
  }
  function pushOff() {
    if (Store.mode === 'demo') { S.push = 'off'; return render(); }
    swReg().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      return Store.dropPush(sub.endpoint).then(function () { return sub.unsubscribe(); });
    }).then(function () { S.push = 'off'; Care.toast('Notifications are off on this phone.'); render(); }, fail);
  }
  function pushCard() {
    var who = isLeader() ? 'who came from your group, who to follow up, and why members missed' : 'how many came, which groups haven\'t marked attendance, and who still needs to sign up';
    if (S.push === 'off' && isMember()) return '<div class="card top sky" style="margin-top:12px"><div class="name">🔔 Turn on church reminders</div>' +
      '<div class="meta">If you\'re not marked present at a Sunday service or program, we\'ll check on you the next morning. You can tell your leader you were there, or why you couldn\'t come.</div>' +
      '<div class="actions" style="margin-bottom:0"><button class="btn sm blue" data-push="on">Turn on</button></div></div>';
    if (S.push === 'off') return '<div class="card top sky"><div class="row"><div class="grow"><div class="name">🔔 Get an update after each service</div>' +
      '<div class="meta">A notification on this phone about 2 hours after each service: ' + who + '.</div></div></div>' +
      '<div class="actions" style="margin-bottom:0"><button class="btn sm blue" data-push="on">Turn on notifications</button></div></div>';
    if (S.push === 'on') return '<p class="meta" style="margin:8px 0 0">🔔 ' + (isMember() ? 'Church reminders are' : 'Updates after each service are') + ' on for this phone · <button class="back" data-push="off" style="font-size:inherit;padding:0">Turn off</button></p>';
    if (S.push === 'ios') return '<div class="banner">🔔 To get an update after each service on iPhone: tap <b>Share</b> → <b>Add to Home Screen</b>, then open Church Care from your home screen.</div>';
    if (S.push === 'blocked') return '<div class="banner">🔔 Notifications are blocked for Church Care on this phone. To get updates after each service, allow notifications for this site in your browser settings.</div>';
    return '';
  }

  /* ---------- after the service ---------- */
  /** Services that have happened recently, newest first: [kind, day, program id, label]. */
  function recentServices() {
    var t = Care.today(), out = [];
    ['sunday', 'online', 'tuesday', 'friday'].forEach(function (k) { var d = serviceDay(k); out.push([k, d, null, kindName(k) + ', ' + Care.fmt(d)]); });
    (S.programs || []).forEach(function (p) { if (p.starts_on <= t && p.ends_on >= Care.addDays(t, -14)) progDays(p).forEach(function (d) { out.push(['special', d, p.id, p.title + ', ' + Care.fmt(d)]); }); });
    var order = { sunday: 0, online: 1, special: 2, tuesday: 3, friday: 3 };
    return out.sort(function (a, b) { return a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : order[a[0]] - order[b[0]]; });
  }
  function afterService() {
    if (!(can('groups') || isLeader())) return '';
    var list = recentServices(), cur = S.after && list.filter(function (x) { return x[0] === S.after.kind && x[1] === S.after.day && (x[2] || '') === (S.after.prog || ''); })[0];
    if (!cur) { cur = list.filter(function (x) { return x[0] !== 'online' || S.members.some(function (m) { return attended(m.id, x[1], 'online'); }); })[0]; }
    if (!cur) return '';
    var k = cur[0], d = cur[1], pid = cur[2];
    var h = '<h2 class="sec" id="after">After the service</h2><div class="chips">' + list.slice(0, 6).map(function (x) {
      return '<button class="chip" data-after="' + x[0] + '|' + x[1] + '|' + (x[2] || '') + '" aria-pressed="' + (x === cur) + '">' + esc(x[3]) + '</button>';
    }).join('') + '</div>';
    var here = function (m) { return attended(m.id, d, k, pid); };
    var pool = S.members.filter(function (m) { return (m.joined_at || '2000-01-01') <= d || here(m); });
    if (isLeader()) {
      var came = pool.filter(here), missedAll = pool.filter(function (m) { return !here(m); });
      var why = missedAll.filter(function (m) { return absence(m.id, d, k, pid); }), missed = missedAll.filter(function (m) { return !absence(m.id, d, k, pid); });
      var said = came.filter(function (m) { var a = here(m); return a && a.by_self; });
      var twice = k in WEEKLY ? missed.filter(function (m) { return sundayStats(m, k).row >= 2; }) : [];
      var off = S.members.filter(function (m) { return !m.joined_app_at; });
      h += '<div class="card top green"><div class="name">' + came.length + ' of ' + pool.length + ' came</div>' +
        (came.length ? '<div class="meta">' + esc(came.map(function (m) { return m.name; }).join(', ')) + '</div>' : '<div class="meta">No one is marked present yet. Mark who came in My group, or ask members to tap "I was in church".</div>') + '</div>';
      if (said.length) h += '<div class="card top sky"><div class="name">Said they came (' + said.length + ')</div><div class="meta">' + esc(said.map(function (m) { return m.name; }).join(', ')) +
        '</div><div class="meta" style="margin-top:4px">They marked themselves present. If you didn\'t see them, have a quick word.</div></div>';
      if (why.length) h += '<div class="card top red"><div class="name">Told you why they missed (' + why.length + ')</div>' + why.map(function (m) {
        return '<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><div class="grow"><div class="name">' + esc(m.name) + '</div><div class="meta">' + reasonLine(absence(m.id, d, k, pid)) + '</div></div>' +
          (contactButtons(m.phone, 'Hello ' + Care.first(m.name) + ', this is ' + S.me.name + ' from ' + C.church + '. Thank you for letting us know. We are praying for you. God bless you.') || '') + '</div>';
      }).join('') + '</div>';
      if (missed.length) h += '<div class="card top gold"><div class="name">Not marked present (' + missed.length + ')</div><div class="meta">' + esc(missed.map(function (m) { return m.name; }).join(', ')) + '</div>' +
        (twice.length ? '<div class="meta" style="margin-top:4px"><b style="color:var(--red)">Missed 2 or more in a row:</b> ' + esc(twice.map(function (m) { return m.name; }).join(', ')) + '</div>' : '') +
        (k in WEEKLY ? '<div class="actions" style="margin-bottom:0"><button class="btn sm alt" data-tab="away">💛 Send them a message</button></div>' : '') + '</div>';
      if (off.length) h += '<div class="card top sky"><div class="name">Not on the app yet (' + off.length + ')</div><div class="meta">' + esc(off.map(function (m) { return m.name; }).join(', ')) + '</div>' +
        '<div class="actions" style="margin-bottom:0"><button class="btn sm alt" data-tab="groups">Send them the join link</button></div></div>';
      return h;
    }
    var all = pool.filter(here), self = all.filter(function (m) { var a = here(m); return a && a.by_self; });
    var newv = S.visitors.filter(function (v) { return day(v.created_at) === d; }).length;
    var gave = people(pool.filter(function (m) { return !here(m) && absence(m.id, d, k, pid); }));
    h += '<div class="tiles">' + tile(people(all), 'People marked present') + tile(people(self), 'Checked themselves in') + tile(gave, 'Told their leader why they missed') + tile(newv, 'New visitors that day') +
      tile(people(S.members.filter(function (m) { return !m.joined_app_at; })), 'Members not on the app yet') + '</div>';
    var noLeader = isPastor() ? S.groups.filter(function (g) { return !S.staff.some(function (x) { return x.role === 'leader' && x.group_id === g.id && x.joined_app_at; }); }) : [];
    h += '<div class="card scroll"><table class="table"><thead><tr><th>Group</th><th class="n">Came</th><th class="n">Not on app</th></tr></thead><tbody>' + S.groups.map(function (g) {
      var gm = pool.filter(function (m) { return m.group_id === g.id; }), c = gm.filter(here).length, off = S.members.filter(function (m) { return m.group_id === g.id && !m.joined_app_at; }).length;
      return '<tr><td><b>' + esc(g.name) + '</b>' + (gm.length && !c ? ' <span class="pill new">Not marked yet</span>' : '') +
        (noLeader.indexOf(g) >= 0 ? '<div class="meta" style="color:var(--red)">Leader not on the app yet</div>' : '') + '</td>' +
        '<td class="n">' + c + '<span class="meta">/' + gm.length + '</span></td><td class="n">' + off + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
      '<p class="meta">Someone in two groups (the choir and a fellowship) shows in both groups but is counted once in the totals.' +
      (noLeader.length ? ' To bring a leader in, open <b>Team & groups</b> and tap <b>Invite leader</b>.' : '') + '</p>';
    return h;
  }

  /* ---------- overview ---------- */
  function tile(n, label, alert) { return '<div class="tile' + (alert ? ' alert' : '') + '"><b>' + n + '</b><span>' + label + '</span></div>'; }
  function viewOverview() {
    var t = Care.today(), cutoff = Care.addDays(t, -30), vs = S.visitors, ms = S.members;
    var recent = vs.filter(function (v) { return day(v.created_at) >= cutoff; });
    var reached = recent.filter(function (v) { return v.status !== 'new'; }).length;
    var times = vs.filter(function (v) { return v.reached_at; }).map(function (v) { return Math.max(0, Care.daysBetween(day(v.created_at), v.reached_at)); });
    var avg = times.length ? (times.reduce(function (a, b) { return a + b; }, 0) / times.length).toFixed(1) + ' days' : '–';
    var overdue = vs.filter(isOverdue);
    var waiting = vs.filter(function (v) { return v.status === 'new' && !v.assigned_to; });
    var h = '';
    if (role() === 'pa') h += '<div class="banner ok">You are the pastor\'s PA. You can see: ' + esc(AREAS.filter(function (a) { return can(a[0]); }).map(function (a) { return a[1]; }).join(', ') || 'nothing yet') + '.</div>';
    h += pushCard();
    if (isPastor()) h += '<div class="actions"><button class="btn sm alt" data-act="team">👥 Team & groups (' + S.staff.length + ')</button><button class="btn sm alt" data-act="reports">📝 Monthly reports</button><button class="btn sm alt" data-act="qr">QR code page</button></div>';
    else if (can('groups')) h += '<div class="actions"><button class="btn sm alt" data-act="reports">📝 Monthly reports</button></div>';
    h += reportDueCard();
    h += '<div class="tiles">' +
      tile(recent.length, 'New visitors, last 30 days') +
      tile(recent.length ? Math.round(reached / recent.length * 100) + '%' : '–', 'Reached (of those)') +
      tile(overdue.length, 'Follow-ups overdue', overdue.length) +
      tile(avg, 'Average time to first contact');
    if (can('visitors') || role() === 'welcome') h += tile(waiting.length, 'Waiting for a leader', waiting.length);
    if (isLeader()) { var nfy = vs.filter(function (v) { return v.status === 'new' && !v.seen_by_leader; }).length; h += tile(nfy, 'New visitors for you', nfy); }
    if (can('groups') || isLeader()) {
      var ls = lastSundays(1)[0], pool = ms.filter(function (m) { return (m.joined_at || '2000-01-01') <= ls; });
      var away = people(ms.filter(isAway)), came = people(pool.filter(function (m) { return attended(m.id, ls, 'sunday'); }));
      h += tile(came + '<span style="font-size:.9rem;color:var(--ink-3)">/' + people(pool) + '</span>', 'At church last Sunday') + tile(away, 'Away ' + C.awayWeeks + '+ weeks', away) + tile(people(ms), 'Members on the list');
    }
    if (canPrayer() || isLeader()) h += tile(S.prayers.filter(function (p) { return p.status === 'open'; }).length, 'Open prayer requests');
    h += '</div>';
    h += afterService();

    var toWelcome = vs.filter(function (v) { return !v.welcomed_at && v.phone && v.status !== 'joined'; });
    if (toWelcome.length) {
      h += '<h2 class="sec">Welcome messages to send</h2><p class="meta" style="margin-top:-4px">A warm welcome, a prayer and the app links, ready in WhatsApp. Tap, then press send.</p>' +
        toWelcome.map(function (v) {
          return '<div class="card top green"><div class="row">' + avatar(v.name) + '<div class="grow"><div class="name">' + esc(v.name) + '</div><div class="meta">Came ' + Care.fmt(day(v.created_at)) + '</div></div></div>' +
            '<div class="actions" style="margin-bottom:0">' + welcomeButton(v) + '<button class="btn sm alt" data-open="visitor:' + v.id + '">Details</button></div></div>';
        }).join('');
    }
    if (can('visitors') && waiting.length) {
      h += '<h2 class="sec">Waiting for a leader</h2>' + waiting.slice().sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).map(visitorCard).join('');
    }
    if (isLeader()) {
      var mine = vs.filter(function (v) { return v.status === 'new'; });
      if (mine.length) h += '<h2 class="sec">To contact</h2>' + mine.map(visitorCard).join('');
    }
    if (can('visitors') && overdue.length) {
      h += '<h2 class="sec">Overdue follow-ups</h2>' + overdue.map(visitorCard).join('');
    }
    h += programsSection();
    if (can('groups') || isLeader()) {
      var suns4 = lastSundays(4).reverse(), gs4 = isLeader() ? [group(S.me.group_id)] : S.groups;
      h += '<h2 class="sec">Sunday attendance</h2><div class="card scroll"><table class="table"><thead><tr><th>Group</th>' + suns4.map(function (x) { return '<th class="n">' + Care.fmt(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
      var tot = suns4.map(function () { return 0; }), all = suns4.map(function () { return 0; });
      gs4.forEach(function (g) {
        h += '<tr><td><b>' + esc(g.name) + '</b></td>' + suns4.map(function (x, i) {
          var gm = S.members.filter(function (m) { return m.group_id === g.id && (m.joined_at || '2000-01-01') <= x; });
          var c = gm.filter(function (m) { return attended(m.id, x, 'sunday'); }).length; tot[i] += c; all[i] += gm.length;
          return '<td class="n">' + c + '<span class="meta">/' + gm.length + '</span></td>';
        }).join('') + '</tr>';
      });
      if (gs4.length > 1) h += '<tr><td><b>All groups</b></td>' + suns4.map(function (x, i) { return '<td class="n"><b>' + tot[i] + '</b><span class="meta">/' + all[i] + '</span></td>'; }).join('') + '</tr>';
      h += '</tbody></table></div>';
      var gs = isLeader() ? [group(S.me.group_id)] : S.groups;
      h += '<h2 class="sec">' + (isLeader() ? 'My group' : 'All groups') + '</h2><div class="card scroll"><table class="table"><thead><tr><th>Group</th><th class="n">Members</th><th class="n">Seen this week</th><th class="n">Away</th><th class="n">To contact</th><th class="n">Overdue</th></tr></thead><tbody>';
      gs.forEach(function (g) {
        var gm = ms.filter(function (m) { return m.group_id === g.id; });
        var gv = vs.filter(function (v) { return v.assigned_to === g.id; });
        h += '<tr><td><b>' + esc(g.name) + '</b><div class="meta">' + esc(g.leader_name) + '</div></td>' +
          '<td class="n">' + gm.length + '</td>' +
          '<td class="n">' + gm.filter(function (m) { return m.last_seen && Care.daysBetween(m.last_seen, t) < 7; }).length + '</td>' +
          '<td class="n">' + gm.filter(isAway).length + '</td>' +
          '<td class="n">' + gv.filter(function (v) { return v.status === 'new'; }).length + '</td>' +
          '<td class="n">' + gv.filter(isOverdue).length + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    if (!vs.length && !ms.length) h += '<div class="card empty">Nothing here yet. Visitors appear when they fill in the welcome form, or tap “+ New visitor”.</div>';
    return h;
  }

  /* ---------- special programs ---------- */
  function progState(p) { var t = Care.today(); return p.starts_on > t ? 'soon' : p.ends_on < t ? 'past' : 'now'; }
  function progPill(p) { var st = progState(p); return st === 'soon' ? '<span class="pill new">Coming up</span>' : st === 'now' ? '<span class="pill foryou">On now</span>' : '<span class="pill joined">Ended</span>'; }
  function progCount(p) { var c = {}; Object.keys(S.attMap).forEach(function (k) { var a = S.attMap[k]; if (a.program_id === p.id) c[a.member_id] = 1; }); return Object.keys(c).length; }
  function programsSection() {
    var t = Care.today(), list = (S.programs || []).filter(function (p) { return p.ends_on >= Care.addDays(t, -30); });
    var h = '<h2 class="sec">Special programs</h2>';
    if (!list.length) h += '<div class="card empty">No special programs coming up.' + (can('programs') ? ' Add conventions, Holy Ghost nights, thanksgiving services and more.' : '') + '</div>';
    h += list.map(function (p) {
      var past = progState(p) !== 'soon', n = past && (can('groups') || isLeader()) ? progCount(p) : null;
      return '<div class="card tap top ' + (progState(p) === 'past' ? 'sky' : 'gold') + '" data-open="prog:' + p.id + '"><div class="row"><div class="grow"><div class="name">' + esc(p.title) + '</div>' +
        '<div class="meta">' + esc(progWhen(p)) + (p.place ? ' · ' + esc(p.place) : '') + '</div>' + (n !== null ? '<div class="meta"><b>' + n + '</b> marked present</div>' : '') + '</div>' + progPill(p) + '</div></div>';
    }).join('');
    if (can('programs')) h += '<div class="actions"><button class="btn sm blue" data-act="new-prog">+ Add a special program</button></div>';
    return h;
  }
  function sheetProgram(id) {
    var p = id ? program(id) : null, edit = can('programs');
    if (id && !p) return null;
    var h = '<h2>' + (p ? esc(p.title) : 'New special program') + '</h2>';
    if (p) {
      h += '<div class="actions">' + progPill(p) + '</div><div class="meta">' + esc(progWhen(p)) + (p.place ? ' · ' + esc(p.place) : '') + '</div>' +
        (p.details ? '<p style="white-space:pre-wrap">' + esc(p.details) + '</p>' : '');
      if (progState(p) !== 'soon' && (can('groups') || isLeader())) {
        var gs = isLeader() ? [group(S.me.group_id)] : S.groups;
        h += '<h2 class="sec">Who came</h2><div class="card scroll"><table class="table"><tbody>' + gs.map(function (g) {
          var gm = S.members.filter(function (m) { return m.group_id === g.id; });
          var c = gm.filter(function (m) { return progDays(p).some(function (d) { return attended(m.id, d, 'special', p.id); }); }).length;
          return '<tr><td>' + esc(g.name) + '</td><td class="n"><b>' + c + '</b><span class="meta">/' + gm.length + '</span></td></tr>';
        }).join('') + '</tbody></table></div>' +
          '<div class="actions"><button class="btn sm blue" data-markprog="' + p.id + '">✓ Mark who came</button></div>';
      }
    }
    if (!edit) return h;
    return h + (p ? '<h2 class="sec">Change details</h2>' : '') + '<form data-prog="' + (p ? p.id : '') + '">' +
      '<div class="field"><label for="pg-title">Name of the program</label><input id="pg-title" type="text" maxlength="120" required placeholder="e.g. Holy Ghost Night" value="' + esc(p ? p.title : '') + '"></div>' +
      '<div class="row" style="gap:10px"><div class="field grow"><label for="pg-start">First day</label><input id="pg-start" type="date" required value="' + esc(p ? p.starts_on : Care.today()) + '"></div>' +
      '<div class="field grow"><label for="pg-end">Last day</label><input id="pg-end" type="date" required value="' + esc(p ? p.ends_on : Care.today()) + '"></div></div>' +
      '<div class="field"><label for="pg-time">Time</label><input id="pg-time" type="text" maxlength="60" placeholder="e.g. 6:00 PM each night" value="' + esc(p ? p.time_text : '') + '"></div>' +
      '<div class="field"><label for="pg-place">Place</label><input id="pg-place" type="text" maxlength="120" value="' + esc(p ? p.place : C.place) + '"></div>' +
      '<div class="field"><label for="pg-details">About it (shown to visitors and members)</label><textarea id="pg-details" maxlength="1000">' + esc(p ? p.details : '') + '</textarea></div>' +
      '<div class="actions"><button class="btn" type="submit">' + (p ? 'Save changes' : 'Add program') + '</button></div></form>' +
      (p ? '<div class="actions" style="margin-top:14px"><button class="btn sm danger" data-del-prog="' + p.id + '">Delete this program</button></div>' : '');
  }

  /* ---------- visitors ---------- */
  function pill(v) {
    if (isLeader() && v.status === 'new' && !v.seen_by_leader) return '<span class="pill foryou">New for you</span>';
    if (v.status === 'joined') return '<span class="pill joined">In a group</span>';
    if (v.status === 'reached') return '<span class="pill reached">Reached</span>';
    if (isOverdue(v)) return '<span class="pill overdue">Overdue</span>';
    if (!v.assigned_to) return '<span class="pill new">Needs a leader</span>';
    return '<span class="pill new">To contact</span>';
  }
  function visitorCard(v) {
    var where = v.assigned_to ? 'Leader: ' + leaderOf(v.assigned_to) : (v.group_interest ? 'Chose ' + groupName(v.group_interest) : 'No leader yet');
    return '<div class="card tap" data-open="visitor:' + v.id + '"><div class="row">' + avatar(v.name) + '<div class="grow"><div class="name">' + esc(v.name) + '</div>' +
      '<div class="meta">Came ' + Care.fmt(day(v.created_at)) + ' · ' + esc(where) + (v.status === 'new' && v.due ? ' · due ' + Care.fmt(v.due) : '') + '</div></div>' + pill(v) + '</div></div>';
  }
  function viewVisitors() {
    var f = S.vFilter, list = S.visitors.filter(function (v) {
      if (f === 'open') return v.status === 'new';
      if (f === 'unassigned') return v.status === 'new' && !v.assigned_to;
      if (f === 'overdue') return isOverdue(v);
      if (f === 'reached') return v.status === 'reached';
      if (f === 'joined') return v.status === 'joined';
      return true;
    });
    var chips = [['open', 'To contact'], ['overdue', 'Overdue'], ['reached', 'Reached'], ['joined', 'In a group'], ['all', 'All']];
    if (!isLeader()) chips.splice(1, 0, ['unassigned', 'Needs a leader']);
    return '<div class="chips">' + chips.map(function (c) { return '<button class="chip" data-vf="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (list.length ? list.map(visitorCard).join('') : '<div class="card empty">No visitors here.</div>');
  }
  function sheetVisitor(id) {
    var v = S.visitors.filter(function (x) { return x.id === id; })[0];
    if (!v) return null;
    if (isLeader() && !v.seen_by_leader && !seenSent[v.id]) seenSent[v.id] = Store.update('visitors', 'id', v.id, { seen_by_leader: true }).then(reload, function () {});
    var canEdit = can('visitors') || isLeader();
    var h = '<div class="row" style="justify-content:flex-start">' + avatar(v.name) + '<h2>' + esc(v.name) + '</h2></div><div class="actions">' + pill(v) + '</div>' +
      '<div class="meta">' + (v.phone ? esc(v.phone) + ' · ' : '') + 'came ' + Care.fmt(day(v.created_at)) + (v.source === 'form' ? ' (welcome form)' : '') + '</div>' +
      (v.reason ? '<div class="meta">How they came: ' + esc(v.reason) + '</div>' : '') +
      (v.invited_by ? '<div class="meta">Invited by: ' + esc(v.invited_by) + '</div>' : '') +
      (v.group_interest ? '<div class="meta">Group they chose: ' + esc(groupName(v.group_interest)) + '</div>' : '') +
      '<div class="meta" style="margin-top:4px"><b>Leader: ' + esc(v.assigned_to ? leaderOf(v.assigned_to) + ' (' + groupName(v.assigned_to) + ')' : 'not given a leader yet') + '</b></div>' +
      (v.status === 'new' && v.due ? '<div class="meta">First contact due by ' + Care.fmt(v.due) + '</div>' : '') +
      (v.reached_at ? '<div class="meta">First reached ' + Care.fmt(v.reached_at) + '</div>' : '') +
      (v.welcomed_at ? '<div class="meta">💬 Welcome sent ' + Care.fmt(day(v.welcomed_at)) + (v.welcomed_by ? ' by ' + esc(v.welcomed_by) : '') + '</div>' : '') +
      '<div class="actions">' + welcomeButton(v) + (v.phone ? '<a class="btn sm alt" href="' + Care.telLink(v.phone) + '">📞 Call</a>' : '') + '</div>';
    if (can('visitors')) {
      h += '<div class="field"><label for="assign">' + (v.assigned_to ? 'Change leader' : 'Give her or him a leader') + '</label><select id="assign" data-assign="' + v.id + '">' + groupOptions(v.assigned_to, 'Not assigned yet') + '</select></div>';
    } else {
      if (!v.assigned_to) h += '<div class="meta">The pastor will choose a leader.</div>';
    }
    if (canEdit) {
      h += '<div class="actions">' +
        (v.status === 'new' ? '<button class="btn sm" data-status="reached:' + v.id + '">✓ Mark reached</button>' : '<button class="btn sm alt" data-status="new:' + v.id + '">Back to “to contact”</button>') +
        (v.status !== 'joined' && v.assigned_to ? '<button class="btn sm alt" data-join="' + v.id + '">Add to ' + esc(groupName(v.assigned_to)) + ' list</button>' : '') +
        '</div>';
    }
    var ns = notesOf(v.id);
    h += '<h2 class="sec">Notes</h2>' + (ns.length ? ns.map(function (n) {
      return '<div class="note">' + esc(n.body) + '<div class="meta">' + esc(n.author || '') + ' · ' + Care.fmt(day(n.created_at)) + '</div></div>';
    }).join('') : '<p class="meta">No notes yet.</p>') +
      '<form data-note="' + v.id + '"><div class="field"><label for="note">Add a note</label><textarea id="note" maxlength="1000" placeholder="e.g. Called, prayed with her, coming on Sunday"></textarea></div><button class="btn sm" type="submit">Save note</button></form>';
    if (isPastor()) h += '<div class="actions" style="margin-top:22px"><button class="btn sm danger" data-del-visitor="' + v.id + '">Delete this person\'s record</button></div>';
    return h;
  }

  var seenSent = {};

  /* ---------- invite links ---------- */
  // Links work for 12 hours (the database decides). S.linkEnds: token → when it stops working, on this phone's clock.
  S.links = {}; S.leaderLinks = {}; S.linkEnds = {}; var linkBusy = {}, linkTried = {}, HOUR = 3600000;
  function inviteToken() { var m = /[?&]invite=([a-z0-9]{8,64})/i.exec(location.search) || /#invite-([a-z0-9]{8,64})/i.exec(location.hash); return m ? m[1] : null; }
  function appUrl() { return location.href.split('#')[0].split('?')[0]; }
  function inviteUrl(t) { return appUrl() + '?invite=' + t; }
  /** Asks the database how long a new link has left (in seconds, so a phone with the wrong time still gets it right). */
  function withEnd(t) {
    function guess() { S.linkEnds[t] = Date.now() + 6 * HOUR; return t; } // a link the app is given always has at least 6 hours left
    return Store.inviteInfo(t).then(function (info) {
      if (!info || typeof info.seconds_left !== 'number') return guess();
      S.linkEnds[t] = Date.now() + info.seconds_left * 1000; return t;
    }, guess);
  }
  /** True when the link has more than an hour left. */
  function linkFresh(t) { return !!t && (S.linkEnds[t] || 0) - Date.now() > HOUR; }
  function linkGone(t) { return !t || (S.linkEnds[t] || 0) <= Date.now(); }
  function untilText(t) {
    return new Date(S.linkEnds[t] || Date.now()).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  }
  function signInWays() {
    var w = C.signIn || { email: true }, ways = [];
    if (w.whatsapp) ways.push('your WhatsApp number');
    if (w.email || !ways.length) ways.push('your email');
    if (w.google) ways.push('your Google account');
    return ways.length > 1 ? ways.slice(0, -1).join(', ') + ' or ' + ways[ways.length - 1] : ways[0];
  }
  function memberInviteText(g, t) {
    return 'You are invited to join ' + g.name + ' on The AFM Church app 🙏\n' +
      'Tap the link and sign in with ' + signInWays() + '. You will see our group and our leader, and you can send prayer requests.\n' +
      'The link works until ' + untilText(t) + '.\n' + inviteUrl(t);
  }
  function leaderInviteText(g, t) {
    return 'Hello' + (g.leader_name ? ' ' + g.leader_name : '') + ', ' + C.pastor + ' has invited you to lead ' + g.name + ' on The AFM Church app. ' +
      'Tap the link and sign in with ' + signInWays() + '. You will go straight to your group. The link works until ' + untilText(t) + ':\n' + inviteUrl(t);
  }
  function shareLink(text) { return 'https://wa.me/?text=' + encodeURIComponent(text); }
  function linkBox(url, text, extra) {
    return '<div class="field"><input type="text" readonly value="' + esc(url) + '" onclick="this.select()" aria-label="Invite link"></div>' +
      '<div class="actions"><button class="btn sm blue" data-copy="' + esc(text) + '">📋 Copy invite</button>' +
      '<a class="btn sm wa" href="' + esc(shareLink(text)) + '" target="_blank" rel="noopener">💬 Send on WhatsApp</a>' + (extra || '') +
      (Store.mode === 'demo' ? '<a class="btn sm alt" href="' + esc(url) + '">▶ Try the link (preview)</a>' : '') + '</div>';
  }
  /** Fetches the group's join link when there is none or it has an hour or less left (at most once a minute). */
  function getMemberLink(gid) {
    if (linkBusy[gid] || Date.now() - (linkTried[gid] || 0) < 60000) return;
    linkBusy[gid] = true; linkTried[gid] = Date.now();
    Store.createInvite(gid, 'member').then(withEnd).then(function (t) { S.links[gid] = t; linkBusy[gid] = false; render(); }, function (e) { linkBusy[gid] = false; fail(e); });
  }
  function inviteCard(gid) {
    var g = group(gid), t = S.links[gid];
    if (!g || !(can('groups') || isLeader())) return '';
    if (!linkFresh(t)) { getMemberLink(gid); if (linkGone(t)) t = null; }
    var ms = S.members.filter(function (m) { return m.group_id === gid; }), on = ms.filter(function (m) { return m.joined_app_at; }).length;
    return '<div class="card top green"><div class="kicker">Invite your group</div>' +
      '<h3 style="font-size:1.1rem;color:var(--navy-800);margin:4px 0 2px">' + on + ' of ' + ms.length + (ms.length === 1 ? ' member is' : ' members are') + ' on the app</h3>' +
      '<p class="meta" style="margin:0 0 6px">Send this link to your group\'s WhatsApp, or to each member. When they join, they see only this group.' +
      (t ? ' It works until <b>' + esc(untilText(t)) + '</b>. After that, open this page again for a new one.' : '') + '</p>' +
      (t ? linkBox(inviteUrl(t), memberInviteText(g, t), '<button class="btn sm alt" data-reset-link="' + gid + '">New link</button>') : '<p class="meta">Making the link…</p>') + '</div>';
  }
  function sheetLeaderLink(gid) {
    var g = group(gid), t = S.leaderLinks[gid];
    if (!g) return null;
    if (!linkFresh(t)) { delete S.leaderLinks[gid]; t = null; }
    if (!t && !linkBusy['L' + gid] && Date.now() - (linkTried['L' + gid] || 0) > 60000) {
      linkBusy['L' + gid] = true; linkTried['L' + gid] = Date.now();
      Store.createInvite(gid, 'leader').then(withEnd).then(function (tok) { S.leaderLinks[gid] = tok; linkBusy['L' + gid] = false; if (S.sheet === 'leaderlink:' + gid) openSheet(S.sheet, true); },
        function (e) { linkBusy['L' + gid] = false; fail(e); });
    }
    return '<button class="back" data-open="team">‹ Team & groups</button><h2>Invite a leader</h2>' +
      '<p>For <b>' + esc(g.name) + '</b>. Send this link to ' + esc(g.leader_name || 'the leader') + '. When they open it and sign in, they become this group\'s leader and see only this group.</p>' +
      (t ? linkBox(inviteUrl(t), leaderInviteText(g, t)) : '<p class="meta">Making the link…</p>') +
      '<p class="meta">The link works once, for one person, until ' + (t ? '<b>' + esc(untilText(t)) + '</b>' : '12 hours after it is made') + '. Making a new link cancels this one.</p>';
  }
  // Coming back to the app after a while: links that ran out are replaced the next time they are shown.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !S.me) return;
    var stale = Object.keys(S.links).some(function (g) { return !linkFresh(S.links[g]); });
    Object.keys(S.leaderLinks).forEach(function (g) { if (!linkFresh(S.leaderLinks[g])) { delete S.leaderLinks[g]; stale = true; } });
    if (!stale) return;
    linkTried = {};
    if (S.sheet && /^leaderlink:/.test(S.sheet)) openSheet(S.sheet, true);
    render();
  });

  /* ---------- joining from an invite link ---------- */
  function inviteFlow(token) {
    $('nav').hidden = true; $('fab').hidden = true;
    $('hello').textContent = 'You\'re invited'; $('sub').textContent = C.church;
    $('main').innerHTML = '<p class="empty">Opening your invite…</p>';
    Store.inviteInfo(token).then(function (info) {
      if (!info || !info.valid) {
        $('main').innerHTML = '<div class="card top red" style="margin-top:16px"><h3 style="color:var(--navy-800)">This link no longer works</h3><p>Links work for 12 hours, and may have been used already or replaced by a new one. Ask ' +
          (info && info.kind === 'leader' ? 'the pastor' : 'your group leader') + ' to send you a new link.</p></div>';
        return;
      }
      var lead = info.kind === 'leader';
      $('hello').textContent = lead ? 'Lead ' + info.group : 'Join ' + info.group;
      var intro = '<div class="card top gold" style="margin-top:16px"><div class="kicker">' + (lead ? 'Group leader invite' : 'Group invite') + '</div>' +
        '<h3 style="font-size:1.25rem;color:var(--navy-800);margin:4px 0">' + esc(info.group) + '</h3>' +
        (info.tag ? '<div class="meta">' + esc(info.tag) + '</div>' : '') +
        '<p style="margin:8px 0 0">' + (lead ? C.pastor + ' has invited you to lead this group. You will see your group\'s members, new visitors and prayer requests, and invite your members.'
          : 'You are invited to join this group' + (info.leader ? ', led by ' + esc(info.leader) : '') + '. You will see your group and your leader, and you can send prayer requests.') + '</p></div>';
      function nameStep(target) {
        $('main').innerHTML = intro + '<form class="card top" id="f-join" style="margin-top:10px"><div class="field"><label for="join-name">Your name</label><input id="join-name" type="text" maxlength="80" autocomplete="name" required></div>' +
          '<button class="btn wide blue" type="submit">' + (lead ? 'Become the group leader' : 'Join the group') + '</button><div id="join-msg"></div></form>';
        $('join-name').focus();
        $('f-join').onsubmit = function (e) {
          e.preventDefault();
          var n = $('join-name').value.trim();
          if (!n) return Care.toast('Please enter your name.');
          Store.acceptInvite(token, n, target).then(function () { location.href = appUrl(); },
            function (err) { $('join-msg').innerHTML = '<div class="banner bad">' + esc(Care.errText(err)) + '</div>'; });
        };
      }
      // only the pastor or the PA type the app's code before joining; everyone else goes straight on
      function secondStepFirst(then) {
        return Promise.all([Store.twoStep(), Store.me()]).then(function (r) {
          if (r[0].factor && r[1] && r[1].kind === 'second_step') return twoStepCode(r[0].factor, then);
          then();
        }, function () { then(); });
      }
      Store.session().then(function (session) {
        if (session && Store.mode !== 'demo') { $('signout').hidden = false; return secondStepFirst(nameStep); }
        signInScreen({ intro: intro, onDone: function (target) { secondStepFirst(function () { nameStep(target); }); } });
      });
    }, fail);
  }

  /* ---------- members' own app ---------- */
  function loadMember() {
    var gs = S.me.groups || [{ group_id: S.me.group_id }];
    if (!S.groupId || !gs.some(function (g) { return g.group_id === S.groupId; })) S.groupId = gs[0].group_id;
    Promise.all(gs.map(function (g) { return Store.groupView(g.group_id); }).concat([Store.myPrayers(), Store.groups(), Store.myAttendance(S.groupId), Store.programs(), Store.myMissed().catch(function () { return []; })])).then(function (r) {
      S.missed = r[gs.length + 4] || [];
      S.mview = {}; gs.forEach(function (g, i) { S.mview[g.group_id] = r[i]; });
      S.myPrayers = r[gs.length]; S.groups = r[gs.length + 1]; S.myAtt = r[gs.length + 2]; S.programs = r[gs.length + 3] || [];
      var ml = S.missedLink; S.missedLink = null;
      setTimeout(function () { askMissed(ml); }, 300);
      S.loaded = true;
      if (Store.mode === 'demo') demoRoles();
      render();
    }, fail);
  }
  /* ---------- monthly reports ---------- */
  function lastMonth() { var n = new Date(); return Care.ymd(new Date(n.getFullYear(), n.getMonth() - 1, 1)); }
  function monthLabel(mo) { return Care.parse(mo).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
  function reportOf(gid, mo) { return (S.reports || []).filter(function (r) { return r.group_id === gid && String(r.month).slice(0, 10) === mo; })[0]; }
  /** The month's figures for a group, worked out from what the app already knows. */
  function monthFigures(gid, mo) {
    var p = Care.parse(mo), end = Care.ymd(new Date(p.getFullYear(), p.getMonth() + 1, 0)), t = Care.today(), last = end < t ? end : t;
    var gm = S.members.filter(function (m) { return m.group_id === gid; }), inMonth = function (d) { return d >= mo && d <= end; };
    var services = {};
    [['sunday', 0], ['tuesday', 2], ['friday', 5]].forEach(function (k) {
      var counts = [];
      for (var d = mo; d <= last; d = Care.addDays(d, 1)) if (Care.parse(d).getDay() === k[1]) {
        var c = gm.filter(function (m) { return attended(m.id, d, k[0]); }).length;
        if (c) counts.push(c);
      }
      services[k[0]] = { held: counts.length, avg: counts.length ? Math.round(counts.reduce(function (a, b) { return a + b; }, 0) / counts.length) : 0 };
    });
    var vs = S.visitors.filter(function (v) { return v.assigned_to === gid && inMonth(day(v.created_at)); });
    var ps = S.prayers.filter(function (x) { return x.assigned_to === gid && !x.to_pastor && inMonth(day(x.created_at)); });
    var reasons = Object.keys(S.absMap || {}).filter(function (k) { var a = S.absMap[k]; return inMonth(a.seen_on) && gm.some(function (m) { return m.id === a.member_id; }); }).length;
    return {
      members: gm.filter(function (m) { return (m.joined_at || day(m.created_at)) <= end; }).length,
      new_members: gm.filter(function (m) { return inMonth(m.joined_at || day(m.created_at)); }).length,
      on_app: gm.filter(function (m) { return m.joined_app_at; }).length,
      away: gm.filter(isAway).length,
      services: services, visitors: vs.length, contacted_on_time: vs.filter(function (v) { return v.reached_at && v.due && v.reached_at <= v.due; }).length,
      joined: vs.filter(function (v) { return v.status === 'joined'; }).length, reasons: reasons, prayers: ps.length, prayed: ps.filter(function (x) { return x.status === 'prayed'; }).length
    };
  }
  function figuresTable(f) {
    var sv = f.services || {}, row = function (label, v) { return '<tr><td>' + label + '</td><td class="n"><b>' + v + '</b></td></tr>'; };
    var svc = function (k, label) { var x = sv[k] || {}; return row(label, x.held ? x.avg + ' <span class="meta">average, ' + x.held + ' service' + (x.held === 1 ? '' : 's') + ' marked</span>' : '<span class="meta">not marked</span>'); };
    return '<div class="card"><table class="table"><tbody>' + row('Members at the end of the month', f.members) + row('New members', f.new_members) +
      (f.on_app != null ? row('On the app', f.on_app) : '') + svc('sunday', 'Sunday service') + svc('tuesday', 'Time with the Rabbi') + svc('friday', 'Friday Miracle Service') +
      row('New visitors given to the group', f.visitors) + row('Contacted on time', f.contacted_on_time) + row('Visitors who joined', f.joined) +
      row('Members who said why they missed', f.reasons) + row('Prayer requests', f.prayers + (f.prayers ? ' <span class="meta">(' + f.prayed + ' prayed for)</span>' : '')) +
      (f.away != null ? row('Away ' + C.awayWeeks + '+ weeks (at sending)', f.away) : '') + '</tbody></table></div>';
  }
  function reportDueCard() {
    if (!isLeader()) return '';
    var mo = lastMonth(), r = reportOf(S.me.group_id, mo);
    if (r) return '<p class="meta" style="margin:8px 0 0">📝 Your ' + esc(monthLabel(mo)) + ' report was sent to the pastor · <button class="back" data-open="report:' + mo + '" style="font-size:inherit;padding:0">View or update</button></p>';
    return '<div class="card top gold"><div class="name">📝 Your ' + esc(monthLabel(mo)) + ' report is due</div><div class="meta">The figures for ' + esc(groupName(S.me.group_id)) +
      ' are ready. Add a few words on how the month went, then send it to the pastor.</div><div class="actions" style="margin-bottom:0"><button class="btn sm blue" data-open="report:' + mo + '">Write the report</button></div></div>';
  }
  function sheetReport(mo) {
    if (!isLeader() || !/^\d{4}-\d\d-01$/.test(mo)) return null;
    var gid = S.me.group_id, r = reportOf(gid, mo), f = monthFigures(gid, mo);
    var prev = []; for (var i = 1; i <= 6; i++) { var n = Care.parse(lastMonth()); prev.push(Care.ymd(new Date(n.getFullYear(), n.getMonth() + 1 - i, 1))); }
    return '<div class="kicker" style="margin-top:6px">Monthly report</div><h2>' + esc(groupName(gid)) + ', ' + esc(monthLabel(mo)) + '</h2>' +
      '<div class="chips">' + prev.map(function (m) { return '<button class="chip" data-open="report:' + m + '" aria-pressed="' + (m === mo) + '">' + esc(Care.parse(m).toLocaleDateString('en-GB', { month: 'short' })) + (reportOf(gid, m) ? ' ✓' : '') + '</button>'; }).join('') + '</div>' +
      (r ? '<div class="banner ok">Sent to the pastor on ' + Care.fmt(day(r.sent_at)) + '. You can update it and send again.</div>' : '') +
      '<h2 class="sec">The figures</h2><p class="meta" style="margin-top:-4px">Worked out by the app from attendance, visitors and prayer requests.</p>' + figuresTable(f) +
      '<h2 class="sec">In your words</h2><form data-report="' + mo + '">' +
      '<div class="field"><label for="rp-high">How did the month go? Highlights and testimonies</label><textarea id="rp-high" maxlength="1500">' + esc(r ? r.highlights : '') + '</textarea></div>' +
      '<div class="field"><label for="rp-needs">Challenges or needs</label><textarea id="rp-needs" maxlength="1500">' + esc(r ? r.needs : '') + '</textarea></div>' +
      '<div class="field"><label for="rp-prayer">Prayer points for the group</label><textarea id="rp-prayer" maxlength="1500">' + esc(r ? r.prayer : '') + '</textarea></div>' +
      '<button class="btn blue" type="submit">' + (r ? 'Update and send again' : 'Send to the pastor') + '</button></form>';
  }
  /** The pastor's (and a PA's) list: who has sent, month by month. */
  function sheetReports() {
    if (!can('groups')) return null;
    var mo = S.repMonth || lastMonth(), months = [];
    for (var i = 0; i < 6; i++) { var n = Care.parse(lastMonth()); months.push(Care.ymd(new Date(n.getFullYear(), n.getMonth() - i, 1))); }
    var sent = S.groups.filter(function (g) { return reportOf(g.id, mo); }).length;
    return '<h2>Monthly reports</h2><p class="meta">Each group leader sends a report at the start of the month: the app\'s figures plus their own words.</p>' +
      '<div class="chips">' + months.map(function (m) { return '<button class="chip" data-repmonth="' + m + '" aria-pressed="' + (m === mo) + '">' + esc(monthLabel(m)) + '</button>'; }).join('') + '</div>' +
      '<p><b>' + sent + ' of ' + S.groups.length + '</b> groups have sent their ' + esc(monthLabel(mo)) + ' report.</p>' +
      S.groups.map(function (g) {
        var r = reportOf(g.id, mo);
        return '<div class="card' + (r ? ' tap' : '') + '"' + (r ? ' data-open="rview:' + r.id + '"' : '') + '><div class="row"><div class="grow"><div class="name">' + esc(g.name) + '</div><div class="meta">' + esc(g.leader_name || '') +
          (r ? ' · sent ' + Care.fmt(day(r.sent_at)) : '') + '</div></div>' + (r ? '<span class="pill reached">Sent · Read ›</span>' : '<span class="pill new">Not yet</span>') + '</div></div>';
      }).join('');
  }
  function sheetReportView(id) {
    var r = (S.reports || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return null;
    var para = function (label, txt) { return txt ? '<h2 class="sec">' + label + '</h2><div class="card"><p style="margin:0;white-space:pre-wrap">' + esc(txt) + '</p></div>' : ''; };
    return '<button class="back" data-open="reports">‹ Monthly reports</button><div class="kicker" style="margin-top:6px">Monthly report</div><h2>' + esc(groupName(r.group_id)) + ', ' + esc(monthLabel(String(r.month).slice(0, 10))) + '</h2>' +
      '<p class="meta">Sent by ' + esc(r.sent_by || 'the leader') + ' on ' + Care.fmt(day(r.sent_at)) + '</p>' +
      para('Highlights and testimonies', r.highlights) + para('Challenges or needs', r.needs) + para('Prayer points', r.prayer) +
      '<h2 class="sec">The figures</h2>' + figuresTable(r.figures || {});
  }

  /* ---------- "we missed you" ---------- */
  function missedId(x) { return x.kind + '|' + x.seen_on + '|' + (x.program_id || ''); }
  function dismissed() { try { return JSON.parse(localStorage.getItem('care-missed-later') || '{}'); } catch (e) { return {}; } }
  /** After a service a member wasn't marked present at, ask them once (or when they tap the notification). */
  function askMissed(id) {
    if (!isMember() || S.sheet) return;
    var list = S.missed || [], d = dismissed();
    var x = id ? list.filter(function (y) { return missedId(y) === id; })[0] : list.filter(function (y) { return !d[missedId(y)]; })[0];
    if (id && !x) return Care.toast('Thank you, you\'ve already answered for that service. 🙏');
    if (x) openSheet('missed:' + missedId(x));
  }
  function sheetMissed(id) {
    var x = (S.missed || []).filter(function (y) { return missedId(y) === id; })[0];
    if (!x) return null;
    var when = Care.parse(x.seen_on).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    return '<div class="kicker" style="margin-top:6px">We missed you 💛</div><h2>' + esc(x.label) + '</h2><p class="meta" style="margin-top:2px">' + esc(when) + '</p>' +
      '<p>We didn\'t see you marked present. We care about you, and your leader would love to know how you are.</p>' +
      '<div class="actions"><button class="btn green" data-was="' + esc(id) + '">✓ I was there (I forgot to mark)</button></div>' +
      '<h2 class="sec">I couldn\'t come</h2><form data-absent="' + esc(id) + '"><div class="chips" style="flex-wrap:wrap">' + REASONS.map(function (r, i) {
        return '<label class="chip"><input type="radio" name="why" value="' + r[0] + '"' + (i === 0 ? ' required' : '') + ' style="margin-right:6px">' + r[1] + '</label>';
      }).join('') + '</div><div class="field"><label for="why-note">Anything else? (optional, only your leader and the pastor see it)</label><textarea id="why-note" maxlength="300" placeholder="e.g. My child was unwell. Please pray for us."></textarea></div>' +
      '<button class="btn blue" type="submit">Send to my leader</button></form>' +
      '<div class="actions" style="margin-top:14px"><button class="back" data-later="' + esc(id) + '">Not now</button></div>';
  }
  function viewMemberHome() {
    var v = S.mview[S.groupId], g = v.group, ppl = v.people || [], h = '';
    var gs = S.me.groups || [];
    if (gs.length > 1) h += '<div class="chips">' + gs.map(function (x) { return '<button class="chip" data-mg="' + x.group_id + '" aria-pressed="' + (x.group_id === S.groupId) + '">' + esc(groupName(x.group_id)) + '</button>'; }).join('') + '</div>';
    h += '<div class="card top gold" style="margin-top:12px">' + (g.tag ? '<div class="kicker">' + esc(g.tag) + '</div>' : '<div class="kicker">My group</div>') +
      '<h3 style="font-size:1.35rem;color:var(--navy-800);margin:4px 0 2px">' + esc(g.name) + '</h3>' +
      '<div class="meta">Leader: <b>' + esc(g.leader_name || 'not set yet') + '</b></div>' +
      '<div class="actions">' + (v.leader_phone ? '<a class="btn sm wa" href="' + esc(Care.waLink(v.leader_phone, 'Hello ' + (g.leader_name || '') + ', this is ' + S.me.name + ' from ' + g.name + '.')) + '" target="_blank" rel="noopener">💬 Message my leader</a>' : '') +
      '<button class="btn sm blue" data-tab="prayer">🙏 Send a prayer request</button></div></div>';
    h += pushCard();
    h += checkinCard();
    var on = ppl.filter(function (p) { return p.on_app; }).length;
    h += '<h2 class="sec">Our group</h2><p class="meta" style="margin-top:-4px">' + ppl.length + ' members · ' + on + ' on the app</p>' +
      '<div class="card">' + ppl.map(function (p) {
        return '<div class="row" style="padding:5px 0">' + avatar(p.name) + '<div class="grow name">' + esc(p.name) + '</div>' + (p.on_app ? '<span class="pill reached">📱 On the app</span>' : '') + '</div>';
      }).join('') + '</div>';
    var soon = (S.programs || []).filter(function (p) { return p.ends_on >= Care.today(); });
    if (soon.length) h += '<h2 class="sec">Coming up</h2>' + soon.map(function (p) {
      return '<div class="card top gold"><div class="row"><div class="grow"><div class="name">' + esc(p.title) + '</div><div class="meta">' + esc(progWhen(p)) + (p.place ? ' · ' + esc(p.place) : '') + '</div>' +
        (p.details ? '<p class="meta" style="margin:4px 0 0">' + esc(p.details) + '</p>' : '') + '</div>' + progPill(p) + '</div></div>';
    }).join('');
    h += '<h2 class="sec">Church</h2><div class="card">' + C.services.map(function (x) {
      return '<div class="row" style="padding:4px 0"><b style="font-family:var(--serif);color:var(--navy-800);width:40px">' + esc(x.day) + '</b><div class="grow"><div class="name">' + esc(x.what) + '</div><div class="meta">' + esc(x.when) + ' GMT · ' + esc(x.where) + '</div></div></div>';
    }).join('') + '<div class="actions"><a class="btn sm blue" href="' + esc(C.links.playStore) + '" target="_blank" rel="noopener">📱 AFM HUB app</a><a class="btn sm alt" href="' + esc(C.links.website) + '" target="_blank" rel="noopener">⛪ Website</a></div></div>';
    return h;
  }
  function checkinCard() {
    var t = Care.today(), dow = new Date().getDay(), opts = [];
    for (var back = 0; back <= 2; back++) {
      var d = Care.addDays(t, -back), w = (dow - back + 7) % 7, when = back === 0 ? 'today' : back === 1 ? 'yesterday' : Care.parse(d).toLocaleDateString('en-GB', { weekday: 'long' });
      if (w === 0) { opts.push(['sunday', d, 'Sunday service, ' + when]); opts.push(['online', d, 'Online prayer, ' + when]); }
      if (w === 2) opts.push(['tuesday', d, 'Time with the Rabbi, ' + when]);
      if (w === 5) opts.push(['friday', d, 'Friday Miracle Service, ' + when]);
      (S.programs || []).forEach(function (p) { if (d >= p.starts_on && d <= p.ends_on) opts.push(['special', d, p.title + ', ' + when, p.id]); });
    }
    opts.push(['meeting', t, 'Group meeting, today']);
    var mine = {}; (S.myAtt || []).forEach(function (a) { mine[a.seen_on + '|' + a.kind + '|' + (a.program_id || '')] = a; });
    var suns = lastSundays(8), came = suns.filter(function (d) { return mine[d + '|sunday|']; }).length;
    return '<div class="card top green"><div class="kicker">Were you in church?</div><p class="meta" style="margin:4px 0 8px">Tap to let your leader know you were there.</p>' +
      '<div class="actions" style="margin:0">' + opts.map(function (o) {
        var a = mine[o[1] + '|' + o[0] + '|' + (o[3] || '')];
        return '<button class="btn sm ' + (a ? 'on' : 'alt') + '" data-checkin="' + o[0] + '|' + o[1] + '|' + (a ? (a.by_self ? 'undo' : 'leader') : 'here') + '|' + (o[3] || '') + '">' + (a ? '✓ ' : '') + esc(o[2]) + '</button>';
      }).join('') + '</div><p class="meta" style="margin:8px 0 0">You came to <b>' + came + ' of the last 8</b> Sunday services.</p></div>';
  }
  function viewMemberPrayer() {
    var v = S.mview[S.groupId], g = v.group;
    var h = '<form class="card top" data-mprayer style="margin-top:12px"><div class="kicker">Prayer request</div>' +
      '<div class="field"><label for="mp-body">What can we pray with you about?</label><textarea id="mp-body" maxlength="1000" required></textarea></div>' +
      '<div class="field"><label for="mp-to">Who should read it?</label><select id="mp-to"><option value="leader">My group leader' + (g.leader_name ? ', ' + esc(g.leader_name) : '') + '</option>' +
      '<option value="pastor">🔒 ' + esc(C.pastor.replace(' D.D', '')) + ' (the pastor) only</option></select></div>' +
      '<button class="btn blue" type="submit">Send</button></form>';
    var mine = S.myPrayers || [];
    h += '<h2 class="sec">My prayer requests</h2>' + (mine.length ? mine.map(function (p) {
      return '<div class="card top ' + (p.to_pastor ? 'gold' : 'sky') + '"><div class="row"><div class="meta grow">' + Care.fmt(day(p.created_at)) + ' · ' + (p.to_pastor ? '🔒 To the pastor' : 'To my leader') + '</div>' +
        (p.status === 'prayed' ? '<span class="pill reached">Prayed for 🙏</span>' : '<span class="pill new">Received</span>') + '</div><p style="margin:6px 0 0;white-space:pre-wrap">' + esc(p.body) + '</p></div>';
    }).join('') : '<div class="card empty">Your prayer requests will show here, with a note when they have been prayed for.</div>');
    return h;
  }

  /* ---------- groups ---------- */
  function viewGroups() {
    var gid = S.groupId || (S.groups[0] && S.groups[0].id);
    S.groupId = gid;
    var g = group(gid), h = '';
    if (!isLeader()) h += '<div class="chips">' + S.groups.map(function (x) { return '<button class="chip" data-g="' + x.id + '" aria-pressed="' + (x.id === gid) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>';
    h += '<div class="card top gold">' + (g.tag ? '<div class="kicker">' + esc(g.tag) + '</div>' : '') + '<h3 style="font-size:1.4rem;color:var(--navy-800);margin-top:4px">' + esc(g.name) + '</h3><div class="meta">Leader: ' + esc(g.leader_name) + '</div></div>';
    var ms = S.members.filter(function (m) { return m.group_id === gid; });
    h += inviteCard(gid);
    if (!S.kind) { S.kind = defaultKind(); S.day = serviceDay(S.kind); }
    var prog = S.kind === 'special' ? (program(S.progId) || pastPrograms()[0]) : null, pid = prog ? prog.id : null;
    if (prog) S.progId = pid;
    h += '<h2 class="sec">Attendance</h2><div class="chips">' + KINDS.map(function (k) { return '<button class="chip" data-kind="' + k[0] + '" aria-pressed="' + (S.kind === k[0]) + '">' + k[1] + '</button>'; }).join('') + '</div>';
    if (S.kind === 'special') {
      if (!prog) return h + '<div class="card empty">No special programs yet. ' + (can('programs') ? 'Add one under Special programs on Home.' : 'The pastor adds them.') + '</div>';
      var pdays = progDays(prog);
      if (pdays.indexOf(S.day) < 0) S.day = pdays[pdays.length - 1];
      h += '<div class="field"><label for="prog">Program</label><select id="prog">' + pastPrograms().map(function (p) { return '<option value="' + p.id + '"' + (p.id === pid ? ' selected' : '') + '>' + esc(p.title + ' · ' + Care.fmt(p.starts_on)) + '</option>'; }).join('') + '</select></div>' +
        (pdays.length > 1 ? '<div class="chips">' + pdays.map(function (d, i) { return '<button class="chip" data-pday="' + d + '" aria-pressed="' + (d === S.day) + '">Day ' + (i + 1) + ' · ' + Care.fmt(d) + '</button>'; }).join('') + '</div>' : '');
    } else {
      h += '<div class="field"><label for="day">Date of the ' + esc(kindPhrase(S.kind)) + '</label><input type="date" id="day" value="' + S.day + '" max="' + Care.today() + '"></div>';
    }
    var here = ms.filter(function (m) { return attended(m.id, S.day, S.kind, pid); }).length;
    h += '<p class="meta"><b>' + here + ' of ' + ms.length + '</b> came to ' + (prog ? esc(prog.title) : (S.kind === 'tuesday' ? '' : 'the ') + esc(kindPhrase(S.kind))) + ' on ' + Care.fmt(S.day) + '. Tap “Present” for each person. Tap a name to edit.</p>';
    if (!ms.length) return h + '<div class="card empty">No members yet. Tap “+ Add member”, or share the join link above.</div>';
    return h + ms.map(function (m) {
      var a = attended(m.id, S.day, S.kind, pid), w = weeksAway(m);
      return '<div class="card"><div class="row">' + avatar(m.name) + '<div class="grow tap" data-open="member:' + m.id + '" style="cursor:pointer"><div class="name">' + esc(m.name) + '</div>' +
        '<div class="meta">' + (m.joined_app_at ? '<span class="pill reached">📱 On the app</span> ' : (m.phone && linkFresh(S.links[m.group_id]) ? '<a class="pill new" href="' + esc(Care.waLink(m.phone, 'Hello ' + Care.first(m.name) + '! ' + memberInviteText(group(m.group_id), S.links[m.group_id]))) + '" target="_blank" rel="noopener">💬 Invite to the app</a> ' : '')) +
        statsText(m) + (w >= C.awayWeeks ? ' · <b style="color:var(--red)">away ' + w + ' weeks</b>' : '') + '</div></div>' +
        '<div style="text-align:right"><button class="btn sm ' + (a ? 'on' : 'alt') + '" data-present="' + m.id + '" aria-pressed="' + !!a + '">' + (a ? '✓ Present' : 'Present') + '</button>' +
        (a && a.by_self ? '<div class="meta" style="margin-top:3px">said they came</div>' : '') + '</div></div></div>';
    }).join('');
  }
  function viewAway() {
    var fk = S.fKind || 'sunday', label = { sunday: 'Sunday', tuesday: 'Tuesday', friday: 'Friday' }[fk];
    var suns = lastServices(fk, 4), d = S.missDay || suns[0];
    var pool = S.members.filter(function (m) { return (m.joined_at || '2000-01-01') <= d; });
    var missed = pool.filter(function (m) { return !attended(m.id, d, fk); }).sort(function (a, b) { return sundayStats(b, fk).row - sundayStats(a, fk).row; });
    var h = '<h2 class="sec">Who missed a service</h2><div class="chips">' + [['sunday', 'Sunday service'], ['tuesday', 'Time with the Rabbi'], ['friday', 'Friday Miracle']].map(function (k) {
      return '<button class="chip" data-fkind="' + k[0] + '" aria-pressed="' + (fk === k[0]) + '">' + k[1] + '</button>';
    }).join('') + '</div><div class="chips">' + suns.map(function (x, i) {
      return '<button class="chip" data-miss="' + x + '" aria-pressed="' + (x === d) + '">' + (i === 0 ? 'Last ' + label : Care.fmt(x)) + '</button>';
    }).join('') + '</div>';
    if (!pool.length) h += '<div class="card empty">No members on the list yet.</div>';
    else if (!missed.length) h += '<div class="card empty">Everyone came on ' + Care.fmt(d) + '. 🙌</div>';
    else {
      h += '<p class="meta" style="margin-top:-4px">' + missed.length + ' of ' + pool.length + ' were not marked present on ' + Care.fmt(d) + '. A kind message is ready in WhatsApp.</p>';
      h += missed.map(function (m) {
        return '<div class="card top ' + (sundayStats(m, fk).row >= 2 ? 'red' : 'gold') + '"><div class="row">' + avatar(m.name) + '<div class="grow"><div class="name">' + esc(m.name) + '</div>' +
          '<div class="meta">' + (!isLeader() ? esc(groupName(m.group_id)) + ' · ' : '') + statsText(m, fk) + '</div>' + (absence(m.id, d, fk) ? '<div class="meta">' + reasonLine(absence(m.id, d, fk)) + '</div>' : '') + '</div></div>' +
          '<div class="actions">' + (contactButtons(m.phone, missedMsg(m, d, fk)) || '<span class="meta">No number saved.</span>') + '</div></div>';
      }).join('');
    }
    var list = S.members.filter(isAway).sort(function (a, b) { return weeksAway(b) - weeksAway(a); });
    h += '<h2 class="sec">Away ' + C.awayWeeks + '+ weeks</h2>';
    if (!list.length) return h + '<div class="card empty">Everyone has been seen in the last ' + C.awayWeeks + ' weeks. 🙌</div>';
    return h + list.map(function (m) {
      return '<div class="card top gold"><div class="row">' + avatar(m.name) + '<div class="grow"><div class="name">' + esc(m.name) + '</div>' +
        '<div class="meta">' + (!isLeader() ? esc(groupName(m.group_id)) + ' · ' : '') + 'away ' + weeksAway(m) + ' weeks' + (m.last_seen ? ' · last seen ' + Care.fmt(m.last_seen) : '') + '</div></div></div>' +
        '<div class="actions">' + (contactButtons(m.phone, awayMsg(m)) || '<span class="meta">No number saved.</span>') + '</div></div>';
    }).join('');
  }

  function sheetMember(id) {
    var m = id ? S.members.filter(function (x) { return x.id === id; })[0] : null;
    if (id && !m) return null;
    var gid = m ? m.group_id : S.groupId;
    return '<h2>' + (m ? esc(m.name) : 'Add a member') + '</h2>' +
      (m ? '<div class="actions">' + contactButtons(m.phone, isAway(m) ? awayMsg(m) : '') + '</div>' : '') +
      '<form data-member="' + (m ? m.id : '') + '">' +
      '<div class="field"><label for="m-name">Name</label><input id="m-name" type="text" maxlength="80" required value="' + esc(m ? m.name : '') + '"></div>' +
      '<div class="field"><label for="m-phone">WhatsApp number</label><input id="m-phone" type="tel" inputmode="tel" maxlength="20" value="' + esc(m ? m.phone : '') + '"></div>' +
      (can('groups') ? '<div class="field"><label for="m-group">Group</label><select id="m-group">' + groupOptions(gid) + '</select></div>' : '<input type="hidden" id="m-group" value="' + gid + '">') +
      '<div class="field"><label for="m-joined">When they joined the church</label><input id="m-joined" type="date" max="' + Care.today() + '" value="' + esc(m ? m.joined_at || day(m.created_at) : Care.today()) + '">' +
      '<div class="meta" style="margin-top:3px">For someone who has been in the church a while, pick roughly when they joined, so the growth figures stay right.</div></div>' +
      (m ? '' : '<label class="check"><input type="checkbox" id="m-consent"><span>They agreed to the church keeping these details and contacting them on WhatsApp.</span></label>') +
      '<div class="actions"><button class="btn" type="submit">' + (m ? 'Save' : 'Add to ' + esc(groupName(gid))) + '</button></div></form>' +
      (m ? '<div class="actions" style="margin-top:18px"><button class="btn sm danger" data-del-member="' + m.id + '">Remove from the list</button></div>' : '');
  }

  /* ---------- growth ---------- */
  function monthKey(d) { return String(d).slice(0, 7); }
  function monthName(k, long) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-GB', long ? { month: 'long', year: 'numeric' } : { month: 'short' }); }
  function pct(a, b) { return b ? Math.round(a / b * 100) + '%' : '–'; }
  function avg(list) { return list.length ? Math.round(list.reduce(function (a, b) { return a + b; }, 0) / list.length) : 0; }
  /** Works out every figure from the numbers-only data the database gives (the whole church, or one group). */
  function growthStats(d, onlyGroup) {
    var t = d.today || Care.today(), keep = function (g) { return !onlyGroup || g === onlyGroup; };
    var ms = d.members.filter(function (x) { return keep(x[0]); }).map(function (x, i) { return { g: x[0], joined: x[1] || t, app: x[2], seen: x[3], who: x[4] || 'row' + i }; });
    var vs = d.visitors.filter(function (x) { return keep(x[0]); }).map(function (x) { return { g: x[0], made: x[1], status: x[2], due: x[3], reached: x[4] }; });
    var ps = d.prayers.filter(function (x) { return keep(x[0]); }).map(function (x) { return { pastor: x[1], made: x[2], status: x[3] }; });
    var sun = {};
    if (!onlyGroup && d.people_attendance) d.people_attendance.forEach(function (a) { if (a[1] === 'sunday') sun[a[0]] = a[2]; });
    else d.attendance.forEach(function (a) { if (a[2] === 'sunday' && keep(a[0])) sun[a[1]] = (sun[a[1]] || 0) + a[3]; });
    if (!onlyGroup) { var seenP = {}; ms = ms.sort(function (a, b) { return a.joined < b.joined ? -1 : 1; }).filter(function (m) { if (seenP[m.who]) return false; seenP[m.who] = 1; return true; }); }
    var months = [], n0 = Care.parse(t);
    for (var i = 11; i >= 0; i--) months.push(Care.ymd(new Date(n0.getFullYear(), n0.getMonth() - i, 1)).slice(0, 7));
    var sundays = [], s0 = Care.addDays(t, -n0.getDay());
    for (var k = 11; k >= 0; k--) sundays.push(Care.addDays(s0, -7 * k));
    function onTime(v) { return v.reached && v.due && v.reached <= v.due; }
    var byMonth = months.map(function (mk) {
      var vm = vs.filter(function (v) { return monthKey(v.made) === mk; });
      var suns = Object.keys(sun).filter(function (x) { return monthKey(x) === mk; }).map(function (x) { return sun[x]; });
      return { key: mk, total: ms.filter(function (m) { return monthKey(m.joined) <= mk; }).length, added: ms.filter(function (m) { return monthKey(m.joined) === mk; }).length,
        visitors: vm.length, joined: vm.filter(function (v) { return v.status === 'joined'; }).length,
        contacted: vm.filter(function (v) { return v.reached; }).length, onTime: vm.filter(onTime).length, sunday: avg(suns) };
    });
    var d30 = Care.addDays(t, -30), d90 = Care.addDays(t, -90), v90 = vs.filter(function (v) { return v.made >= d90; });
    var reached = vs.filter(function (v) { return v.reached; });
    var last4 = sundays.slice(-4).map(function (x) { return sun[x] || 0; }).filter(function (n) { return n > 0; });
    return {
      members: ms.length, newMembers: ms.filter(function (m) { return m.joined >= d30; }).length,
      prevNew: ms.filter(function (m) { return m.joined >= Care.addDays(t, -60) && m.joined < d30; }).length,
      onApp: ms.filter(function (m) { return m.app; }).length,
      away: ms.filter(function (m) { return Math.floor(Care.daysBetween(m.seen || m.joined, t) / 7) >= C.awayWeeks; }).length,
      visitors30: vs.filter(function (v) { return v.made >= d30; }).length, visitors90: v90.length,
      joined90: v90.filter(function (v) { return v.status === 'joined'; }).length,
      onTime90: v90.filter(onTime).length, late90: v90.filter(function (v) { return v.reached && !onTime(v); }).length,
      waiting: vs.filter(function (v) { return v.status === 'new'; }).length,
      overdue: vs.filter(function (v) { return v.status === 'new' && v.due && v.due < t; }).length,
      daysToContact: reached.length ? (reached.reduce(function (a, v) { return a + Math.max(0, Care.daysBetween(v.made, v.reached)); }, 0) / reached.length).toFixed(1) : null,
      sundayAvg: avg(last4), prayers90: ps.filter(function (p) { return p.made >= d90; }).length,
      prayed90: ps.filter(function (p) { return p.made >= d90 && p.status === 'prayed'; }).length,
      byMonth: byMonth, sundays: sundays.map(function (x) { return { day: x, n: sun[x] || 0 }; })
    };
  }
  /** A single-series bar chart: one blue, 4px rounded tops, tap a bar to read its value. */
  function bars(items, label) {
    var max = Math.max.apply(null, items.map(function (x) { return x.v; }).concat([1]));
    return '<div class="chart" role="img" aria-label="' + esc(label) + '"><div class="bars">' + items.map(function (x, i) {
      var last = i === items.length - 1;
      return '<button class="barcol" data-tip="' + esc(x.tip) + '" aria-label="' + esc(x.tip) + '">' + (last ? '<span class="barval">' + x.v + '</span>' : '') +
        '<span class="bar' + (last ? ' now' : '') + '" style="height:' + (x.v ? Math.max(3, x.v / max * 100) : 0) + '%"></span></button>';
    }).join('') + '</div><div class="barlabels">' + items.map(function (x, i) { return '<span>' + (i % 2 === items.length % 2 || i === items.length - 1 ? esc(x.short) : '') + '</span>'; }).join('') + '</div></div>';
  }
  function viewGrowth() {
    var d = S.growth;
    if (!d) return '<div class="card empty">The growth figures couldn\'t load. Pull down to refresh, or try again in a moment.</div>';
    var church = d.scope === 'church', gsel = church && S.growthGroup ? S.growthGroup : null, st = growthStats(d, gsel), h = '';
    if (church) h += '<div class="chips"><button class="chip" data-gg="" aria-pressed="' + !gsel + '">Whole church</button>' + S.groups.map(function (g) {
      return '<button class="chip" data-gg="' + g.id + '" aria-pressed="' + (gsel === g.id) + '">' + esc(g.name) + '</button>'; }).join('') + '</div>';
    h += '<p class="meta" style="margin:0">' + (gsel || !church ? 'Figures for <b>' + esc(groupName(gsel || d.group)) + '</b>' : 'Figures for <b>the whole church</b>') +
      '. They update by themselves as people are added and marked present. Numbers only: no names or prayer words.</p>';
        h += '<div class="tiles">' +
      tile(st.members, 'Members on the list') +
      tile('+' + st.newMembers, 'New members, last 30 days (' + st.prevNew + ' in the 30 days before)') +
      tile(st.visitors30, 'Visitors, last 30 days') +
      tile(pct(st.joined90, st.visitors90), 'Visitors who joined a group (last 90 days)') +
      tile(pct(st.onTime90, st.visitors90), 'Visitors contacted on time (last 90 days)') +
      tile(st.sundayAvg || '–', 'Average Sunday attendance (last 4)') +
      tile(pct(st.onApp, st.members), 'Members on the app (' + st.onApp + ')') +
      tile(st.away, 'Away ' + C.awayWeeks + '+ weeks', st.away) + '</div>';
    var first = st.byMonth[0], lastM = st.byMonth[11], grew = lastM.total - (first.total - first.added);
    h += '<h2 class="sec">Members on the list</h2><p class="meta" style="margin-top:-4px">At the end of each month · <b>' + (grew >= 0 ? '+' : '') + grew + '</b> in the last 12 months</p>' +
      '<div class="card">' + bars(st.byMonth.map(function (m) { return { v: m.total, short: monthName(m.key), tip: monthName(m.key, true) + ': ' + m.total + ' members (' + m.added + ' new)' }; }), 'Members on the list at the end of each month') + '</div>';
    h += '<h2 class="sec">Sunday attendance</h2><p class="meta" style="margin-top:-4px">People marked present, last 12 Sundays</p>' +
      '<div class="card">' + bars(st.sundays.map(function (x) { return { v: x.n, short: Care.fmt(x.day), tip: Care.fmt(x.day) + ': ' + x.n + ' present' }; }), 'People at church on each of the last 12 Sundays') + '</div>';
    h += '<h2 class="sec">Visitors and follow-up</h2><div class="card"><table class="table"><tbody>' +
      '<tr><td>Visitors in the last 90 days</td><td class="n"><b>' + st.visitors90 + '</b></td></tr>' +
      '<tr><td>Contacted within ' + C.followDays + ' days</td><td class="n"><b>' + st.onTime90 + '</b></td></tr>' +
      '<tr><td>Contacted, but late</td><td class="n"><b>' + st.late90 + '</b></td></tr>' +
      '<tr><td>Joined a group</td><td class="n"><b>' + st.joined90 + '</b></td></tr>' +
      '<tr><td>Still to contact now</td><td class="n"><b>' + st.waiting + '</b>' + (st.overdue ? ' <span class="pill overdue">' + st.overdue + ' overdue</span>' : '') + '</td></tr>' +
      '<tr><td>Average time to first contact</td><td class="n"><b>' + (st.daysToContact !== null ? st.daysToContact + ' days' : '–') + '</b></td></tr>' +
      '<tr><td>Prayer requests in the last 90 days</td><td class="n"><b>' + st.prayers90 + '</b> · ' + st.prayed90 + ' prayed for</td></tr></tbody></table></div>';
    h += '<h2 class="sec">Month by month</h2><div class="card scroll"><table class="table"><thead><tr><th>Month</th><th class="n">New members</th><th class="n">Visitors</th><th class="n">Joined a group</th><th class="n">Contacted on time</th><th class="n">Avg Sunday</th></tr></thead><tbody>' +
      st.byMonth.slice().reverse().map(function (m) {
        return '<tr><td style="white-space:nowrap"><b>' + esc(monthName(m.key) + ' ' + m.key.slice(2, 4)) + '</b></td><td class="n">' + m.added + '</td><td class="n">' + m.visitors + '</td><td class="n">' + m.joined + '</td><td class="n">' +
          (m.visitors ? m.onTime + '<span class="meta">/' + m.visitors + '</span>' : '–') + '</td><td class="n">' + (m.sunday || '–') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    if (church && !gsel) {
      h += '<h2 class="sec">By group</h2><div class="card scroll"><table class="table"><thead><tr><th>Group</th><th class="n">Members</th><th class="n">New (30 days)</th><th class="n">Avg Sunday</th><th class="n">Visitors (90 days)</th><th class="n">On time</th><th class="n">Away</th></tr></thead><tbody>' +
        S.groups.map(function (g) {
          var x = growthStats(d, g.id);
          return '<tr><td><b>' + esc(g.name) + '</b><div class="meta">' + esc(g.leader_name) + '</div></td><td class="n">' + x.members + '</td><td class="n">' + x.newMembers + '</td><td class="n">' + (x.sundayAvg || '–') +
            '</td><td class="n">' + x.visitors90 + '</td><td class="n">' + pct(x.onTime90, x.visitors90) + '</td><td class="n">' + x.away + '</td></tr>';
        }).join('') + '</tbody></table></div><p class="meta">Visitors not yet given a leader count for the whole church, not a group.</p>';
    }
    return h;
  }

  /* ---------- prayer ---------- */
  function viewPrayer() {
    var f = S.pFilter, list = S.prayers.filter(function (p) {
      if (f === 'pastor') return p.to_pastor;
      if (f === 'groups') return !p.to_pastor;
      return f === 'all' || p.status === f;
    });
    var chips = [['open', 'Open'], ['prayed', 'Prayed for'], ['all', 'All']];
    if (can('prayer_pastor') && can('prayer_groups')) chips.splice(2, 0, ['pastor', '🔒 To the pastor'], ['groups', 'For leaders']);
    var h = '<div class="chips">' + chips.map(function (c) {
      return '<button class="chip" data-pf="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + c[1] + '</button>';
    }).join('') + '</div>';
    if (!list.length) return h + '<div class="card empty">No prayer requests here.</div>';
    return h + list.map(function (p) {
      var where = p.to_pastor ? '🔒 For the pastor only' : p.assigned_to ? 'For ' + leaderOf(p.assigned_to) + ' (' + groupName(p.assigned_to) + ')' : 'For a group leader · not passed on yet';
      return '<div class="card top ' + (p.to_pastor ? 'gold' : 'sky') + '"><div class="row">' + avatar(p.name || '?') + '<div class="grow"><div class="name">' + esc(p.name || 'Anonymous') + '</div>' +
        '<div class="meta">' + Care.fmt(day(p.created_at)) + (p.source === 'form' ? ' · from the QR page' : '') + '</div></div>' +
        (p.status === 'prayed' ? '<span class="pill reached">Prayed for</span>' : '<span class="pill new">Open</span>') + '</div>' +
        (isLeader() ? '' : '<div class="meta" style="margin-top:6px"><b>' + esc(where) + '</b></div>') +
        '<p style="margin:8px 0;white-space:pre-wrap">' + esc(p.body) + '</p>' +
        '<div class="actions">' + (p.status === 'open' ? '<button class="btn sm" data-prayed="prayed:' + p.id + '">🙏 Mark prayed for</button>' : '<button class="btn sm alt" data-prayed="open:' + p.id + '">Reopen</button>') +
        contactButtons(p.phone, prayerMsg(p)) + '</div>' +
        (can('prayer_groups') && !p.to_pastor ? '<div class="field"><label>Pass to a group leader</label><select data-passprayer="' + p.id + '">' + groupOptions(p.assigned_to, 'Not passed on yet') + '</select></div>' : '') +
        '</div>';
    }).join('');
  }
  function sheetNewPrayer() {
    var to = isLeader()
      ? '<option value="mine">Me, as their group leader</option><option value="pastor">The pastor only (I won\'t see it again)</option>'
      : '<option value="pastor">The pastor only</option>' + (can('prayer_groups') ? groupOptions(null, 'A group leader (pass on later)') : '<option value="">A group leader (the pastor passes it on)</option>');
    return '<h2>Prayer request</h2><form data-newprayer>' +
      '<div class="field"><label for="np-body">Prayer request</label><textarea id="np-body" maxlength="1000" required></textarea></div>' +
      '<div class="field"><label for="np-name">For (name)</label><input id="np-name" type="text" maxlength="80"></div>' +
      '<div class="field"><label for="np-phone">WhatsApp number (optional)</label><input id="np-phone" type="tel" inputmode="tel" maxlength="20"></div>' +
      '<div class="field"><label for="np-to">Who should read it?</label><select id="np-to">' + to + '</select></div>' +
      (role() === 'welcome' ? '<p class="meta">You won\'t see it in your list afterwards.</p>' : '') +
      '<button class="btn" type="submit">Save</button></form>';
  }

  /* ---------- new visitor ---------- */
  function sheetNewVisitor() {
    return '<h2>New visitor</h2><form data-newvisitor>' +
      '<div class="field"><label for="nv-name">Name</label><input id="nv-name" type="text" maxlength="80" required></div>' +
      '<div class="field"><label for="nv-phone">WhatsApp number</label><input id="nv-phone" type="tel" inputmode="tel" maxlength="20" placeholder="024 123 4567"></div>' +
      '<div class="field"><label for="nv-reason">How did they come?</label><select id="nv-reason"><option value="">Choose one</option>' + C.reasons.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="nv-invited">Invited by</label><input id="nv-invited" type="text" maxlength="80"></div>' +
      '<div class="field"><label for="nv-group">' + (can('visitors') ? 'Assign to a group leader' : 'Group they\'re interested in') + '</label>' +
      (isLeader() ? '<input type="hidden" id="nv-group" value="' + S.me.group_id + '"><div class="meta">Goes to your group, ' + esc(groupName(S.me.group_id)) + '.</div>' : '<select id="nv-group">' + groupOptions(null, can('visitors') ? 'Not yet' : 'Not sure') + '</select>') + '</div>' +
      '<div class="field"><label for="nv-prayer">Prayer need (optional)</label><textarea id="nv-prayer" maxlength="1000"></textarea></div>' +
      '<label class="check" style="margin-bottom:10px"><input type="checkbox" id="nv-private"><span>🔒 Only the pastor should read their prayer request</span></label>' +
      '<label class="check"><input type="checkbox" id="nv-consent"><span>They agreed to the church keeping these details and contacting them on WhatsApp.</span></label>' +
      '<div class="actions"><button class="btn" type="submit">Save visitor</button></div></form>' +
      '<p class="meta">Visitors can also fill this in themselves from the QR code page.</p>';
  }

  /* ---------- team list (pastor) ---------- */
  function roleText(x) {
    if (x.role === 'pastor') return 'Pastor · sees everything';
    if (x.role === 'welcome') return 'Welcome team · adds visitors, sends welcomes';
    if (x.role === 'leader') return 'Group leader · ' + groupName(x.group_id) + ' only';
    var a = AREAS.filter(function (r) { return (x.areas || []).indexOf(r[0]) >= 0; }).map(function (r) { return r[1]; });
    return 'PA · ' + (a.length ? a.join(', ') : 'no areas yet');
  }
  function sheetTeam() {
    var url = location.href.split('#')[0].split('?')[0];
    var order = { pastor: 0, pa: 1, leader: 2, welcome: 3 };
    var people = S.staff.slice().sort(function (a, b) { return order[a.role] - order[b.role] || a.name.localeCompare(b.name); });
    teamTwoStep();
    var two = S.twoStepOn || {};
    return '<h2>Team & groups</h2><p class="meta">Only people on the team list can sign in, at <b>' + esc(url) + '</b>, with ' + signInWays().replace(/your /g, 'their ') + '. ' +
      'The pastor and the PA also use 2-step sign-in: a code from an authenticator app on their phone. Group leaders see only their own group.</p>' +
      '<div class="banner ok">To bring a leader in, tap <b>Invite leader</b> on their group below and send them the link. They choose their own sign-in.</div>' +
      '<h2 class="sec">Team</h2>' + people.map(function (x) {
        return '<div class="card tap" data-open="staff:' + x.id + '"><div class="row">' + avatar(x.name) + '<div class="grow"><div class="name">' + esc(x.name) + '</div>' +
          '<div class="meta">' + esc(roleText(x)) + '</div><div class="meta">' + (x.joined_app_at ? '<span class="pill reached">📱 On the app</span> ' : '<span class="pill new">Not joined yet</span> ') +
          (!S.twoStepOn || !needsTwoStep(x) ? '' : two[x.id] ? '<span class="pill reached">🔐 2-step on</span> ' : x.joined_app_at ? '<span class="pill new">2-step not set up</span> ' : '') +
          esc([x.phone ? '+' + x.phone : '', x.email || ''].filter(Boolean).join(' · ')) + '</div></div><span class="meta">Edit ›</span></div></div>';
      }).join('') +
      '<div class="actions"><button class="btn" data-act="new-staff">+ Add a leader, PA or helper</button></div>' +
      '<h2 class="sec">Groups</h2>' + S.groups.map(function (g) {
        var n = S.members.filter(function (m) { return m.group_id === g.id; }).length;
        return '<div class="card tap" data-open="grp:' + g.id + '"><div class="row"><div class="grow"><div class="name">' + esc(g.name) + '</div>' +
          '<div class="meta">' + esc((g.tag ? g.tag + ' · ' : '') + 'Leader: ' + (g.leader_name || 'not set')) + (n ? ' · ' + n + (n === 1 ? ' member' : ' members') : '') + '</div>' +
          '<div class="actions" style="margin:6px 0 0">' + (S.staff.some(function (x) { return x.role === 'leader' && x.group_id === g.id && x.joined_app_at; })
            ? '<span class="pill reached">📱 Leader on the app</span>' : '<button class="btn sm blue" data-invite-leader="' + g.id + '">✉️ Invite leader</button>') + '</div></div><span class="meta">Edit ›</span></div></div>';
      }).join('') +
      '<div class="actions"><button class="btn alt" data-act="new-group">+ Add a group</button></div>';
  }
  function sheetStaff(id) {
    var x = id ? S.staff.filter(function (y) { return y.id === id; })[0] : null;
    if (id && !x) return null;
    var r = x ? x.role : 'leader', areas = x ? x.areas || [] : [];
    function opt(v, t) { return '<option value="' + v + '"' + (r === v ? ' selected' : '') + '>' + t + '</option>'; }
    return '<button class="back" data-open="team">‹ Team & groups</button><h2>' + (x ? esc(x.name) : 'Add to the team') + '</h2>' +
      '<form data-staff="' + (x ? x.id : '') + '">' +
      '<div class="field"><label for="ns-name">Name</label><input id="ns-name" type="text" maxlength="80" required value="' + esc(x ? x.name : '') + '"></div>' +
      '<div class="field"><label for="ns-phone">WhatsApp number (for sign-in codes)</label><input id="ns-phone" type="tel" inputmode="tel" placeholder="024 123 4567" value="' + esc(x && x.phone ? '+' + x.phone : '') + '"></div>' +
      '<div class="field"><label for="ns-email">Email (optional)</label><input id="ns-email" type="email" value="' + esc(x && x.email ? x.email : '') + '"></div>' +
      '<div class="field"><label for="ns-role">Role</label><select id="ns-role">' + opt('leader', 'Group leader: sees only their group') + opt('pa', 'PA: sees the areas you choose') +
        opt('welcome', 'Welcome team: adds visitors') + opt('pastor', 'Pastor: sees everything') + '</select></div>' +
      '<div class="field" id="ns-group-f"><label for="ns-group">Their group</label><select id="ns-group">' + groupOptions(x ? x.group_id : null) + '</select></div>' +
      '<div class="field" id="ns-areas-f"><label>What can the PA see?</label>' + AREAS.map(function (a) {
        return '<label class="check" style="margin-bottom:6px"><input type="checkbox" name="ns-area" value="' + a[0] + '"' + (areas.indexOf(a[0]) >= 0 ? ' checked' : '') + '><span><b>' + a[1] + '</b><br>' + a[2] + '</span></label>';
      }).join('') + '<p class="meta">Only you can change the team list.</p></div>' +
      '<div class="actions"><button class="btn" type="submit">' + (x ? 'Save changes' : 'Add to the team') + '</button></div></form>' +
      (x ? twoStepCard(x) : '') +
      (x && x.id !== S.me.id ? '<div class="actions" style="margin-top:18px"><button class="btn sm danger" data-del-staff="' + x.id + '">Remove from the team</button></div>' : '');
  }
  /** The pastor sees who has 2-step sign-in on (loaded when the team list opens, at most once a minute). */
  function teamTwoStep() {
    if (!isPastor() || S.twoStepBusy || (S.twoStepOn && Date.now() - S.twoStepAt < 60000)) return;
    S.twoStepBusy = true;
    Store.twoStepTeam().then(function (rows) {
      S.twoStepOn = {}; S.twoStepAt = Date.now(); S.twoStepBusy = false;
      (rows || []).forEach(function (r) { S.twoStepOn[r.staff_id] = r.since; });
      if (S.sheet && /^(team|staff:)/.test(S.sheet)) openSheet(S.sheet, true);
    }, function () { S.twoStepBusy = false; });
  }
  /** The pastor and the PA use 2-step sign-in; group leaders and the welcome team don't need it. */
  function needsTwoStep(x) { return !!x && (x.role === 'pastor' || x.role === 'pa'); }
  function twoStepCard(x) {
    if (!isPastor()) return '';
    teamTwoStep();
    var on = S.twoStepOn && S.twoStepOn[x.id];
    return '<div class="card" style="margin-top:16px"><b>🔐 2-step sign-in</b><p class="meta" style="margin:4px 0 0">' +
      (!S.twoStepOn ? 'Checking…' : !needsTwoStep(x) ? 'Not needed for group leaders and the welcome team.' + (on ? ' They set it up earlier; it isn\'t asked for any more.' : '')
        : on ? 'On since ' + esc(dayText(on)) + '.' : 'Not set up yet. They are asked to set it up when they open Church Care.') + '</p>' +
      (on && x.id !== S.me.id ? '<p class="meta" style="margin:6px 0">Lost their phone? Reset it: they are signed out on every phone and set it up again when they next sign in.</p>' +
        '<button class="btn sm alt" data-reset-step="' + x.id + '">Reset 2-step sign-in</button>' : '') + '</div>';
  }
  function sheetGroup(id) {
    var g = id ? group(id) : null;
    if (id && !g) return null;
    return '<button class="back" data-open="team">‹ Team & groups</button><h2>' + (g ? esc(g.name) : 'New group') + '</h2>' +
      '<form data-group="' + (g ? g.id : '') + '">' +
      '<div class="field"><label for="ng-name">Group name</label><input id="ng-name" type="text" maxlength="80" required value="' + esc(g ? g.name : '') + '"></div>' +
      '<div class="field"><label for="ng-tag">Description (optional)</label><input id="ng-tag" type="text" maxlength="80" placeholder="e.g. Men\'s Fellowship" value="' + esc(g ? g.tag : '') + '"></div>' +
      '<div class="field"><label for="ng-leader">Leader\'s name (shown to everyone)</label><input id="ng-leader" type="text" maxlength="80" value="' + esc(g ? g.leader_name : '') + '"></div>' +
      '<p class="meta">To let the leader sign in, add them under Team as a group leader for this group.</p>' +
      '<div class="actions"><button class="btn" type="submit">' + (g ? 'Save' : 'Add group') + '</button></div></form>';
  }
  function sheetQr() {
    var base = location.href.split('#')[0].split('?')[0].replace(/team\.html$/, '');
    return '<h2>QR code page</h2><p>The QR code opens:</p><p><a href="' + esc(base) + '" target="_blank" rel="noopener"><b>' + esc(base) + '</b></a></p>' +
      '<p class="meta">It shows the AFM HUB download, the web app and the church website, then the welcome form and the prayer request form. Print the QR code on welcome cards, the screen before service, and the notice board.</p>';
  }

  /* ---------- sheets ---------- */
  function openSheet(key, keep) {
    var parts = key.split(':'), html =
      parts[0] === 'visitor' ? sheetVisitor(parts[1]) :
      parts[0] === 'member' ? sheetMember(parts[1]) :
      parts[0] === 'new-member' ? sheetMember(null) :
      parts[0] === 'new-visitor' ? sheetNewVisitor() :
      parts[0] === 'new-prayer' ? sheetNewPrayer() :
      parts[0] === 'team' ? sheetTeam() :
      parts[0] === 'leaderlink' ? sheetLeaderLink(parts[1]) :
      parts[0] === 'prog' ? sheetProgram(parts[1]) :
      parts[0] === 'new-prog' ? sheetProgram(null) :
      parts[0] === 'staff' ? sheetStaff(parts[1]) :
      parts[0] === 'new-staff' ? sheetStaff(null) :
      parts[0] === 'grp' ? sheetGroup(parts[1]) :
      parts[0] === 'new-group' ? sheetGroup(null) :
      parts[0] === 'qr' ? sheetQr() :
      parts[0] === 'missed' ? sheetMissed(key.slice(7)) :
      parts[0] === 'report' ? sheetReport(parts[1]) :
      parts[0] === 'reports' ? sheetReports() :
      parts[0] === 'rview' ? sheetReportView(parts[1]) : null;
    if (html === null) return closeSheet();
    var sh = $('sheet');
    var f = document.activeElement;
    if (keep && f && sh.contains(f) && (f.tagName === 'TEXTAREA' || (f.tagName === 'INPUT' && !/checkbox|radio/.test(f.type)))) return; // don't wipe what they're typing
    var top = keep ? sh.scrollTop : 0;
    sh.innerHTML = '<div class="grab"></div>' + (/^<button class="back" data-open/.test(html) ? '' : '<button class="back" data-close>✕ Close</button>') + html;
    sh.scrollTop = top;
    S.sheet = key;
    $('veil').className = 'veil open';
    if (/^(staff|new-staff)/.test(key)) syncRole();
  }
  /** In-app confirmation (browser pop-ups are blocked in some views). */
  function ask(text, yes, label) {
    var sh = $('sheet');
    sh.innerHTML = '<div class="grab"></div><h2 style="margin-top:8px">Are you sure?</h2><p>' + esc(text) + '</p>' +
      '<div class="actions"><button class="btn danger" id="ask-yes">' + esc(label || 'Yes, remove') + '</button><button class="btn alt" id="ask-no">Cancel</button></div>';
    $('veil').className = 'veil open';
    var back = S.sheet; S.sheet = null;
    $('ask-yes').onclick = function () { closeSheet(); yes(); };
    $('ask-no').onclick = function () { if (back) openSheet(back); else closeSheet(); };
  }
  function closeSheet() { S.sheet = null; $('veil').className = 'veil'; $('sheet').innerHTML = ''; }
  function syncRole() { var r = $('ns-role'); if (r) { $('ns-group-f').hidden = r.value !== 'leader'; $('ns-areas-f').hidden = r.value !== 'pa'; } }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var wl = e.target.closest('[data-welcome]');
    if (wl) { var wid = wl.dataset.welcome; setTimeout(function () { act(Store.markWelcomed(wid), 'Marked as welcomed. 💬'); }, 400); return; }
    var kb = e.target.closest('[data-kind],[data-miss],[data-pday],[data-fkind]');
    if (kb) {
      var kd = kb.dataset;
      if (kd.kind) { S.kind = kd.kind; S.day = serviceDay(S.kind); }
      else if (kd.pday) S.day = kd.pday;
      else if (kd.fkind) { S.fKind = kd.fkind; S.missDay = null; }
      else S.missDay = kd.miss;
      render(); return;
    }
    var el = e.target.closest('[data-tab],[data-act],[data-open],[data-vf],[data-pf],[data-g],[data-present],[data-status],[data-join],[data-prayed],[data-close],[data-del-visitor],[data-del-member],[data-del-staff]');
    if (!el) { if (e.target.id === 'veil') closeSheet(); return; }
    var d = el.dataset;
    if (d.tab) { S.tab = d.tab; window.scrollTo(0, 0); render(); }
    else if (d.act) openSheet(d.act);
    else if (d.open) openSheet(d.open);
    else if (d.vf) { S.vFilter = d.vf; render(); }
    else if (d.pf) { S.pFilter = d.pf; render(); }
    else if (d.g) { S.groupId = d.g; render(); }
    else if ('close' in d) closeSheet();
    else if (d.present) {
      var m = S.members.filter(function (x) { return x.id === d.present; })[0];
      var rp = S.kind === 'special' ? S.progId : null;
      act(attended(m.id, S.day, S.kind, rp) ? Store.unpresent(m.id, S.day, S.kind, rp) : Store.present(m.id, S.day, S.kind, rp));
    } else if (d.status) {
      var p = d.status.split(':');
      act(Store.update('visitors', 'id', p[1], { status: p[0], seen_by_leader: true }), p[0] === 'reached' ? 'Marked reached. Well done!' : 'Moved back to “to contact”.');
    } else if (d.join) {
      var v = S.visitors.filter(function (x) { return x.id === d.join; })[0];
      act(Store.insert('members', { name: v.name, phone: v.phone, group_id: v.assigned_to, visitor_id: v.id, last_seen: null })
        .then(function () { return Store.update('visitors', 'id', v.id, { status: 'joined', seen_by_leader: true }); }), v.name + ' is now on the ' + groupName(v.assigned_to) + ' list.');
    } else if (d.prayed) {
      var q = d.prayed.split(':');
      act(Store.update('prayers', 'id', q[1], { status: q[0] }), q[0] === 'prayed' ? 'Marked prayed for. 🙏' : 'Reopened.');
    } else if (d.delVisitor) {
      ask('Delete this person\'s record, notes and prayer requests? Use this when someone asks to be removed. It can\'t be undone.', function () { closeSheet(); act(Store.remove('visitors', 'id', d.delVisitor), 'Record deleted.'); });
    } else if (d.delMember) {
      ask('Remove this member from the list? Their attendance history goes too.', function () { closeSheet(); act(Store.remove('members', 'id', d.delMember), 'Removed.'); });
    } else if (d.delStaff) {
      ask('Remove this person from the team? They will lose access straight away.', function () { openSheet('team'); act(Store.remove('staff', 'id', d.delStaff), 'Removed from the team.'); });
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'day') { S.day = t.value || Care.today(); render(); }
    else if (t.id === 'prog') { S.progId = t.value; S.day = serviceDay('special'); render(); }
    else if (t.dataset.assign) {
      t.blur();
      var g = t.value || null;
      act(Store.update('visitors', 'id', t.dataset.assign, { assigned_to: g }), g ? 'Assigned to ' + leaderOf(g) + '. They have ' + C.followDays + ' days to make contact.' : 'Unassigned.');
    } else if (t.dataset.passprayer) {
      act(Store.update('prayers', 'id', t.dataset.passprayer, { assigned_to: t.value || null }), t.value ? 'Passed to ' + leaderOf(t.value) + '.' : 'Kept with the pastor.');
    } else if (t.id === 'ns-role') syncRole();
  });

  document.addEventListener('submit', function (e) {
    var f = e.target, d = f.dataset;
    e.preventDefault();
    function val(id) { var x = $(id); return x ? x.value.trim() : ''; }
    function digitsOk(p) { var n = p.replace(/\D/g, '').length; return !p || (n >= 9 && n <= 15); }
    if (d.note) {
      var body = val('note');
      if (!body) return;
      act(Store.insert('visitor_notes', { visitor_id: d.note, body: body }), 'Note saved.').then(function () { if ($('note')) $('note').value = ''; });
    } else if ('newvisitor' in d) {
      var o = { name: val('nv-name'), phone: val('nv-phone'), reason: val('nv-reason'), invited_by: val('nv-invited') };
      var g = val('nv-group') || null, prayer = val('nv-prayer');
      if (!o.name) return Care.toast('Please enter their name.');
      if (!digitsOk(o.phone)) return Care.toast('That WhatsApp number looks wrong.');
      if (!$('nv-consent').checked) return Care.toast('Please confirm they agreed to us keeping their details.');
      if (can('visitors')) o.assigned_to = g; else o.group_interest = g;
      var privatePrayer = $('nv-private') && $('nv-private').checked;
      o.consent_at = new Date().toISOString();
      closeSheet();
      act(Store.insert('visitors', o).then(function (v) {
        if (prayer) return Store.insert('prayers', { name: o.name, phone: o.phone, body: prayer, to_pastor: privatePrayer, assigned_to: privatePrayer ? null : v.assigned_to || null });
      }), o.name + ' added.' + (role() === 'welcome' ? ' The pastor will assign a leader.' : ''));
    } else if ('member' in d) {
      var m = { name: val('m-name'), phone: val('m-phone'), group_id: val('m-group'), joined_at: val('m-joined') || Care.today() };
      if (m.joined_at > Care.today()) return Care.toast('The joining date can\'t be in the future.');
      if (!m.name) return Care.toast('Please enter a name.');
      if (!digitsOk(m.phone)) return Care.toast('That WhatsApp number looks wrong.');
      if (!d.member && !$('m-consent').checked) return Care.toast('Please confirm they agreed to us keeping their details.');
      closeSheet();
      act(d.member ? Store.update('members', 'id', d.member, m) : Store.insert('members', m), d.member ? 'Saved.' : m.name + ' added.');
    } else if ('newprayer' in d) {
      var p = { body: val('np-body'), name: val('np-name'), phone: val('np-phone') };
      if (!p.body) return Care.toast('Please write the prayer request.');
      var to = val('np-to');
      p.to_pastor = to === 'pastor';
      if (!p.to_pastor && to && to !== 'mine') p.assigned_to = to;
      closeSheet();
      act(Store.insert('prayers', p), 'Prayer request saved.');
    } else if ('staff' in d) {
      var st = { name: val('ns-name'), email: val('ns-email').toLowerCase() || null, phone: val('ns-phone') || null, role: val('ns-role') };
      st.group_id = st.role === 'leader' ? val('ns-group') : null;
      st.areas = st.role === 'pa' ? Array.prototype.map.call(document.querySelectorAll('input[name=ns-area]:checked'), function (x) { return x.value; }) : [];
      if (!st.name) return Care.toast('Please enter their name.');
      if (!st.phone && !st.email) return Care.toast('Add their WhatsApp number or email, so they can sign in.');
      if (st.phone && !digitsOk(st.phone)) return Care.toast('That WhatsApp number looks wrong.');
      if (st.email && !/^\S+@\S+\.\S+$/.test(st.email)) return Care.toast('That email looks wrong.');
      if (st.role === 'pa' && !st.areas.length) return Care.toast('Tick at least one area the PA can see.');
      act(d.staff ? Store.update('staff', 'id', d.staff, st) : Store.insert('staff', st), d.staff ? 'Saved.' : st.name + ' can now sign in.').then(function (r) { if (r) openSheet('team'); });
    } else if ('prog' in d) {
      var pr = { title: val('pg-title'), starts_on: val('pg-start'), ends_on: val('pg-end'), time_text: val('pg-time'), place: val('pg-place'), details: val('pg-details') };
      if (!pr.title) return Care.toast('Please enter the program name.');
      if (!pr.starts_on || !pr.ends_on || pr.ends_on < pr.starts_on) return Care.toast('The last day must be on or after the first day.');
      if (Care.daysBetween(pr.starts_on, pr.ends_on) > 31) return Care.toast('A program can last up to a month.');
      closeSheet();
      act(d.prog ? Store.update('programs', 'id', d.prog, pr) : Store.insert('programs', pr), d.prog ? 'Saved.' : pr.title + ' added.');
    } else if ('group' in d) {
      var g = { name: val('ng-name'), tag: val('ng-tag'), leader_name: val('ng-leader') };
      if (!g.name) return Care.toast('Please enter the group name.');
      if (!d.group) {
        g.id = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'group';
        if (group(g.id)) g.id += '-' + Date.now().toString(36).slice(-4);
        g.sort = S.groups.length + 1;
      }
      act(d.group ? Store.update('groups', 'id', d.group, g) : Store.insert('groups', g), d.group ? 'Saved.' : g.name + ' added.').then(function (r) { if (r) openSheet('team'); });
    }
  });

  document.addEventListener('click', function (e) {
    var pg = e.target.closest('[data-markprog],[data-del-prog]');
    if (pg) {
      e.preventDefault(); e.stopPropagation();
      if (pg.dataset.markprog) {
        closeSheet(); S.kind = 'special'; S.progId = pg.dataset.markprog; S.day = serviceDay('special'); S.tab = 'groups'; render();
        setTimeout(function () { var h2 = Array.prototype.filter.call(document.querySelectorAll('h2.sec'), function (x) { return /Attendance/.test(x.textContent); })[0]; if (h2) h2.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50);
      }
      else ask('Delete this program? Its attendance records go too.', function () { act(Store.remove('programs', 'id', pg.dataset.delProg), 'Program deleted.'); });
      return;
    }
    var ci = e.target.closest('[data-checkin]');
    if (ci) {
      e.preventDefault(); e.stopPropagation();
      var c = ci.dataset.checkin.split('|');
      if (c[2] === 'leader') return Care.toast('Your leader already marked you present. 🙌');
      Store.memberCheckin(S.groupId, c[0], c[1], c[2] === 'here', c[3] || null).then(function () { Care.toast(c[2] === 'here' ? 'Thank you! Your leader can see you were there. 🙏' : 'Removed.'); reload(); }, fail);
      return;
    }
    var rm = e.target.closest('[data-repmonth]');
    if (rm) { e.preventDefault(); e.stopPropagation(); S.repMonth = rm.dataset.repmonth; openSheet('reports', true); return; }
    var ms = e.target.closest('[data-was],[data-later]');
    if (ms) {
      e.preventDefault(); e.stopPropagation();
      if (ms.dataset.later) { var dl = dismissed(); dl[ms.dataset.later] = 1; try { localStorage.setItem('care-missed-later', JSON.stringify(dl)); } catch (x) { /* not kept */ } closeSheet(); return; }
      var w = ms.dataset.was.split('|');
      Store.memberCheckin(S.groupId, w[0], w[1], true, w[2] || null).then(function () { closeSheet(); Care.toast('Thank you! Your leader can see you were there. 🙏'); reload(); }, fail);
      return;
    }
    var ab = e.target.closest('[data-after],[data-push]');
    if (ab) {
      e.preventDefault(); e.stopPropagation();
      if (ab.dataset.push) return ab.dataset.push === 'on' ? pushOn() : pushOff();
      var a = ab.dataset.after.split('|'); S.after = { kind: a[0], day: a[1], prog: a[2] || '' }; render(); return;
    }
    var gg = e.target.closest('[data-gg],[data-tip]');
    if (gg) {
      e.preventDefault(); e.stopPropagation();
      if ('gg' in gg.dataset) { S.growthGroup = gg.dataset.gg || null; render(); } else Care.toast(gg.dataset.tip);
      return;
    }
    var el = e.target.closest('[data-invite-leader],[data-invite-one],[data-copy],[data-reset-link],[data-mg],[data-reset-step]');
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    var d = el.dataset;
    if (d.resetStep) {
      var who = S.staff.filter(function (x) { return x.id === d.resetStep; })[0];
      ask('Reset 2-step sign-in for ' + (who ? who.name : 'this person') + '? They will be signed out on every phone, and set it up again with their new phone when they next sign in.', function () {
        Store.twoStepReset(d.resetStep).then(function () { S.twoStepAt = 0; Care.toast('Done. They can now sign in and set it up again.'); openSheet('staff:' + d.resetStep); }, fail);
      }, 'Yes, reset');
    } else if (d.inviteLeader) openSheet('leaderlink:' + d.inviteLeader);
    else if (d.mg) { S.groupId = d.mg; reload(); }
    else if (d.copy) {
      var done = function () { Care.toast('Invite copied. Paste it in WhatsApp.'); };
      try { navigator.clipboard.writeText(d.copy).then(done, function () { Care.toast('Press and hold the link to copy it.'); }); } catch (x) { Care.toast('Press and hold the link to copy it.'); }
    } else if (d.resetLink) {
      ask('Make a new join link? The old link will stop working for anyone who hasn\'t joined yet.', function () {
        Store.resetInvite(d.resetLink).then(withEnd).then(function (t) { S.links[d.resetLink] = t; Care.toast('New link ready.'); render(); }, fail);
      }, 'Yes, make a new link');
    } else if (d.inviteOne) {
      var m = S.members.filter(function (x) { return x.id === d.inviteOne; })[0], g = group(m.group_id), t = S.links[m.group_id];
      if (!linkFresh(t)) { getMemberLink(m.group_id); return Care.toast('One moment, making a fresh link.'); }
      window.open(Care.waLink(m.phone, 'Hello ' + Care.first(m.name) + '! ' + memberInviteText(g, t)), '_blank', 'noopener');
    }
  }, true);
  document.addEventListener('submit', function (e) {
    if ('report' in e.target.dataset) {
      e.preventDefault(); e.stopImmediatePropagation();
      var mo = e.target.dataset.report, gid = S.me.group_id;
      var row = { group_id: gid, month: mo, figures: monthFigures(gid, mo), highlights: $('rp-high').value.trim(), needs: $('rp-needs').value.trim(), prayer: $('rp-prayer').value.trim() };
      if (!row.highlights && !row.needs && !row.prayer) return Care.toast('Please add a few words about the month.');
      Store.saveReport(row).then(function () { closeSheet(); Care.toast('Report sent to the pastor. Thank you! 🙏'); reload(); }, fail);
      return;
    }
    if (!('absent' in e.target.dataset)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var a = e.target.dataset.absent.split('|'), r = e.target.querySelector('input[name=why]:checked');
    if (!r) return Care.toast('Please choose why you couldn\'t come.');
    Store.memberAbsence(a[0], a[1], a[2] || null, r.value, $('why-note').value).then(function () { closeSheet(); Care.toast('Sent to your leader. We\'re praying for you. 🙏'); reload(); }, fail);
  }, true);
  document.addEventListener('submit', function (e) {
    if (!('mprayer' in e.target.dataset)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var body = $('mp-body').value.trim(), to = $('mp-to').value;
    if (!body) return Care.toast('Please write your prayer request.');
    Store.memberPrayer(body, to, S.groupId).then(function () { Care.toast(to === 'pastor' ? 'Sent to the pastor. 🙏' : 'Sent to your leader. 🙏'); reload(); }, fail);
  }, true);

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.sheet) closeSheet(); });
  start();
})();
