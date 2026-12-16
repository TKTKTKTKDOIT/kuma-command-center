/* Kuma Command Center game office view
   - Mirrors the real OpenClaw (5) / Hermes (6) cards: name, model, status.
   - Characters walk between zones when status changes (max 2 moving).
   - Working = typing animation, waiting = idle sway, done/error = badges.
   - Lightweight: transform/opacity animations only, DOM polling of cards. */
(function () {
  'use strict';
  if (window.__kumaGameOffice) return;
  window.__kumaGameOffice = true;

  var style = document.createElement('style');
  style.textContent =
    '#gameOffice{position:relative;margin:14px 0;border:3px solid #8a5a2b;border-radius:22px;overflow:hidden;' +
    'background:linear-gradient(#ffe9c4 0 46%,#f3cf9a 46% 47%,#e8b877 47% 100%);box-shadow:0 10px 28px rgba(90,55,10,.22)}' +
    '#gameOffice .go-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;' +
    'background:rgba(255,248,232,.92);font-weight:900;color:#5b3a12}' +
    '#gameOffice .go-legend{font-size:13px;font-weight:700}' +
    '#gameScene{position:relative;height:440px}' +
    '#gameScene .go-zone{position:absolute;font-size:13px;font-weight:900;color:rgba(91,58,18,.75);' +
    'background:rgba(255,255,255,.45);padding:3px 9px;border-radius:999px}' +
    '#gameScene .go-decor{position:absolute;font-size:30px;opacity:.9;pointer-events:none}' +
    '.go-char{position:absolute;width:86px;margin-left:-43px;text-align:center;cursor:pointer;z-index:3;' +
    'transition:left 1.4s ease-in-out,top 1.4s ease-in-out;background:none;border:0;padding:0;font:inherit}' +
    '.go-char .go-body{font-size:44px;line-height:1;display:block;filter:drop-shadow(0 6px 4px rgba(0,0,0,.25))}' +
    '.go-char .go-badge{position:absolute;top:-8px;right:8px;font-size:19px}' +
    '.go-char .go-name{display:inline-block;margin-top:2px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.94);' +
    'color:#3d2708;font-size:12px;font-weight:900;white-space:nowrap}' +
    '.go-char .go-model{display:block;color:#6b4a1c;font-size:11px;font-weight:700;white-space:nowrap;' +
    'text-shadow:0 1px 0 rgba(255,255,255,.8)}' +
    '.go-char.is-working .go-body{animation:goTyping .45s ease-in-out infinite alternate}' +
    '.go-char.is-waiting .go-body{animation:goIdle 1.8s ease-in-out infinite}' +
    '.go-char.is-done .go-body{animation:goCelebrate .7s ease-in-out infinite alternate}' +
    '.go-char.is-error .go-body{animation:goShake .35s ease-in-out infinite}' +
    '.go-char.is-walking .go-body{animation:goWalk .28s ease-in-out infinite alternate}' +
    '@keyframes goTyping{from{transform:translateY(0) rotate(-3deg)}to{transform:translateY(3px) rotate(3deg)}}' +
    '@keyframes goIdle{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-4px) rotate(2deg)}}' +
    '@keyframes goCelebrate{from{transform:translateY(0)}to{transform:translateY(-9px)}}' +
    '@keyframes goShake{0%,100%{transform:translateX(-2px)}50%{transform:translateX(2px)}}' +
    '@keyframes goWalk{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-7px) rotate(6deg)}}' +
    '@media (max-width:700px){#gameScene{height:540px}.go-char{width:70px;margin-left:-35px}' +
    '.go-char .go-body{font-size:36px}.go-char .go-name{font-size:11px}}' +
    '@media (prefers-reduced-motion:reduce){.go-char{transition:none}.go-char .go-body{animation:none!important}}';
  document.head.appendChild(style);

  var wrap = document.createElement('section');
  wrap.id = 'gameOffice';
  wrap.setAttribute('aria-label', '쿠마 오피스 게임 뷰');
  wrap.innerHTML =
    '<div class="go-head"><span>🎮 쿠마 오피스 · 게임 뷰</span>' +
    '<span class="go-legend">💻 작업 중 · ☕ 대기 · 🏆 완료 · ⚠️ 오류 · <span id="goMoving">이동 중 0/2</span></span></div>' +
    '<div id="gameScene">' +
    '<span class="go-zone" style="left:3%;top:3%">💻 작업존</span>' +
    '<span class="go-zone" style="left:3%;top:60%">☕ 대기 라운지</span>' +
    '<span class="go-zone" style="right:3%;top:60%">🏆 완료 존</span>' +
    '<span class="go-zone" style="right:3%;top:34%">🛠️ 도움 요청</span>' +
    '<span class="go-decor" style="left:2%;top:42%">🪴</span>' +
    '<span class="go-decor" style="right:2%;top:8%">🪟</span>' +
    '<span class="go-decor" style="left:46%;top:56%">🛋️</span>' +
    '<span class="go-decor" style="right:44%;top:86%">🧸</span>' +
    '</div>';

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
  var chars = {};       // name -> {el,status,model,placed}
  var moveQueue = [];   // [{name,x,y}]
  var moving = 0;
  var MAX_MOVING = 2;

  function statusKey(label) {
    if (label.indexOf('작업') >= 0) return 'working';
    if (label.indexOf('완료') >= 0) return 'done';
    if (label.indexOf('오류') >= 0) return 'error';
    return 'waiting';
  }
  function badge(key) {
    return { working: '💻', waiting: '☕', done: '🏆', error: '⚠️' }[key] || '☕';
  }
  function slot(key, i) {
    if (key === 'working') return { x: 9 + (i % 6) * 16.5, y: 13 + Math.floor(i / 6) * 25 };
    if (key === 'waiting') return { x: 9 + (i % 4) * 13, y: 68 + Math.floor(i / 4) * 19 };
    if (key === 'done') return { x: 60 + (i % 4) * 11.5, y: 68 + Math.floor(i / 4) * 19 };
    return { x: 84 + (i % 2) * 10, y: 40 + Math.floor(i / 2) * 18 }; // error
  }
  function readAgents() {
    var agents = [];
    document.querySelectorAll('.agent-card[aria-label]').forEach(function (btn) {
      var m = (btn.getAttribute('aria-label') || '').match(/^(OpenClaw|Hermes)-(\d+)\s+([^,]+),\s*상태\s*([^,]+),/);
      if (!m) return;
      var text = btn.textContent || '';
      var modelMatch = text.match(/[A-Za-z0-9._-]+:[A-Za-z0-9._-]+/) || text.match(/qwen[^\s]*/i);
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
        }, 1450);
      })(c);
    }
  }
  function queueMove(name, pos) {
    moveQueue = moveQueue.filter(function (j) { return j.name !== name; });
    moveQueue.push({ name: name, x: pos.x, y: pos.y });
    processQueue();
  }
  function createChar(agent) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'go-char';
    el.innerHTML =
      '<span class="go-badge"></span>' +
      '<span class="go-body">' + (agent.team === 'OpenClaw' ? '🐻' : '🦉') + '</span>' +
      '<span class="go-name"></span><span class="go-model"></span>';
    el.addEventListener('click', function () {
      var agents = readAgents();
      for (var i = 0; i < agents.length; i++) {
        if (agents[i].name === agent.name) { agents[i].btn.click(); break; }
      }
    });
    scene.appendChild(el);
    return { el: el, status: null, model: null, placed: false };
  }
  function sync() {
    if (!mount()) return;
    var agents = readAgents();
    if (!agents.length) return;
    var counters = { working: 0, waiting: 0, done: 0, error: 0 };
    agents.forEach(function (agent) {
      var idx = counters[agent.status]++;
      var pos = slot(agent.status, idx);
      var c = chars[agent.name] || (chars[agent.name] = createChar(agent));
      var changed = c.status !== agent.status;
      c.el.className = 'go-char is-' + agent.status + (c.el.classList.contains('is-walking') ? ' is-walking' : '');
      c.el.querySelector('.go-badge').textContent = badge(agent.status);
      c.el.querySelector('.go-name').textContent = agent.name;
      c.el.querySelector('.go-model').textContent = agent.model || agent.role;
      c.el.title = agent.name + ' · ' + agent.role + ' · ' + agent.statusLabel + (agent.model ? ' · ' + agent.model : '');
      c.el.setAttribute('aria-label', c.el.title + ', 상세 열기');
      if (!c.placed) {
        c.el.style.left = pos.x + '%';
        c.el.style.top = pos.y + '%';
        c.placed = true;
      } else if (changed) {
        queueMove(agent.name, pos);
      } else {
        // Same status: follow slot shifts quietly only when not walking.
        if (!c.el.classList.contains('is-walking')) {
          var curX = parseFloat(c.el.style.left) || 0;
          var curY = parseFloat(c.el.style.top) || 0;
          if (Math.abs(curX - pos.x) > 0.5 || Math.abs(curY - pos.y) > 0.5) queueMove(agent.name, pos);
        }
      }
      c.status = agent.status;
      c.model = agent.model;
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
