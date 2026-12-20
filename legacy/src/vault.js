// Backups locked with a password, using the phone's own encryption (Web Crypto, works in node too): the password is
// stretched into a key with PBKDF2 (SHA-256, many rounds, a random salt), and the backup is sealed with AES-GCM 256,
// which also notices any change to the file. Without the password nobody can read it, and neither can we: there is
// no way back if it is forgotten. Nothing is sent anywhere.
(function (SW) {
  'use strict';
  var V = SW.VAULT = {};
  var G = typeof window !== 'undefined' ? window : global;
  V.ITER = 310000;

  function subtle() { return G.crypto && G.crypto.subtle; }
  V.can = function () { return !!subtle(); };
  function b64(u8) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function unb64(s) {
    var bin = atob(String(s || '')), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function key(pw, salt, iter) {
    return subtle().importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return subtle().deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  /** Is this text a locked backup? */
  V.isSealed = function (text) { return /^\s*\{\s*"scriptwright"\s*:\s*"sealed"/.test(String(text || '').slice(0, 200)); };
  /** Locks text with a password. Answers (a promise of) the locked file's text. */
  V.seal = function (text, pw, iter) {
    if (!V.can()) return Promise.reject(new Error('nocrypto'));
    iter = iter || V.ITER;
    var salt = G.crypto.getRandomValues(new Uint8Array(16)), iv = G.crypto.getRandomValues(new Uint8Array(12));
    return key(pw, salt, iter).then(function (k) {
      return subtle().encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(text));
    }).then(function (ct) {
      return JSON.stringify({ scriptwright: 'sealed', v: 1, kdf: 'PBKDF2-SHA256', iter: iter, cipher: 'AES-GCM-256', salt: b64(salt), iv: b64(iv), made: Date.now(), data: b64(new Uint8Array(ct)) });
    });
  };
  /** Opens a locked file. Rejects with 'wrong' for a wrong password (or a damaged file), 'bad' for something else. */
  V.open = function (text, pw) {
    if (!V.can()) return Promise.reject(new Error('nocrypto'));
    var j;
    try { j = JSON.parse(text); } catch (e) { return Promise.reject(new Error('bad')); }
    if (!j || j.scriptwright !== 'sealed' || j.v !== 1 || !j.data) return Promise.reject(new Error('bad'));
    var iter = Math.max(1000, Math.min(5000000, +j.iter || V.ITER));
    return key(pw, unb64(j.salt), iter).then(function (k) {
      return subtle().decrypt({ name: 'AES-GCM', iv: unb64(j.iv) }, k, unb64(j.data));
    }).then(function (pt) { return new TextDecoder().decode(pt); }, function () { throw new Error('wrong'); });
  };
})(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
