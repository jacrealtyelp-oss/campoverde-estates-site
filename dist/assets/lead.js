/* lead.js — sends finished sign-ups to /api/lead (Netlify function → HubSpot).
   Fires once per completed form; bots flagged by the page (qfSpam/popSpam) are never sent. */
(function (root) {
  'use strict';
  var AREAS = ['Eastside', 'Westside', 'Northeast', 'Central', 'Horizon City', 'Upper Valley'];
  function num(t) { var d = String(t || '').replace(/[^0-9]/g, ''); return d ? +d : null; }
  function post(body) {
    try {
      var j = JSON.stringify(body);
      if (root.fetch) return fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: j, keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  root.CVLead = function (cfg) {
    var sent = { quick: 0, extra: 0, popup: 0 }, started = Date.now();
    return function (comp, vals) {
      var s = comp.state;
      var ctx = {
        page: cfg.page, lang: cfg.lang,
        price: num((vals && (vals.maxTxt || (vals.mp && vals.mp.priceTxt))) || null),
        area: s.pickArea >= 0 && s.pickArea < AREAS.length ? AREAS[s.pickArea] : (cfg.area || null),
        ms: Date.now() - started
      };
      if (s.qfStep === 1) { sent.quick = 0; sent.extra = 0; }
      if (s.qfStep === 3 && !s.qfSpam && !sent.quick) {
        sent.quick = 1;
        post(Object.assign({ form: 'quick', q1: s.qfQ1, x1: s.qfX1, x2: s.qfX2, name: s.qfName, phone: s.qfPhone, email: s.qfEmail, addr: s.qfAddr, hp: s.qfHp || '' }, ctx));
      }
      if (s.qfStep === 3 && s.qfFin && !s.qfSpam && !sent.extra) {
        sent.extra = 1;
        post(Object.assign({ form: 'extra', q1: s.qfQ1, x1: s.qfX1, x2: s.qfX2, name: s.qfName, phone: s.qfPhone }, ctx));
      }
      if (s.popSent && !s.popSpam && !sent.popup) {
        sent.popup = 1;
        post(Object.assign({ form: 'popup', name: s.popName, phone: s.popPhone, hp: s.popHp || '' }, ctx));
      }
    };
  };
})(window);
