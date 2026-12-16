/**
 * Kuma Store TV Live Board — Data Adapter & Schema (v1)
 *
 * 나중에 쿠마앱(또는 매장 백엔드) JSON 엔드포인트와 연동할 때
 * 이 파일의 어댑터 구조를 그대로 사용하면 됩니다.
 *
 * [연동 방법 — 비밀 키/토큰은 절대 코드에 넣지 마세요]
 * 1) URL 쿼리 파라미터:
 *    tv-live.html?v=tv1&endpoint=https://your-domain.example/api/store-live.json
 *    (로컬 테스트 예: ?endpoint=http://127.0.0.1:8790/store-live.json 또는 ./sample.json)
 * 2) 또는 window.KUMA_TV_CONFIG = { endpoint: "...", refreshMs: 15000 } 설정
 *
 * [기대 JSON 형식 (KUMA_TV_DATA_SCHEMA)]
 * {
 *   "storeName": "쿠마 본점",
 *   "updatedAt": "2026-12-16T20:15:00+09:00",   // ISO 문자열 (선택, 없으면 fetch 시각)
 *   "sales": {
 *     "todayAmount": 1845000,                  // 오늘 매출 (원)
 *     "targetAmount": 2200000,                 // 목표 매출 (원, 선택)
 *     "deltaPercent": 12.4                     // 전일/평균 대비 증감률 (%, 선택)
 *   },
 *   "orders": {
 *     "todayCount": 148,                       // 오늘 총 주문 건수
 *     "completedCount": 139,                   // 완료 건수 (선택)
 *     "preparingCount": 6,                     // 준비 중 건수
 *     "avgPrepMinutes": 7                      // 평균 조리/준비 시간(분, 선택)
 *   },
 *   "preparingOrders": [
 *     { "orderNo": "#149", "menu": "시그니처 콤보 외 2", "channel": "매장", "elapsedMin": 4, "urgent": false }
 *   ],
 *   "lowStockAlerts": [
 *     { "item": "시그니처 소스", "current": 2, "threshold": 5, "unit": "통", "level": "critical" }
 *   ],
 *   "staffTasks": [
 *     { "name": "김민수", "role": "주방 메인", "status": "working", "task": "피크타임 주문 조리" }
 *   ],
 *   "recentOrders": [
 *     { "orderNo": "#148", "time": "14:22", "summary": "치즈 핫도그 2 · 아메리카노 1", "amount": 16500, "status": "완료" }
 *   ]
 * }
 */
