import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTarget, parseTargetList } from '../src/core/parseTarget.js';

test('parses direct IPv4 and IPv6 addresses', () => {
  const v4 = parseTarget('1.34.0.10');
  assert.equal(v4.kind, 'ip');
  assert.equal(v4.ip, '1.34.0.10');
  assert.equal(v4.displayLabel, '1.34.0.10');

  const v6 = parseTarget('2001:4860:4860::8888');
  assert.equal(v6.kind, 'ip');
  assert.equal(v6.ip, '2001:4860:4860::8888');
});

test('parses HTTP and SOCKS5 proxy URLs and redacts passwords', () => {
  const http = parseTarget('http://alice:supersecret@203.0.113.10:8080');
  assert.equal(http.kind, 'proxy');
  assert.equal(http.proxy?.protocol, 'http');
  assert.equal(http.proxy?.host, '203.0.113.10');
  assert.equal(http.proxy?.port, 8080);
  assert.equal(http.proxy?.username, 'alice');
  assert.equal(http.proxy?.password, 'supersecret');
  assert.equal(http.displayLabel, 'http://alice:***@203.0.113.10:8080');
  assert.ok(!http.displayLabel.includes('supersecret'));

  const socks = parseTarget('socks5h://bob:pass%40word@proxy.example.com:1080');
  assert.equal(socks.proxy?.protocol, 'socks5');
  assert.equal(socks.proxy?.password, 'pass@word');
  assert.equal(socks.displayLabel, 'socks5://bob:***@proxy.example.com:1080');
});

test('parses AdsPower host:port:user:pass format including colons in password', () => {
  const target = parseTarget('198.51.100.25:3128:acct01:pa:ss:99', 'socks5');
  assert.equal(target.kind, 'proxy');
  assert.equal(target.proxy?.protocol, 'socks5');
  assert.equal(target.proxy?.host, '198.51.100.25');
  assert.equal(target.proxy?.port, 3128);
  assert.equal(target.proxy?.username, 'acct01');
  assert.equal(target.proxy?.password, 'pa:ss:99');
  assert.equal(target.displayLabel, 'socks5://acct01:***@198.51.100.25:3128');
});

test('parseTargetList skips blank lines and comments', () => {
  const list = parseTargetList(`
    # comment line
    1.34.0.10

    63.112.0.1
    # another comment
    203.0.113.10:8080:user:secret
  `);
  assert.equal(list.length, 3);
  assert.equal(list[0].kind, 'ip');
  assert.equal(list[2].kind, 'proxy');
  assert.ok(!list[2].displayLabel.includes('secret'));
});

test('rejects invalid targets and out-of-range ports', () => {
  assert.throws(() => parseTarget(''));
  assert.throws(() => parseTarget('host:99999'));
  assert.throws(() => parseTarget('ftp://user:pass@host:21'));
});
