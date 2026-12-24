import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyRdns } from '../src/core/rdns.js';
import { evaluateAudit } from '../src/core/verdict.js';
import { findKnownCarrier } from '../src/data/carriers.js';

const skippedUdp = { status: 'SKIPPED' as const, detail: 'Skipped' };

test('confirms Taiwan Chunghwa Telecom AS3462 HiNet as NATIVE_CARRIER', () => {
  const carrier = findKnownCarrier(3462);
  const rdns = classifyRdns(['1-34-0-10.hinet-ip.hinet.net'], carrier);
  assert.equal(rdns.status, 'BROADBAND_MATCH');

  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '1.34.0.10', ip: '1.34.0.10' },
    exitIp: '1.34.0.10',
    geo: {
      ok: true,
      ip: '1.34.0.10',
      country: 'TW',
      region: 'Taipei City',
      city: 'Taipei',
      org: 'AS3462 Data Communication Business Group',
      asn: 3462,
      hostname: '1-34-0-10.hinet-ip.hinet.net',
      source: 'ipinfo.io',
    },
    rdap: {
      ok: true,
      rir: 'TWNIC / APNIC',
      country: 'TW',
      netName: 'HINET-NET',
      cidr: '1.34.0.0/16',
      orgName: 'Chunghwa Telecom Co., Ltd.',
      remarks: ['assigned to ADSL/FTTx users'],
      sourceUrl: 'https://rdap.apnic.net/ip/1.34.0.10',
    },
    bgp: {
      ok: true,
      asn: 3462,
      holder: 'HINET-AS Data Communication Business Group',
      prefix: '1.34.0.0/16',
      announced: true,
      source: 'RIPEstat',
    },
    rdns,
    udp: skippedUdp,
    options: { expectedCountry: 'TW', expectedAsn: 3462 },
  });

  assert.equal(report.verdict, 'NATIVE_CARRIER');
  assert.equal(report.carrierMatch?.brand, 'HiNet');
  assert.equal(report.expectedCountryMatch, true);
  assert.equal(report.expectedAsnMatch, true);
  assert.equal(report.warnings.length, 0);
});

test('confirms US AT&T AS7018 lightspeed sbcglobal PTR as NATIVE_CARRIER', () => {
  const carrier = findKnownCarrier(7018);
  const rdns = classifyRdns(['108-192-0-10.lightspeed.sbndin.sbcglobal.net'], carrier);
  assert.equal(rdns.status, 'BROADBAND_MATCH');

  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '108.192.0.10', ip: '108.192.0.10' },
    exitIp: '108.192.0.10',
    geo: {
      ok: true,
      ip: '108.192.0.10',
      country: 'US',
      region: 'Indiana',
      city: 'Mishawaka',
      org: 'AS7018 AT&T Enterprises, LLC',
      asn: 7018,
      hostname: '108-192-0-10.lightspeed.sbndin.sbcglobal.net',
      source: 'ipinfo.io',
    },
    rdap: {
      ok: true,
      rir: 'ARIN',
      country: 'US',
      netName: 'SBCIS-SBIS',
      cidr: '108.192.0.0/10',
      orgName: 'AT&T Enterprises, LLC',
      remarks: [],
      sourceUrl: 'https://rdap.arin.net/registry/ip/108.192.0.10',
    },
    bgp: {
      ok: true,
      asn: 7018,
      holder: 'ATT-INTERNET4 - AT&T Enterprises, LLC',
      prefix: '108.192.0.0/10',
      announced: true,
      source: 'RIPEstat',
    },
    rdns,
    udp: skippedUdp,
    options: { expectedCountry: 'US', expectedAsn: 7018 },
  });

  assert.equal(report.verdict, 'NATIVE_CARRIER');
  assert.equal(report.carrierMatch?.brand, 'AT&T');
  assert.equal(report.expectedCountryMatch, true);
  assert.equal(report.expectedAsnMatch, true);
  assert.equal(report.warnings.length, 0);
});

test('flags stale third-party corporate PTR hostname on HiNet block', () => {
  const carrier = findKnownCarrier(3462);
  const rdns = classifyRdns(['mail.old-enterprise-client.com.tw'], carrier);
  assert.equal(rdns.status, 'UNEXPECTED_CORPORATE_PTR');

  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '1.34.0.99', ip: '1.34.0.99' },
    exitIp: '1.34.0.99',
    geo: { ok: true, ip: '1.34.0.99', country: 'TW', region: 'Taipei', city: 'Taipei', org: 'AS3462 Data Communication Business Group', asn: 3462, hostname: null, source: 'ipinfo.io' },
    rdap: { ok: true, rir: 'TWNIC / APNIC', country: 'TW', netName: 'HINET-NET', cidr: '1.34.0.0/16', orgName: 'Chunghwa Telecom', remarks: [], sourceUrl: null },
    bgp: { ok: true, asn: 3462, holder: 'HINET-AS', prefix: '1.34.0.0/16', announced: true, source: 'RIPEstat' },
    rdns,
    udp: skippedUdp,
    options: {},
  });

  assert.equal(report.verdict, 'NATIVE_CARRIER');
  assert.ok(report.warnings.some((w) => w.includes('legacy corporate subscriber hostname')));
});

