/* Kuma Command Center 3-floor game building
   - 1F OpenClaw (5), 2F Hermes (6), 3F rooftop garden for waiting/rest.
   - Diverse human characters mirror real name/model/status from cards.
   - Status change moves floors/zones, max 2 moving at once. Lightweight. */
(function () {
  'use strict';
  if (window.__kumaGameOffice) return;
  window.__kumaGameOffice = true;

  var PEOPLE = {
    'OpenClaw-1': { face: '👩🏻', shirt: '#e8590c' },
    'OpenClaw-2': { face: '👨🏽', shirt: '#1971c2' },
    'OpenClaw-3': { face: '👩🏾', shirt: '#d6336c' },
    'OpenClaw-4': { face: '👨🏻', shirt: '#2f9e44' },
    'OpenClaw-5': { face: '👩🏽', shirt: '#7048e8' },
    'Hermes-1': { face: '👨🏾', shirt: '#0ca678' },
    'Hermes-2': { face: '👩🏻', shirt: '#f08c00' },
    'Hermes-3': { face: '👨🏻', shirt: '#e03131' },
    'Hermes-4': { face: '👩🏽', shirt: '#1098ad' },
    'Hermes-5': { face: '👨🏽', shirt: '#862e9c' },
    'Hermes-6': { face: '👩🏾', shirt: '#5f3dc4' }
  };

  var style = document.createElement('style');
  style.textContent =
    '#gameOffice{position:relative;margin:14px 0;border:3px solid #7c4a1e;border-radius:24px;overflow:hidden;' +
    'background:linear-gradient(#bfe7ff 0 18%,#ffe9c4 18% 100%);box-shadow:0 12px 30px rgba(90,55,10,.25)}' +
    '#gameOffice .go-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;' +
    'background:rgba(255,248,232,.95);font-weight:900;color:#5b3a12}' +
    '#gameOffice .go-legend{font-size:13px;font-weight:700}' +
    '#gameScene{position:relative;height:660px;perspective:900px}' +
    '.go-building{position:absolute;left:4%;right:4%;top:4%;bottom:3%;transform:rotateX(2deg);transform-origin:bottom;' +
    'border:4px solid #8a5a2b;border-radius:14px;overflow:hidden;box-shadow:18px 18px 0 rgba(122,74,30,.35)}' +
    '.go-floor{position:absolute;left:0;right:0;height:33.34%;border-top:5px solid #8a5a2b}' +
    '.go-floor.f3{top:0;background:linear-gradient(#c8f7c5,#8fe388 70%,#69db7c)}' +
    '.go-floor.f2{top:33.33%;background:linear-gradient(#fff3d6,#ffe0ae)}' +
    '.go-floor.f1{top:66.66%;background:linear-gradient(#ffe8cc,#ffd8a8)}' +
    '.go-floor::after{content:"";position:absolute;left:0;right:0;bottom:0;height:16px;' +
    'background:repeating-linear-gradient(90deg,rgba(138,90,43,.35) 0 42px,rgba(255,255,255,.18) 42px 84px)}' +
    '.go-floor-label{position:absolute;left:12px;top:10px;z-index:2;font-weight:900;color:#5b3a12;' +
    'background:rgba(255,255,255,.82);padding:4px 10px;border-radius:999px;font-size:14px}' +
    '.go-elevator{position:absolute;right:1.5%;top:2%;bottom:2%;width:54px;z-index:1;border:3px solid rgba(122,74,30,.55);' +
    'border-radius:10px;background:repeating-linear-gradient(#fff8ec 0 30%,#f3d9ae 30% 33%);text-align:center;font-size:24px;padding-top:8px}' +
    '.go-decor{position:absolute;font-size:30px;z-index:1;pointer-events:none}' +
    '.go-char{position:absolute;width:88px;margin-left:-44px;text-align:center;cursor:pointer;z-index:5;' +
    'transition:left 1.6s ease-in-out,top 1.6s ease-in-out;background:none;border:0;padding:0;font:inherit}' +
    '.go-char .go-body{position:relative;display:block;line-height:1}' +
    '.go-char .go-face{font-size:42px;display:block;filter:drop-shadow(0 5px 3px rgba(0,0,0,.25))}' +
    '.go-char .go-shirt{display:block;width:34px;height:16px;margin:-4px auto 0;border-radius:10px 10px 4px 4px}' +
    '.go-char .go-legs{display:block;font-size:17px;line-height:.8}' +
    '.go-char .go-badge{position:absolute;top:-10px;right:6px;font-size:20px;z-index:2}' +
    '.go-char .go-name{display:inline-block;margin-top:3px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.95);' +
    'color:#3d2708;font-size:12px;font-weight:900;white-space:nowrap}' +
    '.go-char .go-model{display:block;color:#5b3a12;font-size:11px;font-weight:800;white-space:nowrap;' +
    'text-shadow:0 1px 0 rgba(255,255,255,.85)}' +
    '.go-char.is-working .go-body{animation:goTyping .45s ease-in-out infinite alternate}' +
    '.go-char.is-waiting .go-body{animation:goRest 2s ease-in-out infinite}' +
    '.go-char.is-done .go-body{animation:goCelebrate .65s ease-in-out infinite alternate}' +
    '.go-char.is-error .go-body{animation:goShake .35s ease-in-out infinite}' +
    '.go-char.is-walking .go-body{animation:goWalk .26s ease-in-out infinite alternate}' +
    '@keyframes goTyping{from{transform:translateY(0) rotate(-3deg)}to{transform:translateY(3px) rotate(3deg)}}' +
    '@keyframes goRest{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-3px) rotate(2deg)}}' +
    '@keyframes goCelebrate{from{transform:translateY(0)}to{transform:translateY(-11px)}}' +
    '@keyframes goShake{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}' +
    '@keyframes goWalk{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-8px) rotate(6deg)}}' +
    '@media (max-width:700px){#gameScene{height:720px}.go-char{width:72px;margin-left:-36px}' +
    '.go-char .go-face{font-size:34px}.go-char .go-name{font-size:11px}.go-elevator{width:40px}}' +
    '@media (prefers-reduced-motion:reduce){.go-char{transition:none}.go-char .go-body{animation:none!important}}';
  document.head.appendChild(style);

  var wrap = document.createElement('section');
  wrap.id = 'gameOffice';
  wrap.setAttribute('aria-label', '쿠마 3층 건물 게임 뷰');
  wrap.innerHTML =
    '<div class="go-head"><span>🏢 쿠마 오피스 · 3층 건물 게임 뷰</span>' +
    '<span class="go-legend">💻 작업 중 · 🌿 옥상 휴식 · 🏆 완료 · ⚠️ 오류 · <span id="goMoving">이동 중 0/2</span></span></div>' +
    '<div id="gameScene"><div class="go-building">' +
    '<div class="go-floor f3"><span class="go-floor-label">3층 🌿 옥상정원 휴식층</span>' +
    '<span class="go-decor" style="left:18%;top:12%">🌳</span><span class="go-decor" style="left:52%;top:6%">🌻</span>' +
    '<span class="go-decor" style="right:16%;top:14%">⛱️</span><span class="go-decor" style="left:36%;bottom:8%">🪴</span></div>' +
    '<div class="go-floor f2"><span class="go-floor-label">2층 🦉 Hermes 팀</span>' +
    '<span class="go-decor" style="right:14%;top:10%">🪟</span><span class="go-decor" style="left:44%;bottom:10%">🖥️</span></div>' +
    '<div class="go-floor f1"><span class="go-floor-label">1층 🐻 OpenClaw 팀</span>' +
    '<span class="go-decor" style="right:14%;top:10%">🪟</span><span class="go-decor" style="left:46%;bottom:10%">🛋️</span></div>' +
    '<div class="go-elevator" aria-hidden="true">🛗</div>' +
    '</div></div>';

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
  function badge(key) {
    return { working: '💻', waiting: '🌿', done: '🏆', error: '⚠️' }[key] || '🌿';
  }
  // Waiting/rest goes to the rooftop garden; everyone else stays on home floor.
  function slot(agent, key, i) {
    if (key === 'waiting') return { x: 14 + (i % 6) * 13.5, y: 10 + Math.floor(i / 6) * 13 };
    var floorY = agent.team === 'OpenClaw' ? 76 : 43;
    if (key === 'done') return { x: 62 + (i % 3) * 11, y: floorY };
    if (key === 'error') return { x: 84, y: floorY };
    return { x: 13 + (i % 6) * 13.5, y: floorY };
  }
  function readAgents() {
    var agents = [];
    document.querySelectorAll('[aria-label]').forEach(function (btn) {
      var m = (btn.getAttribute('aria-label') || '').match(/^(OpenClaw|Hermes)-(\d+)\s+([^,]+),\s*상태\s*([^,]+),/);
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
        }, 1650);
      })(c);
    }
  }
  function queueMove(name, pos) {
    moveQueue = moveQueue.filter(function (j) { return j.name !== name; });
    moveQueue.push({ name: name, x: pos.x, y: pos.y });
    processQueue();
  }
  function createChar(agent) {
    var person = PEOPLE[agent.name] || { face: '🧑🏽', shirt: '#e8590c' };
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'go-char';
    el.innerHTML =
      '<span class="go-badge"></span>' +
      '<span class="go-body"><span class="go-face">' + person.face + '</span>' +
      '<span class="go-shirt" style="background:' + person.shirt + '"></span>' +
      '<span class="go-legs">👖</span></span>' +
      '<span class="go-name"></span><span class="go-model"></span>';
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
      c.el.className = 'go-char is-' + agent.status + (c.el.classList.contains('is-walking') ? ' is-walking' : '');
      c.el.querySelector('.go-badge').textContent = badge(agent.status);
      c.el.querySelector('.go-name').textContent = agent.name;
      c.el.querySelector('.go-model').textContent = agent.model || agent.role;
      var floor = agent.status === 'waiting' ? '3층 옥상정원' : (agent.team === 'OpenClaw' ? '1층' : '2층');
      c.el.title = agent.name + ' · ' + floor + ' · ' + agent.role + ' · ' + agent.statusLabel + (agent.model ? ' · ' + agent.model : '');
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
