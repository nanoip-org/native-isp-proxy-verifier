import type { AuditReport } from '../types.js';

function escapeMd(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function formatMarkdown(reports: AuditReport[]): string {
  const lines: string[] = [
    '# Native ISP Proxy Audit Report',
    '',
    `Audited **${reports.length}** target(s) at \`${reports[0]?.auditedAt ?? new Date().toISOString()}\`.`,
    '',
    '| Target | Exit IP | Verdict | ASN / Carrier | RIR RDAP | Geo | rDNS | SOCKS5 UDP | Warnings |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const r of reports) {
    const asn = r.bgp.asn ?? r.geo.asn;
    const carrier = r.carrierMatch
      ? `AS${asn} ${r.carrierMatch.brand}`
      : r.hostingMatch
        ? `AS${asn} ${r.hostingMatch.name} (Hosting)`
        : asn
          ? `AS${asn}`
          : 'N/A';
    const rir = r.rdap.ok
      ? `${r.rdap.country ?? '?'} (${r.rdap.rir ?? 'RIR'}${r.rdap.netName ? ` · ${r.rdap.netName}` : ''})`
      : 'N/A';
    const geo = [r.geo.city, r.geo.country].filter(Boolean).join(', ') || 'N/A';
    const rdns = r.rdns.hostnames[0] ?? (r.rdns.status === 'UNSET_EXPECTED' ? 'None (expected)' : 'None');
    const udp =
      r.udp.status === 'UDP_SUPPORTED'
        ? `PASS (${r.udp.rttMs ?? '?'}ms)`
        : r.udp.status === 'SKIPPED'
          ? 'Skipped'
          : r.udp.status;
    const warn = r.warnings.length > 0 ? r.warnings.join('; ') : '-';

    lines.push(
      `| ${escapeMd(r.target)} | ${escapeMd(r.exitIp ?? 'N/A')} | **${r.verdict}** | ${escapeMd(carrier)} | ${escapeMd(rir)} | ${escapeMd(geo)} | ${escapeMd(rdns)} | ${escapeMd(udp)} | ${escapeMd(warn)} |`,
    );
  }

  return `${lines.join('\n')}\n`;
}