test('marks unset PTR as UNSET_EXPECTED on Verizon AS701 and Sejong AS9848', () => {
  const verizonRdns = classifyRdns([], findKnownCarrier(701));
  assert.equal(verizonRdns.status, 'UNSET_EXPECTED');

  const sejongRdns = classifyRdns([], findKnownCarrier(9848));
  assert.equal(sejongRdns.status, 'UNSET_EXPECTED');

  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '203.227.0.20', ip: '203.227.0.20' },
    exitIp: '203.227.0.20',
    geo: { ok: true, ip: '203.227.0.20', country: 'KR', region: 'Seoul', city: 'Seoul', org: 'AS9848 SEJONG NETWORKS', asn: 9848, hostname: null, source: 'ipinfo.io' },
    rdap: { ok: true, rir: 'KRNIC / APNIC', country: 'KR', netName: 'SEJONG-KR', cidr: '203.227.0.0/16', orgName: 'SEJONG NETWORKS', remarks: [], sourceUrl: null },
    bgp: { ok: true, asn: 9848, holder: 'SejongTelecom-AS-KR-KR', prefix: '203.227.0.0/16', announced: true, source: 'RIPEstat' },
    rdns: sejongRdns,
    udp: skippedUdp,
    options: { expectedCountry: 'KR', expectedAsn: 9848 },
  });

  assert.equal(report.verdict, 'NATIVE_CARRIER');
  assert.equal(report.warnings.length, 0);
});

test('detects BROADCAST_IP when RIR registration country differs from geo country', () => {
  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '198.51.100.1', ip: '198.51.100.1' },
    exitIp: '198.51.100.1',
    geo: { ok: true, ip: '198.51.100.1', country: 'TW', region: 'Taipei', city: 'Taipei', org: 'AS64512 Example Telecom', asn: 64512, hostname: null, source: 'ipinfo.io' },
    rdap: { ok: true, rir: 'ARIN', country: 'US', netName: 'EXAMPLE-US', cidr: '198.51.100.0/24', orgName: 'Example US LLC', remarks: [], sourceUrl: null },
    bgp: { ok: true, asn: 64512, holder: 'EXAMPLE-AS', prefix: '198.51.100.0/24', announced: true, source: 'RIPEstat' },
    rdns: { ok: true, hostnames: [], status: 'UNSET', note: 'No PTR' },
    udp: skippedUdp,
    options: { expectedCountry: 'TW' },
  });

  assert.equal(report.verdict, 'BROADCAST_IP');
  assert.equal(report.expectedCountryMatch, false);
  assert.ok(report.warnings.some((w) => w.includes('Broadcast IP')));
});

test('flags known cloud/datacenter ASNs as HOSTING_ASN', () => {
  const report = evaluateAudit({
    target: { kind: 'ip', displayLabel: '54.239.28.85', ip: '54.239.28.85' },
    exitIp: '54.239.28.85',
    geo: { ok: true, ip: '54.239.28.85', country: 'US', region: 'Virginia', city: 'Ashburn', org: 'AS16509 Amazon.com, Inc.', asn: 16509, hostname: null, source: 'ipinfo.io' },
    rdap: { ok: true, rir: 'ARIN', country: 'US', netName: 'AMAZON-02', cidr: '54.239.0.0/16', orgName: 'Amazon.com, Inc.', remarks: [], sourceUrl: null },
    bgp: { ok: true, asn: 16509, holder: 'AMAZON-02', prefix: '54.239.28.0/24', announced: true, source: 'RIPEstat' },
    rdns: { ok: true, hostnames: [], status: 'UNSET', note: 'No PTR' },
    udp: { status: 'UDP_REJECTED', replyCode: 0x07, detail: 'Command not supported' },
    options: {},
  });

  assert.equal(report.verdict, 'HOSTING_ASN');
  assert.equal(report.hostingMatch?.name, 'Amazon AWS');
  assert.ok(report.warnings.some((w) => w.includes('SOCKS5 UDP check failed')));
});
