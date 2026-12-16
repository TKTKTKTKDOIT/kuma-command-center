/* Kuma Command Center 3D arcade building
   - Kuma bear logo arcade cabinet, warm cream/brown/orange mood.
   - 1F OpenClaw (5), 2F Hermes (6), 3F rooftop garden for waiting/rest.
   - Strong perspective/depth/shadows, glass, slabs, elevator, marquee lights.
   - Diverse human characters mirror real name/model/status from cards.
   - Typing, meeting with speech bubbles, rest, walk, done jump, error.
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
  var PHRASES = ['💬 회의 중', '💬 …', '💡 아이디어!', '✅ 확인했어요'];
  var style = document.createElement('style');
  style.textContent =
    '#gameOffice{position:relative;margin:14px 0;border:6px solid #4a2c10;border-radius:30px;overflow:hidden;' +
    'background:linear-gradient(#8fd3ff 0 14%,#ffe9c4 55%,#f2c98a 100%);' +
    'box-shadow:0 22px 44px rgba(74,44,16,.45),inset 0 0 0 4px rgba(255,233,196,.75),' +
    'inset 0 0 60px rgba(74,44,16,.28)}' +
    '#gameOffice .go-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;' +
    'padding:12px 16px;background:linear-gradient(#7c4a1e,#5b3a12 70%,#4a2c10);color:#ffe9c4;' +
    'border-bottom:4px solid #ffb454;box-shadow:inset 0 -8px 16px rgba(0,0,0,.35)}' +
    '#gameOffice .go-brand{display:flex;align-items:center;gap:12px}' +
    '#gameOffice .go-logo{display:flex;align-items:center;justify-content:center;width:54px;height:54px;' +
    'font-size:34px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3d6,#f2c98a 70%);' +
    'border:3px solid #ffb454;box-shadow:0 0 0 3px #4a2c10,0 0 18px rgba(255,180,84,.85),' +
    '0 6px 12px rgba(0,0,0,.4)}' +
    '#gameOffice .go-title{font-size:21px;font-weight:900;letter-spacing:1px;' +
    'text-shadow:2px 2px 0 #b3541e,4px 4px 0 rgba(0,0,0,.35)}' +
    '#gameOffice .go-title small{display:block;font-size:12px;letter-spacing:2px;color:#ffd8a8;' +
    'text-shadow:1px 1px 0 rgba(0,0,0,.5)}' +
    '#gameOffice .go-legend{font-size:13px;font-weight:800;background:rgba(0,0,0,.32);' +
    'padding:6px 12px;border-radius:999px;border:2px solid rgba(255,180,84,.7)}' +
    '#gameOffice .go-lights{height:16px;background-color:#4a2c10;' +
    'background-image:radial-gradient(circle,#ffe066 0 4px,rgba(255,224,102,0) 5px),' +
    'radial-gradient(circle,#ff922b 0 4px,rgba(255,146,43,0) 5px);' +
    'background-size:44px 16px;background-position:6px 0,28px 0;' +
    'animation:goBlink .9s steps(2,start) infinite}' +
    '#gameScene{position:relative;height:690px;perspective:1000px;' +
    'background:radial-gradient(circle at 88% 7%,rgba(255,224,102,.95) 0 34px,rgba(255,224,102,0) 72px),' +
    'radial-gradient(ellipse 180px 42px at 16% 9%,rgba(255,255,255,.85),rgba(255,255,255,0) 70%),' +
    'radial-gradient(ellipse 220px 48px at 72% 5%,rgba(255,255,255,.7),rgba(255,255,255,0) 70%)}' +
    '#gameScene::before{content:"";position:absolute;inset:0;z-index:8;pointer-events:none;' +
    'background:repeating-linear-gradient(rgba(74,44,16,.055) 0 2px,transparent 2px 5px);' +
    'box-shadow:inset 0 0 90px rgba(74,44,16,.4)}' +
    '#gameScene::after{content:"";position:absolute;left:0;right:0;bottom:0;height:48px;' +
    'background:repeating-linear-gradient(90deg,rgba(255,180,84,.4) 0 2px,transparent 2px 48px),' +
    'repeating-linear-gradient(rgba(255,180,84,.32) 0 2px,transparent 2px 15px),' +
    'linear-gradient(#a9743f,#5b3a12);border-top:4px solid #ffb454;' +
    'box-shadow:0 -10px 24px rgba(74,44,16,.4)}' +
    '.go-building{position:absolute;left:12%;right:12%;top:3%;bottom:4%;z-index:1;' +
    'transform:rotateX(3deg) rotateY(-5deg);transform-origin:50% 100%;' +
    'border:5px solid #6b421c;border-radius:18px 18px 12px 12px;overflow:hidden;' +
    'box-shadow:24px 14px 0 #a9743f,48px 28px 0 rgba(140,90,45,.5),' +
    '72px 62px 70px rgba(74,44,16,.45),0 0 0 3px rgba(255,180,84,.55),' +
    '0 0 38px rgba(255,150,50,.5)}' +
    '.go-floor{position:absolute;left:0;right:0;height:33.34%;border-top:6px solid #ffb454;' +
    'box-shadow:inset 0 18px 24px rgba(255,255,255,.5),inset 0 -26px 30px rgba(122,74,30,.28),' +
    'inset 14px 0 26px rgba(122,74,30,.18),inset -18px 0 30px rgba(74,44,16,.25)}' +
    '.go-floor.f3{top:0;border-top:14px solid #7c4a1e;' +
    'background:linear-gradient(115deg,transparent 42%,rgba(255,255,255,.4) 50%,transparent 58%),' +
    'linear-gradient(#d9f9d0,#9be98d 62%,#5fcf72)}' +
    '.go-floor.f3::before{content:"";position:absolute;left:0;right:0;top:0;height:18px;' +
    'background:repeating-linear-gradient(90deg,rgba(90,60,30,.65) 0 4px,transparent 4px 28px);' +
    'border-bottom:4px solid rgba(90,60,30,.7)}' +
    '.go-floor.f2{top:33.33%;' +
    'background:linear-gradient(115deg,transparent 38%,rgba(255,255,255,.55) 47%,transparent 56%),' +
    'repeating-linear-gradient(90deg,rgba(110,165,210,.4) 0 3px,transparent 3px 88px),' +
    'linear-gradient(#e8f6ff,#fff3d6 45%,#ffda9e)}' +
    '.go-floor.f1{top:66.66%;' +
    'background:linear-gradient(115deg,transparent 38%,rgba(255,255,255,.5) 47%,transparent 56%),' +
    'repeating-linear-gradient(90deg,rgba(110,165,210,.36) 0 3px,transparent 3px 88px),' +
    'linear-gradient(#e2f2ff,#ffe8cc 45%,#ffd096)}' +
    '.go-floor::after{content:"";position:absolute;left:0;right:0;bottom:0;height:20px;' +
    'background:linear-gradient(rgba(255,255,255,.55),rgba(255,255,255,0) 45%),' +
    'repeating-linear-gradient(90deg,rgba(138,90,43,.45) 0 42px,rgba(255,255,255,.22) 42px 84px),' +
    'linear-gradient(#d99a58,#a9743f);box-shadow:0 -5px 12px rgba(74,44,16,.35)}' +
    '.go-floor-label{position:absolute;left:12px;top:10px;z-index:2;font-weight:900;color:#ffe9c4;' +
    'background:linear-gradient(#7c4a1e,#5b3a12);padding:5px 12px;border-radius:999px;font-size:14px;' +
    'border:2px solid #ffb454;box-shadow:3px 3px 0 rgba(74,44,16,.55),0 0 12px rgba(255,180,84,.45)}' +
    '.go-sign{position:absolute;left:50%;top:24px;transform:translateX(-50%);z-index:2;' +
    'font-weight:900;letter-spacing:3px;color:#ffe066;background:rgba(74,44,16,.88);' +
    'padding:4px 16px;border-radius:999px;border:2px solid #ffb454;font-size:15px;white-space:nowrap;' +
    'text-shadow:0 0 8px rgba(255,224,102,.95);box-shadow:0 0 18px rgba(255,180,84,.75);' +
    'animation:goSign 1.6s ease-in-out infinite}' +
    '.go-elevator{position:absolute;right:1.2%;top:1.5%;bottom:1.5%;width:52px;z-index:2;' +
    'border:3px solid #6b421c;border-radius:10px;text-align:center;padding-top:8px;font-size:24px;' +
    'background:linear-gradient(90deg,rgba(170,215,245,.92),rgba(245,252,255,.98) 48%,rgba(160,205,240,.92)),' +
    'repeating-linear-gradient(rgba(90,60,30,.35) 0 3px,transparent 3px 33.3%);' +
    'box-shadow:inset 0 0 0 3px rgba(255,255,255,.5),-8px 10px 18px rgba(74,44,16,.4),' +
    '0 0 16px rgba(255,180,84,.55)}' +
    '.go-elevator::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:3px;' +
    'background:rgba(90,60,30,.5)}' +
    '.go-elevator span{display:block;font-size:11px;font-weight:900;color:#5b3a12;letter-spacing:2px}' +
    '.go-decor{position:absolute;font-size:30px;z-index:1;pointer-events:none;' +
    'filter:drop-shadow(0 7px 4px rgba(74,44,16,.35))}' +
    '.go-table{position:absolute;left:33%;top:47%;width:24%;height:40px;z-index:1;border-radius:50%;' +
    'background:radial-gradient(ellipse at 50% 32%,#f0c084,#b07a45 72%,#8a5a2b);' +
    'border:3px solid #7c4a1e;box-shadow:0 16px 18px rgba(74,44,16,.4),' +
    'inset 0 -9px 13px rgba(74,44,16,.4),0 0 0 3px rgba(255,180,84,.35);' +
    'display:flex;align-items:center;justify-content:center}' +
    '.go-table span{font-size:12px;font-weight:900;color:#fff8ec;text-shadow:0 1px 2px rgba(74,44,16,.85)}' +
    '.go-char{position:absolute;width:92px;margin-left:-46px;text-align:center;cursor:pointer;z-index:5;' +
    'transition:left 1.8s cubic-bezier(.45,.05,.3,1),top 1.8s cubic-bezier(.45,.05,.3,1);' +
    'background:none;border:0;padding:0;font:inherit}' +
    '.go-char .go-body{position:relative;display:block;line-height:1}' +
    '.go-char .go-body::after{content:"";position:absolute;left:50%;bottom:-7px;width:40px;height:10px;' +
    'transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse,rgba(60,35,5,.45),transparent 70%)}' +
    '.go-char .go-face{font-size:40px;display:block;filter:drop-shadow(0 6px 3px rgba(0,0,0,.3))}' +
    '.go-char .go-shirt{display:block;width:38px;height:20px;margin:-4px auto 0;border-radius:12px 12px 6px 6px;' +
    'box-shadow:inset 0 -6px 8px rgba(0,0,0,.25),inset 0 4px 5px rgba(255,255,255,.4)}' +
    '.go-char .go-legs{display:block;width:25px;height:20px;margin:-1px auto 0;border-radius:0 0 6px 6px;' +
    'background:linear-gradient(90deg,#31517d 44%,#f3e7cf 44%,#f3e7cf 56%,#31517d 56%);' +
    'box-shadow:inset 0 -5px 6px rgba(0,0,0,.32)}' +
    '.go-char .go-badge{position:absolute;top:-12px;right:2px;font-size:20px;z-index:3;' +
    'filter:drop-shadow(0 3px 2px rgba(0,0,0,.35))}' +
    '.go-char .go-bubble{position:absolute;top:-38px;left:50%;z-index:4;white-space:nowrap;opacity:0;' +
    'transform:translate(-50%,4px) scale(.85);transition:opacity .35s,transform .35s;' +
    'background:#fff8ec;color:#4a3208;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;' +
    'border:2px solid #b07a45;box-shadow:2px 3px 0 rgba(74,44,16,.4);pointer-events:none}' +
    '.go-char.is-meeting .go-bubble,.go-char.is-waiting .go-bubble,.go-char.is-error .go-bubble{' +
    'opacity:1;transform:translate(-50%,0) scale(1);animation:goBubble 2.4s ease-in-out infinite}' +
    '.go-char .go-name{display:inline-block;margin-top:9px;padding:2px 8px;border-radius:999px;' +
    'background:#fff8ec;color:#3d2708;font-size:12px;font-weight:900;white-space:nowrap;' +
    'border:2px solid #b07a45;box-shadow:2px 3px 0 rgba(74,44,16,.4)}' +
    '.go-char .go-model{display:block;color:#4a2c10;font-size:11px;font-weight:800;white-space:nowrap;' +
    'text-shadow:0 1px 0 rgba(255,255,255,.9)}' +
    '.go-char .go-status{display:inline-block;margin-top:2px;padding:1px 8px;border-radius:999px;' +
    'font-size:10px;font-weight:900;color:#fff;white-space:nowrap;border:1.5px solid rgba(255,255,255,.85);' +
    'box-shadow:1px 2px 0 rgba(74,44,16,.4)}' +
    '.go-char.is-working .go-status{background:#2f9e44}' +
    '.go-char.is-waiting .go-status{background:#868e96}' +
    '.go-char.is-done .go-status{background:#1971c2}' +
    '.go-char.is-error .go-status{background:#e03131}' +
    '.go-char.is-working .go-body{animation:goTyping .5s ease-in-out infinite alternate}' +
    '.go-char.is-meeting .go-body{animation:goNod 1.15s ease-in-out infinite}' +
    '.go-char.is-waiting .go-body{animation:goRest 2.6s ease-in-out infinite}' +
    '.go-char.is-done .go-body{animation:goCelebrate .62s ease-in-out infinite alternate}' +
    '.go-char.is-error .go-body{animation:goShake .35s ease-in-out infinite}' +
    '.go-char.is-walking .go-body{animation:goWalk .28s ease-in-out infinite alternate}' +
    '@keyframes goTyping{from{transform:translateY(0) rotate(-2.5deg)}to{transform:translateY(3px) rotate(2.5deg)}}' +
    '@keyframes goNod{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(2px) rotate(2.5deg)}}' +
    '@keyframes goRest{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-3px) rotate(2deg)}}' +
    '@keyframes goCelebrate{from{transform:translateY(0) scaleY(.96)}to{transform:translateY(-12px) scaleY(1.03)}}' +
    '@keyframes goShake{0%,100%{transform:translateX(-3px) rotate(-2deg)}50%{transform:translateX(3px) rotate(2deg)}}' +
    '@keyframes goWalk{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-8px) rotate(6deg)}}' +
    '@keyframes goBubble{0%,100%{margin-top:0}50%{margin-top:-4px}}' +
    '@keyframes goBlink{from{filter:brightness(1.25)}to{filter:brightness(.72)}}' +
    '@keyframes goSign{0%,100%{box-shadow:0 0 12px rgba(255,180,84,.55)}50%{box-shadow:0 0 24px rgba(255,180,84,.95)}}' +
    '@media (max-width:700px){#gameScene{height:720px}.go-building{left:4%;right:4%;bottom:5%}' +
    '#gameOffice .go-title{font-size:17px}#gameOffice .go-logo{width:44px;height:44px;font-size:28px}' +
    '.go-char{width:74px;margin-left:-37px}.go-char .go-face{font-size:34px}' +
    '.go-char .go-name{font-size:11px}.go-char .go-bubble{font-size:10px}' +
    '.go-elevator{width:40px}.go-table{left:29%;width:34%}.go-sign{font-size:12px;letter-spacing:2px}}' +
    '@media (prefers-reduced-motion:reduce){.go-char{transition:none}' +
    '.go-char .go-body,.go-char .go-bubble,.go-lights,.go-sign{animation:none!important}}';
  document.head.appendChild(style);
  var wrap = document.createElement('section');
  wrap.id = 'gameOffice';
  wrap.setAttribute('aria-label', '쿠마 3D 아케이드 3층 건물 게임 뷰');
  wrap.innerHTML =
    '<div class="go-head"><span class="go-brand"><span class="go-logo">🐻</span>' +
    '<span class="go-title">KUMA ARCADE<small>쿠마 오피스 · 3층 건물 게임 뷰</small></span></span>' +
    '<span class="go-legend">💻 작업 · 💬 회의 · 🌿 옥상 휴식 · 🏆 완료 · ⚠️ 오류 · ' +
    '<span id="goMoving">이동 중 0/2</span></span></div>' +
    '<div class="go-lights" aria-hidden="true"></div>' +
    '<div id="gameScene"><div class="go-building">' +
    '<div class="go-floor f3"><span class="go-floor-label">3층 🌿 옥상정원</span>' +
    '<span class="go-sign">🐻 KUMA</span>' +
    '<span class="go-decor" style="left:24%;top:30%">🌳</span>' +
    '<span class="go-decor" style="left:60%;top:34%">🌻</span>' +
    '<span class="go-decor" style="right:15%;top:30%">⛱️</span>' +
    '<span class="go-decor" style="left:42%;bottom:14%">🪴</span></div>' +
    '<div class="go-floor f2"><span class="go-floor-label">2층 🦉 Hermes 팀</span>' +
    '<span class="go-decor" style="right:13%;top:9%">🪟</span>' +
    '<span class="go-decor" style="left:1.5%;top:54%">🖥️</span>' +
    '<div class="go-table"><span>💬 회의</span></div></div>' +
    '<div class="go-floor f1"><span class="go-floor-label">1층 🐻 OpenClaw 팀</span>' +
    '<span class="go-decor" style="right:13%;top:9%">🪟</span>' +
    '<span class="go-decor" style="left:1.5%;top:54%">🖥️</span>' +
    '<div class="go-table"><span>💬 회의</span></div></div>' +
    '<div class="go-elevator" aria-hidden="true">🛗<span>EV</span></div>' +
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
  function badge(key, meeting) {
    if (meeting) return '💬';
    return { working: '💻', waiting: '🌿', done: '🏆', error: '⚠️' }[key] || '🌿';
  }
  // Waiting/rest goes to the rooftop garden; everyone else stays on home floor.
  // Working index 0 types at a desk, indexes 1-2 meet at the meeting table.
  function slot(agent, key, i) {
    if (key === 'waiting') return { x: 29 + (i % 6) * 9.2, y: 10 + Math.floor(i / 6) * 4 };
    var floorY = agent.team === 'OpenClaw' ? 74 : 42;
    if (key === 'done') return { x: 66 + (i % 3) * 7, y: floorY };
    if (key === 'error') return { x: 80, y: floorY };
    var xs = [19, 38, 54, 27, 63, 46];
    var ys = [0, 0, 0, 3, 3, 3];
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
    var person = PEOPLE[agent.name] || { face: '🧑🏽', shirt: '#e8590c' };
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
