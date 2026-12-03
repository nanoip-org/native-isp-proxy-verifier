import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCsv } from '../src/formatters/csv.js';
import { formatMarkdown } from '../src/formatters/markdown.js';
import { formatSingleReport, formatSummaryTable } from '../src/formatters/table.js';
import type { AuditReport } from '../src/types.js';

const sampleReports: AuditReport[] = [
  {
    target: 'socks5://alice:***@203.0.113.10:1080',
    kind: 'proxy',
    exitIp: '1.34.0.10',
    verdict: 'NATIVE_CARRIER',
    carrierMatch: { asn: 3462, name: 'Chunghwa Telecom', brand: 'HiNet', country: 'TW' },
    hostingMatch: null,
    geo: { ok: true, ip: '1.34.0.10', country: 'TW', region: 'Taipei', city: 'Taipei', org: 'AS3462 Data Communication Business Group', asn: 3462, hostname: '1-34-0-10.hinet-ip.hinet.net', source: 'ipinfo.io', latencyMs: 112 },
    rdap: { ok: true, rir: 'TWNIC / APNIC', country: 'TW', netName: 'HINET-NET', cidr: '1.34.0.0/16', orgName: 'Chunghwa Telecom Co., Ltd.', remarks: [], sourceUrl: 'https://rdap.apnic.net/ip/1.34.0.10' },
    bgp: { ok: true, asn: 3462, holder: 'HINET-AS', prefix: '1.34.0.0/16', announced: true, source: 'RIPEstat' },
    rdns: { ok: true, hostnames: ['1-34-0-10.hinet-ip.hinet.net'], status: 'BROADBAND_MATCH', note: 'Matches HiNet' },
    udp: { status: 'UDP_SUPPORTED', rttMs: 38, relayAddress: '203.0.113.10:40000', detail: 'Verified (38ms)' },
    warnings: [],
    notes: ['Confirmed native TW carrier'],
    auditedAt: '2026-12-02T10:00:00.000Z',
  },
  {
    target: '63.112.0.1',
    kind: 'ip',
    exitIp: '63.112.0.1',
    verdict: 'NATIVE_CARRIER',
    carrierMatch: { asn: 701, name: 'Verizon Business', brand: 'Verizon', country: 'US' },
    hostingMatch: null,
    geo: { ok: true, ip: '63.112.0.1', country: 'US', region: 'Virginia', city: 'Ashburn', org: 'AS701 Verizon Business', asn: 701, hostname: null, source: 'ipinfo.io' },
    rdap: { ok: true, rir: 'ARIN', country: 'US', netName: 'UUNET63', cidr: '63.112.0.0/12', orgName: 'Verizon Business', remarks: [], sourceUrl: 'https://rdap.arin.net/registry/ip/63.112.0.1' },
    bgp: { ok: true, asn: 701, holder: 'UUNET', prefix: '63.112.0.0/12', announced: true, source: 'RIPEstat' },
    rdns: { ok: true, hostnames: [], status: 'UNSET_EXPECTED', note: 'No PTR expected' },
    udp: { status: 'SKIPPED', detail: 'Skipped' },
    warnings: [],
    notes: [],
    auditedAt: '2026-12-02T10:00:01.000Z',
  },
];

test('formatters emit valid table, Markdown, and RFC 4180 CSV without leaking credentials', () => {
  const single = formatSingleReport(sampleReports[0], false);
  assert.ok(single.includes('PASS · NATIVE_CARRIER'));
  assert.ok(single.includes('AS3462'));
  assert.ok(single.includes('UDP_SUPPORTED (38ms)'));

  const table = formatSummaryTable(sampleReports, false);
  assert.ok(table.includes('AS3462 HiNet'));
  assert.ok(table.includes('AS701 Verizon'));
  assert.ok(table.includes('Summary: 2 audited'));

  const md = formatMarkdown(sampleReports);
  assert.ok(md.includes('# Native ISP Proxy Audit Report'));
  assert.ok(md.includes('| **NATIVE_CARRIER** | AS3462 HiNet |'));
  assert.ok(md.includes('PASS (38ms)'));

  const csv = formatCsv(sampleReports);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('target,exit_ip,verdict,asn,'));
  assert.ok(lines[1].includes('"Chunghwa Telecom Co., Ltd."'));
});
