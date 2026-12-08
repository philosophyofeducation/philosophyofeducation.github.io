/* 현진 — personal site. Plain JS, no build step.
   Data: data/study.json (minutes per subject per day, synced from YPT),
         logs/index.json (daily notes, built from logs/*.md),
         posts/index.json (blog posts, built from posts/*.md). */
(function () {
  'use strict';

  var REPO = 'philosophyofeducation/philosophyofeducation.github.io';
  var app = document.getElementById('app');
  var D = { study: null, logs: [], posts: [], library: [], habits: { goals: {}, days: {} }, words: [] };
  var LOGS = {};        // date -> log
  var SUBJ = {};        // slug -> name
  var logState = { mode: 'month', anchor: null };

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pd(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function monday(d) { var x = new Date(d); var w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function fmtDate(k, withYear) { var d = pd(k); return WD[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + (withYear ? ', ' + d.getFullYear() : ''); }
  function hm(m) { m = Math.round(m || 0); var h = Math.floor(m / 60), r = m % 60; return h + 'h ' + String(r).padStart(2, '0') + 'm'; }
  function hrs(m) { return (m / 60).toFixed(m >= 6000 ? 0 : 1) + 'h'; }
  function slugify(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function subjName(slug) { return SUBJ[slug] || slug.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function md(text) {
    if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(text || ''));
    return '<p>' + esc(text).replace(/\n\n/g, '</p><p>') + '</p>';
  }
  function goal() { return D.study.goalMinutes || 300; }
  function dayMin(k) { var d = D.study.days[k]; if (!d) return 0; var t = 0; for (var s in d) t += d[s]; return t; }
  function todayKey() { return key(new Date()); }
  function isOwner() { try { return localStorage.getItem('owner') === '1'; } catch (e) { return false; } }
  function ghNew(folder, filename, value) {
    return 'https://github.com/' + REPO + '/new/main/' + folder + '?filename=' + encodeURIComponent(filename) + '&value=' + encodeURIComponent(value);
  }
  function logTemplate(k) { return '---\ndate: ' + k + '\n---\n\n## Subject name\n- What I covered\n> My own thought\n'; }
  function postTemplate(k) { return '---\ntitle: \ndate: ' + k + '\ncategory: essay\nsubjects: []\nsummary: \n---\n\nWrite here.\n'; }
  function sumRange(startKey, endKey) {
    var by = {}, total = 0, days = 0, met = 0, studied = 0;
    for (var d = pd(startKey); key(d) <= endKey; d = addDays(d, 1)) {
      var k = key(d), row = D.study.days[k] || {}, t = 0;
      for (var s in row) { by[s] = (by[s] || 0) + row[s]; t += row[s]; }
      total += t; days++; if (t > 0) studied++; if (t >= goal()) met++;
    }
    return { by: by, total: total, days: days, met: met, studied: studied };
  }
  function allDayKeys() { return Object.keys(D.study.days).sort(); }
  function streak() {
    var k = todayKey(), n = 0, d = pd(k);
    if (dayMin(k) < goal()) d = addDays(d, -1);
    while (dayMin(key(d)) >= goal()) { n++; d = addDays(d, -1); }
    return n;
  }
  function lifetime() { var t = 0; allDayKeys().forEach(function (k) { t += dayMin(k); }); return t; }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; }

  // ---------- charts ----------
  var NS = 'http://www.w3.org/2000/svg';
  function sv(tag, a) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function barChart(box, items, opt) {
    opt = opt || {};
    function draw() {
      box.innerHTML = '';
      var tip = document.createElement('div'); tip.className = 'tip'; box.appendChild(tip);
      var W = Math.max(280, box.clientWidth || 600), H = opt.height || (W < 520 ? 200 : 240);
      var m = { t: 14, r: 6, b: 26, l: 34 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
      var maxV = Math.max(opt.goal || 0, 60, Math.max.apply(null, items.map(function (i) { return i.value; })));
      var maxH = Math.ceil(maxV / 60); if (maxH > 8) maxH = Math.ceil(maxH / 2) * 2;
      var step = maxH > 10 ? Math.ceil(maxH / 5) : (maxH > 6 ? 2 : 1);
      var y = function (v) { return m.t + ih - (v / 60) / maxH * ih; };
      var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opt.label || 'Study hours chart' });
      for (var h = 0; h <= maxH; h += step) {
        svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(h * 60), y2: y(h * 60), stroke: h === 0 ? '#111' : '#e2e2e2' }));
        var t = sv('text', { x: m.l - 6, y: y(h * 60) + 4, 'text-anchor': 'end' }); t.textContent = h + 'h'; svg.appendChild(t);
      }
      var bw = iw / items.length, every = items.length > 16 ? Math.ceil(items.length / 10) : 1;
      items.forEach(function (it, i) {
        var x = m.l + i * bw + bw * 0.16, w = Math.max(2, bw * 0.68);
        var hit = opt.goal && it.value >= opt.goal;
        var r = sv('rect', { x: x, y: y(it.value), width: w, height: Math.max(it.value ? 1.5 : 0, y(0) - y(it.value)), fill: it.dim ? '#c9c9c9' : (hit ? '#e1ad01' : '#111'), tabindex: 0 });
        if (it.onClick) { r.style.cursor = 'pointer'; r.addEventListener('click', it.onClick); r.addEventListener('keydown', function (e) { if (e.key === 'Enter') it.onClick(); }); }
        var txt = it.tip || (it.label + ': ' + hm(it.value));
        r.setAttribute('aria-label', txt);
        function show() {
          tip.textContent = txt; tip.style.opacity = 1;
          var sc = box.clientWidth / W, bx = (x + w / 2) * sc, by = y(it.value) * sc;
          tip.style.left = Math.min(Math.max(0, bx - tip.offsetWidth / 2), box.clientWidth - tip.offsetWidth) + 'px';
          tip.style.top = Math.max(0, by - 34) + 'px';
        }
        function hide() { tip.style.opacity = 0; }
        r.addEventListener('mouseenter', show); r.addEventListener('focus', show); r.addEventListener('mouseleave', hide); r.addEventListener('blur', hide);
        r.addEventListener('touchstart', show, { passive: true });
        svg.appendChild(r);
        if (i % every === 0 || i === items.length - 1) {
          var lt = sv('text', { x: x + w / 2, y: H - 8, 'text-anchor': 'middle' }); lt.textContent = it.label; svg.appendChild(lt);
        }
      });
      if (opt.goal) {
        svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(opt.goal), y2: y(opt.goal), stroke: '#e1ad01', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
        var gl = sv('text', { x: W - m.r, y: y(opt.goal) - 6, 'text-anchor': 'end' }); gl.textContent = (opt.goal / 60) + 'h goal'; gl.setAttribute('fill', '#7d5f00'); svg.appendChild(gl);
      }
      box.insertBefore(svg, tip);
    }
    draw();
    box._redraw = draw;
  }
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { document.querySelectorAll('.chart').forEach(function (c) { if (c._redraw) c._redraw(); }); }, 150); });

  function breakdownHTML(by) {
    var rows = Object.keys(by).filter(function (s) { return by[s] > 0; }).sort(function (a, b) { return by[b] - by[a]; });
    if (!rows.length) return '<div class="empty-state">No study time recorded for this period.</div>';
    var max = by[rows[0]];
    return '<div class="breakdown">' + rows.map(function (s) {
      return '<div class="brow"><a href="#subject-' + esc(s) + '">' + esc(subjName(s)) + '</a><div class="bar"><span style="width:' + (by[s] / max * 100).toFixed(1) + '%"></span></div><span class="num" style="text-align:right">' + hm(by[s]) + '</span></div>';
    }).join('') + '</div>';
  }

  // ---------- log rendering ----------
  function logHTML(log, opts) {
    opts = opts || {};
    var mins = dayMin(log.date);
    var secs = log.sections.filter(function (s) { return !opts.only || s.slug === opts.only; });
    var compact = !!opts.hideEmpty;
    return '<article class="log' + (compact ? ' compact' : '') + '" id="log-' + esc(log.date) + '"><div class="when"><a href="#day-' + esc(log.date) + '">' + esc(fmtDate(log.date)) + '</a>' +
      '<span class="num muted">' + (mins ? hm(mins) : '') + '</span>' + (mins >= goal() ? '<span><span class="pill goal">5h goal met</span></span>' : '') + '</div>' +
      '<div class="sections">' + (compact ? '' : '<div class="pair head"><span class="kicker">What I covered</span><span class="kicker">My thoughts</span></div>') +
      secs.map(function (s) {
        var left = '<div><a class="subject-name" href="#subject-' + esc(s.slug) + '">' + esc(s.name) + '</a>' +
          (s.covered.length ? '<ul>' + s.covered.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
        var right = s.thoughts.length ? '<div class="thoughts">' + s.thoughts.map(function (t) { return '<p class="thought">' + esc(t) + '</p>'; }).join('') + '</div>'
          : (compact || !isOwner() ? '<div class="thoughts"></div>' : '<div class="thoughts"><p class="thought empty">My thought on this goes here.</p></div>');
        return compact ? left + right : '<div class="pair">' + left + right + '</div>';
      }).join('') + (log.intro ? '<p class="muted">' + esc(log.intro) + '</p>' : '') + '</div></article>';
  }

  // ---------- views ----------
  // ---------- habit check-in (owner, saved to the Habits tab of the Vocabulary Bank) ----------
  var CI = { date: null, status: '' };
  function canEdit() { return !!(WORDS_API && vocabKey()); }
  function sheetHas(f) { return true; }
  function saveHabit(date, patch) {
    var blocked = Object.keys(patch).filter(function (f) { return !sheetHas(f); });
    if (blocked.length) { CI.status = 'Supplements can\'t be saved here yet. Tell Claude for now.'; paintStatus(); return Promise.resolve(); }
    var cur = D.habits.days[date] = Object.assign({}, D.habits.days[date] || {}, patch);
    try { var lb = JSON.parse(localStorage.getItem('habitlocal') || '{}'); lb[date] = cur; localStorage.setItem('habitlocal', JSON.stringify(lb)); } catch (e) {}
    var body = { token: vocabKey(), habit: Object.assign({ date: date }, cur) };
    CI.status = 'Saving…'; paintStatus();
    return fetch(WORDS_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw 0; CI.status = 'Saved ✓'; paintStatus(); })
      .catch(function () { CI.status = 'Not saved. Check your connection and try again.'; paintStatus(); });
  }
  function paintStatus() { var el = document.getElementById('ci-status'); if (el) el.textContent = CI.status; }
  var EXERCISES = ['swim', 'weights', 'yoga', 'home workout', 'walk'];
  function checkinHTML() {
    var tk = todayKey(), y = key(addDays(pd(tk), -1));
    if (!CI.date) CI.date = tk;
    var k = CI.date, e = D.habits.days[k] || {}, edit = canEdit(), g = D.habits.goals || {};
    var ex = Array.isArray(e.exercise) ? e.exercise : null, meals = Array.isArray(e.meals) ? e.meals : [];
    var list = HABITS.filter(function (h) { return h.id !== 'wake'; });
    var done = list.filter(function (h) { var v = h.val(k, e); return v != null && h.met(v, g, k); }).length;
    function tog(h, sub, field, onVal) {
      var v = h.val(k, e), on = v != null && h.met(v, g, k), off = v != null && !on;
      return '<button type="button" class="rt-item' + (on ? ' on' : '') + (off ? ' off' : '') + '" data-rt="' + h.id + '"' + (edit ? '' : ' disabled') + ' aria-pressed="' + on + '">' +
        '<span class="rt-emo" aria-hidden="true">' + h.emoji + '</span><span class="rt-txt"><span class="rt-name">' + esc(h.name) + '</span><span class="rt-sub">' + esc(sub || h.goal(g)) + '</span></span><span class="rt-ck" aria-hidden="true">' + (on ? '✓' : '') + '</span></button>';
    }
    var ym = ypMin(k), fastH = mealFast(k);
    var subs = {
      study5: ym != null ? 'YPT: ' + hm(ym) + (k === tk ? ' so far' : '') : 'tap when done',
      fast: fastH != null ? fastH + 'h since last bite (goal ' + (g.fastHours || 14) + 'h)' : 'goal ' + (g.fastHours || 14) + 'h',
      food: e.processed === true ? 'had some today' : 'no snacks, no processed food',
      exercise: ex && ex.length ? ex.join(', ') : 'pick what I did below'
    };
    function timeIn(field, emo, name, sub) { return '<label class="rt-item rt-time"><span class="rt-emo" aria-hidden="true">' + emo + '</span><span class="rt-txt"><span class="rt-name">' + name + '</span><span class="rt-sub">' + sub + '</span></span><input type="time" data-ci-time="' + field + '" value="' + esc(e[field] || '') + '"' + (edit ? '' : ' disabled') + '></label>'; }
    function hab(id) {
      var h = H(id), extra = '';
      if (id === 'exercise') extra = '<div class="rt-chips">' + EXERCISES.map(function (x) { return '<button type="button" class="chip" data-ci-ex="' + x + '" aria-pressed="' + !!(ex && ex.indexOf(x) >= 0) + '"' + (edit ? '' : ' disabled') + '>' + (EXEMO[x] || '') + ' ' + x + '</button>'; }).join('') + '</div>';
      if (id === 'food' && edit) extra = '<div class="rt-chips"><button type="button" class="chip" data-ci-bool="processed" data-v="true" aria-pressed="' + (e.processed === true) + '">🍩 had some</button></div>';
      return '<div class="rt-wrap">' + tog(h, subs[id]) + extra + '</div>';
    }
    var mealsBox = '<div class="rt-meals"><span class="rt-mh">🍽️ What I ate</span><ul class="ci-meals">' + (meals.length ? meals.map(function (m, i) { return '<li><span class="mt">' + (m.time ? tfmt(tmin(m.time)) : '') + '</span><span>' + esc(m.what) + (m.processed ? ' 🍩' : '') + '</span>' + (edit ? '<button type="button" class="linkbtn" data-ci-delmeal="' + i + '" aria-label="Remove ' + esc(m.what) + '">remove</button>' : '') + '</li>'; }).join('') : '<li class="muted">Nothing logged yet.</li>') + '</ul>' +
      (edit ? '<form class="ci-addmeal" data-ci-meal><input type="time" name="t" required aria-label="Meal time"><input type="text" name="w" required placeholder="What I ate" aria-label="What I ate"><label class="ci-proc"><input type="checkbox" name="p"> 🍩 processed</label><button type="submit" class="btn">Add</button></form>' : '') + '</div>';
    var slots = [
      ['morning', '🌅', 'Morning', timeIn('wake', '⏰', 'Woke up', esc(H('wake').goal(g) || 'what time?')) + hab('supp') + hab('stretch')],
      ['day', '☀️', 'Day', timeIn('eatStart', '🍳', 'First bite', 'started eating') + hab('study5') + hab('vocab') + hab('exercise') + hab('food') + mealsBox],
      ['evening', '🌙', 'Evening', timeIn('eatEnd', '🍵', 'Last bite', 'stopped eating') + hab('fast') + hab('journal')]
    ];
    var groups = '<ol class="rt-time-line">' + slots.map(function (S) { return '<li class="rt-slot s-' + S[0] + '"><h3><span class="rt-dot" aria-hidden="true">' + S[1] + '</span>' + S[2] + '</h3><div class="rt-slot-b">' + S[3] + '</div></li>'; }).join('') + '</ol>', eat = '';
    return '<section class="routine" id="checkin"><div class="rt-head"><div><span class="kicker">' + (k === tk ? 'Today' : 'Yesterday') + ' · ' + esc(fmtDate(k)) + '</span><h2>My routine ' + (done === list.length ? '🎉' : '✨') + '</h2></div>' +
      '<div class="seg sm"><button type="button" data-ci-date="' + tk + '" aria-pressed="' + (k === tk) + '">Today</button><button type="button" data-ci-date="' + y + '" aria-pressed="' + (k === y) + '">Yesterday</button></div></div>' +
      '<div class="rt-prog"><div class="bar goal"><span style="width:' + (done / list.length * 100).toFixed(1) + '%"></span></div><span class="num">' + done + ' / ' + list.length + '</span><span class="muted ci-status" id="ci-status" aria-live="polite">' + esc(CI.status) + '</span></div>' +
      (edit ? '' : '<p class="rt-lock">🔒 This device can\'t save yet. Open the site once with my private <code>#key-…</code> link to turn on editing.</p>') +
      groups + '</section>';
  }
  var EXEMO = { swim: '🏊🏼‍♀️', weights: '🏋🏼‍♀️', yoga: '🧘🏼‍♀️', 'home workout': '🤸🏼‍♀️', walk: '🚶🏼‍♀️', workout: '💪🏼' };
  var RT_FIELD = { study5: 'study5', vocab: 'vocabBuilder', journal: 'journal', supp: 'supplements', stretch: 'stretch', fast: 'fasting' };
  function bindCheckin(root, redraw) {
    var k = CI.date;
    root.querySelectorAll('[data-ci-date]').forEach(function (b) { b.addEventListener('click', function () { CI.date = b.getAttribute('data-ci-date'); CI.status = ''; redraw(); }); });
    root.querySelectorAll('[data-ci-time]').forEach(function (inp) { inp.addEventListener('change', function () { var p = {}; p[inp.getAttribute('data-ci-time')] = inp.value || null; saveHabit(k, p).then(redraw); }); });
    root.querySelectorAll('[data-ci-bool]').forEach(function (b) { b.addEventListener('click', function () { var f = b.getAttribute('data-ci-bool'), v = b.getAttribute('data-v') === 'true', p = {}; p[f] = (D.habits.days[k] || {})[f] === v ? null : v; saveHabit(k, p).then(redraw); redraw(); }); });
    root.querySelectorAll('[data-rt]').forEach(function (b) { b.addEventListener('click', function () {
      var id = b.getAttribute('data-rt'), e = D.habits.days[k] || {}, p = {};
      if (id === 'food') p.processed = e.processed === false ? null : false;
      else if (id === 'exercise') p.exercise = Array.isArray(e.exercise) && e.exercise.length ? null : ['workout'];
      else { var f = RT_FIELD[id]; p[f] = e[f] === true ? null : true; }
      saveHabit(k, p).then(redraw); redraw();
    }); });
    root.querySelectorAll('[data-ci-ex]').forEach(function (b) { b.addEventListener('click', function () {
      var x = b.getAttribute('data-ci-ex'), cur = (D.habits.days[k] || {}).exercise; cur = Array.isArray(cur) ? cur.slice() : [];
      var i = cur.indexOf(x); if (i >= 0) cur.splice(i, 1); else cur.push(x);
      saveHabit(k, { exercise: cur.length ? cur : null }).then(redraw); redraw();
    }); });
    root.querySelectorAll('[data-ci-delmeal]').forEach(function (b) { b.addEventListener('click', function () { var m = ((D.habits.days[k] || {}).meals || []).slice(); m.splice(+b.getAttribute('data-ci-delmeal'), 1); saveHabit(k, { meals: m }).then(redraw); redraw(); }); });
    var f = root.querySelector('[data-ci-meal]');
    if (f) f.addEventListener('submit', function (ev) { ev.preventDefault(); var m = ((D.habits.days[k] || {}).meals || []).slice(); m.push(Object.assign({ time: f.t.value, what: f.w.value.trim() }, f.p.checked ? { processed: true } : {})); m.sort(function (a, b) { return (tmin(a.time) || 0) - (tmin(b.time) || 0); }); saveHabit(k, { meals: m }).then(redraw); redraw(); });
  }


  var homeState = { month: null, sel: null };
  // ---------- home: goals & bucket list ----------
  var GH = { area: '', show: 'open' };
  function gChecks() { return lsGet('goalchecks', {}); }
  function gDone(o) { var c = gChecks(); if (Object.prototype.hasOwnProperty.call(c, o.id)) return c[o.id]; return o.done || null; }
  function gToggle(id, base) { var c = gChecks(), cur = Object.prototype.hasOwnProperty.call(c, id) ? c[id] : (base || null); c[id] = cur ? null : todayKey(); lsSet('goalchecks', c); }
  function gPct(g) {
    if (g.auto === 'study10k') return Math.min(100, lifetime() / 60 / 10000 * 100);
    if (gDone(g)) return 100;
    if (g.steps && g.steps.length) return g.steps.filter(gDone).length / g.steps.length * 100;
    return g.progress == null ? 0 : +g.progress;
  }
  function pageHead(emoji, title, sub) { return '<header class="phead"><h1><span class="ph-e" aria-hidden="true">' + emoji + '</span>' + esc(title) + '</h1>' + (sub ? '<p class="ph-sub">' + sub + '</p>' : '') + '</header>'; }
  var AREA_ORDER = ['research', 'english', 'health', 'family', 'life'];
  function viewHome() {
    var G = D.goals || {}, goals = G.goals || [], bucket = G.bucket || [];
    var areas = (G.areas || []).slice().sort(function (a, b) { var i = AREA_ORDER.indexOf(a.id), j = AREA_ORDER.indexOf(b.id); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
    var A = {}; areas.forEach(function (a) { A[a.id] = a; });
    function inArea(x) { return !GH.area || x.area === GH.area; }
    function areaStats(id) {
      var gs = goals.filter(function (g) { return g.area === id; }), bs = bucket.filter(function (b) { return b.area === id; });
      var parts = gs.map(gPct).concat(bs.map(function (b) { return gDone(b) ? 100 : 0; }));
      return { g: gs.length, b: bs.length, pct: parts.length ? parts.reduce(function (x, y) { return x + y; }, 0) / parts.length : 0 };
    }
    function ring(p) { var r = 22, c = 2 * Math.PI * r; return '<svg class="ring" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="' + r + '" class="rb"/><circle cx="26" cy="26" r="' + r + '" class="rf" stroke-dasharray="' + (c * p / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 26 26)"/></svg>'; }
    function exTag(x) { return x.ex ? '<span class="pill soft ex" title="An example to keep, change or delete">예시</span>' : ''; }
    var tk = todayKey(), d = pd(tk);
    var html = '<div class="view home">' + pageHead('🐘', '현진', esc(WD[d.getDay()] + ', ' + MONL[d.getMonth()] + ' ' + d.getDate())) + todayCardHTML();
    // map
    html += '<section><div class="sec-head"><h2>🗺️ My map</h2><span class="muted">tap an area to see only its goals</span></div><div class="gm-areas">' + areas.map(function (a) { var s = areaStats(a.id); return '<button type="button" class="gm-area a-' + esc(a.id) + (GH.area === a.id ? ' on' : '') + '" data-ga="' + esc(a.id) + '" aria-pressed="' + (GH.area === a.id) + '">' + ring(s.pct) + '<span class="gm-e" aria-hidden="true">' + a.emoji + '</span><span class="gm-n">' + esc(a.name) + '</span><span class="gm-w">' + esc(a.why || '') + '</span><span class="gm-p">🎯 ' + s.g + ' · 🪣 ' + s.b + '</span></button>'; }).join('') + '</div>' +
      (GH.area ? '<p class="gm-clear"><button type="button" class="linkbtn" data-ga="' + esc(GH.area) + '">← show every area</button></p>' : '') + '</section>';
    // goals, grouped by area in map order
    html += '<section><div class="sec-head"><h2>🎯 Goals</h2><span class="muted">tap to tick off</span></div><div class="glist">' + areas.filter(function (a) { return !GH.area || GH.area === a.id; }).map(function (a) {
      var list = goals.filter(function (g) { return g.area === a.id; });
      if (!list.length) return '';
      return '<div class="garea a-' + esc(a.id) + '"><h3><span aria-hidden="true">' + a.emoji + '</span> ' + esc(a.name) + '</h3>' + list.map(function (g) {
        var p = gPct(g), dn = p >= 100, simple = !(g.steps || g.auto);
        var head = '<div class="gr-head">' + (simple ? '<button type="button" class="gck' + (dn ? ' on' : '') + '" data-gt="' + esc(g.id) + '" aria-label="Mark done">' + (dn ? '✓' : '') + '</button>' : '<span class="gr-pct">' + (g.auto ? p.toFixed(1) : p.toFixed(0)) + '%</span>') +
          '<span class="gr-t">' + esc(g.title) + '</span>' + (g.by ? '<span class="gr-by">' + esc(g.by) + '</span>' : '') + exTag(g) + '</div>';
        var bar = simple ? '' : '<div class="gl-bar"><span style="width:' + p.toFixed(1) + '%"></span></div>';
        var steps = g.steps ? '<ul class="gsteps">' + g.steps.map(function (st) { var sd = gDone(st); return '<li><button type="button" class="gstep' + (sd ? ' on' : '') + '" data-gt="' + esc(st.id) + '"><span class="gck sm' + (sd ? ' on' : '') + '" aria-hidden="true">' + (sd ? '✓' : '') + '</span><span>' + esc(st.t) + '</span>' + (sd ? '<span class="muted gdate">' + esc(zDate(sd)) + '</span>' : '') + '</button></li>'; }).join('') + '</ul>' : '';
        return '<article class="grow' + (dn ? ' done' : '') + '">' + head + bar + steps + '</article>';
      }).join('') + '</div>';
    }).join('') + '</div></section>';
    // bucket
    var bl = bucket.filter(inArea).sort(function (x, y) { return AREA_ORDER.indexOf(x.area) - AREA_ORDER.indexOf(y.area); }), bOpen = bl.filter(function (b) { return !gDone(b); }), bDid = bl.filter(gDone);
    var shown = GH.show === 'done' ? bDid : GH.show === 'all' ? bOpen.concat(bDid) : bOpen;
    html += '<section><div class="sec-head"><h2>🪣 Bucket list</h2><div class="filters" role="group" aria-label="Show">' + [['open', 'To do · ' + bOpen.length], ['done', 'Done · ' + bDid.length], ['all', 'All']].map(function (f) { return '<button type="button" data-gs="' + f[0] + '" aria-pressed="' + (GH.show === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div></div>' +
      (shown.length ? '<div class="bgrid">' + shown.map(function (b) { var a = A[b.area] || {}, dn = gDone(b); return '<button type="button" class="bcard a-' + esc(b.area) + (dn ? ' done' : '') + '" data-gt="' + esc(b.id) + '"><span class="bc-e" aria-hidden="true">' + (dn ? '✅' : (a.emoji || '⭐')) + '</span><span class="bc-t">' + esc(b.title) + '</span><span class="bc-m">' + (b.with ? '💍 with ' + esc(b.with) : esc(a.name || '')) + (dn ? ' · ' + esc(zDate(dn)) : '') + '</span>' + exTag(b) + '</button>'; }).join('') + '</div>' : '<div class="empty-state">' + (GH.show === 'done' ? 'Nothing checked off yet. Soon. ✨' : 'All done here. 🎉') + '</div>') + '</section>';
    html += '<p class="muted gh-note">예시 = an example. Tell Claude to keep, change or delete it.</p></div>';
    app.innerHTML = html;
    app.querySelectorAll('[data-ga]').forEach(function (b) { b.addEventListener('click', function () { var a = b.getAttribute('data-ga'); GH.area = GH.area === a ? '' : a; var y = window.scrollY; viewHome(); window.scrollTo(0, y); }); });
    app.querySelectorAll('[data-gs]').forEach(function (b) { b.addEventListener('click', function () { GH.show = b.getAttribute('data-gs'); var y = window.scrollY; viewHome(); window.scrollTo(0, y); }); });
    app.querySelectorAll('[data-gt]').forEach(function (b) { b.addEventListener('click', function () {
      var id = b.getAttribute('data-gt'), base = null;
      goals.concat(bucket).forEach(function (x) { if (x.id === id) base = x.done; (x.steps || []).forEach(function (st) { if (st.id === id) base = st.done; }); });
      gToggle(id, base); var y = window.scrollY; viewHome(); window.scrollTo(0, y);
    }); });
  }
  // today at a glance (home)
  function todayCardHTML() {
    var tk = todayKey(), e = D.habits.days[tk] || {}, g = D.habits.goals || {};
    var list = HABITS.filter(function (h) { return h.id !== 'wake'; });
    var done = list.filter(function (h) { var v = h.val(tk, e); return v != null && h.met(v, g, tk); });
    var left = list.filter(function (h) { return done.indexOf(h) < 0; });
    var m = ypMin(tk) || 0, words = (D.words || []).filter(function (w) { return w.status !== 'got it'; }).length;
    var hint = tk < HSTART ? '✨ My new routine starts tomorrow, ' + esc(zDate(HSTART)) + '.' : (left.length ? 'Still to do: ' + left.map(function (h) { return h.emoji + ' ' + esc(h.name); }).join(' · ') : '🎉 Everything is done today.');
    return '<section class="todaycard"><a class="tc-box" href="#habits"><span class="tc-l">✅ My routine</span><span class="tc-v">' + done.length + ' / ' + list.length + '</span><div class="bar goal"><span style="width:' + (done.length / list.length * 100).toFixed(1) + '%"></span></div></a>' +
      '<a class="tc-box" href="#studylog"><span class="tc-l">📚 Study today</span><span class="tc-v">' + hm(m) + '</span><div class="bar goal"><span style="width:' + Math.min(100, m / 300 * 100).toFixed(1) + '%"></span></div></a>' +
      '<a class="tc-box" href="#words"><span class="tc-l">🔤 Words to learn</span><span class="tc-v">' + words + '</span><span class="tc-s">not "got it" yet</span></a>' +
      '<p class="tc-hint">' + hint + '</p></section>';
  }
  function wordsToday(tk) { return (D.words || []).some(function (w) { return w.last === tk; }); }
  function todayHTML(tk) {
    var m = dayMin(tk), g = goal(), e = D.habits.days[tk] || {}, edit = canEdit();
    var vb = e.vocabBuilder === true || wordsToday(tk), ex = H('exercise').val(tk, e), proc = H('food').val(tk, e), sup = e.supplements;
    var wkMet = 0; for (var d = monday(pd(tk)); key(d) <= tk; d = addDays(d, 1)) if (dayMin(key(d)) >= g) wkMet++;
    function item(state, label, note, act) {
      var inner = '<span class="ck" aria-hidden="true">' + (state === 'done' ? '✓' : '') + '</span><span class="tl">' + label + '</span><span class="tn">' + note + '</span>';
      return '<li class="' + state + '">' + (edit && act ? '<button type="button" class="td-act" data-td="' + act + '" aria-pressed="' + (state === 'done') + '">' + inner + '</button>' : inner) + '</li>';
    }
    var foodDone = proc === false || (proc === true && isWeekend(tk));
    var rows = [
      [m >= g, item(m >= g ? 'done' : 'todo', 'Study 5 hours', hm(m) + ' so far', null)],
      [vb, item(vb ? 'done' : (e.vocabBuilder === false ? 'off' : 'todo'), 'English words', vb ? (e.vocabBuilder ? 'done' : 'quizzed today') : (e.vocabBuilder === false ? 'skipped' : 'not yet'), 'vocabBuilder')],
      [foodDone, item(foodDone ? 'done' : (proc ? 'off' : 'todo'), 'No processed food', proc == null ? 'not yet' : (proc ? (isWeekend(tk) ? 'weekend treat' : 'had some') : 'clean'), 'processed')],
      [!!(ex && ex.length), item(ex && ex.length ? 'done' : (ex ? 'off' : 'todo'), 'Exercise', ex ? (ex.length ? ex.join(', ') : 'rest day') : 'not yet', 'exercise')],
      [sup === true, item(sup === true ? 'done' : (sup === false ? 'off' : 'todo'), 'Supplements', sup === true ? 'taken' : (sup === false ? 'skipped' : 'not yet'), 'supplements')]
    ];
    var doneN = rows.filter(function (r) { return r[0]; }).length;
    return '<section class="today"><div class="td-main"><span class="kicker">Today · ' + esc(fmtDate(tk)) + '</span><div class="td-big">' + hm(m) + '</div>' +
      '<div class="bar goal"><span style="width:' + Math.min(100, m / g * 100).toFixed(1) + '%"></span></div>' +
      '<span class="muted">' + (m >= g ? '5-hour goal met. Well done.' : hm(g - m) + ' to go for 5 hours') + '</span>' +
      '<div class="chips"><span class="pill ' + (streak() ? 'goal' : 'soft') + '">' + (streak() ? streak() + '-day 5h streak' : 'Start a 5h streak today') + '</span><span class="pill soft">' + wkMet + ' day' + (wkMet === 1 ? '' : 's') + ' at 5h+ this week</span></div></div>' +
      '<div class="td-list"><div class="td-head"><span class="kicker">Today\'s list' + (edit ? ' · tap to check' : '') + '</span><span class="td-count">' + doneN + ' / ' + rows.length + '</span></div><ul>' + rows.map(function (r) { return r[1]; }).join('') + '</ul></div></section>';
  }
  function bindToday(redraw) {
    var tk = todayKey();
    app.querySelectorAll('[data-td]').forEach(function (b) { b.addEventListener('click', function () {
      var f = b.getAttribute('data-td'), e = D.habits.days[tk] || {}, p = {};
      if (f === 'processed') p.processed = e.processed === false ? true : false;
      else if (f === 'exercise') { CI.date = tk; var c = document.getElementById('checkin'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); var chip = c.querySelector('[data-ci-ex]'); if (chip) chip.focus({ preventScroll: true }); } return; }
      else p[f] = e[f] === true ? false : true;
      CI.date = tk; saveHabit(tk, p).then(redraw); redraw();
    }); });
  }
  function calCells(mStart, mEnd, tk) {
    var first = pd(mStart), pad = (first.getDay() + 6) % 7, out = '', g = goal();
    for (var i = 0; i < pad; i++) out += '<button type="button" class="empty" tabindex="-1" aria-hidden="true"></button>';
    for (var d = first; key(d) <= mEnd; d = addDays(d, 1)) {
      var k = key(d), m = dayMin(k), fut = k > tk;
      var lvl = m >= g ? 'goal' : (m >= 180 ? 'l3' : m >= 90 ? 'l2' : m > 0 ? 'l1' : '');
      var met = 0, rec = 0; if (!fut) HABITS.forEach(function (h) { if (h.id === 'hours') return; var c = habitCell(h, k); if (c.state !== 'none') { rec++; if (c.state === 'met') met++; } });
      var th = H('thought').val(k);
      out += '<button type="button" data-k="' + k + '" class="' + lvl + (k === tk ? ' today' : '') + (k === homeState.sel ? ' sel' : '') + (fut ? ' fut' : '') + '"' + (fut ? ' disabled' : '') + ' aria-pressed="' + (k === homeState.sel) + '" aria-label="' + esc(fmtDate(k)) + ': ' + hm(m) + '">' +
        '<span class="d">' + d.getDate() + (th ? '<i class="dotk"></i>' : '') + '</span>' + (m ? '<span class="m">' + (m / 60).toFixed(1) + 'h</span>' : '<span class="m"></span>') +
'</button>';
    }
    return out;
  }
  function drawDayPanel(k) {
    var box = document.getElementById('hc-day'); if (!box) return;
    var m = dayMin(k), g = goal(), by = D.study.days[k] || {}, e = D.habits.days[k];
    var log = D.logs.find(function (l) { return l.date === k; });
    var habits = HABITS.map(function (h) { var c = habitCell(h, k); return c.state === 'none' ? '' : '<li class="' + c.state + '"><span class="sq"></span><span>' + esc(h.name) + '</span><span class="muted">' + esc(c.text) + '</span></li>'; }).join('');
    var meals = e && Array.isArray(e.meals) && e.meals.length ? e.meals.slice().sort(function (a, b) { return (tmin(a.time) || 0) - (tmin(b.time) || 0); }) : [];
    box.innerHTML = '<span class="kicker">' + (k === todayKey() ? 'Today' : 'Selected day') + '</span><h3>' + esc(fmtDate(k, true)) + '</h3>' +
      '<div class="hc-big">' + hm(m) + '</div><div class="bar goal"><span style="width:' + Math.min(100, m / g * 100).toFixed(1) + '%"></span></div>' +
      '<span class="muted">' + (m >= g ? '5-hour goal met' : hm(g - m) + ' short of 5 hours') + '</span>' +
      (m ? '<div class="hc-sec">' + breakdownHTML(by) + '</div>' : '') +
      (habits ? '<div class="hc-sec"><span class="w-lab">Habits</span><ul class="hc-habits">' + habits + '</ul></div>' : '') +
      (meals.length ? '<div class="hc-sec"><span class="w-lab">Meals</span><ul class="hc-meals">' + meals.map(function (x) { return '<li><span class="mt">' + (x.time ? tfmt(tmin(x.time)) : '') + '</span>' + esc(x.what || '') + '</li>'; }).join('') + '</ul></div>' : '') +
      (log ? '<div class="hc-sec"><span class="w-lab">What I covered</span><ul class="hc-cov">' + log.sections.map(function (s) { return s.covered.slice(0, 2).map(function (c) { return '<li><strong>' + esc(s.name) + '.</strong> ' + esc(c) + '</li>'; }).join(''); }).join('') + '</ul>' +
        log.sections.map(function (s) { return s.thoughts.map(function (t) { return '<p class="thought">' + esc(t) + '</p>'; }).join(''); }).join('') + '</div>' : '') +
      '<a class="btn" href="#day-' + k + '">Open this day in my Study Log →</a>';
  }
  function navCard(href, title, text) { return '<a class="card" href="' + href + '"><h3>' + esc(title) + ' →</h3><p class="muted" style="margin:0">' + esc(text) + '</p></a>'; }

  function viewStudyLog() {
    var lk = allDayKeys(), first = lk[0] || todayKey();
    if (!logState.anchor) logState.anchor = todayKey();
    var a = pd(logState.anchor), mode = logState.mode, label, start, end, prevA, nextA;
    if (mode === 'day') { start = end = key(a); label = fmtDate(key(a), true); prevA = addDays(a, -1); nextA = addDays(a, 1); }
    else if (mode === 'week') { var mo = monday(a); start = key(mo); end = key(addDays(mo, 6)); label = MON[mo.getMonth()] + ' ' + mo.getDate() + ' – ' + MON[addDays(mo, 6).getMonth()] + ' ' + addDays(mo, 6).getDate(); prevA = addDays(mo, -7); nextA = addDays(mo, 7); }
    else if (mode === 'month') { var f = new Date(a.getFullYear(), a.getMonth(), 1); start = key(f); end = key(new Date(a.getFullYear(), a.getMonth() + 1, 0)); label = MONL[a.getMonth()] + ' ' + a.getFullYear(); prevA = new Date(a.getFullYear(), a.getMonth() - 1, 1); nextA = new Date(a.getFullYear(), a.getMonth() + 1, 1); }
    else { start = a.getFullYear() + '-01-01'; end = a.getFullYear() + '-12-31'; label = String(a.getFullYear()); prevA = new Date(a.getFullYear() - 1, 0, 1); nextA = new Date(a.getFullYear() + 1, 0, 1); }
    var tk = todayKey(), effEnd = end > tk ? tk : end;
    var sum = sumRange(start, effEnd < start ? start : effEnd);
    var canPrev = start > first, canNext = end < tk;
    var owner = isOwner();
    var html = '<div class="view">' + pageHead('✅', 'Habits', 'Study time from 열품타') + '<section style="display:grid;gap:14px">' + habitsTabs('studylog') + subNav('overview') + '</section>' +
      '<section style="display:grid;gap:20px"><div class="period"><div class="seg" role="group" aria-label="Period">' +
      ['month', 'week', 'day', 'year'].map(function (m) { return '<button type="button" data-mode="' + m + '" aria-pressed="' + (m === mode) + '">' + m.charAt(0).toUpperCase() + m.slice(1) + '</button>'; }).join('') +
      '</div><div class="stepper"><button type="button" id="prev" aria-label="Previous" ' + (canPrev ? '' : 'disabled') + '>←</button><span class="label">' + esc(label) + '</span><button type="button" id="next" aria-label="Next" ' + (canNext ? '' : 'disabled') + '>→</button><button type="button" class="btn" id="jump-today" style="width:auto;height:34px;padding:0 12px">Today</button></div></div>';
    if (mode === 'day') {
      var dm = dayMin(start), lg = LOGS[start];
      html += '<div class="tiles"><div class="tile ' + (dm >= goal() ? 'hl' : '') + '"><span class="label">Studied</span><span class="value">' + hm(dm) + '</span><div class="bar goal"><span style="width:' + Math.min(100, dm / goal() * 100) + '%"></span></div><span class="sub">' + (dm >= goal() ? '5h goal met' : Math.round(dm / goal() * 100) + '% of the 5h goal') + '</span></div>' +
        '<div class="tile"><span class="label">Subjects</span><span class="value">' + Object.keys(sum.by).length + '</span><span class="sub">touched today</span></div>' +
        '<div class="tile"><span class="label">Thoughts written</span><span class="value">' + (lg ? lg.sections.reduce(function (n, s) { return n + s.thoughts.length; }, 0) : 0) + '</span><span class="sub">in this day\'s log</span></div></div>' +
        '<div><div class="sec-head"><h2>🧩 By subject</h2></div>' + breakdownHTML(sum.by) + '</div><div><div class="sec-head"><h2>Notes</h2>' + (owner ? '<a class="more" href="' + ghNew('logs', start + '.md', logTemplate(start)) + '" target="_blank" rel="noopener">Write this log ↗</a>' : '') + '</div>' +
        (lg ? '<div class="log-list">' + logHTML(lg) + '</div>' : '<div class="empty-state">No notes for this day yet.</div>') + '</div>';
    } else {
      var avgDays = Math.max(1, sumRange(start, effEnd < start ? start : effEnd).days);
      html += '<div class="tiles"><div class="tile"><span class="label">Total</span><span class="value">' + hm(sum.total) + '</span><span class="sub">' + esc(label) + '</span></div>' +
        '<div class="tile"><span class="label">Daily average</span><span class="value">' + hm(sum.total / avgDays) + '</span><span class="sub">over ' + avgDays + ' day' + (avgDays > 1 ? 's' : '') + '</span></div>' +
        '<div class="tile ' + (sum.met ? 'hl' : '') + '"><span class="label">Days at 5h+</span><span class="value">' + sum.met + '</span><span class="sub">goal days</span></div>' +
        '<div class="tile"><span class="label">Days studied</span><span class="value">' + sum.studied + '</span><span class="sub">at least one session</span></div></div>';
      html += '<div id="period-vis"></div><div class="legend"><span><i style="background:#111"></i>Study time</span><span><i style="background:#e1ad01"></i>5-hour goal met</span>' + (mode === 'month' ? '<span><i class="dotk"></i>has notes</span>' : '') + (mode === 'year' ? '' : '<span>Tap a day to open it</span>') + '</div>';
      html += '<div><div class="sec-head"><h2>🧩 By subject</h2></div>' + breakdownHTML(sum.by) + '</div>';
    }
    html += '</section>';
    // logs in period
    var inRange = D.logs.filter(function (l) { return l.date >= start && l.date <= end; });
    if (mode !== 'day') {
      html += '<section><div class="sec-head"><h2>📒 Daily notes</h2>' + (owner ? '<a class="more" href="' + ghNew('logs', tk + '.md', logTemplate(tk)) + '" target="_blank" rel="noopener">Write today\'s log ↗</a>' : '') + '</div>' +
        (inRange.length ? '<div class="log-list">' + inRange.map(function (l) { return logHTML(l); }).join('') + '</div>' : '<div class="empty-state">No notes in this period.</div>') + '</section>';
    }
    html += '</div>';
    app.innerHTML = html;
    app.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { logState.mode = b.getAttribute('data-mode'); render(); }); });
    document.getElementById('prev').addEventListener('click', function () { logState.anchor = key(prevA); render(); });
    document.getElementById('next').addEventListener('click', function () { logState.anchor = key(nextA); render(); });
    document.getElementById('jump-today').addEventListener('click', function () { logState.anchor = tk; render(); });
    var vis = document.getElementById('period-vis');
    if (!vis) return;
    if (mode === 'week') {
      var items = [];
      for (var i = 0; i < 7; i++) { (function (k) { var d = pd(k); items.push({ label: WD[d.getDay()] + ' ' + d.getDate(), value: dayMin(k), dim: k > tk, tip: fmtDate(k) + ': ' + hm(dayMin(k)), onClick: function () { openDay(k); } }); })(key(addDays(pd(start), i))); }
      vis.className = 'chart'; barChart(vis, items, { goal: goal(), label: 'Study hours this week' });
    } else if (mode === 'month') {
      var f = pd(start), lead = (f.getDay() + 6) % 7, last = pd(end).getDate(), cells = '';
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (w) { cells += '<div class="dow">' + w + '</div>'; });
      for (var e = 0; e < lead; e++) cells += '<button type="button" class="empty" tabindex="-1" aria-hidden="true"></button>';
      for (var dd = 1; dd <= last; dd++) {
        var k = key(new Date(f.getFullYear(), f.getMonth(), dd)), v = dayMin(k);
        var cls = v >= goal() ? 'goal' : (v >= 180 ? 'l4' : v >= 120 ? 'l3' : v >= 60 ? 'l2' : v > 0 ? 'l1' : '');
        if (k === tk) cls += ' today';
        cells += '<button type="button" class="' + cls + '" data-day="' + k + '" aria-label="' + esc(fmtDate(k)) + ': ' + hm(v) + (LOGS[k] ? ', has notes' : '') + '"><span class="d">' + dd + (LOGS[k] ? '<i class="dotk" title="has notes"></i>' : '') + '</span><span class="m">' + (v ? (v / 60).toFixed(1) + 'h' : '') + '</span></button>';
      }
      vis.innerHTML = '<div class="cal big">' + cells + '</div>';
      vis.querySelectorAll('[data-day]').forEach(function (b) { b.addEventListener('click', function () { openDay(b.getAttribute('data-day')); }); });
    } else if (mode === 'year') {
      var yr = pd(start).getFullYear(), its = [];
      for (var mth = 0; mth < 12; mth++) {
        (function (mi) {
          var s = key(new Date(yr, mi, 1)), en = key(new Date(yr, mi + 1, 0)); var r = sumRange(s, en > tk ? tk : en);
          its.push({ label: MON[mi], value: s > tk ? 0 : r.total / Math.max(1, r.days), dim: s > tk, tip: MONL[mi] + ': ' + hm(r.total) + ' total · ' + hm(s > tk ? 0 : r.total / Math.max(1, r.days)) + ' per day', onClick: function () { logState.mode = 'month'; logState.anchor = s; render(); } });
        })(mth);
      }
      vis.className = 'chart'; barChart(vis, its, { goal: goal(), label: 'Average daily study time by month' });
      vis.insertAdjacentHTML('beforebegin', '<p class="muted" style="margin:0">Bars show the average per day in each month.</p>');
    }
  }
  function openDay(k) { logState.mode = 'day'; logState.anchor = k; if (location.hash !== '#studylog') { location.hash = 'studylog'; } else { render(); } }

  function subjectStats() {
    var st = {};
    function get(s) { return st[s] || (st[s] = { slug: s, minutes: 0, days: 0, thoughts: [], covered: [], last: '' }); }
    allDayKeys().forEach(function (k) { var row = D.study.days[k]; for (var s in row) { var o = get(s); o.minutes += row[s]; if (row[s] > 0) { o.days++; if (k > o.last) o.last = k; } } });
    D.logs.forEach(function (l) { l.sections.forEach(function (sec) { var o = get(sec.slug); if (!SUBJ[sec.slug]) SUBJ[sec.slug] = sec.name; sec.thoughts.forEach(function (t) { o.thoughts.push({ date: l.date, text: t }); }); sec.covered.forEach(function (c) { o.covered.push({ date: l.date, text: c }); }); if (l.date > o.last) o.last = l.date; }); });
    Object.keys(SUBJ).forEach(get);
    return st;
  }

  function viewSubjects() {
    var st = subjectStats();
    var list = Object.keys(st).map(function (k) { return st[k]; }).sort(function (a, b) { return (b.last || '').localeCompare(a.last || '') || b.minutes - a.minutes; });
    app.innerHTML = '<div class="view"><section style="display:grid;gap:14px"><span class="kicker">Subjects</span><h1>What I think, subject by subject.</h1>' +
      '<p class="lede">Every thought I write in a daily log is collected here under its subject, so I can see how my thinking grows.</p></section>' +
      '<section class="grid-cards">' + list.map(function (s) {
        var latest = s.thoughts.length ? s.thoughts[s.thoughts.length - 1] : null;
        return '<a class="card" href="#subject-' + esc(s.slug) + '"><h3>' + esc(subjName(s.slug)) + '</h3><span class="stat">' + hrs(s.minutes) + '</span>' +
          '<div class="meta"><span>' + s.thoughts.length + ' thought' + (s.thoughts.length === 1 ? '' : 's') + '</span><span>' + s.covered.length + ' notes</span>' + (s.last ? '<span>last ' + esc(fmtDate(s.last)) + '</span>' : '<span>not started</span>') + '</div>' +
          (latest ? '<p class="excerpt" style="margin:0">' + esc(latest.text.length > 140 ? latest.text.slice(0, 140) + '…' : latest.text) + '</p>' : '') + '</a>';
      }).join('') + '</section></div>';
  }

  function viewSubject(slug) {
    var st = subjectStats()[slug] || { slug: slug, minutes: 0, days: 0, thoughts: [], covered: [], last: '' };
    var posts = D.posts.filter(function (p) { return p.subjects.indexOf(slug) !== -1; });
    var byDate = {}; st.covered.forEach(function (c) { (byDate[c.date] = byDate[c.date] || []).push(c.text); });
    var dates = Object.keys(byDate).sort().reverse();
    var owner = isOwner();
    app.innerHTML = '<div class="view"><section style="display:grid;gap:14px"><span class="kicker">Study Log · Subject</span><h1>' + esc(subjName(slug)) + '</h1>' + subNav(slug) + '</section>' +
      '<section class="tiles"><div class="tile"><span class="label">Total time</span><span class="value">' + hm(st.minutes) + '</span><span class="sub">all time</span></div>' +
      '<div class="tile"><span class="label">Days studied</span><span class="value">' + st.days + '</span><span class="sub">from the timer</span></div>' +
      '<div class="tile hl"><span class="label">My thoughts</span><span class="value">' + st.thoughts.length + '</span><span class="sub">collected below</span></div></section>' +
      '<section><div class="sec-head"><h2>📈 Weekly hours</h2><span class="muted">last 8 weeks</span></div><div class="chart" id="subj-chart"></div></section>' +
      '<section class="two">' +
      '<div><div class="sec-head"><h2>📝 What I covered</h2></div>' +
      (dates.length ? '<div class="log-list">' + dates.map(function (d) { return '<article class="log"><div class="when"><a href="#day-' + esc(d) + '">' + esc(fmtDate(d)) + '</a></div><ul style="margin:0">' + byDate[d].map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></article>'; }).join('') + '</div>' : '<div class="empty-state">Nothing logged yet.</div>') + '</div>' +
      '<div><div class="sec-head"><h2>💭 My thoughts</h2>' + (owner ? '<a class="more" href="' + ghNew('logs', todayKey() + '.md', logTemplate(todayKey()).replace('Subject name', subjName(slug))) + '" target="_blank" rel="noopener">Add one ↗</a>' : '') + '</div>' +
      (st.thoughts.length ? st.thoughts.slice().reverse().map(function (t) { return '<div style="margin-bottom:14px"><a class="pill soft" href="#day-' + esc(t.date) + '">' + esc(fmtDate(t.date)) + '</a><p class="thought">' + esc(t.text) + '</p></div>'; }).join('') : '<div class="empty-state">No thoughts yet. In a daily log, write a line starting with &gt; under this subject.</div>') + '</div>' +
      '</section>' +
      '</div>';
    var items = [], mo = monday(pd(todayKey()));
    for (var i = 7; i >= 0; i--) {
      var s = addDays(mo, -7 * i), t = 0;
      for (var j = 0; j < 7; j++) { var row = D.study.days[key(addDays(s, j))]; if (row && row[slug]) t += row[slug]; }
      items.push({ label: (s.getMonth() + 1) + '/' + s.getDate(), value: t, tip: 'Week of ' + MON[s.getMonth()] + ' ' + s.getDate() + ': ' + hm(t) });
    }
    barChart(document.getElementById('subj-chart'), items, { label: 'Weekly hours for ' + subjName(slug), height: 200 });
  }

  function subNav(active) {
    var st = subjectStats();
    var order = Object.keys(SUBJ).filter(function (k) { return st[k] && (st[k].minutes > 0 || st[k].covered.length); });
    return '<nav class="subnav" aria-label="Study log sections"><a href="#studylog"' + (active === 'overview' ? ' aria-current="page"' : '') + '>Overview</a><span class="sep" aria-hidden="true"></span>' +
      order.map(function (k) { return '<a href="#subject-' + esc(k) + '"' + (active === k ? ' aria-current="page"' : '') + '>' + esc(subjName(k)) + '<span class="num">' + hrs(st[k].minutes) + '</span></a>'; }).join('') + '</nav>';
  }

  var STATUS = { reading: 'Reading', done: 'Done', 'to-read': 'To read' };
  var libFilter = 'all';
  function spineHeight(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 997; return 250 + (h % 5) * 12; }
  var KIND = { book: 'Book', paper: 'Article', chapter: 'Chapter', entry: 'Encyclopedia' };
  function viewBook(id) {
    var b = D.library.find(function (x) { return x.id === id; });
    if (!b) { app.innerHTML = '<div class="empty-state">That item is not on the shelf. <a href="#library">Back to the library</a></div>'; return; }
    var ov = b.overview, H = '';
    H += '<article class="view"><header class="note-head"><a class="kicker" href="#library" style="text-decoration:none">← Library</a>' +
      '<span class="kicker">' + esc(KIND[b.kind] || 'Reading') + (b.part ? ' · ' + esc(b.part) : '') + '</span><h1>' + esc(b.title) + '</h1>' +
      (b.subtitle ? '<p class="lede" style="margin:0">' + esc(b.subtitle) + '</p>' : '') +
      '<p class="byline"><strong>' + esc(b.author) + '</strong> · ' + esc(b.year) + (b.venue ? ' · <span class="muted">' + esc(b.venue) + '</span>' : '') + '</p>' +
      '<div class="chips"><span class="pill ' + (b.status === 'reading' ? 'goal' : '') + '">' + STATUS[b.status] + '</span>' +
      (b.dateRead ? '<span class="pill soft">read ' + esc(fmtDate(b.dateRead, true)) + '</span>' : '') +
      (b.subject ? '<a class="pill" href="#subject-' + esc(b.subject) + '">' + esc(subjName(b.subject)) + ' →</a>' : '') +
      (b.keywords || []).map(function (k) { return '<span class="pill soft">' + esc(k) + '</span>'; }).join('') + '</div>' +
      (b.note ? '<p class="muted" style="margin:0">' + esc(b.note) + '</p>' : '') +
      (isOwner() && b.sources ? '<div class="chips">' + b.sources.map(function (s) { return '<a class="pill soft" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + ' ↗</a>'; }).join('') + '</div>' : '') + '</header>';
    if (!ov && !b.map) {
      H += '<div class="empty-state">On my list to read. Notes will appear here once I start.</div></article>';
      app.innerHTML = H; window.scrollTo(0, 0); return;
    }
    if (ov) {
      H += '<section class="ov">' + (ov.question ? '<div><span class="kicker">The question</span><p class="ov-q">' + esc(ov.question) + '</p></div>' : '') +
        '<div><span class="kicker">The answer, in short</span><ol class="ov-c">' + (ov.claim || []).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ol>' +
        (ov.stance ? '<p class="muted" style="margin:10px 0 0">' + esc(ov.stance) + '</p>' : '') + '</div></section>';
    }
    var main = '';
    if (b.map) {
      main += '<section><div class="sec-head"><h2>Reading map</h2><span class="muted">' + b.map.length + ' parts</span></div><ol class="rmap">' + b.map.map(function (m, i) {
        return '<li><span class="rn num">' + String(i + 1).padStart(2, '0') + '</span><div class="rb"><div class="rt"><strong>' + esc(m.title) + '</strong>' + (m.pages ? '<span class="pp num">pp. ' + esc(m.pages) + '</span>' : '') + '</div>' +
          (m.q ? '<p class="rq">' + esc(m.q) + '</p>' : '') + (m.gist ? '<p>' + esc(m.gist) + '</p>' : '') +
          (m.sub ? '<ul>' + m.sub.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') + '</div></li>';
      }).join('') + '</ol></section>';
    }
    (b.tables || []).forEach(function (t) {
      main += '<section><div class="sec-head"><h2>' + esc(t.title) + '</h2></div><div class="tscroll"><table class="ntable"><thead><tr>' + t.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        t.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i === 0 ? '<th scope="row">' + esc(c) + '</th>' : '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
        (t.note ? '<p class="muted" style="font-size:.85rem;margin:8px 0 0">' + esc(t.note) + '</p>' : '') + '</section>';
    });
    if (b.concepts) {
      main += '<section><div class="sec-head"><h2>Key concepts</h2><span class="muted">' + b.concepts.length + '</span></div><div class="concepts">' + b.concepts.map(function (c) {
        return '<div class="concept"><dt>' + esc(c[0]) + '</dt><dd>' + esc(c[1]) + '</dd></div>';
      }).join('') + '</div></section>';
    }
    if (b.quotes) {
      main += '<section><div class="sec-head"><h2>Lines I keep</h2></div>' + b.quotes.map(function (q) { return '<blockquote class="kq">“' + esc(q.text) + '”<cite>p. ' + esc(q.page) + '</cite></blockquote>'; }).join('') + '</section>';
    }
    var side = '';
    side += '<div class="sec-head"><h2>💭 My thoughts</h2></div>' + ((b.mine && b.mine.length) ? b.mine.map(function (t) { return '<p class="thought">' + esc(t) + '</p>'; }).join('') : '<p class="thought empty">My thoughts on this go here.</p>');
    if (b.questions && b.questions.length) side += '<h3 class="side-h">Questions I have</h3>' + b.questions.map(function (t) { return '<p class="thought q">' + esc(t) + '</p>'; }).join('');
    if (b.related && b.related.length) side += '<h3 class="side-h">Connections</h3><ul class="side-list">' + b.related.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
    if (b.next && b.next.length) side += '<h3 class="side-h">Next</h3><ul class="side-list check">' + b.next.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
    H += '<div class="note-grid"><div class="note-main">' + main + '</div><aside class="note-side">' + side + '</aside></div></article>';
    app.innerHTML = H;
    window.scrollTo(0, 0);
  }

  function postItemHTML(p) {
    return '<a class="post-item" href="#post-' + esc(p.slug) + '"><span class="muted num" style="font-size:.85rem">' + esc(p.date) + '<br>' + esc(p.category) + '</span><div style="display:grid;gap:6px"><h3>' + esc(p.title) + '</h3>' + (p.summary ? '<p class="muted" style="margin:0">' + esc(p.summary) + '</p>' : '') + '</div></a>';
  }

  var blogFilter = 'all';
  function viewBlog() {
    var cats = ['all'].concat(Array.from(new Set(D.posts.map(function (p) { return p.category; }))));
    var list = D.posts.filter(function (p) { return blogFilter === 'all' || p.category === blogFilter; });
    var owner = isOwner();
    app.innerHTML = '<div class="view"><section style="display:grid;gap:14px"><span class="kicker">Blog</span><h1>Writing</h1><p class="lede">Essays on what I read and notes in progress.</p>' +
      (owner ? '<div class="btn-row"><a class="btn accent" href="' + ghNew('posts', todayKey() + '-new-post.md', postTemplate(todayKey())) + '" target="_blank" rel="noopener">✎ Write a new post</a></div>' : '') + '</section>' +
      '<section><div class="filters" role="group" aria-label="Filter by category">' + cats.map(function (c) { return '<button type="button" data-cat="' + esc(c) + '" aria-pressed="' + (c === blogFilter) + '">' + esc(c.charAt(0).toUpperCase() + c.slice(1)) + '</button>'; }).join('') + '</div></section>' +
      '<section>' + (list.length ? '<div class="post-list">' + list.map(postItemHTML).join('') + '</div>' : '<div class="empty-state">No posts here yet.</div>') + '</section></div>';
    app.querySelectorAll('[data-cat]').forEach(function (b) { b.addEventListener('click', function () { blogFilter = b.getAttribute('data-cat'); render(); }); });
  }

  function viewPost(slug) {
    var i = D.posts.findIndex(function (p) { return p.slug === slug; });
    if (i < 0) { app.innerHTML = '<div class="empty-state">That post could not be found. <a href="#blog">Back to the blog</a></div>'; return; }
    var p = D.posts[i], newer = D.posts[i - 1], older = D.posts[i + 1];
    app.innerHTML = '<article class="view"><header style="display:grid;gap:12px;max-width:68ch"><a class="kicker" href="#blog" style="text-decoration:none">← Blog</a><h1>' + esc(p.title) + '</h1>' +
      '<div class="chips"><span class="pill soft">' + esc(fmtDate(p.date, true)) + '</span><span class="pill soft">' + esc(p.category) + '</span>' + p.subjects.map(function (s) { return '<a class="pill" href="#subject-' + esc(s) + '">' + esc(subjName(s)) + '</a>'; }).join('') + '</div></header>' +
      '<div class="prose">' + md(p.body) + '</div>' +
      '<nav class="two" style="border-top:1px solid #111;padding-top:18px">' + (older ? '<a href="#post-' + esc(older.slug) + '" style="text-decoration:none"><span class="kicker">← Older</span><br><strong>' + esc(older.title) + '</strong></a>' : '<span></span>') +
      (newer ? '<a href="#post-' + esc(newer.slug) + '" style="text-decoration:none;text-align:right"><span class="kicker">Newer →</span><br><strong>' + esc(newer.title) + '</strong></a>' : '') + '</nav>' +
      (isOwner() ? '<p><a class="btn" href="https://github.com/' + REPO + '/edit/main/' + esc(p.file) + '" target="_blank" rel="noopener">Edit this post ↗</a></p>' : '') + '</article>';
    window.scrollTo(0, 0);
  }

  function cvRows(rows) {
    return '<div class="cv">' + rows.map(function (r) { return '<div class="cv-row"><span class="num muted">' + r[0] + '</span><div>' + r[1] + '</div></div>'; }).join('') + '</div>';
  }


  // ---------- habits ----------
  function tmin(t) { if (!t) return null; var p = String(t).split(':'); return +p[0] * 60 + (+p[1] || 0); }
  function tfmt(m) { if (m == null) return '–'; m = Math.round(m); var h = Math.floor(m / 60) % 24, r = m % 60, ap = h < 12 ? 'am' : 'pm'; return ((h + 11) % 12 + 1) + ':' + String(r).padStart(2, '0') + ap; }
  function avg(a) { a = a.filter(function (v) { return v != null; }); return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function isWeekend(k) { var w = pd(k).getDay(); return w === 0 || w === 6; }
  function sleepHours(e) { if (!e || !e.bed || !e.wake) return null; return ((tmin(e.wake) - tmin(e.bed) + 1440) % 1440) / 60; }
  var HSTART = '2026-12-08';
  function bool(e, f) { return e && typeof e[f] === 'boolean' ? e[f] : null; }
  function ypMin(k) { var d = (D.study.days || {})[k]; if (!d) return null; var m = 0; for (var x in d) m += d[x]; return m; }
  var HABITS = [
    { id: 'wake', group: 'morning', emoji: '⏰', name: 'Woke up', val: function (k, e) { return e && e.wake ? tmin(e.wake) : null; }, show: tfmt,
      met: function (v, g) { return g.wake ? v <= tmin(g.wake) : true; }, goal: function (g) { return g.wake ? 'by ' + tfmt(tmin(g.wake)) : ''; } },
    { id: 'study5', group: 'day', emoji: '📚', name: 'Study 5 hours', val: function (k, e) { var b = bool(e, 'study5'); if (b != null) return b; var m = ypMin(k); if (m == null || (k === todayKey() && m < 300)) return null; return m >= 300; },
      show: function (v) { return v ? 'done' : 'not today'; }, met: function (v) { return v; }, goal: function () { return 'tick it, or YPT fills it'; } },
    { id: 'vocab', group: 'day', emoji: '🔤', name: 'English words', val: function (k, e) { var b = bool(e, 'vocabBuilder'); if (b != null) return b; return (D.words || []).some(function (w) { return w.last === k; }) ? true : null; },
      show: function (v) { return v ? 'done' : 'skipped'; }, met: function (v) { return v; }, goal: function () { return 'every day'; } },
    { id: 'journal', group: 'evening', emoji: '📓', name: 'Journal', val: function (k, e) { return bool(e, 'journal'); },
      show: function (v) { return v ? 'written' : 'skipped'; }, met: function (v) { return v; }, goal: function () { return 'every day'; } },
    { id: 'food', group: 'day', emoji: '🥗', name: 'No processed food', val: function (k, e) { var b = bool(e, 'processed'); if (b != null) return b; if (e && Array.isArray(e.meals) && e.meals.length) return e.meals.some(function (m) { return m.processed; }); return null; },
      show: function (v) { return v ? 'had some' : 'clean'; }, met: function (v) { return !v; }, goal: function () { return 'no snacks, no processed food'; } },
    { id: 'fast', group: 'evening', emoji: '⏳', name: 'Intermittent fasting', val: function (k, e) { var b = bool(e, 'fasting'); if (b != null) return b; var h = mealFast(k); return h == null ? null : h; },
      show: function (v) { return typeof v === 'boolean' ? (v ? 'done' : 'broke it') : v + 'h fast'; }, met: function (v, g) { return typeof v === 'boolean' ? v : v >= (g.fastHours || 14); }, goal: function (g) { return (g.fastHours || 14) + 'h between last and first bite'; } },
    { id: 'supp', group: 'morning', emoji: '💊', name: 'Supplements', val: function (k, e) { return bool(e, 'supplements'); },
      show: function (v) { return v ? 'taken' : 'skipped'; }, met: function (v) { return v; }, goal: function () { return 'every day'; } },
    { id: 'exercise', group: 'day', emoji: '🏃🏼‍♀️', name: 'Exercise', val: function (k, e) { return e && Array.isArray(e.exercise) ? e.exercise : null; },
      show: function (v) { return v.length ? v.join(', ') : 'rest day'; }, met: function (v) { return v.length > 0; }, goal: function (g) { return (g.exerciseDaysPerWeek || 4) + ' days a week'; } },
    { id: 'stretch', group: 'morning', emoji: '🧘🏼‍♀️', name: 'Stretching', val: function (k, e) { return bool(e, 'stretch'); },
      show: function (v) { return v ? 'done' : 'skipped'; }, met: function (v) { return v; }, goal: function () { return 'every day'; } }
  ];
  var HGROUPS = [['morning', '🌅', 'Morning'], ['day', '☀️', 'Day'], ['evening', '🌙', 'Evening']];
  var HORDER = ['wake', 'supp', 'stretch', 'study5', 'vocab', 'exercise', 'food', 'fast', 'journal'];
  function hSorted(list) { return list.slice().sort(function (a, b) { return HORDER.indexOf(a.id) - HORDER.indexOf(b.id); }); }
  function eatBounds(k) {
    var e = D.habits.days[k] || {}, t = Array.isArray(e.meals) ? e.meals.map(function (m) { return tmin(m.time); }).filter(function (x) { return x != null; }).sort(function (a, b) { return a - b; }) : [];
    var first = e.eatStart ? tmin(e.eatStart) : (t.length ? t[0] : null), last = e.eatEnd ? tmin(e.eatEnd) : (t.length ? t[t.length - 1] : null);
    if (last != null && last < 300) last += 1440;
    return { first: first, last: last };
  }
  function mealFast(k) {
    var today = eatBounds(k), prev = eatBounds(key(addDays(pd(k), -1)));
    if (today.first == null || prev.last == null) return null;
    return Math.round((today.first + 1440 - prev.last) / 6) / 10;
  }
  function H(id) { return HABITS.find(function (x) { return x.id === id; }); }
  function habitCell(h, k) {
    var e = D.habits.days[k], g = D.habits.goals || {};
    if (k < HSTART) return { state: 'none', text: 'before the fresh start' };
    var v = h.val(k, e);
    if (v == null) return { state: 'none', text: 'no record' };
    return { state: h.met(v, g, k) ? 'met' : 'miss', text: h.show(v, k), v: v };
  }
  function timeChart(box, keys, series, opt) {
    function draw() {
      box.innerHTML = '';
      var tip = document.createElement('div'); tip.className = 'tip'; box.appendChild(tip);
      var W = Math.max(280, box.clientWidth || 600), H = W < 520 ? 210 : 250, m = { t: 14, r: 8, b: 26, l: 52 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
      var vals = []; series.forEach(function (s) { keys.forEach(function (k) { var v = s.get(k); if (v != null) vals.push(v); }); if (s.goal != null) vals.push(s.goal); });
      var lo = Math.floor(((vals.length ? Math.min.apply(null, vals) : 360) - 30) / 60) * 60, hi = Math.ceil(((vals.length ? Math.max.apply(null, vals) : 720) + 30) / 60) * 60;
      var span = hi - lo, step = span > 600 ? 180 : (span > 300 ? 120 : 60);
      var y = function (v) { return m.t + (v - lo) / span * ih; };
      var x = function (i) { return m.l + (i + 0.5) * iw / keys.length; };
      var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opt.label });
      for (var t = lo; t <= hi; t += step) { svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: '#e2e2e2' })); var tx = sv('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }); tx.textContent = tfmt(t); svg.appendChild(tx); }
      var every = Math.ceil(keys.length / 10);
      keys.forEach(function (k, i) { if (i % every === 0 || i === keys.length - 1) { var d = pd(k), lt = sv('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }); lt.textContent = (d.getMonth() + 1) + '/' + d.getDate(); svg.appendChild(lt); } });
      series.forEach(function (s) {
        if (s.goal != null) svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(s.goal), y2: y(s.goal), stroke: s.color, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', opacity: 0.8 }));
        var pts = []; keys.forEach(function (k, i) { var v = s.get(k); if (v != null) pts.push([x(i), y(v), k, v]); });
        if (pts.length > 1) svg.appendChild(sv('polyline', { points: pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 1.5, opacity: 0.55 }));
        pts.forEach(function (p) {
          var c = sv('circle', { cx: p[0], cy: p[1], r: 4.5, fill: s.color, stroke: '#fff', 'stroke-width': 1.5, tabindex: 0 });
          var txt = s.name + ' · ' + fmtDate(p[2]) + ': ' + tfmt(p[3]); c.setAttribute('aria-label', txt);
          function show() { tip.textContent = txt; tip.style.opacity = 1; var sc = box.clientWidth / W; tip.style.left = Math.min(Math.max(0, p[0] * sc - tip.offsetWidth / 2), box.clientWidth - tip.offsetWidth) + 'px'; tip.style.top = Math.max(0, p[1] * sc - 36) + 'px'; }
          function hide() { tip.style.opacity = 0; }
          c.addEventListener('mouseenter', show); c.addEventListener('focus', show); c.addEventListener('mouseleave', hide); c.addEventListener('blur', hide); c.addEventListener('touchstart', show, { passive: true });
          svg.appendChild(c);
        });
      });
      box.insertBefore(svg, tip);
    }
    draw(); box._redraw = draw;
  }
  function mealsHTML(keys) {
    var days = keys.slice().reverse().filter(function (k) { if (k < HSTART) return false; var e = D.habits.days[k]; return e && Array.isArray(e.meals) && e.meals.length; }).slice(0, 7);
    if (!days.length) return '<section><div class="sec-head"><h2>🍽️ Meals</h2><span class="muted">what I ate, day by day</span></div><p class="muted">Meal entries start now.</p></section>';
    return '<section><div class="sec-head"><h2>🍽️ Meals</h2><span class="muted">the last 7 days with entries</span></div><div class="meals">' + days.map(function (k) {
      var e = D.habits.days[k], f = mealFast(k);
      var ms = e.meals.slice().sort(function (a, b) { return (tmin(a.time) || 0) - (tmin(b.time) || 0); });
      return '<article class="mday"><header><strong>' + esc(fmtDate(k)) + '</strong>' + (f != null ? '<span class="muted">fasted ' + f + 'h</span>' : '') + '</header><ul>' +
        ms.map(function (m) { return '<li><span class="mt">' + (m.time ? tfmt(tmin(m.time)) : '') + '</span><span class="mw">' + esc(m.what || '') + (m.processed ? ' <span class="pill">processed</span>' : '') + '</span></li>'; }).join('') +
        '</ul>' + (e.mealNote ? '<p class="mnote">' + esc(e.mealNote) + '</p>' : '') + '</article>';
    }).join('') + '</div></section>';
  }
  function weeklyTableHTML() {
    var tk = todayKey(), g = D.habits.goals || {}, rows = [];
    for (var w = 0; w < 6; w++) {
      var mon = addDays(monday(pd(tk)), -7 * w), ks = [];
      for (var i = 0; i < 7; i++) { var k = key(addDays(mon, i)); if (k <= tk && k >= HSTART) ks.push(k); }
      if (!ks.length) break;
      var met = function (id) { return ks.filter(function (k) { return habitCell(H(id), k).state === 'met'; }).length; };
      var wk = avg(ks.map(function (k) { return H('wake').val(k, D.habits.days[k]); }));
      rows.push('<tr' + (w === 0 ? ' class="cur"' : '') + '><th scope="row">' + (w === 0 ? 'This week' : 'Week of ' + esc(MON[mon.getMonth()] + ' ' + mon.getDate())) + '</th><td>' + tfmt(wk) + '</td>' +
        hSorted(HABITS.filter(function (h) { return h.id !== 'wake'; })).map(function (h) { var n = met(h.id); return '<td class="' + (n >= ks.length ? 'ok' : '') + '">' + n + '/' + ks.length + '</td>'; }).join('') + '</tr>');
    }
    if (!rows.length) return '';
    return '<section><div class="sec-head"><h2>🗓️ Week by week</h2><span class="muted">days on target</span></div><div class="wtable-wrap"><table class="wtable"><thead><tr><th></th><th>⏰ Wake</th>' +
      hSorted(HABITS.filter(function (h) { return h.id !== 'wake'; })).map(function (h) { return '<th>' + h.emoji + ' ' + esc(h.name) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div></section>';
  }
  var HD = { sel: null };
  function habitDetailHTML(keys) {
    if (!HD.sel) return '';
    var h = H(HD.sel), g = D.habits.goals || {}, tk = todayKey();
    var cells = keys.map(function (k) { return { k: k, c: habitCell(h, k) }; });
    var rec = cells.filter(function (x) { return x.c.state !== 'none'; }), met = rec.filter(function (x) { return x.c.state === 'met'; });
    var cur = 0, best = 0, run = 0;
    cells.forEach(function (x) { if (x.c.state === 'met') { run++; best = Math.max(best, run); } else if (!(x.k === tk && x.c.state === 'none')) run = 0; });
    for (var i = cells.length - 1; i >= 0; i--) { var st = cells[i].c.state; if (st === 'met') cur++; else if (i === cells.length - 1 && st === 'none') continue; else break; }
    var weeks = [], byW = {};
    keys.forEach(function (k) { var m = key(monday(pd(k))); if (!byW[m]) { byW[m] = []; weeks.push(m); } byW[m].push(k); });
    weeks = weeks.slice(-10).reverse();
    var extra = '';
    if (h.id === 'wake') { var vs = rec.map(function (x) { return x.c.v; }); extra = '<div class="hd-stat"><span>Average</span><strong>' + tfmt(avg(vs)) + '</strong></div><div class="hd-stat"><span>Earliest</span><strong>' + (vs.length ? tfmt(Math.min.apply(null, vs)) : '–') + '</strong></div>'; }
    if (h.id === 'exercise') { var cnt = {}; rec.forEach(function (x) { (x.c.v || []).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); }); extra = '<div class="hd-stat wide"><span>What I did</span><strong>' + (Object.keys(cnt).length ? Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).map(function (t) { return (EXEMO[t] || '') + ' ' + esc(t) + ' ×' + cnt[t]; }).join(' · ') : '–') + '</strong></div>'; }
    return '<section class="hdetail" id="hdetail"><div class="sec-head"><h2>' + h.emoji + ' ' + esc(h.name) + ' · my record</h2><button type="button" class="linkbtn" data-hsel="' + h.id + '">close</button></div>' +
      '<div class="hd-stats"><div class="hd-stat"><span>Days on target</span><strong>' + met.length + '</strong><em>of ' + rec.length + ' recorded</em></div>' +
      '<div class="hd-stat"><span>Hit rate</span><strong>' + (rec.length ? Math.round(met.length / rec.length * 100) : 0) + '%</strong></div>' +
      '<div class="hd-stat"><span>Current streak</span><strong>' + cur + ' 🔥</strong></div><div class="hd-stat"><span>Best streak</span><strong>' + best + '</strong></div>' + extra + '</div>' +
      (h.id === 'wake' || h.id === 'fast' ? '<div class="chart" id="hd-chart"></div>' : '') +
      '<h3 class="hd-h">Week by week</h3><div class="hd-weeks">' + weeks.map(function (m) { var ks = byW[m], n = ks.filter(function (k) { return habitCell(h, k).state === 'met'; }).length, dd = pd(m); return '<div class="hd-w"><span class="hd-wl">' + (m === key(monday(pd(tk))) ? 'This week' : MON[dd.getMonth()] + ' ' + dd.getDate()) + '</span><span class="hd-wb"><span style="width:' + (n / 7 * 100).toFixed(1) + '%"></span></span><span class="hd-wn">' + n + ' / ' + ks.length + '</span></div>'; }).join('') + '</div>' +
      '<h3 class="hd-h">Last 14 days</h3><ul class="hd-days">' + cells.slice(-14).reverse().map(function (x) { var dd = pd(x.k); return '<li class="' + x.c.state + '"><span>' + WD[dd.getDay()] + ' ' + (dd.getMonth() + 1) + '/' + dd.getDate() + '</span><span>' + esc(x.c.text) + '</span></li>'; }).join('') + '</ul></section>';
  }
  function viewHabits() {
    var tk = todayKey(), g = D.habits.goals || {}, keys = [];
    for (var d0 = pd(HSTART); key(d0) <= tk && keys.length < 400; d0 = addDays(d0, 1)) keys.push(key(d0));
    var last28 = keys.slice(-28);
    var wkKeys = []; for (var d = monday(pd(tk)); key(d) <= tk; d = addDays(d, 1)) if (key(d) >= HSTART) wkKeys.push(key(d));
    function metDays(id) { return wkKeys.filter(function (k) { return habitCell(H(id), k).state === 'met'; }).length; }
    function tile(label, value, sub, hl) { return '<div class="tile' + (hl ? ' hl' : '') + '"><span class="label">' + label + '</span><span class="value">' + value + '</span><span class="sub">' + sub + '</span></div>'; }
    var started = tk >= HSTART;
    var html = '<div class="view">' + pageHead('✅', 'Habits', 'Small things, every day.') + habitsTabs('habits') +
      checkinHTML();
    if (!started) {
      html += '<section><div class="empty-state">✨ A fresh start on ' + esc(zDate(HSTART)) + '. Tick things off above and the charts fill in from there.</div></section></div>';
    } else {
      html += '<section><div class="sec-head"><h2>📊 This week</h2><span class="muted">👆 tap a habit to see its whole record</span></div><div class="tiles">' +
        '<button type="button" class="tile tbtn' + (HD.sel === 'wake' ? ' sel' : '') + '" data-hsel="wake"><span class="label">⏰ Avg wake-up</span><span class="value">' + tfmt(avg(wkKeys.map(function (k) { return H('wake').val(k, D.habits.days[k]); }))) + '</span><span class="sub">' + (g.wake ? 'goal: by ' + tfmt(tmin(g.wake)) : 'this week') + '</span></button>' +
        hSorted(HABITS.filter(function (h) { return h.id !== 'wake'; })).map(function (h) { var n = metDays(h.id); return '<button type="button" class="tile tbtn' + (wkKeys.length && n === wkKeys.length ? ' hl' : '') + (HD.sel === h.id ? ' sel' : '') + '" data-hsel="' + h.id + '"><span class="label">' + h.emoji + ' ' + esc(h.name) + '</span><span class="value">' + n + ' / ' + wkKeys.length + '</span><span class="sub">this week</span></button>'; }).join('') +
        '</div></section>' + habitDetailHTML(keys) +
        '<section><div class="sec-head"><h2>' + (last28.length < 28 ? 'Since ' + esc(zDate(HSTART)) : 'The last 4 weeks') + '</h2><span class="muted">tap or hover a square for details</span></div>' +
        '<div class="hgrid-wrap"><table class="hgrid"><thead><tr><th></th>' + last28.map(function (k) { var dd = pd(k); return '<th class="' + (k === tk ? 'today' : '') + (dd.getDay() === 1 ? ' mon' : '') + '" title="' + esc(fmtDate(k)) + '"><span>' + (dd.getDay() === 1 || k === last28[0] ? (dd.getMonth() + 1) + '/' + dd.getDate() : '') + '</span></th>'; }).join('') + '</tr></thead><tbody>' +
        HGROUPS.map(function (G) {
          return '<tr class="hgroup"><th colspan="' + (last28.length + 1) + '">' + G[1] + ' ' + G[2] + '</th></tr>' + hSorted(HABITS.filter(function (h) { return h.group === G[0]; })).map(function (h) {
            return '<tr><th scope="row"><button type="button" class="hn" data-hsel="' + h.id + '">' + h.emoji + ' ' + esc(h.name) + '</button><span class="hg">' + esc(h.goal(g)) + '</span></th>' + last28.map(function (k) {
              var c = habitCell(h, k), lab = h.name + ' · ' + fmtDate(k) + ': ' + c.text;
              return '<td><span class="hc ' + c.state + '" title="' + esc(lab) + '" aria-label="' + esc(lab) + '" tabindex="0"></span></td>';
            }).join('') + '</tr>';
          }).join('');
        }).join('') + '</tbody></table></div></section>' +
        weeklyTableHTML() +
        '<section class="two"><div><div class="sec-head"><h2>⏰ Mornings</h2><span class="muted">wake-up time</span></div><div class="chart" id="h-morning"></div></div>' +
        '<div><div class="sec-head"><h2>⏳ Fasting</h2><span class="muted">hours between last and first bite</span></div><div class="chart" id="h-fast"></div></div></section>' +
        mealsHTML(keys) + '</div>';
    }
    app.innerHTML = html;
    if (canEdit()) bindCheckin(app, function () { var y = window.scrollY; viewHabits(); window.scrollTo(0, y); });
    if (!started) return;
    app.querySelectorAll('[data-hsel]').forEach(function (b) { b.addEventListener('click', function () { var id = b.getAttribute('data-hsel'); HD.sel = HD.sel === id ? null : id; viewHabits(); var d = document.getElementById('hdetail'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
    var hc = document.getElementById('hd-chart');
    if (hc && HD.sel === 'wake') timeChart(hc, keys.slice(-56), [{ name: 'Woke up', color: '#111', get: function (k) { return H('wake').val(k, D.habits.days[k]); }, goal: g.wake ? tmin(g.wake) : null }], { label: 'Wake-up times' });
    if (hc && HD.sel === 'fast') barChart(hc, keys.slice(-56).map(function (k) { var v = mealFast(k), dd = pd(k); return { label: (dd.getMonth() + 1) + '/' + dd.getDate(), value: v == null ? 0 : v * 60, tip: fmtDate(k) + ': ' + (v == null ? 'no record' : v + 'h') }; }), { goal: (g.fastHours || 14) * 60, label: 'Fasting hours' });
    var gw = app.querySelector('.hgrid-wrap'); if (gw) gw.scrollLeft = gw.scrollWidth;
    timeChart(document.getElementById('h-morning'), last28, [
      { name: 'Woke up', color: '#111', get: function (k) { return H('wake').val(k, D.habits.days[k]); }, goal: g.wake ? tmin(g.wake) : null }
    ], { label: 'Wake-up times' });
    barChart(document.getElementById('h-fast'), last28.map(function (k) { var v = mealFast(k), dd = pd(k); return { label: (dd.getMonth() + 1) + '/' + dd.getDate(), value: v == null ? 0 : v * 60, tip: fmtDate(k) + ': ' + (v == null ? 'no record' : v + 'h') }; }), { goal: (g.fastHours || 14) * 60, label: 'Fasting hours' });
  }



  // ---------- words (Vocabulary Bank) ----------
  // Live link to the Vocabulary Bank (Google Apps Script web app bound to the sheet).
  var WORDS_API = 'https://script.google.com/macros/s/AKfycbxnFSIlL-eLszpHq754L7dZQFZCcMo80zi7xeRtznT1NM_9RtjkNkiy4dh4Ybx2v1nxXw/exec';
  var MASTERY = 2;
  function vocabKey() { try { return localStorage.getItem('vocabkey') || ''; } catch (e) { return ''; } }
  function mapApiRow(r) {
    var w = { status: r['Status'] || 'new', cat: r['Category'] || '', sub: r['Subcategory'] || '', word: (r['Word'] || '').trim(), en: r['English meaning'] || '', ko: r['Korean meaning'] || '', usage: r['Usage pattern'] || '', ety: r['Etymology'] || '', tip: r['Memory tip'] || '', text: r['Example from text'] || '', source: r['Source'] || '', date: r['Date added'] || '', streak: +r['Quiz streak'] || 0, record: r['Quiz record'] || '', last: r['Last quizzed'] || '' };
    var ex = r['Another example'] || ''; w.ex = ex ? ex.split(/\n?\s*\d[.)]\s+/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    if (/^\(asked/.test(w.source)) w.source = '';
    return w;
  }
  var pending = [];
  function sendResults() {
    var k = vocabKey(); if (!WORDS_API || !k || !pending.length) return;
    var batch = pending.splice(0, pending.length);
    fetch(WORDS_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: k, results: batch }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw 0; })
      .catch(function () { Array.prototype.unshift.apply(pending, batch); setTimeout(sendResults, 8000); });
  }
  function record(w, kind, correct) {
    if (kind === 'quiz') {
      var rec = (w.record || '0/0').split('/'), right = +rec[0] || 0, tries = +rec[1] || 0; tries++;
      if (correct) { right++; w.streak = (w.streak || 0) + 1; if (w.streak >= MASTERY) w.status = 'got it'; } else { w.streak = 0; w.status = 'shaky'; }
      w.record = right + '/' + tries; w.last = todayKey();
    } else if (!correct) { w.streak = 0; w.status = 'shaky'; }
    pending.push({ word: w.word, kind: kind, correct: !!correct }); sendResults();
  }
  function setStatus(w, st) {
    if (w.status === st) return;
    w.status = st; w.streak = st === 'got it' ? Math.max(w.streak || 0, MASTERY) : 0;
    var ws = lsGet('wordstatus', {}); ws[w.word] = st; lsSet('wordstatus', ws);
    pending.push({ word: w.word, kind: 'set', status: st }); sendResults();
  }
  function statusPicker(w) {
    return '<span class="wstat" role="group" aria-label="How well I know it">' + [['new', '🙈 Don\'t know'], ['shaky', '🤔 Shaky'], ['got it', '😎 Got it']].map(function (o) {
      return '<button type="button" data-wset="' + esc(o[0]) + '" data-wword="' + esc(w.word) + '" aria-pressed="' + (w.status === o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</span>';
  }
  function bindStatus(root, redraw) {
    root.querySelectorAll('[data-wset]').forEach(function (b) { b.addEventListener('click', function (e) {
      e.stopPropagation(); var w = D.words.find(function (x) { return x.word === b.getAttribute('data-wword'); });
      if (w) { setStatus(w, b.getAttribute('data-wset')); redraw(); }
    }); });
  }
  function masteryHTML(w) {
    var n = Math.min(MASTERY, w.streak || 0);
    if (w.status === 'got it' || !n) return '';
    return '<span class="mastery" title="Quiz answers right in a row">✅ ' + n + '/' + MASTERY + ' in a row</span>';
  }
  var W = { mode: 'list', cat: '', sub: '', status: '', mine: '', q: '', idx: 0, flip: false, quiz: null };
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function marks() { return lsGet('wordmarks', {}); }
  function missed() { return lsGet('wordmissed', {}); }
  function parseCSV(t) {
    var rows = [], row = [], f = '', q = false;
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  function wordsFromRows(rows) {
    var K = { 'Status': 'status', 'Category': 'cat', 'Subcategory': 'sub', 'Word': 'word', 'English meaning': 'en', 'Korean meaning': 'ko', 'Usage pattern': 'usage', 'Etymology': 'ety', 'Memory tip': 'tip', 'Example from text': 'text', 'Source': 'source', 'Another example': 'ex', 'Date added': 'date' };
    var head = rows[0].map(function (h) { return K[h.trim()] || h.trim(); });
    return rows.slice(1).map(function (r) {
      var w = {}; head.forEach(function (h, i) { w[h] = (r[i] || '').trim(); });
      var ex = w.ex ? w.ex.split(/\n?\s*\d[.)]\s+/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
      w.ex = ex; w.status = w.status || 'new'; if (/^\(asked/.test(w.source)) w.source = '';
      return w;
    }).filter(function (w) { return w.word; });
  }
  function catNum(c) { var m = /^(\d+)(?:[.-](\d+))?/.exec(c || ''); return m ? (+m[1]) * 100 + (+(m[2] || 0)) : 9999; }
  function wordSet() {
    var mk = marks(), ms = missed(), q = W.q.trim().toLowerCase();
    return D.words.filter(function (w) {
      if (W.cat && w.cat !== W.cat) return false;
      if (W.sub && w.sub !== W.sub) return false;
      if (W.status && w.status !== W.status) return false;
      if (W.mine === 'notyet' && mk[w.word] !== 'notyet') return false;
      if (W.mine === 'knew' && mk[w.word] !== 'knew') return false;
      if (W.mine === 'unseen' && mk[w.word]) return false;
      if (W.mine === 'missed' && !ms[w.word]) return false;
      if (W.mine === 'week' && !(w.date && w.date >= key(addDays(new Date(), -6)))) return false;
      if (q && (w.word + ' ' + w.ko + ' ' + w.en).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function blankRe(word) {
    var stem = function (p) { var e = p.replace(/[.*+?^${}|[\]\\]/g, '\\$&'); return e.length > 3 ? e.replace(/(e|y)$/i, '') + '[a-z]{0,4}' : e; };
    var alts = word.replace(/\([^)]*\)/g, ' ').split('/').map(function (a) {
      var parts = a.trim().split(/\s+/).filter(function (p) { return p && !/^(sb|sth|someone|something|one's|oneself|\.\.\.|~)$/i.test(p); });
      return parts.length ? parts.map(stem).join('\\s+(?:[a-z]+\\s+)?') : null;
    }).filter(Boolean).sort(function (a, b) { return b.length - a.length; });
    return alts.length ? new RegExp('\\b(?:' + alts.join('|') + ')\\b', 'i') : null;
  }
  function makeQuiz(set) {
    var sh = shuffle(set), pool = sh.filter(function (w) { return w.status !== 'got it'; }).concat(sh.filter(function (w) { return w.status === 'got it'; })).slice(0, Math.min(10, set.length)), all = D.words;
    return { i: 0, score: 0, picked: null, wrong: [], qs: pool.map(function (w) {
      var types = ['ko', 'en'], re = blankRe(w.word), sent = (w.ex || []).concat(w.text ? [w.text.replace(/^"|"$/g, '')] : []).find(function (x) { return re && re.test(x); });
      if (sent) types.push('blank');
      var t = types[Math.floor(Math.random() * types.length)];
      var others = shuffle(all.filter(function (x) { return x.word !== w.word; }));
      var near = others.filter(function (x) { return x.sub === w.sub || x.cat === w.cat; }).concat(others);
      var opts = shuffle([w].concat(near.filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 3)));
      if (t === 'ko') return { w: w, type: t, prompt: w.word, ask: 'What does this word mean?', opts: opts.map(function (o) { return { label: o.ko, ok: o === w }; }) };
      if (t === 'en') return { w: w, type: t, prompt: w.en, ask: 'Which word fits this meaning?', opts: opts.map(function (o) { return { label: o.word, ok: o === w }; }) };
      return { w: w, type: t, prompt: sent.replace(re, '_____'), ask: 'Fill in the blank.', opts: opts.map(function (o) { return { label: o.word, ok: o === w }; }) };
    }) };
  }
  function viewWords() {
    var all = D.words, set = wordSet();
    if (W.idx >= set.length) W.idx = 0;
    var cats = {}; all.forEach(function (w) { (cats[w.cat] = cats[w.cat] || {})[w.sub] = 1; });
    var catKeys = Object.keys(cats).sort(function (a, b) { return catNum(a) - catNum(b); });
    var mk = marks(), cnt = { new: 0, shaky: 0, 'got it': 0 }; all.forEach(function (w) { cnt[w.status] = (cnt[w.status] || 0) + 1; });
    var wk = all.filter(function (w) { return w.date && w.date >= key(addDays(new Date(), -6)); }).length;
    var got = cnt['got it'] || 0;
    function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }
    var html = '<div class="view">' + pageHead('🔤', 'Words') + '<section>' +
      '<div class="tiles">' +
      '<div class="tile"><span class="label">Words in the bank</span><span class="value">' + all.length + '</span><span class="sub">' + (D.wordsLive ? 'live from my Vocabulary Bank' : 'from my Vocabulary Bank') + '</span></div>' +
      '<div class="tile"><span class="label">Added this week</span><span class="value">' + wk + '</span><span class="sub">last 7 days</span></div>' +
      '<div class="tile"><span class="label">🙈 Don\'t know · 🤔 Shaky</span><span class="value">' + (cnt.new || 0) + ' · ' + (cnt.shaky || 0) + '</span><span class="sub">still learning</span></div>' +
      '<div class="tile hl"><span class="label">😎 Got it</span><span class="value">' + got + ' / ' + all.length + '</span><div class="bar goal"><span style="width:' + Math.max(0.5, got / Math.max(1, all.length) * 100).toFixed(1) + '%"></span></div><span class="sub">' + MASTERY + ' quiz answers right in a row</span></div>' +
      '</div></section>' +
      '<section class="wtools"><div class="seg" role="tablist" aria-label="Mode">' + [['list', '📋 Word list'], ['book', '📖 Book'], ['cards', '🃏 Flashcards'], ['quiz', '❓ Quiz']].map(function (m) { return '<button type="button" role="tab" data-wm="' + m[0] + '" aria-selected="' + (W.mode === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<div class="wdecks"><span class="kicker">Review decks</span>' + [['new', '🙈', 'Don\'t know'], ['shaky', '🤔', 'Shaky'], ['got it', '😎', 'Got it']].map(function (d) { return '<button type="button" class="wdeck' + (W.loop && W.status === d[0] ? ' on' : '') + '" data-wdeck="' + esc(d[0]) + '"><span class="wd-emo" aria-hidden="true">' + d[1] + '</span><span>' + d[2] + '</span><span class="num">' + (cnt[d[0]] || 0) + '</span></button>'; }).join('') + (W.loop ? '<button type="button" class="linkbtn" data-wdeck="">stop review</button>' : '') + '</div>' +
      '<details class="wfold"' + (window.innerWidth > 720 || W.cat || W.sub || W.status || W.mine || W.q ? ' open' : '') + '><summary>🔎 Filter &amp; search</summary><div class="wfilters">' +
      '<label>Meaning<select data-wf="group">' + opt('', 'All categories', W.sub ? 's:' + W.sub : (W.cat ? 'c:' + W.cat : '')) + catKeys.map(function (c) { var cur = W.sub ? 's:' + W.sub : (W.cat ? 'c:' + W.cat : ''); return '<optgroup label="' + esc(c) + '">' + opt('c:' + c, 'All of ' + c.replace(/^\d+\.\s*/, ''), cur) + Object.keys(cats[c]).sort(function (a, b) { return catNum(a.replace('-', '.')) - catNum(b.replace('-', '.')) || a.localeCompare(b, undefined, { numeric: true }); }).map(function (s) { return opt('s:' + s, s, cur); }).join('') + '</optgroup>'; }).join('') + '</select></label>' +
      '<label>How well I know it<select data-wf="mine">' + opt('', 'Every word', W.mine) + opt('unseen', 'Not checked yet', W.mine) + opt('notyet', 'Not yet (flashcards)', W.mine) + opt('missed', 'Missed in a quiz', W.mine) + opt('knew', 'I knew it', W.mine) + opt('week', 'Added this week', W.mine) + '</select></label>' +
      '<label>Status<select data-wf="status">' + opt('', 'Any', W.status) + opt('new', '🙈 Don\'t know', W.status) + opt('shaky', '🤔 Shaky', W.status) + opt('got it', '😎 Got it', W.status) + '</select></label>' +
      '<label>Search<input type="search" data-wf="q" value="' + esc(W.q) + '" placeholder="word or meaning"></label>' +
      '</div></details><p class="muted wcount">' + set.length + ' word' + (set.length === 1 ? '' : 's') + ' in this set' + (W.cat || W.sub || W.mine || W.status || W.q ? ' · <button type="button" class="linkbtn" data-wclear>clear filters</button>' : '') + '</p></section>' +
      '<section id="wbody"></section>' + wordCatsHTML() + '</div>';
    app.innerHTML = html;
    app.querySelectorAll('[data-wdeck]').forEach(function (b) { b.addEventListener('click', function () { var st = b.getAttribute('data-wdeck'); W.loop = !!st; W.status = st; W.cat = W.sub = W.mine = W.q = ''; W.idx = 0; W.round = 1; W.flip = false; W.quiz = null; if (st) W.mode = 'cards'; viewWords(); }); });
    app.querySelectorAll('[data-wm]').forEach(function (b) { b.addEventListener('click', function () { W.mode = b.getAttribute('data-wm'); W.quiz = null; W.flip = false; viewWords(); }); });
    app.querySelector('[data-wf="group"]').addEventListener('change', function (e) { var v = e.target.value; W.cat = v.indexOf('c:') === 0 ? v.slice(2) : ''; W.sub = v.indexOf('s:') === 0 ? v.slice(2) : ''; W.idx = 0; W.quiz = null; viewWords(); });
    ['mine', 'status'].forEach(function (k) { app.querySelector('[data-wf="' + k + '"]').addEventListener('change', function (e) { W[k] = e.target.value; W.idx = 0; W.quiz = null; viewWords(); }); });
    var qi = app.querySelector('[data-wf="q"]'); qi.addEventListener('change', function () { W.q = qi.value; W.idx = 0; W.quiz = null; viewWords(); });
    var cl = app.querySelector('[data-wclear]'); if (cl) cl.addEventListener('click', function () { W.cat = W.sub = W.mine = W.status = W.q = ''; W.idx = 0; W.quiz = null; viewWords(); });
    app.querySelectorAll('[data-wcat]').forEach(function (b) { b.addEventListener('click', function () { W.cat = b.getAttribute('data-wcat'); W.sub = ''; W.idx = 0; W.quiz = null; W.mode = 'list'; viewWords(); window.scrollTo(0, 0); }); });
    drawWordBody(set);
  }
  function wordCatsHTML() {
    var by = {}; (D.words || []).forEach(function (w) { var c = w.cat || 'Other'; var o = by[c] = by[c] || { n: 0, got: 0, shaky: 0 }; o.n++; if (w.status === 'got it') o.got++; if (w.status === 'shaky') o.shaky++; });
    var cats = Object.keys(by).sort(function (a, b) { return catNum(a) - catNum(b); }), max = Math.max.apply(null, cats.map(function (c) { return by[c].n; }).concat([1]));
    return '<section><div class="sec-head"><h2>🗂️ By meaning</h2><span class="legend"><span><i style="background:#e1ad01"></i>Got it</span><span><i style="background:#8f8f8f"></i>Shaky</span><span><i style="background:#d9d9d9"></i>New</span></span></div><div class="wcats">' + cats.map(function (c) {
      var o = by[c], nw = o.n - o.got - o.shaky;
      return '<button type="button" class="wcat" data-wcat="' + esc(c) + '"><span class="wc-name">' + esc(c.replace(/^\d+\.\s*/, '')) + '</span><span class="wc-bar" style="width:' + (o.n / max * 100).toFixed(1) + '%"><i style="flex:' + o.got + ';background:#e1ad01"></i><i style="flex:' + o.shaky + ';background:#8f8f8f"></i><i style="flex:' + nw + ';background:#d9d9d9"></i></span><span class="wc-n">' + o.got + ' / ' + o.n + '</span></button>';
    }).join('') + '</div></section>';
  }
  function wordPages(w) {
    var mk = marks()[w.word];
    var left = '<div class="page left"><div class="pg-top"><span>' + esc(w.sub || w.cat) + '</span>' + (w.date ? '<span>' + esc(w.date) + '</span>' : '') + '</div>' +
      '<h2 class="w-word">' + esc(w.word) + '</h2>' +
      (w.ko ? '<div class="wf wf-ko"><span class="wf-lab">🇰🇷 뜻</span><div class="wf-v"><strong>' + esc(w.ko) + '</strong></div></div>' : '') +
      (w.en ? '<div class="wf wf-en"><span class="wf-lab">📖 Meaning</span><div class="wf-v">' + esc(w.en) + '</div></div>' : '') +
      (w.usage ? '<div class="wf wf-usage"><span class="wf-lab">🧩 Patterns</span><div class="wf-v">' + usageHTML(w.usage) + '</div></div>' : '') +
      (w.ety ? '<div class="wf wf-ety"><span class="wf-lab">🔎 Roots</span><div class="wf-v">' + esc(w.ety) + '</div></div>' : '') +
      '<div class="pg-foot">' + masteryHTML(w) + (statusPicker(w) || '<span class="pill ' + (w.status === 'shaky' ? '' : 'soft') + '">' + esc(w.status) + '</span>') + (w.record ? '<span class="muted pg-rec">quiz ' + esc(w.record) + ' right</span>' : '') + '</div></div>';
    var right = '<div class="page right">' + (w.tip ? '<div class="wf wf-tip"><span class="wf-lab">💡 Memory tip</span><div class="wf-v">' + esc(w.tip) + '</div></div>' : '') +
      (w.text ? '<div class="wf wf-text"><span class="wf-lab">📍 Where I met it</span><div class="wf-v"><blockquote>' + esc(w.text) + '</blockquote>' + (w.source ? '<span class="muted w-src">' + esc(w.source) + '</span>' : '') + '</div></div>' : '') +
      (w.ex && w.ex.length ? '<div class="wf wf-ex"><span class="wf-lab">' + (w.ex.length === 1 ? '💬 Example' : '💬 Examples') + '</span><div class="wf-v">' + exHTML(w) + '</div></div>' : '') + '</div>';
    return left + right;
  }
  function drawWordBody(set) {
    var box = document.getElementById('wbody');
    if (!set.length) { box.innerHTML = '<div class="empty-state">No words in this set yet.</div>'; return; }
    var w = set[W.idx];
    function nav() {
      return '<div class="wnav"><button type="button" class="btn" data-wprev ' + (W.idx ? '' : 'disabled') + '>← Prev</button><span class="muted">' + (W.idx + 1) + ' / ' + set.length + '</span><button type="button" class="btn" data-wshuffle>Shuffle</button><button type="button" class="btn" data-wnext ' + (W.idx < set.length - 1 ? '' : 'disabled') + '>Next →</button></div>';
    }
    function bindNav() {
      var p = box.querySelector('[data-wprev]'), n = box.querySelector('[data-wnext]'), sh = box.querySelector('[data-wshuffle]');
      if (p) p.addEventListener('click', function () { W.idx--; W.flip = false; drawWordBody(set); });
      if (n) n.addEventListener('click', function () { W.idx++; W.flip = false; drawWordBody(set); });
      if (sh) sh.addEventListener('click', function () { var s2 = shuffle(set); set.length = 0; Array.prototype.push.apply(set, s2); W.idx = 0; W.flip = false; drawWordBody(set); });
    }
    if (W.mode === 'book') {
      box.innerHTML = '<div class="wbook" aria-live="polite">' + wordPages(w) + '</div>' + nav() + '<p class="muted wkeys">Tip: use the ← → keys to turn pages.</p>';
      bindNav(); bindStatus(box, function () { drawWordBody(set); });
    } else if (W.mode === 'cards') {
      box.innerHTML = '<div class="fcard' + (W.flip ? ' flipped' : '') + '" tabindex="0" role="button" aria-label="Flip card"><div class="face front"><span class="w-lab">' + esc(w.sub || '') + '</span><h2 class="w-word">' + esc(w.word) + '</h2><span class="muted">Say the meaning, then click to flip</span></div>' +
        '<div class="face back"><div class="w-ko">' + esc(w.ko) + '</div><p class="w-en">' + esc(w.en) + '</p>' + (w.tip ? '<p class="w-tipline">' + esc(w.tip) + '</p>' : '') + '</div></div>' +
        (W.loop ? '<p class="muted wround">Round ' + (W.round || 1) + ' · ' + set.length + ' left in this deck</p>' : '') + '<div class="wnav judge three"><button type="button" class="btn" data-wst="new">🙈 Don\'t know</button><button type="button" class="btn" data-wst="shaky">🤔 Shaky</button><button type="button" class="btn accent" data-wst="got it">😎 Got it</button></div>' + nav();
      var c = box.querySelector('.fcard'); function flip() { W.flip = !W.flip; c.classList.toggle('flipped', W.flip); }
      c.addEventListener('click', flip); c.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } });
      box.querySelectorAll('[data-wst]').forEach(function (b) { b.addEventListener('click', function () {
        var st = b.getAttribute('data-wst'), m = marks(); m[w.word] = st === 'got it' ? 'knew' : 'notyet'; lsSet('wordmarks', m);
        setStatus(w, st); W.flip = false;
        if (W.loop) { var left = st === W.status; if (left) W.idx++; if (W.idx >= wordSet().length || (!left && W.idx >= wordSet().length)) { W.idx = 0; W.round = (W.round || 1) + 1; } viewWords(); return; }
        if (W.idx < set.length - 1) W.idx++; drawWordBody(set);
      }); });
      bindNav();
    } else if (W.mode === 'quiz') {
      if (!W.quiz) W.quiz = makeQuiz(set);
      var Q = W.quiz;
      if (Q.i >= Q.qs.length) {
        box.innerHTML = '<div class="qdone"><span class="kicker">Quiz done</span><div class="big">' + Q.score + ' / ' + Q.qs.length + '</div>' +
          (Q.mastered && Q.mastered.length ? '<p>★ Now got it: ' + Q.mastered.map(esc).join(', ') + '</p>' : '') + (Q.wrong.length ? '<p>Words to look at again:</p><div class="chips">' + Q.wrong.map(function (x) { return '<span class="pill">' + esc(x) + '</span>'; }).join('') + '</div>' : '<p>Every one right. 🎉</p>') +
          '<div class="btn-row"><button type="button" class="btn primary" data-qnew>New quiz</button>' + (Q.wrong.length ? '<button type="button" class="btn" data-qmissed>Study the ones I missed</button>' : '') + '</div></div>';
        box.querySelector('[data-qnew]').addEventListener('click', function () { W.quiz = null; drawWordBody(set); });
        var qm = box.querySelector('[data-qmissed]'); if (qm) qm.addEventListener('click', function () { W.mine = 'missed'; W.mode = 'book'; W.quiz = null; W.idx = 0; viewWords(); });
        return;
      }
      var q = Q.qs[Q.i];
      box.innerHTML = '<div class="quiz"><div class="qhead"><span class="kicker">Question ' + (Q.i + 1) + ' of ' + Q.qs.length + '</span><span class="muted">Score ' + Q.score + '</span></div><div class="bar goal"><span style="width:' + (Q.i / Q.qs.length * 100) + '%"></span></div>' +
        (Q.i === 0 && Q.picked == null && !(WORDS_API && vocabKey()) ? '<p class="muted qnote">Practice mode: results on this device are not saved to the Vocabulary Bank.</p>' : '') + '<p class="qask">' + q.ask + '</p><div class="qprompt ' + q.type + '">' + esc(q.prompt) + '</div>' +
        '<div class="qopts">' + q.opts.map(function (o, i) { var cls = Q.picked == null ? '' : (o.ok ? ' right' : (Q.picked === i ? ' wrong' : '')); return '<button type="button" class="qopt' + cls + '" data-qo="' + i + '"' + (Q.picked == null ? '' : ' disabled') + '>' + esc(o.label) + '</button>'; }).join('') + '</div>' +
        (Q.picked != null ? '<div class="qfeed">' + masteryHTML(q.w) + ' <strong>' + esc(q.w.word) + '</strong> · ' + esc(q.w.ko) + (q.w.tip ? '<br><span class="muted">' + esc(q.w.tip) + '</span>' : '') + '</div><div class="btn-row"><button type="button" class="btn primary" data-qnext>' + (Q.i < Q.qs.length - 1 ? 'Next question →' : 'See my score') + '</button></div>' : '') + '</div>';
      box.querySelectorAll('[data-qo]').forEach(function (b) { b.addEventListener('click', function () {
        Q.picked = +b.getAttribute('data-qo'); var ms = missed();
        var ok = q.opts[Q.picked].ok, before = q.w.status;
        if (ok) { Q.score++; if (ms[q.w.word]) { delete ms[q.w.word]; } } else { Q.wrong.push(q.w.word); ms[q.w.word] = (ms[q.w.word] || 0) + 1; }
        record(q.w, 'quiz', ok); if (ok && before !== 'got it' && q.w.status === 'got it') Q.mastered = (Q.mastered || []).concat(q.w.word);
        lsSet('wordmissed', ms); drawWordBody(set);
      }); });
      var nx = box.querySelector('[data-qnext]'); if (nx) nx.addEventListener('click', function () { Q.i++; Q.picked = null; drawWordBody(set); });
    } else {
      drawWordList(box, set);
    }
  }
  // ---------- word list (study by category, choose what to show) ----------
  function exHTML(w) {
    var re = blankRe(w.word), f = function (x) { return re ? esc(x).replace(re, function (m) { return '<mark>' + m + '</mark>'; }) : esc(x); };
    if (!w.ex || !w.ex.length) return '';
    return w.ex.length === 1 ? '<p class="w-ex1">' + f(w.ex[0]) + '</p>' : '<ol class="w-ex">' + w.ex.map(function (x) { return '<li>' + f(x) + '</li>'; }).join('') + '</ol>';
  }
  function usageHTML(u) {
    var parts = String(u || '').split(/\n|;\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    return '<ul class="w-use">' + parts.map(function (x) { var m = /^(.*?)\s+(?:=|→|—)\s+(.*)$/.exec(x); return '<li>' + (m ? '<span class="wu-p">' + esc(m[1]) + '</span><span class="wu-k">' + esc(m[2]) + '</span>' : '<span class="wu-p">' + esc(x) + '</span>') + '</li>'; }).join('') + '</ul>';
  }
  var LIST_FIELDS = [['ko', 'Korean'], ['en', 'English'], ['usage', 'Patterns'], ['ex', 'Examples'], ['tip', 'Memory tip'], ['ety', 'Roots'], ['text', 'Where I met it']];
  function listShow() { var d = { ko: true, en: false, usage: false, ex: false, tip: false, ety: false, text: false }; return Object.assign(d, lsGet('wordlistshow', {})); }
  var listOpen = {};
  function drawWordList(box, set) {
    var show = listShow(), anyOn = LIST_FIELDS.some(function (f) { return show[f[0]]; });
    var groups = {}, order = [];
    set.slice().sort(function (a, b) { return catNum(a.cat) - catNum(b.cat) || (a.sub || '').localeCompare(b.sub || '', undefined, { numeric: true }) || a.word.localeCompare(b.word); }).forEach(function (x) {
      var g = (x.cat || 'Other') + '\u0001' + (x.sub || ''); if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(x);
    });
    function field(w, k) {
      var re = blankRe(w.word);
      function box(cls, lab, inner) { return '<div class="wf wf-' + cls + '"><span class="wf-lab">' + lab + '</span><div class="wf-v">' + inner + '</div></div>'; }
      if (k === 'ko') return w.ko ? box('ko', '🇰🇷 뜻', '<strong>' + esc(w.ko) + '</strong>') : '';
      if (k === 'en') return w.en ? box('en', '📖 Meaning', esc(w.en)) : '';
      if (k === 'usage') return w.usage ? box('usage', '🧩 Patterns', usageHTML(w.usage)) : '';
      if (k === 'ety') return w.ety ? box('ety', '🔎 Roots', esc(w.ety)) : '';
      if (k === 'tip') return w.tip ? box('tip', '💡 Memory tip', esc(w.tip)) : '';
      if (k === 'text') return w.text ? box('text', '📍 Where I met it', '<blockquote>' + esc(w.text) + '</blockquote>' + (w.source ? '<span class="muted w-src">' + esc(w.source) + '</span>' : '')) : '';
      if (k === 'ex') return w.ex && w.ex.length ? box('ex', w.ex.length === 1 ? '💬 Example' : '💬 Examples', exHTML(w)) : '';
      return '';
    }
    var lastCat = '';
    var body = order.map(function (g) {
      var parts = g.split('\u0001'), cat = parts[0], sub = parts[1], head = '';
      if (cat !== lastCat) { head = '<h2 class="wl-cat">' + esc(cat) + '</h2>'; lastCat = cat; }
      return head + '<div class="wgroup"><h3>' + esc(sub || cat) + ' <span class="muted wl-n">' + groups[g].length + '</span></h3><div class="wl-items' + (anyOn ? '' : ' compact') + '">' + groups[g].map(function (w) {
        var open = !!listOpen[w.word], fields = LIST_FIELDS.filter(function (f) { return show[f[0]] || open; }).map(function (f) { return field(w, f[0]); }).join('');
        return '<article class="wl-item' + (open ? ' open' : '') + (fields ? ' has-body' : '') + '"><div class="wl-head"><button type="button" class="wl-word" data-wlpeek="' + esc(w.word) + '" title="' + (open ? 'Hide details' : 'Show everything for this word') + '">' + esc(w.word) + '</button>' + (masteryHTML(w) ? '<div class="wl-meta">' + masteryHTML(w) + '</div>' : '') + '<button type="button" class="linkbtn wl-open" data-wopen="' + esc(w.word) + '">📒 open in book</button></div>' + (fields ? '<div class="wl-body">' + fields + '</div>' : '') + '<div class="wl-st">' + statusPicker(w) + '</div></article>';
      }).join('') + '</div></div>';
    }).join('');
    box.innerHTML = '<div class="wl-tools"><span class="w-lab">Show</span><div class="wl-toggles">' + LIST_FIELDS.map(function (f) { return '<button type="button" class="wl-tg" data-wltg="' + f[0] + '" aria-pressed="' + !!show[f[0]] + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      '<div class="wl-quick"><button type="button" class="linkbtn" data-wlall="1">show all</button> · <button type="button" class="linkbtn" data-wlall="0">words only (test myself)</button></div>' +
      '<p class="muted wl-hint">' + (anyOn ? 'Tap a word to see everything about it.' : 'Words only: say the meaning, then tap a word to check.') + '</p></div>' + body;
    box.querySelectorAll('[data-wltg]').forEach(function (b) { b.addEventListener('click', function () { var s2 = listShow(), k = b.getAttribute('data-wltg'); s2[k] = !s2[k]; lsSet('wordlistshow', s2); drawWordList(box, set); }); });
    box.querySelectorAll('[data-wlall]').forEach(function (b) { b.addEventListener('click', function () { var on = b.getAttribute('data-wlall') === '1', s2 = {}; LIST_FIELDS.forEach(function (f) { s2[f[0]] = on; }); lsSet('wordlistshow', s2); listOpen = {}; drawWordList(box, set); }); });
    box.querySelectorAll('[data-wlpeek]').forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-wlpeek'); listOpen[k] = !listOpen[k]; drawWordList(box, set); }); });
    box.querySelectorAll('[data-wopen]').forEach(function (b) { b.addEventListener('click', function () { W.idx = set.findIndex(function (x) { return x.word === b.getAttribute('data-wopen'); }); W.mode = 'book'; viewWords(); window.scrollTo(0, 0); }); });
    bindStatus(box, function () { var y = window.scrollY; drawWordList(box, set); window.scrollTo(0, y); });
  }
  document.addEventListener('keydown', function (e) {
    if (location.hash !== '#words' || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName) || (W.mode !== 'book' && W.mode !== 'cards')) return;
    var b = document.querySelector(e.key === 'ArrowRight' ? '[data-wnext]' : (e.key === 'ArrowLeft' ? '[data-wprev]' : null));
    if (b && !b.disabled) b.click();
  });

  // ---------- 용규 (calendar + bucket list, Korean) ----------
  var WK = { tab: 'cal', month: null, sel: null };
  var KWD = ['일', '월', '화', '수', '목', '금', '토'];
  function k12(hhmm) { var a = hhmm.split(':'), h = +a[0]; return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + (+a[1] ? ':' + a[1] : '시'); }
  function viewWeek() {
    var P = D.plans || { items: [] }, items = P.items || [], tk = todayKey(), together = P.together || [], bucket = P.bucket || [], watch = P.watch || [], routine = P.routine || [];
    function byDate(k) { return items.filter(function (it) { return it.date === k; }).sort(function (x, y) { return (x.time || '') < (y.time || '') ? -1 : 1; }); }
    function isTg(k) { return together.some(function (t) { return k >= t.from && k <= t.to; }); }
    function md(k) { var d = pd(k); return (d.getMonth() + 1) + '/' + d.getDate() + ' (' + KWD[d.getDay()] + ')'; }
    var upcoming = items.filter(function (it) { return it.date >= tk && !it.done; }).sort(function (x, y) { return x.date < y.date ? -1 : 1; })[0];
    if (!WK.month) WK.month = (upcoming ? upcoming.date : tk).slice(0, 7);
    if (!WK.sel) WK.sel = byDate(tk).length ? tk : (upcoming ? upcoming.date : tk);
    var dd = upcoming ? Math.round((pd(upcoming.date) - pd(tk)) / 864e5) : null;
    var tgLine = '';
    together.forEach(function (t) {
      if (t.to < tk) return;
      var len = Math.round((pd(t.to) - pd(t.from)) / 864e5) + 1, rng = t.from.slice(5).replace('-', '/') + ' – ' + t.to.slice(5).replace('-', '/');
      if (tk < t.from) tgLine += '<p class="lede">💛 ' + esc(t.label || '함께하는 날') + ' ' + rng + ' (' + len + '일) · 시작까지 <b>D-' + Math.round((pd(t.from) - pd(tk)) / 864e5) + '</b></p>';
      else tgLine += '<p class="lede">💛 ' + esc(t.label || '함께하는 날') + ' ' + (Math.round((pd(tk) - pd(t.from)) / 864e5) + 1) + '일째 · ' + len + '일 중 <b>' + (Math.round((pd(t.to) - pd(tk)) / 864e5) + 1) + '일</b> 남았어요</p>';
    });
    var head = '<section style="display:grid;gap:14px"><span class="kicker">용규 & 현진</span><h1>우리의 데이트 계획</h1>' +
      (upcoming ? '<p class="lede">다음 만남: <b>' + esc(upcoming.short || upcoming.title) + '</b> · ' + md(upcoming.date) + ' · ' + (dd === 0 ? '오늘!' : 'D-' + dd) + '</p>' : '') + tgLine +
      '<div class="yk-tabs" role="tablist"><button class="btn' + (WK.tab === 'cal' ? ' on' : '') + '" data-yt="cal" role="tab" aria-selected="' + (WK.tab === 'cal') + '">📅 달력</button>' +
      '<button class="btn' + (WK.tab === 'bucket' ? ' on' : '') + '" data-yt="bucket" role="tab" aria-selected="' + (WK.tab === 'bucket') + '">💛 버킷리스트 <span class="muted">' + bucket.filter(function (b) { return b.done; }).length + '/' + bucket.length + '</span></button>' +
      '<button class="btn' + (WK.tab === 'watch' ? ' on' : '') + '" data-yt="watch" role="tab" aria-selected="' + (WK.tab === 'watch') + '">🎬 같이 볼 것 <span class="muted">' + watch.filter(function (b) { return b.done; }).length + '/' + watch.length + '</span></button>' +
      '<button class="btn' + (WK.tab === 'routine' ? ' on' : '') + '" data-yt="routine" role="tab" aria-selected="' + (WK.tab === 'routine') + '">🌏 장거리 루틴</button></div></section>';
    var body;
    if (WK.tab === 'routine') {
      body = '<section><div class="sec-head"><h2>떨어져 있을 때 우리 루틴</h2><span class="muted">' + routine.length + '개</span></div>' +
        (routine.length ? '<ul class="rt-list">' + routine.map(function (r) {
          return '<li class="rt-item"><div class="rt-when"><b>' + esc(r.when || '') + '</b>' + (r.time ? '<span>' + esc(r.time) + '</span>' : '') + '</div><div><strong>' + esc(r.title) + '</strong>' +
            (r.items && r.items.length ? '<ul class="rt-sub">' + r.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
            (r.note ? '<p class="muted">' + esc(r.note) + '</p>' : '') + '</div></li>';
        }).join('') + '</ul>' : '<div class="empty-state">떨어져 있어도 함께하는 시간을 정해 봐요 🌏</div>') + '</section>';
    } else if (WK.tab === 'watch') {
      var wOpen = watch.filter(function (b) { return !b.done; }), wDid = watch.filter(function (b) { return b.done; });
      body = '<section><div class="sec-head"><h2>용규랑 같이 볼 것</h2><span class="muted">' + wDid.length + ' / ' + watch.length + ' 봤어요</span></div>' +
        (watch.length ? '<ul class="bk-list">' + wOpen.concat(wDid).map(function (b) { return '<li class="bk-item' + (b.done ? ' done' : '') + '"><span class="ck" aria-hidden="true">' + (b.done ? '✓' : '') + '</span><span><strong>' + esc(b.title) + '</strong>' + (b.en ? ' <span class="muted">' + esc(b.en) + '</span>' : '') + (b.done && b.done !== true ? ' <span class="muted">· ' + esc(b.done) + '</span>' : '') + ((b.kind || b.where) ? '<br><span class="muted">' + esc([b.kind, b.where].filter(Boolean).join(' · ')) + '</span>' : '') + (b.note ? '<br><span class="muted">' + esc(b.note) + '</span>' : '') + '</span></li>'; }).join('') + '</ul>'
          : '<div class="empty-state">같이 보고 싶은 걸 모아 봐요 🎬</div>') + '</section>';
    } else if (WK.tab === 'bucket') {
      var open = bucket.filter(function (b) { return !b.done; }), did = bucket.filter(function (b) { return b.done; });
      body = '<section><div class="sec-head"><h2>용규랑 하고 싶은 것</h2><span class="muted">' + did.length + ' / ' + bucket.length + ' 이룸</span></div>' +
        (bucket.length ? '<ul class="bk-list">' + open.concat(did).map(function (b) { return '<li class="bk-item' + (b.done ? ' done' : '') + '"><span class="ck" aria-hidden="true">' + (b.done ? '✓' : '') + '</span><span><strong>' + esc(b.title) + '</strong>' + (b.done && b.done !== true ? ' <span class="muted">· ' + esc(b.done) + '</span>' : '') + (b.note ? '<br><span class="muted">' + esc(b.note) + '</span>' : '') + '</span></li>'; }).join('') + '</ul>'
          : '<div class="empty-state">같이 하고 싶은 걸 하나씩 모아 봐요 💛</div>') + '</section>';
    } else {
      var m = pd(WK.month + '-01'), mEnd = new Date(m.getFullYear(), m.getMonth() + 1, 0), lead = (m.getDay() + 6) % 7, cells = '';
      for (var i = 0; i < lead; i++) cells += '<span class="yk-cell empty"></span>';
      for (var d = 1; d <= mEnd.getDate(); d++) {
        var k = key(new Date(m.getFullYear(), m.getMonth(), d)), list = byDate(k), seen = {}, chips = [];
        list.forEach(function (it) { var l = it.short || it.title; if (!seen[l]) { seen[l] = 1; chips.push(l); } });
        cells += '<button type="button" class="yk-cell' + (isTg(k) ? ' tg' : '') + (k === tk ? ' today' : '') + (k === WK.sel ? ' sel' : '') + (list.length ? ' has' : '') + '" data-yd="' + k + '" aria-pressed="' + (k === WK.sel) + '"><span class="d">' + d + '</span>' +
          chips.slice(0, 2).map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') + (chips.length > 2 ? '<span class="more">+' + (chips.length - 2) + '</span>' : '') + '</button>';
      }
      var sl = byDate(WK.sel);
      var panel = '<div class="yk-panel"><h3>' + md(WK.sel) + (isTg(WK.sel) ? ' <span class="pill goal">함께</span>' : '') + '</h3>' +
        (sl.length ? '<ul>' + sl.map(function (it) {
          return '<li class="pl-item' + (it.done ? ' done' : '') + '"><span class="pl-time">' + (it.time ? k12(it.time) : (it.when ? esc(it.when) : '하루 종일')) + '</span><strong>' + esc(it.title) + '</strong>' +
            (it.place ? '<span class="pl-meta">📍 ' + esc(it.place) + '</span>' : '') + (it.note ? '<span class="pl-note">' + esc(it.note) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' : '<p class="muted">이날은 아직 계획이 없어요.</p>') + '</div>';
      body = '<section class="yk-cal"><div><div class="hc-top"><button type="button" class="btn" data-ym="-1" aria-label="지난달">←</button><label class="yk-mpick"><span class="sr-only">달 고르기</span><h2>' + m.getFullYear() + '년 ' + (m.getMonth() + 1) + '월 ▾</h2><input type="month" data-ymp value="' + WK.month + '"></label><button type="button" class="btn" data-ym="1" aria-label="다음 달">→</button></div>' +
        '<div class="yk-grid">' + ['월', '화', '수', '목', '금', '토', '일'].map(function (x) { return '<span class="dow">' + x + '</span>'; }).join('') + cells + '</div></div>' + panel + '</section>';
    }
    app.innerHTML = '<div class="view" lang="ko">' + head + body + '</div>';
    app.querySelectorAll('[data-yt]').forEach(function (bt) { bt.addEventListener('click', function () { WK.tab = bt.getAttribute('data-yt'); viewWeek(); }); });
    app.querySelectorAll('[data-ym]').forEach(function (bt) { bt.addEventListener('click', function () { var x = pd(WK.month + '-01'); x.setMonth(x.getMonth() + +bt.getAttribute('data-ym')); WK.month = key(x).slice(0, 7); viewWeek(); }); });
    var mp = app.querySelector('[data-ymp]'); if (mp) mp.addEventListener('change', function () { if (mp.value) { WK.month = mp.value; viewWeek(); } });
    app.querySelectorAll('[data-yd]').forEach(function (bt) { bt.addEventListener('click', function () { WK.sel = bt.getAttribute('data-yd'); viewWeek(); var pn = app.querySelector('.yk-panel'); if (pn && window.innerWidth < 860) pn.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
  }

  // ---------- goals & bucket list ----------
  function viewGoals() {
    var G = D.goals || { goals: [], bucket: [] }, goals = G.goals || [], bucket = G.bucket || [];
    function pct(g) { if (g.auto === 'study10k') return Math.min(100, lifetime() / 60 / 10000 * 100); return g.progress == null ? null : +g.progress; }
    function goalHTML(g) {
      var p = pct(g), done = g.status === 'done';
      return '<li class="gl-item' + (done ? ' done' : '') + (g.status === 'paused' ? ' paused' : '') + '"><div class="gl-top"><span class="kicker">' + esc(g.area || 'Goal') + (g.by ? ' · by ' + esc(g.by) : '') + '</span>' + (done ? '<span class="pill goal">done</span>' : (g.status === 'paused' ? '<span class="pill">paused</span>' : '')) + '</div>' +
        '<h3>' + esc(g.title) + '</h3>' + (g.note ? '<p class="muted">' + esc(g.note) + '</p>' : '') +
        (p != null ? '<div class="gl-bar"><span style="width:' + (done ? 100 : p).toFixed(1) + '%"></span></div><span class="gl-pct">' + (done ? 100 : p).toFixed(p < 10 && !done ? 2 : 0) + '%</span>' : '') + '</li>';
    }
    var open = bucket.filter(function (b) { return !b.done; }), did = bucket.filter(function (b) { return b.done; });
    function bHTML(b) { return '<li class="bk-item' + (b.done ? ' done' : '') + '"><span class="ck" aria-hidden="true">' + (b.done ? '✓' : '') + '</span><span><strong>' + esc(b.title) + '</strong>' + (b.done && b.done !== true ? ' <span class="muted">· ' + esc(b.done) + '</span>' : '') + (b.with ? ' <span class="muted">· with ' + esc(b.with) + '</span>' : '') + (b.note ? '<br><span class="muted">' + esc(b.note) + '</span>' : '') + '</span></li>'; }
    app.innerHTML = '<div class="view"><section style="display:grid;gap:14px"><span class="kicker">Goals</span><h1>Where I\'m headed.</h1></section>' +
      '<section><div class="sec-head"><h2>Goals</h2><span class="muted">' + goals.filter(function (g) { return g.status !== 'done'; }).length + ' in progress</span></div>' +
      (goals.length ? '<ul class="gl-list">' + goals.map(goalHTML).join('') + '</ul>' : '<div class="empty-state">No goals yet.</div>') + '</section>' +
      '<p><a class="more" href="#bucket">Bucket list →</a></p></div>';
  }

  // ---------- library (Zotero) ----------
  var LIB = { tab: 'all', sort: 'last', dir: -1, status: 'all', q: '', field: '', month: null, day: null };
  var ZSTATUS = { reading: 'Reading', done: 'Done', 'to-read': 'To read' };
  var ZTYPE = { journalArticle: 'Article', book: 'Book', bookSection: 'Chapter', encyclopediaArticle: 'Encyclopedia', thesis: 'Thesis', report: 'Report', webpage: 'Web' };
  var FCOL = {
    'Epistemology': ['#dbeafe', '#1d4ed8', '🔍'], 'Philosophy of language': ['#ede9fe', '#6d28d9', '💬'], 'Ethics': ['#dcfce7', '#15803d', '⚖️'],
    'Political philosophy': ['#fee2e2', '#b91c1c', '🏛️'], 'Philosophy of law': ['#e0e7ff', '#3730a3', '📜'], 'Feminist philosophy': ['#fce7f3', '#be185d', '♀️'],
    'Philosophy of mind': ['#cffafe', '#0e7490', '🧠'], 'Metaphysics': ['#f3e8ff', '#7e22ce', '🌌'], 'Psychoanalysis': ['#ffedd5', '#c2410c', '🛋️'],
    'Post-structuralism': ['#fef9c3', '#a16207', '🌀'], 'Critical theory': ['#e7e5e4', '#44403c', '🔦'], 'Philosophy of education': ['#d1fae5', '#047857', '🍎'], 'Unsorted': ['#f4f4f5', '#52525b', '📄']
  };
  function fc(f) { return FCOL[f] || FCOL.Unsorted; }
  function fChip(f, btn) { var c = fc(f), st = ' style="background:' + c[0] + ';color:' + c[1] + '"'; return btn ? '<button type="button" class="fchip"' + st + ' data-zf="' + esc(f) + '">' + c[2] + ' ' + esc(f) + '</button>' : '<span class="fchip"' + st + '>' + c[2] + ' ' + esc(f) + '</span>'; }
  function zShort(t) { var w = String(t || '').split(/[:?.]/)[0].split(/\s+/); return w.slice(0, 4).join(' ') + (w.length > 4 ? '…' : ''); }
  function zItems() { return (D.zot && D.zot.items) || []; }
  function zAuthorShort(a) { var p = String(a || '').split('; ').filter(Boolean); if (!p.length) return ''; var f = p[0].split(',')[0]; return p.length > 2 ? f + ' et al.' : p.length === 2 ? f + ' & ' + p[1].split(',')[0] : f; }
  function zF(x) { return x.fields || []; }
  function zRead(x) { return x.last || ''; }
  function zDate(k) { var d = pd(k); return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
  function zNotes(x) { var t = String(x.title || '').toLowerCase().slice(0, 40); var b = D.library.find(function (l) { return String(l.title || '').toLowerCase().slice(0, 40) === t; }); return b ? b.id : null; }
  function zSort(list) {
    var s = LIB.sort, d = LIB.dir;
    function v(x) { return s === 'title' ? String(x.title).toLowerCase().replace(/^(the|a|an) /, '') : s === 'author' ? String(x.authors).toLowerCase() : s === 'year' ? (x.year || '0') : zRead(x) || '0000'; }
    return list.slice().sort(function (a, b) { var A = v(a), B = v(b); return (A < B ? -1 : A > B ? 1 : 0) * d; });
  }
  function zTitleCell(x) {
    var nid = zNotes(x);
    return '<span class="zt">' + esc(x.title) + '</span>' + (x.venue ? '<span class="zv">' + esc(x.venue) + '</span>' : '') +
      '<span class="zl">' +
      (isOwner() ? '<a class="pill soft" href="zotero://select/library/items/' + esc(x.key) + '">Zotero ↗</a>' : '') +
      (x.link ? '<a class="pill soft" href="' + esc(x.link) + '" target="_blank" rel="noopener">Source ↗</a>' : '') + '</span>';
  }
  function zTable(list) {
    function th(k, label) { var on = LIB.sort === k; return '<th scope="col"><button type="button" data-zs="' + k + '" aria-sort="' + (on ? (LIB.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' + label + (on ? (LIB.dir > 0 ? ' ↑' : ' ↓') : '') + '</button></th>'; }
    return '<div class="tscroll"><table class="ztable"><thead><tr>' + th('title', 'Title') + th('author', 'Author') + th('year', 'Year') + '<th scope="col">Field</th>' + th('last', 'Last read') + '<th scope="col" class="r">Highlights</th></tr></thead><tbody>' +
      list.map(function (x) {
        return '<tr class="s-' + esc(x.status) + '"><td class="z-ti">' + zTitleCell(x) + '</td><td class="z-au">' + esc(zAuthorShort(x.authors)) + '</td><td class="num z-yr">' + esc(x.year || '–') + '</td><td class="z-fi"><span class="zfc">' + zF(x).map(function (c) { return fChip(c, true); }).join('') + '</span></td><td class="num z-la">' + (x.last ? '<span class="z-mlab">read </span>' + esc(zDate(x.last)) : '–') + '</td><td class="num r z-n">' + (x.n ? '<span class="z-mlab">✏️ </span>' + x.n : '–') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function viewLibrary() {
    var all = zItems();
    var q = LIB.q.toLowerCase();
    var list = all.filter(function (x) {
      return (LIB.status === 'all' || x.status === LIB.status) &&
        (!q || (x.title + ' ' + x.authors + ' ' + zF(x).join(' ') + ' ' + (x.tags || []).join(' ')).toLowerCase().indexOf(q) >= 0);
    });
    var recent = all.filter(function (x) { return x.last; }).sort(function (a, b) { return a.last < b.last ? 1 : -1; }).slice(0, 5);
    var fields = {}; all.forEach(function (x) { (zF(x).length ? zF(x) : ['Unsorted']).forEach(function (c) { (fields[c] = fields[c] || []).push(x); }); });
    var ford = (D.zot && D.zot.fieldOrder) || []; var fnames = Object.keys(fields).sort(function (a, b) { if (a === 'Unsorted') return 1; if (b === 'Unsorted') return -1; var i = ford.indexOf(a), j = ford.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b); });
    var counts = { reading: 0, done: 0, 'to-read': 0 }; all.forEach(function (x) { counts[x.status] = (counts[x.status] || 0) + 1; });
    var html = '<div class="view">' + pageHead('📚', 'Library');
    if (!all.length) {
      app.innerHTML = html + '<div class="empty-state">The Zotero library hasn\'t synced yet.</div></div>'; return;
    }
    var byDay = {}; all.forEach(function (x) { (x.days || []).forEach(function (d) { (byDay[d] = byDay[d] || []).push(x); }); });
    var dayKeys = Object.keys(byDay).sort();
    if (!LIB.month) LIB.month = (dayKeys.length ? dayKeys[dayKeys.length - 1] : todayKey()).slice(0, 7);
    var md = pd(LIB.month + '-01'), y = md.getFullYear(), mo = md.getMonth();
    var mDays = dayKeys.filter(function (d) { return d.slice(0, 7) === LIB.month; });
    if (!LIB.day || LIB.day.slice(0, 7) !== LIB.month) LIB.day = mDays.length ? mDays[mDays.length - 1] : null;
    var mItems = {}; mDays.forEach(function (d) { byDay[d].forEach(function (x) { mItems[x.key] = 1; }); });
    var first = (md.getDay() + 6) % 7, nd = new Date(y, mo + 1, 0).getDate(), cells = '';
    for (var i = 0; i < first; i++) cells += '<span class="rc-pad"></span>';
    for (var dn = 1; dn <= nd; dn++) {
      var k = LIB.month + '-' + (dn < 10 ? '0' : '') + dn, its = byDay[k] || [];
      cells += '<button type="button" class="rc-day' + (its.length ? ' has' : '') + (k === LIB.day ? ' sel' : '') + (k === todayKey() ? ' today' : '') + '" data-rd="' + k + '"' + (its.length ? '' : ' disabled') + ' aria-label="' + esc(zDate(k) + ': ' + (its.length ? its.length + ' read' : 'nothing read')) + '"><span class="rc-n">' + dn + '</span>' +
        its.slice(0, 3).map(function (x) { var c = fc(zF(x)[0] || 'Unsorted'); return '<span class="rc-t" style="background:' + c[0] + ';color:' + c[1] + ';border-left-color:' + c[1] + '" title="' + esc(x.title) + '">' + esc(zShort(x.title)) + '</span>'; }).join('') + (its.length > 3 ? '<span class="rc-more">+' + (its.length - 3) + ' more</span>' : '') + '</button>';
    }
    var sel = LIB.day ? byDay[LIB.day] || [] : [];
    var used = {}; Object.keys(mItems).forEach(function (kk) { var it = all.find(function (x) { return x.key === kk; }); if (it) used[zF(it)[0] || 'Unsorted'] = 1; });
    html += '<section class="rcal"><div class="sec-head"><h2>📅 Reading calendar</h2><span class="muted">' + Object.keys(mItems).length + ' read on ' + mDays.length + ' day' + (mDays.length === 1 ? '' : 's') + ' this month</span></div>' +
      '<div class="rc-nav"><button type="button" class="btn" data-rm="-12" aria-label="Previous year">«</button><button type="button" class="btn" data-rm="-1" aria-label="Previous month">‹</button><h3>' + MONL[mo] + ' ' + y + '</h3><button type="button" class="btn" data-rm="1" aria-label="Next month">›</button><button type="button" class="btn" data-rm="12" aria-label="Next year">»</button><button type="button" class="btn" data-rm="0">This month</button></div>' +
      '<div class="rc">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (w) { return '<span class="rc-dow">' + w + '</span>'; }).join('') + cells + '</div>' +
      (Object.keys(used).length ? '<div class="rc-legend">' + Object.keys(used).map(function (f) { return fChip(f); }).join('') + '</div>' : '') +
      '<div class="rc-panel" aria-live="polite">' + (LIB.day ? '<span class="kicker">📖 ' + esc(zDate(LIB.day)) + ' · ' + sel.length + ' item' + (sel.length === 1 ? '' : 's') + '</span>' + sel.map(function (x) { var c = fc(zF(x)[0] || 'Unsorted'); return '<div class="rc-item" style="border-left-color:' + c[1] + '"><span class="zt">' + esc(x.title) + '</span><span class="rc-by">' + esc(zAuthorShort(x.authors)) + (x.year ? ' · ' + esc(x.year) : '') + (x.n ? ' · ✏️ ' + x.n + ' highlights' : '') + '</span><span class="zfc">' + zF(x).map(function (f) { return fChip(f); }).join('') + '</span></div>'; }).join('') : '<span class="muted">Nothing read this month yet.</span>') + '</div></section>';
    html += '<section><div class="zbar"><div class="filters" role="tablist">' + [['all', '📋 All'], ['fields', '🗂️ By field']].map(function (t) { return '<button type="button" role="tab" data-zt="' + t[0] + '" aria-pressed="' + (LIB.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<label class="zsearch"><span class="sr">Search the library</span><input type="search" id="zq" placeholder="Search title, author, field…" value="' + esc(LIB.q) + '"></label></div>';
    if (LIB.tab === 'all') {
      html += '<div class="zbar"><div class="filters" role="group" aria-label="Filter by status">' + ['all', 'reading', 'done', 'to-read'].map(function (f) { return '<button type="button" data-zst="' + f + '" aria-pressed="' + (LIB.status === f) + '">' + (f === 'all' ? 'All' : ZSTATUS[f]) + ' <span class="num">' + (f === 'all' ? all.length : counts[f] || 0) + '</span></button>'; }).join('') + '</div>' +
        '<label class="zsort">Sort <select id="zsort">' + [['last', 'Last read'], ['title', 'Title A–Z'], ['author', 'Author A–Z'], ['year', 'Year']].map(function (o) { return '<option value="' + o[0] + '"' + (LIB.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
        (list.length ? zTable(zSort(list)) : '<div class="empty-state">Nothing matches.</div>');
    } else if (LIB.tab === 'fields') {
      html += '<div class="filters zfields" role="group" aria-label="Fields">' + fnames.map(function (f) { var c = fc(f); return '<button type="button" data-zf="' + esc(f) + '" aria-pressed="' + (LIB.field === f) + '" style="--fb:' + c[0] + ';--ft:' + c[1] + '">' + c[2] + ' ' + esc(f) + ' <span class="num">' + fields[f].length + '</span></button>'; }).join('') + '</div>' +
        fnames.filter(function (f) { return !LIB.field || LIB.field === f; }).map(function (f) {
          var fl = zSort(fields[f].filter(function (x) { return list.indexOf(x) >= 0; }));
          return fl.length ? '<div class="zfield"><div class="sec-head"><h2>' + fc(f)[2] + ' ' + esc(f) + '</h2><span class="muted">' + fl.length + '</span></div>' + zTable(fl) + '</div>' : '';
        }).join('');
    }
    app.innerHTML = html + '</section></div>';
    app.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () { var n = +b.getAttribute('data-rm'); if (!n) LIB.month = todayKey().slice(0, 7); else { var d = pd(LIB.month + '-01'); d.setMonth(d.getMonth() + n); LIB.month = key(d).slice(0, 7); } LIB.day = null; viewLibrary(); }); });
    app.querySelectorAll('[data-rd]').forEach(function (b) { b.addEventListener('click', function () { LIB.day = b.getAttribute('data-rd'); viewLibrary(); }); });
    app.querySelectorAll('[data-zt]').forEach(function (b) { b.addEventListener('click', function () { LIB.tab = b.getAttribute('data-zt'); viewLibrary(); }); });
    app.querySelectorAll('[data-zst]').forEach(function (b) { b.addEventListener('click', function () { LIB.status = b.getAttribute('data-zst'); viewLibrary(); }); });
    app.querySelectorAll('[data-zs]').forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-zs'); if (LIB.sort === k) LIB.dir = -LIB.dir; else { LIB.sort = k; LIB.dir = k === 'last' || k === 'year' ? -1 : 1; } viewLibrary(); }); });
    app.querySelectorAll('[data-zf]').forEach(function (b) { b.addEventListener('click', function () { var f = b.getAttribute('data-zf'); LIB.tab = 'fields'; LIB.field = LIB.field === f ? '' : f; viewLibrary(); }); });
    var so = document.getElementById('zsort'); if (so) so.addEventListener('change', function () { LIB.sort = so.value; LIB.dir = LIB.sort === 'last' || LIB.sort === 'year' ? -1 : 1; viewLibrary(); });
    var zq = document.getElementById('zq'); if (zq) zq.addEventListener('input', function () { LIB.q = zq.value; var p = zq.selectionStart; viewLibrary(); var n = document.getElementById('zq'); n.focus(); n.setSelectionRange(p, p); });
  }

  // ---------- bucket list ----------
  function viewBucket() {
    var bucket = (D.goals && D.goals.bucket) || [];
    var open = bucket.filter(function (b) { return !b.done; }), did = bucket.filter(function (b) { return b.done; });
    function bHTML(b) { return '<li class="bk-item' + (b.done ? ' done' : '') + '"><span class="ck" aria-hidden="true">' + (b.done ? '✓' : '') + '</span><span><strong>' + esc(b.title) + '</strong>' + (b.done && b.done !== true ? ' <span class="muted">· ' + esc(b.done) + '</span>' : '') + (b.with ? ' <span class="muted">· with ' + esc(b.with) + '</span>' : '') + (b.note ? '<br><span class="muted">' + esc(b.note) + '</span>' : '') + '</span></li>'; }
    app.innerHTML = '<div class="view"><section style="display:grid;gap:14px"><span class="kicker">Bucket list</span><h1>Things I want to do once in my life.</h1></section>' +
      '<section><div class="sec-head"><h2>The list</h2><span class="muted">' + did.length + ' / ' + bucket.length + ' done</span></div>' +
      (bucket.length ? '<ul class="bk-list">' + open.concat(did).map(bHTML).join('') + '</ul>' : '<div class="empty-state">The list is waiting for its first wish.</div>') + '</section></div>';
  }
  function habitsTabs(active) {
    return '<div class="filters" role="tablist" aria-label="Habits views">' + [['habits', '✅ Habits'], ['studylog', '⏱️ Study time']].map(function (t) { return '<a role="tab" class="ftab" href="#' + t[0] + '" aria-pressed="' + (active === t[0]) + '">' + t[1] + '</a>'; }).join('') + '</div>';
  }

  // ---------- router ----------
  var routes = { home: viewHome, studylog: viewStudyLog, library: viewLibrary, habits: viewHabits, words: viewWords, yongkyu: viewWeek, week: viewWeek, goals: viewGoals, bucket: viewBucket };
  function render() {
    var h = (location.hash || '#home').slice(1);
    if (h === 'owner') { try { localStorage.setItem('owner', '1'); } catch (e) {} location.replace('#home'); return; }
    if (h.indexOf('key-') === 0) { try { localStorage.setItem('vocabkey', h.slice(4)); localStorage.setItem('owner', '1'); } catch (e) {} location.replace('#words'); return; }
    if (h === 'guest') { try { localStorage.removeItem('owner'); } catch (e) {} location.replace('#home'); return; }
    if (h === 'week' || h === 'yongkyu' || h === 'goals' || h === 'bucket') { location.replace('#home'); return; }
    var section = h;
    if (/^day-\d{4}-\d{2}-\d{2}$/.test(h)) { logState.mode = 'day'; logState.anchor = h.slice(4); section = 'studylog'; viewStudyLog(); }
    else if (h === 'subjects') { section = 'studylog'; viewStudyLog(); }
    else if (h.indexOf('subject-') === 0) { section = 'studylog'; viewSubject(h.slice(8)); }
    else if (h.indexOf('book-') === 0) { section = 'library'; viewBook(h.slice(5)); }
    else if (h.indexOf('post-') === 0 || h === 'blog') { location.replace('#home'); return; }
    else if (routes[h]) { routes[h](); }
    else { section = 'home'; viewHome(); }
    var navSec = section === 'studylog' ? 'habits' : section;
    document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.getAttribute('data-nav') === navSec) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var T = { home: '', bucket: 'Bucket list', studylog: 'Study time', library: 'Library', words: 'Words', habits: 'Habits', yongkyu: '용규', goals: 'Goals' };
    document.title = (T[section] ? T[section] + ' · ' : '') + '현진';
    ownerBar();
  }
  function ownerBar() {
    var bar = document.getElementById('owner-bar');
    bar.innerHTML = ''; return;
    var tk = todayKey();
    bar.innerHTML = '<div class="owner-bar"><div class="shell"><strong>Owner mode</strong><a href="' + ghNew('logs', tk + '.md', logTemplate(tk)) + '" target="_blank" rel="noopener">Write today\'s log ↗</a><a href="' + ghNew('posts', tk + '-new-post.md', postTemplate(tk)) + '" target="_blank" rel="noopener">Write a post ↗</a><a href="https://github.com/' + REPO + '/edit/main/data/habits.json" target="_blank" rel="noopener">Edit habits ↗</a><a href="https://github.com/' + REPO + '" target="_blank" rel="noopener">Repository ↗</a><a href="#guest">Leave owner mode</a></div></div>';
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  function getJSON(p) { return fetch(p, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(p); return r.json(); }); }
  Promise.all([getJSON('data/study.json'), getJSON('logs/index.json').catch(function () { return []; }), getJSON('posts/index.json').catch(function () { return []; }), getJSON('data/library.json').catch(function () { return { items: [] }; }), getJSON('data/habits.json').catch(function () { return { goals: {}, days: {} }; }), getJSON('data/plans.json').catch(function () { return { people: {}, items: [] }; }), getJSON('data/goals.json').catch(function () { return { goals: [], bucket: [] }; }), getJSON('data/zotero.json').catch(function () { return { items: [] }; }), (WORDS_API ? fetch(WORDS_API, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { return { words: j.rows.map(mapApiRow).filter(function (w) { return w.word; }), live: true, habits: j.habits || {}, habitCols: j.habitCols || null }; }).catch(function () { return getJSON('data/words.json'); }) : getJSON('data/words.json')).catch(function () { return { words: [] }; })])
    .then(function (res) {
      D.study = res[0]; D.logs = res[1]; D.posts = res[2]; D.library = res[3].items || []; D.habits = res[4]; D.plans = res[5]; D.goals = res[6]; D.zot = res[7]; res.splice(7, 1); D.words = res[7].words || []; D.wordsLive = !!res[7].live; if (!vocabKey()) { var wsl = lsGet('wordstatus', {}); D.words.forEach(function (w) { if (wsl[w.word]) w.status = wsl[w.word]; }); }
      D.habitCols = res[7].habitCols || null; var hb = res[7].habits || {}; D.habits.days = D.habits.days || {}; Object.keys(hb).forEach(function (d) { D.habits.days[d] = Object.assign({}, D.habits.days[d] || {}, hb[d]); }); try { var lb = JSON.parse(localStorage.getItem('habitlocal') || '{}'); Object.keys(lb).forEach(function (d) { var cur = D.habits.days[d] = D.habits.days[d] || {}; Object.keys(lb[d]).forEach(function (f) { if (cur[f] == null || cur[f] === '') cur[f] = lb[d][f]; }); }); } catch (e) {}
      SUBJ = Object.assign({}, D.study.subjects || {});
      var byName = {}; Object.keys(SUBJ).forEach(function (k) { byName[SUBJ[k].toLowerCase()] = k; byName[k] = k; });
      D.logs.forEach(function (l) {
        LOGS[l.date] = l;
        l.sections.forEach(function (s) {
          var n = s.name.toLowerCase();
          if (byName[n]) s.slug = byName[n];
          else { var hit = Object.keys(SUBJ).find(function (k) { return n.indexOf(SUBJ[k].toLowerCase().split(':')[0]) === 0; }); if (hit) s.slug = hit; }
          if (!SUBJ[s.slug]) SUBJ[s.slug] = s.name;
        });
      });
      var up = D.study.updated ? new Date(D.study.updated) : null;
      document.getElementById('foot-updated').textContent = up ? 'Study time updated ' + MON[up.getMonth()] + ' ' + up.getDate() + ', ' + up.getFullYear() : '';
      render();
    })
    .catch(function () { app.innerHTML = '<div class="empty-state">The study data could not be loaded. Please refresh the page.</div>'; });
})();
