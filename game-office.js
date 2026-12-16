/* Kuma Command Center 3-floor office view (Kuma App edition)
   - Warm cream, brown, and orange Kuma App palette with custom bear logo.
   - 1F OpenClaw (5), 2F Hermes (6), 3F rooftop garden for waiting/rest.
   - Clean depth, soft wood slabs, glass elevator, zero arcade scanlines/neon.
   - Diverse human characters mirror real name/model/status from cards.
   - Typing, meeting with speech bubbles, rest, walk, done jump, error.
   - Status change moves floors/zones, max 2 moving at once. Lightweight. */
(function () {
  'use strict';
  if (window.__kumaGameOffice) return;
  window.__kumaGameOffice = true;
  var BEAR_LOGO_SRC = './icons/kuma-bear-logo.svg';
  var PEOPLE = {
    'OpenClaw-1': { face: '👩🏻', shirt: '#e86a1e' },
    'OpenClaw-2': { face: '👨🏽', shirt: '#7c4d2b' },
    'OpenClaw-3': { face: '👩🏾', shirt: '#d97724' },
    'OpenClaw-4': { face: '👨🏻', shirt: '#2f9e44' },
    'OpenClaw-5': { face: '👩🏽', shirt: '#b85d19' },
    'Hermes-1': { face: '👨🏾', shirt: '#0ca678' },
    'Hermes-2': { face: '👩🏻', shirt: '#f08c00' },
    'Hermes-3': { face: '👨🏻', shirt: '#c95212' },
    'Hermes-4': { face: '👩🏽', shirt: '#2b7a78' },
    'Hermes-5': { face: '👨🏽', shirt: '#8d5b4c' },
    'Hermes-6': { face: '👩🏾', shirt: '#e86a1e' }
  };
  var PHRASES = ['💬 회의 중', '💬 진행 공유', '💡 아이디어!', '✅ 확인했어요'];
  var style = document.createElement('style');
  style.textContent =
    '#gameOffice{position:relative;margin:0;border:2px solid #7c4d2b;border-radius:22px;overflow:hidden;' +
    'background:#fffdf8;box-shadow:0 8px 24px rgba(94,53,27,.09)}' +
    '#gameOffice::before{content:"";position:absolute;top:0;left:0;right:0;height:4px;z-index:3;' +
    'background:linear-gradient(90deg,#7c4d2b,#e86a1e 55%,#f59a45)}' +
    '#gameOffice .go-head{display:flex;justify-content:space-between;align-items:center;gap:10px 14px;flex-wrap:wrap;' +
    'padding:14px 18px 12px;background:linear-gradient(180deg,#fffdf8 0%,#f8efdf 100%);color:#3a2416;' +
    'border-bottom:1.5px solid #e6d5bc}' +
    '#gameOffice .go-brand{display:flex;align-items:center;gap:12px}' +
    '#gameOffice .go-logo{display:flex;align-items:center;justify-content:center;width:44px;height:44px;' +
    'border-radius:13px;background:#fffdf8;box-shadow:0 3px 10px rgba(94,53,27,.14);overflow:hidden;flex-shrink:0}' +
    '#gameOffice .go-logo img{display:block;width:100%;height:100%;object-fit:contain}' +
    '#gameOffice .go-title{font-size:1.05rem;font-weight:900;letter-spacing:-0.01em;color:#3a2416;line-height:1.2}' +
    '#gameOffice .go-title small{display:block;margin-top:2px;font-size:0.75rem;font-weight:700;' +
    'letter-spacing:0;color:#6f4e37}' +
    '#gameOffice .go-legend{font-size:0.78rem;font-weight:700;color:#6f4e37;background:#fff5eb;' +
    'padding:6px 12px;border-radius:999px;border:1.5px solid #f0c299}' +
    '#gameOffice #goMoving{color:#c95212;font-weight:900}' +
    '#gameOffice .go-stage-wrap{position:relative;overflow-x:auto;-webkit-overflow-scrolling:touch}' +
    '#gameScene{position:relative;height:700px;min-width:100%;overflow:hidden;' +
    'background:radial-gradient(circle at 88% 10%,rgba(245,154,69,.28) 0 42px,rgba(245,154,69,0) 90px),' +
    'radial-gradient(ellipse 200px 44px at 16% 8%,rgba(255,253,248,.9),rgba(255,253,248,0) 70%),' +
    'linear-gradient(180deg,#fdf7ec 0%,#f7ead4 62%,#f0dcbe 100%)}' +
    '#gameScene::after{content:"";position:absolute;left:0;right:0;bottom:0;height:32px;' +
    'background:linear-gradient(180deg,#c89563 0%,#9e6a3b 45%,#7c4d2b 100%);' +
    'border-top:3px solid #e8a468}' +
    '.go-building{position:absolute;left:4.5%;right:4.5%;top:2.5%;bottom:3.8%;z-index:1;' +
    'border:2.5px solid #7c4d2b;border-radius:20px 20px 14px 14px;overflow:hidden;background:#fffdf8;' +
    'box-shadow:10px 10px 0 rgba(182,135,92,.35),0 18px 34px rgba(94,53,27,.14)}' +
    '.go-floor{position:absolute;left:0;right:0;height:33.34%;border-top:3px solid #d9b892;' +
    'box-shadow:inset 0 10px 18px rgba(255,253,248,.55),inset 0 -16px 22px rgba(124,77,43,.1)}' +
    '.go-floor.f3{top:0;border-top:0;' +
    'background:linear-gradient(180deg,#f5f8ea 0%,#e9f2d6 66%,#d8e7be 100%)}' +
    '.go-floor.f3::before{content:"";position:absolute;left:0;right:0;top:0;height:12px;' +
    'background:repeating-linear-gradient(90deg,rgba(124,77,43,.45) 0 3px,transparent 3px 26px);' +
    'border-bottom:2.5px solid rgba(124,77,43,.5)}' +
    '.go-floor.f2{top:33.33%;' +
    'background:repeating-linear-gradient(90deg,rgba(196,154,108,.18) 0 2px,transparent 2px 96px),' +
    'linear-gradient(180deg,#fffdf8 0%,#fdf2e2 56%,#f8e4c8 100%)}' +
    '.go-floor.f1{top:66.66%;' +
    'background:repeating-linear-gradient(90deg,rgba(196,154,108,.16) 0 2px,transparent 2px 96px),' +
    'linear-gradient(180deg,#fffcf6 0%,#faeedb 56%,#f3dcba 100%)}' +
    '.go-floor::after{content:"";position:absolute;left:0;right:0;bottom:0;height:14px;' +
    'background:repeating-linear-gradient(90deg,rgba(124,77,43,.22) 0 44px,rgba(255,253,248,.2) 44px 88px),' +
    'linear-gradient(180deg,#deb482 0%,#b8834d 100%);border-top:1.5px solid rgba(255,253,248,.5)}' +
    '.go-floor-label{position:absolute;left:10px;top:8px;z-index:2;font-weight:800;color:#fffdf8;' +
    'padding:3px 11px;border-radius:999px;font-size:12px;letter-spacing:-0.01em;' +
    'box-shadow:0 2px 6px rgba(94,53,27,.18)}' +
    '.go-floor.f3 .go-floor-label{top:16px;background:#6f4e37}' +
    '.go-floor.f2 .go-floor-label{background:#e86a1e}' +
    '.go-floor.f1 .go-floor-label{background:#7c4d2b}' +
    '.go-sign{position:absolute;left:50%;top:15px;transform:translateX(-50%);z-index:2;' +
    'display:inline-flex;align-items:center;gap:6px;font-weight:900;letter-spacing:1.5px;color:#5e351b;' +
    'background:#fffdf8;padding:3px 13px 3px 6px;border-radius:999px;border:2px solid #e86a1e;' +
    'font-size:12px;white-space:nowrap;box-shadow:0 3px 10px rgba(94,53,27,.14)}' +
    '.go-sign img{width:20px;height:20px;border-radius:6px;display:block}' +
    '.go-elevator{position:absolute;right:1%;top:2%;bottom:2%;width:44px;z-index:2;' +
    'border:2px solid #7c4d2b;border-radius:11px;text-align:center;padding-top:8px;font-size:20px;' +
    'background:linear-gradient(90deg,#f5ead7,#fffdf8 50%,#efe0c6),' +
    'repeating-linear-gradient(rgba(124,77,43,.2) 0 2px,transparent 2px 33.3%);' +
    'box-shadow:inset 0 0 0 2px rgba(255,253,248,.7),-4px 6px 12px rgba(94,53,27,.14)}' +
    '.go-elevator::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;' +
    'background:rgba(124,77,43,.28)}' +
    '.go-elevator span{display:block;font-size:10px;font-weight:900;color:#7c4d2b;letter-spacing:1.5px}' +
    '.go-decor{position:absolute;font-size:22px;z-index:1;pointer-events:none;opacity:.9;' +
    'filter:drop-shadow(0 3px 2px rgba(94,53,27,.16))}' +
    '.go-table{position:absolute;left:43%;top:8px;transform:translateX(-50%);padding:2px 12px;height:24px;z-index:2;border-radius:999px;' +
    'background:#fff5eb;border:1.5px solid #e8a468;box-shadow:0 2px 6px rgba(94,53,27,.1);' +
    'display:inline-flex;align-items:center;justify-content:center;white-space:nowrap}' +
    '.go-table span{font-size:11px;font-weight:800;color:#7c4d2b}' +
    '.go-char{position:absolute;width:86px;margin-left:-43px;text-align:center;cursor:pointer;z-index:5;' +
    'transition:left 1.8s cubic-bezier(.45,.05,.3,1),top 1.8s cubic-bezier(.45,.05,.3,1);' +
    'background:none;border:0;padding:0;font:inherit}' +
    '.go-char .go-body{position:relative;display:block;line-height:1}' +
    '.go-char .go-body::after{content:"";position:absolute;left:50%;bottom:-5px;width:34px;height:7px;' +
    'transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse,rgba(94,53,27,.26),transparent 70%)}' +
    '.go-char .go-face{font-size:32px;display:block;filter:drop-shadow(0 4px 2px rgba(94,53,27,.2))}' +
    '.go-char .go-shirt{display:block;width:32px;height:16px;margin:-4px auto 0;border-radius:11px 11px 5px 5px;' +
    'box-shadow:inset 0 -5px 6px rgba(0,0,0,.2),inset 0 3px 4px rgba(255,255,255,.35)}' +
    '.go-char .go-legs{display:block;width:20px;height:15px;margin:-1px auto 0;border-radius:0 0 5px 5px;' +
    'background:linear-gradient(90deg,#5e3d28 44%,#fbf6ec 44%,#fbf6ec 56%,#5e3d28 56%);' +
    'box-shadow:inset 0 -4px 5px rgba(0,0,0,.22)}' +
    '.go-char .go-badge{position:absolute;top:-10px;right:5px;font-size:16px;z-index:3;' +
    'filter:drop-shadow(0 2px 2px rgba(94,53,27,.25))}' +
    '.go-char .go-bubble{position:absolute;top:-30px;left:50%;z-index:4;white-space:nowrap;opacity:0;' +
    'transform:translate(-50%,4px) scale(.85);transition:opacity .35s,transform .35s;' +
    'background:#fffdf8;color:#5e351b;font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;' +
    'border:1.5px solid #e8a468;box-shadow:0 3px 8px rgba(94,53,27,.14);pointer-events:none}' +
    '.go-char.is-meeting .go-bubble,.go-char.is-waiting .go-bubble,.go-char.is-error .go-bubble{' +
    'opacity:1;transform:translate(-50%,0) scale(1);animation:goBubble 2.4s ease-in-out infinite}' +
    '.go-char .go-name{display:inline-block;margin-top:6px;padding:1.5px 7px;border-radius:999px;' +
    'background:#fffdf8;color:#3a2416;font-size:11px;font-weight:800;white-space:nowrap;' +
    'border:1.5px solid #cfa982;box-shadow:0 2px 4px rgba(94,53,27,.12)}' +
    '.go-char .go-model{display:block;margin-top:1px;color:#6f4e37;font-size:10px;font-weight:700;white-space:nowrap;' +
    'text-shadow:0 1px 0 rgba(255,253,248,.9)}' +
    '.go-char .go-status{display:inline-block;margin-top:2px;padding:1px 7px;border-radius:999px;' +
    'font-size:9.5px;font-weight:800;color:#fffdf8;white-space:nowrap;border:1px solid rgba(255,253,248,.85);' +
    'box-shadow:0 2px 4px rgba(94,53,27,.18)}' +
    '.go-char.is-working .go-status{background:#238654}' +
    '.go-char.is-waiting .go-status{background:#7d8590}' +
    '.go-char.is-done .go-status{background:#2563eb}' +
    '.go-char.is-error .go-status{background:#dc2626}' +
    '.go-char.is-working .go-body{animation:goTyping .5s ease-in-out infinite alternate}' +
    '.go-char.is-meeting .go-body{animation:goNod 1.15s ease-in-out infinite}' +
    '.go-char.is-waiting .go-body{animation:goRest 2.6s ease-in-out infinite}' +
    '.go-char.is-done .go-body{animation:goCelebrate .62s ease-in-out infinite alternate}' +
    '.go-char.is-error .go-body{animation:goShake .35s ease-in-out infinite}' +
    '.go-char.is-walking .go-body{animation:goWalk .28s ease-in-out infinite alternate}' +
    '@keyframes goTyping{from{transform:translateY(0) rotate(-2.5deg)}to{transform:translateY(3px) rotate(2.5deg)}}' +
    '@keyframes goNod{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(2px) rotate(2.5deg)}}' +
    '@keyframes goRest{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-3px) rotate(2deg)}}' +
    '@keyframes goCelebrate{from{transform:translateY(0) scaleY(.96)}to{transform:translateY(-10px) scaleY(1.03)}}' +
    '@keyframes goShake{0%,100%{transform:translateX(-3px) rotate(-2deg)}50%{transform:translateX(3px) rotate(2deg)}}' +
    '@keyframes goWalk{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-7px) rotate(6deg)}}' +
    '@keyframes goBubble{0%,100%{margin-top:0}50%{margin-top:-3px}}' +
    '@media (max-width:700px){#gameScene{min-width:920px;height:700px}.go-building{left:3%;right:3%;bottom:4%}' +
    '#gameOffice .go-head{padding:12px 13px}#gameOffice .go-title{font-size:0.96rem}' +
    '#gameOffice .go-logo{width:38px;height:38px}#gameOffice .go-legend{font-size:0.72rem;padding:5px 10px}}' +
    '@media (prefers-reduced-motion:reduce){.go-char{transition:none}' +
    '.go-char .go-body,.go-char .go-bubble{animation:none!important}}';
  document.head.appendChild(style);
  var wrap = document.createElement('section');
  wrap.id = 'gameOffice';
  wrap.setAttribute('aria-label', '쿠마 3층 오피스 뷰');
  wrap.innerHTML =
    '<div class="go-head"><span class="go-brand"><span class="go-logo">' +
    '<img src="' + BEAR_LOGO_SRC + '" alt="Kuma Bear Logo" /></span>' +
    '<span class="go-title">KUMA OFFICE<small>쿠마앱 3층 오피스 뷰 · 실시간 상태 연동</small></span></span>' +
    '<span class="go-legend">💻 작업 · 💬 회의 · 🌿 옥상 휴식 · 🏆 완료 · ⚠️ 오류 · ' +
    '<span id="goMoving">이동 중 0/2</span></span></div>' +
    '<div class="go-stage-wrap"><div id="gameScene"><div class="go-building">' +
    '<div class="go-floor f3"><span class="go-floor-label">3층 🌿 옥상정원</span>' +
    '<span class="go-sign"><img src="' + BEAR_LOGO_SRC + '" alt="" />KUMA</span>' +
    '<span class="go-decor" style="left:5%;bottom:18px">🌳</span>' +
    '<span class="go-decor" style="left:11%;bottom:16px">🪴</span>' +
    '<span class="go-decor" style="right:14%;bottom:18px">⛱️</span>' +
    '<span class="go-decor" style="right:9%;bottom:16px">🌻</span></div>' +
    '<div class="go-floor f2"><span class="go-floor-label">2층 Hermes 팀</span>' +
    '<div class="go-table"><span>💬 회의 구역</span></div>' +
    '<span class="go-decor" style="right:9%;top:8px">🪟</span>' +
    '<span class="go-decor" style="left:1.8%;bottom:18px">🪴</span></div>' +
    '<div class="go-floor f1"><span class="go-floor-label">1층 OpenClaw 팀</span>' +
    '<div class="go-table"><span>💬 회의 구역</span></div>' +
    '<span class="go-decor" style="right:9%;top:8px">🪟</span>' +
    '<span class="go-decor" style="left:1.8%;bottom:18px">☕</span></div>' +
    '<div class="go-elevator" aria-hidden="true">🛗<span>EV</span></div>' +
    '</div></div></div>';
  function seatMap() {
    return document.querySelector('main[aria-label="오피스 좌석 배치도"]') || document.querySelector('main');
  }
  function mount() {
    var main = seatMap();
    if (!main || document.getElementById('gameOffice')) return !!main;
    main.parentNode.insertBefore(wrap, main);
    return true;
  }
  var scene = wrap.querySelector('#gameScene');
  var movingLabel = wrap.querySelector('#goMoving');
  var chars = {};
  var moveQueue = [];
  var moving = 0;
  var MAX_MOVING = 2;
  function statusKey(label) {
    if (label.indexOf('작업') >= 0) return 'working';
    if (label.indexOf('완료') >= 0) return 'done';
    if (label.indexOf('오류') >= 0) return 'error';
    return 'waiting';
  }
  function badge(key, meeting) {
    if (meeting) return '💬';
    return { working: '💻', waiting: '🌿', done: '🏆', error: '⚠️' }[key] || '🌿';
  }
  // Waiting/rest goes to the rooftop garden; everyone else stays on home floor.
  // Working index 0 types at a desk, indexes 1-2 meet at the meeting zone.
  function slot(agent, key, i) {
    if (key === 'waiting') return { x: 24 + (i % 6) * 11, y: 12.5 + Math.floor(i / 6) * 3 };
    var floorY = agent.team === 'OpenClaw' ? 73.5 : 42;
    if (key === 'done') return { x: 63.5 + (i % 3) * 9.5, y: floorY };
    if (key === 'error') return { x: 84, y: floorY };
    var xs = [16, 36.5, 50.5, 26.5, 59.5, 43.5];
    var ys = [0, 0, 0, 1.2, 1.2, 1.2];
    var n = Math.min(i, xs.length - 1);
    return { x: xs[n], y: floorY + ys[n], meeting: i === 1 || i === 2 };
  }
  function readAgents() {
    var agents = [];
    document.querySelectorAll('[aria-label]').forEach(function (btn) {
      var m = (btn.getAttribute('aria-label') || '').match(/^(OpenClaw|Hermes)-(\d+)\s+([^,]+),\s*상태\s*([^,]+)/);
      if (!m) return;
      var text = btn.textContent || '';
      var modelMatch = text.match(/qwen[0-9]+:[0-9]+[a-z]*/i) || text.match(/[A-Za-z][A-Za-z0-9._-]*:[0-9]+[a-z]*/);
      agents.push({
        name: m[1] + '-' + m[2], team: m[1], role: m[3].trim(),
        status: statusKey(m[4].trim()), statusLabel: m[4].trim(),
        model: modelMatch ? modelMatch[0] : '', btn: btn
      });
    });
    return agents;
  }
  function updateMovingLabel() {
    if (movingLabel) movingLabel.textContent = '이동 중 ' + moving + '/' + MAX_MOVING;
  }
  function processQueue() {
    while (moving < MAX_MOVING && moveQueue.length) {
      var job = moveQueue.shift();
      var c = chars[job.name];
      if (!c) continue;
      moving++; updateMovingLabel();
      c.el.classList.add('is-walking');
      c.el.style.left = job.x + '%';
      c.el.style.top = job.y + '%';
      (function (char) {
        setTimeout(function () {
          char.el.classList.remove('is-walking');
          moving--; updateMovingLabel();
          processQueue();
        }, 1850);
      })(c);
    }
  }
  function queueMove(name, pos) {
    moveQueue = moveQueue.filter(function (j) { return j.name !== name; });
    moveQueue.push({ name: name, x: pos.x, y: pos.y });
    processQueue();
  }
  function createChar(agent) {
    var person = PEOPLE[agent.name] || { face: '🧑🏽', shirt: '#e86a1e' };
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'go-char';
    el.innerHTML =
      '<span class="go-bubble"></span><span class="go-badge"></span>' +
      '<span class="go-body"><span class="go-face">' + person.face + '</span>' +
      '<span class="go-shirt" style="background:' + person.shirt + '"></span>' +
      '<span class="go-legs"></span></span>' +
      '<span class="go-name"></span><span class="go-model"></span>' +
      '<span class="go-status"></span>';
    el.addEventListener('click', function () {
      var agents = readAgents();
      for (var i = 0; i < agents.length; i++) {
        if (agents[i].name === agent.name) { agents[i].btn.click(); break; }
      }
    });
    scene.appendChild(el);
    return { el: el, status: null, placed: false };
  }
  function sync() {
    if (!mount()) return;
    var agents = readAgents();
    if (!agents.length) return;
    var counters = {};
    agents.forEach(function (agent) {
      var group = agent.status === 'waiting' ? 'waiting' : agent.team + '-' + agent.status;
      var idx = counters[group] || 0;
      counters[group] = idx + 1;
      var pos = slot(agent, agent.status, idx);
      var c = chars[agent.name] || (chars[agent.name] = createChar(agent));
      var changed = c.status !== agent.status;
      c.el.className = 'go-char is-' + agent.status +
        (pos.meeting ? ' is-meeting' : '') +
        (c.el.classList.contains('is-walking') ? ' is-walking' : '');
      c.el.querySelector('.go-badge').textContent = badge(agent.status, pos.meeting);
      var bubble = c.el.querySelector('.go-bubble');
      if (pos.meeting) bubble.textContent = PHRASES[(Math.floor(Date.now() / 2400) + idx) % PHRASES.length];
      else if (agent.status === 'waiting') bubble.textContent = '💤 휴식 중';
      else if (agent.status === 'error') bubble.textContent = '⚠️ 확인 필요';
      else bubble.textContent = '';
      c.el.querySelector('.go-name').textContent = agent.name;
      c.el.querySelector('.go-model').textContent = agent.model || agent.role;
      c.el.querySelector('.go-status').textContent = pos.meeting ? '회의 중' : agent.statusLabel;
      var floor = agent.status === 'waiting' ? '3층 옥상정원' : (agent.team === 'OpenClaw' ? '1층' : '2층');
      c.el.title = agent.name + ' · ' + floor + ' · ' + agent.role + ' · ' +
        (pos.meeting ? '회의 중' : agent.statusLabel) + (agent.model ? ' · ' + agent.model : '');
      c.el.setAttribute('aria-label', c.el.title + ', 상세 열기');
      if (!c.placed) {
        c.el.style.left = pos.x + '%';
        c.el.style.top = pos.y + '%';
        c.placed = true;
      } else if (changed) {
        queueMove(agent.name, pos);
      } else if (!c.el.classList.contains('is-walking')) {
        var curX = parseFloat(c.el.style.left) || 0;
        var curY = parseFloat(c.el.style.top) || 0;
        if (Math.abs(curX - pos.x) > 0.5 || Math.abs(curY - pos.y) > 0.5) queueMove(agent.name, pos);
      }
      c.status = agent.status;
    });
  }
  var timer = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(sync, 120); }
  mount();
  sync();
  setInterval(sync, 800);
  var main = seatMap();
  if (main) new MutationObserver(schedule).observe(main, { childList: true, subtree: true, characterData: true });
  window.KumaGameOffice = { sync: sync };
})();
