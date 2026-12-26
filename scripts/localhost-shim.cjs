/**
 * 로컬 빌드 환경 보정: /etc/hosts 가 없어 'localhost' DNS 조회가 ENOTFOUND 로 실패하는
 * 샌드박스에서 Vite 의 resolveHostname() 이 죽지 않도록 localhost 를 127.0.0.1 로 돌려줍니다.
 * 일반 환경(Linux/macOS/Windows)에서는 localhost 가 원래 127.0.0.1 이므로 동작이 같습니다.
 * 사용: NODE_OPTIONS="--require ./scripts/localhost-shim.cjs" astro build
 */
const dns = require('node:dns');

const isLocal = (host) => host === 'localhost' || host === '::1';

const origPromiseLookup = dns.promises.lookup.bind(dns.promises);
dns.promises.lookup = function patchedPromiseLookup(host, opts) {
  if (isLocal(host)) {
    if (opts && opts.all) return Promise.resolve([{ address: '127.0.0.1', family: 4 }]);
    return Promise.resolve({ address: '127.0.0.1', family: 4 });
  }
  return origPromiseLookup(host, opts);
};

const origLookup = dns.lookup.bind(dns);
dns.lookup = function patchedLookup(host, opts, cb) {
  if (typeof opts === 'function') {
    cb = opts;
    opts = {};
  }
  if (isLocal(host)) {
    const all = opts && opts.all;
    process.nextTick(() => cb(null, all ? [{ address: '127.0.0.1', family: 4 }] : '127.0.0.1', all ? undefined : 4));
    return;
  }
  return origLookup(host, opts, cb);
};