(function (global) {
  'use strict';

  var DEFAULT_REFRESH_MS = 15000;
  var FETCH_TIMEOUT_MS = 6000;

  var SAMPLE_STORE_DATA = {
    storeName: '쿠마 매장 (샘플)',
    sales: {
      todayAmount: 1845000,
      targetAmount: 2200000,
      deltaPercent: 12.4
    },
    orders: {
      todayCount: 148,
      completedCount: 142,
      preparingCount: 6,
      avgPrepMinutes: 6
    },
    preparingOrders: [
      { orderNo: '#149', menu: '불꽃 치즈 콤보 외 2', channel: '매장', elapsedMin: 8, urgent: true },
      { orderNo: '#150', menu: '크림 라떼 2 · 허니 번 1', channel: '포장', elapsedMin: 5, urgent: false },
      { orderNo: '#151', menu: '오리지널 세트 3', channel: '배달', elapsedMin: 4, urgent: false },
      { orderNo: '#152', menu: '스파이시 치킨 컵 외 1', channel: '매장', elapsedMin: 2, urgent: false }
    ],
    lowStockAlerts: [
      { item: '모짜렐라 치즈 블록', current: 2, threshold: 6, unit: '팩', level: 'critical' },
      { item: '시그니처 오렌지 소스', current: 3, threshold: 5, unit: '병', level: 'warning' },
      { item: '테이크아웃 컵홀더(M)', current: 24, threshold: 50, unit: '개', level: 'warning' }
    ],
    staffTasks: [
      { name: '김민수', role: '주방 메인', status: 'working', task: '피크타임 핫 푸드 조리 진행 중' },
      { name: '이서연', role: '카운터·음료', status: 'working', task: '포장·배달 픽업 응대 및 음료 제조' },
      { name: '박지훈', role: '홀·재고', status: 'warning', task: '치즈/소스 냉장고 보충 확인 필요' },
      { name: '최유진', role: '마감 준비', status: 'idle', task: '오후 교대 및 오픈 체크리스트 대기' }
    ],
    recentOrders: [
      { orderNo: '#148', time: '방금', summary: '치즈 콤보 2 · 아이스 라떼 2', amount: 24800, status: '완료' },
      { orderNo: '#147', time: '3분 전', summary: '오리지널 핫도그 3 · 콜라 2', amount: 18500, status: '완료' },
      { orderNo: '#146', time: '6분 전', summary: '패밀리 박스 1 · 오렌지 에이드 2', amount: 31000, status: '픽업완료' },
      { orderNo: '#145', time: '11분 전', summary: '허니 브레드 1 · 아메리카노 2', amount: 15200, status: '완료' }
    ]
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function isAllowedEndpoint(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var trimmed = rawUrl.trim();
    if (!trimmed) return false;
    if (trimmed.indexOf('./') === 0 || trimmed.indexOf('/') === 0) return true;
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') return true;
      if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  function resolveConfig() {
    var params = new URLSearchParams(global.location ? global.location.search : '');
    var globalCfg = global.KUMA_TV_CONFIG || {};
    var rawEndpoint = params.get('endpoint') || globalCfg.endpoint || '';
    var rawRefresh = Number(params.get('refreshMs') || globalCfg.refreshMs || DEFAULT_REFRESH_MS);
    var refreshMs = isFinite(rawRefresh) && rawRefresh >= 5000 ? rawRefresh : DEFAULT_REFRESH_MS;
    return {
      endpoint: isAllowedEndpoint(rawEndpoint) ? rawEndpoint.trim() : '',
      invalidEndpoint: rawEndpoint && !isAllowedEndpoint(rawEndpoint) ? rawEndpoint.trim() : '',
      refreshMs: refreshMs
    };
  }

  function toNum(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  function normalizePayload(raw, sourceMode) {
    var sample = clone(SAMPLE_STORE_DATA);
    var isLive = sourceMode === 'live';
    var hasSales = !!(raw && raw.sales && typeof raw.sales === 'object');
    var hasOrders = !!(raw && raw.orders && typeof raw.orders === 'object');
    var hasPreparing = !!(raw && Array.isArray(raw.preparingOrders));
    var hasStock = !!(raw && Array.isArray(raw.lowStockAlerts));
    var hasStaff = !!(raw && Array.isArray(raw.staffTasks));
    var hasRecent = !!(raw && Array.isArray(raw.recentOrders));

    return {
      storeName: (raw && typeof raw.storeName === 'string' && raw.storeName.trim())
        ? raw.storeName.trim()
        : sample.storeName,
      updatedAt: (raw && raw.updatedAt) ? String(raw.updatedAt) : new Date().toISOString(),
      sales: hasSales ? {
        todayAmount: toNum(raw.sales.todayAmount, 0),
        targetAmount: toNum(raw.sales.targetAmount, 0),
        deltaPercent: raw.sales.deltaPercent != null ? toNum(raw.sales.deltaPercent, 0) : null
      } : sample.sales,
      orders: hasOrders ? {
        todayCount: toNum(raw.orders.todayCount, 0),
        completedCount: toNum(raw.orders.completedCount, 0),
        preparingCount: toNum(raw.orders.preparingCount, 0),
        avgPrepMinutes: toNum(raw.orders.avgPrepMinutes, 0)
      } : sample.orders,
      preparingOrders: hasPreparing ? raw.preparingOrders.slice(0, 6) : sample.preparingOrders,
      lowStockAlerts: hasStock ? raw.lowStockAlerts.slice(0, 5) : sample.lowStockAlerts,
      staffTasks: hasStaff ? raw.staffTasks.slice(0, 6) : sample.staffTasks,
      recentOrders: hasRecent ? raw.recentOrders.slice(0, 6) : sample.recentOrders,
      sectionSources: {
        clock: 'live',
        sales: isLive && hasSales ? 'live' : 'sample',
        orders: isLive && hasOrders ? 'live' : 'sample',
        preparing: isLive && hasPreparing ? 'live' : 'sample',
        stock: isLive && hasStock ? 'live' : 'sample',
        staff: isLive && hasStaff ? 'live' : 'sample',
        recent: isLive && hasRecent ? 'live' : 'sample'
      }
    };
  }

  function fetchWithTimeout(url, timeoutMs) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timerId = null;
    if (controller) {
      timerId = setTimeout(function () { controller.abort(); }, timeoutMs);
    }
    return fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    }).finally(function () {
      if (timerId) clearTimeout(timerId);
    });
  }

  function loadStoreSnapshot(config) {
    var cfg = config || resolveConfig();
    if (!cfg.endpoint) {
      return Promise.resolve({
        mode: 'sample',
        endpoint: '',
        error: cfg.invalidEndpoint ? '허용되지 않는 엔드포인트 형식입니다 (https:// 또는 로컬 주소만 허용)' : '',
        fetchedAt: new Date().toISOString(),
        data: normalizePayload(null, 'sample')
      });
    }

    return fetchWithTimeout(cfg.endpoint, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (!json || typeof json !== 'object') {
          throw new Error('JSON 객체 형식이 아닙니다');
        }
        return {
          mode: 'live',
          endpoint: cfg.endpoint,
          error: '',
          fetchedAt: new Date().toISOString(),
          data: normalizePayload(json, 'live')
        };
      })
      .catch(function (err) {
        return {
          mode: 'fallback-sample',
          endpoint: cfg.endpoint,
          error: err && err.message ? err.message : '엔드포인트 연결 실패',
          fetchedAt: new Date().toISOString(),
          data: normalizePayload(null, 'sample')
        };
      });
  }

  global.KumaTvAdapter = Object.freeze({
    DEFAULT_REFRESH_MS: DEFAULT_REFRESH_MS,
    SAMPLE_STORE_DATA: clone(SAMPLE_STORE_DATA),
    resolveConfig: resolveConfig,
    isAllowedEndpoint: isAllowedEndpoint,
    normalizePayload: normalizePayload,
    loadStoreSnapshot: loadStoreSnapshot
  });
})(window);
