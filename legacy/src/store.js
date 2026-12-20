// Where scripts live: files in the app's own folder on the phone (through Native), or localStorage in a desktop browser.
// Nothing is ever sent anywhere.
(function (SW) {
  'use strict';
  var N = typeof window !== 'undefined' && window.Native ? window.Native : null;
  var PRE = 'scriptwright.';
  var ok = function (name) { return /^[a-z0-9-]{1,64}$/.test(name); };

  SW.store = {
    native: !!N,
    get: function (name) {
      if (!ok(name)) return null;
      try {
        if (N) { var s = N.get(name); return s ? String(s) : null; }
        return localStorage.getItem(PRE + name);
      } catch (e) { return null; }
    },
    /** Saves text under a name. Answers true when it was kept. */
    put: function (name, text) {
      if (!ok(name)) return false;
      try {
        if (N) return String(N.put(name, text)) === 'ok';
        localStorage.setItem(PRE + name, text);
        return true;
      } catch (e) { return false; }
    },
    del: function (name) {
      if (!ok(name)) return;
      try { if (N) N.del(name); else localStorage.removeItem(PRE + name); } catch (e) { /* nothing to remove */ }
    },
    list: function () {
      try {
        if (N) return JSON.parse(N.list() || '[]');
        var out = [];
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(PRE) === 0) out.push(k.slice(PRE.length)); }
        return out;
      } catch (e) { return []; }
    },
    json: function (name, fallback) {
      var s = SW.store.get(name);
      if (!s) return fallback;
      try { return JSON.parse(s); } catch (e) { return fallback; }
    }
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
