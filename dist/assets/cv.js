/* cv.js — tiny runtime for CampoverdeEstates.com.
   Runs the same component logic as the design preview: {{holes}}, <sc-if>, <sc-for>,
   onClick/onChange handlers, setState. Pages ship pre-rendered HTML (for Google and fast
   first paint); this script takes over and keeps the calculators live. No dependencies. */
(function (root) {
  'use strict';
  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
  var EVENTS = { onclick: 'click', onchange: 'change', oninput: 'change' };

  function parse(html) {
    var re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
    var top = { tag: '#root', attrs: [], children: [] }, stack = [top], last = 0, m;
    function text(t) { if (t) stack[stack.length - 1].children.push({ text: t }); }
    while ((m = re.exec(html))) {
      text(html.slice(last, m.index)); last = re.lastIndex;
      if (m[0].charAt(1) === '!') continue;
      var tag = m[2], lower = tag.toLowerCase();
      if (m[1]) {
        for (var i = stack.length - 1; i > 0; i--) if (stack[i].tag.toLowerCase() === lower) { stack.length = i; break; }
        continue;
      }
      var attrs = [], ar = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g, a;
      while ((a = ar.exec(m[3]))) attrs.push([a[1], a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : '']);
      var node = { tag: tag, attrs: attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (!m[4] && !VOID[lower]) stack.push(node);
    }
    text(html.slice(last));
    return top;
  }

  function lookup(path, scope) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false; if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return +path;
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return ESC[c]; }); }
  function interp(s, scope) { return s.replace(/\{\{([^}]*)\}\}/g, function (_, p) { return esc(lookup(p, scope)); }); }
  function holeOnly(s) { var m = /^\s*\{\{([^}]*)\}\}\s*$/.exec(s); return m ? m[1] : null; }

  function render(node, scope, H) {
    if (node.text != null) return interp(node.text, scope);
    var tag = node.tag, lower = tag.toLowerCase(), out = '', i;
    var kids = function (sc) { var s = ''; for (var k = 0; k < node.children.length; k++) s += render(node.children[k], sc, H); return s; };
    if (lower === '#root') return kids(scope);
    if (lower === 'sc-if') { var c = attr(node, 'value'); return lookup(holeOnly(c) || 'false', scope) ? kids(scope) : ''; }
    if (lower === 'sc-for') {
      var list = lookup(holeOnly(attr(node, 'list')) || 'null', scope) || [], as = attr(node, 'as') || 'item';
      for (i = 0; i < list.length; i++) { var sc = Object.create(scope); sc[as] = list[i]; sc.$index = i; out += kids(sc); }
      return out;
    }
    out = '<' + tag;
    for (i = 0; i < node.attrs.length; i++) {
      var n = node.attrs[i][0], v = node.attrs[i][1], ln = n.toLowerCase();
      if (ln.indexOf('hint-') === 0) continue;
      if (EVENTS[ln]) { var f = lookup(holeOnly(v) || 'null', scope); if (typeof f === 'function') { H.push(f); out += ' data-cv-' + EVENTS[ln] + '="' + (H.length - 1) + '"'; } continue; }
      out += ' ' + n + '="' + interp(v, scope).replace(/"/g, '&quot;') + '"';
    }
    out += '>';
    if (VOID[lower]) return out;
    return out + kids(scope) + '</' + tag + '>';
  }
  function attr(node, name) { for (var i = 0; i < node.attrs.length; i++) if (node.attrs[i][0] === name) return node.attrs[i][1]; return ''; }

  /* ---- DOM patching (keeps the slider you're dragging alive) ---- */
  var KEEP = { 'cv-in': 1, 'cv-seen': 1, 'cv-js': 1 };
  function syncAttrs(a, b) {
    for (var i = a.attributes.length - 1; i >= 0; i--) { var n = a.attributes[i].name; if (!b.hasAttribute(n) && n !== 'class') a.removeAttribute(n); }
    for (i = 0; i < b.attributes.length; i++) {
      var at = b.attributes[i];
      if (at.name === 'class') continue;
      if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    }
    var keep = [], cl = a.classList; for (i = 0; i < cl.length; i++) if (KEEP[cl[i]]) keep.push(cl[i]);
    var want = (b.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    keep.forEach(function (k) { if (want.indexOf(k) < 0) want.push(k); });
    var cur = (a.getAttribute('class') || ''), nv = want.join(' ');
    if (cur !== nv) { if (nv) a.setAttribute('class', nv); else a.removeAttribute('class'); }
    if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
      var val = b.getAttribute('value'); if (val == null) val = '';
      if (a.value !== val) {
        var focused = document.activeElement === a;
        if (!focused || a.type === 'range') a.value = val;
        else if (a.type === 'tel') { a.value = val; try { a.setSelectionRange(val.length, val.length); } catch (e) {} }
      }
      if (a.type === 'range') rangeFill(a);
    }
  }
  function rangeFill(el) { if (el && el.type === 'range') { var mn = +el.min || 0, mx = +el.max || 100; el.style.setProperty('--p', ((+el.value - mn) / ((mx - mn) || 1) * 100) + '%'); } }
  if (typeof document !== 'undefined') document.addEventListener('input', function (e) { rangeFill(e.target); }, true);
  function fillAll() { var r = document.querySelectorAll('input[type=range]'); for (var i = 0; i < r.length; i++) rangeFill(r[i]); }
  if (typeof document !== 'undefined') { if (document.readyState !== 'loading') setTimeout(fillAll, 0); else document.addEventListener('DOMContentLoaded', fillAll); }
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b.cloneNode(true), a); return; }
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType === 1) syncAttrs(a, b);
    var ac = a.childNodes, bc = b.childNodes, i;
    for (i = 0; i < bc.length; i++) { if (i < ac.length) morph(ac[i], bc[i]); else a.appendChild(bc[i].cloneNode(true)); }
    while (ac.length > bc.length) a.removeChild(a.lastChild);
  }

  /* ---- component host ---- */
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u) {
    var s = typeof u === 'function' ? u(this.state, this.props) : u;
    if (s) for (var k in s) this.state[k] = s[k];
    if (this.__host) this.__host.schedule();
  };

  function mount(el, Component, tplHtml, props, onRender) {
    var tree = parse(tplHtml), comp = new Component(props), H = [], pending = false;
    var host = {
      render: function () {
        pending = false;
        var vals = comp.renderVals() || {}; H = [];
        var html = render(tree, vals, H), tmp = document.createElement('div');
        tmp.innerHTML = html;
        morph(el, (function () { var w = el.cloneNode(false); while (tmp.firstChild) w.appendChild(tmp.firstChild); return w; })());
        if (onRender) try { onRender(comp, vals); } catch (e) {}
      },
      schedule: function () { if (!pending) { pending = true; (root.requestAnimationFrame || setTimeout)(host.render); } }
    };
    comp.__host = host;
    function fire(type) { return function (e) { var t = e.target.closest && e.target.closest('[data-cv-' + type + ']'); if (!t || !el.contains(t)) return; var f = H[+t.getAttribute('data-cv-' + type)]; if (f) f(e); }; }
    el.addEventListener('click', fire('click'));
    el.addEventListener('input', fire('change'));
    host.render();
    if (comp.componentDidMount) try { comp.componentDidMount(); } catch (e) {}
    return comp;
  }

  var api = { parse: parse, render: render, mount: mount, DCLogic: DCLogic };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.CV = api;
})(typeof window !== 'undefined' ? window : globalThis);
