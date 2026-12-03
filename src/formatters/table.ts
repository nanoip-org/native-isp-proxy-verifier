import type { AuditReport, AuditVerdict, UdpStatus } from '../types.js';

interface Palette {
  bold: (s: string) => string;
  dim: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  red: (s: string) => string;
  cyan: (s: string) => string;
}

function createPalette(useColor: boolean): Palette {
  if (!useColor) {
    const id = (s: string) => s;
    return { bold: id, dim: id, green: id, yellow: id, red: id, cyan: id };
  }
  return {
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
    dim: (s) => `\x1b[2m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
    red: (s) => `\x1b[31m${s}\x1b[0m`,
    cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  };
}

function colorVerdict(verdict: AuditVerdict, p: Palette): string {
  switch (verdict) {
    case 'NATIVE_CARRIER':
      return p.green(p.bold('PASS · NATIVE_CARRIER'));
    case 'NATIVE_OTHER':
      return p.cyan(p.bold('OK · NATIVE_OTHER'));
    case 'BROADCAST_IP':
      return p.yellow(p.bold('WARN · BROADCAST_IP'));
    case 'HOSTING_ASN':
      return p.red(p.bold('FAIL · HOSTING_ASN'));
    case 'PROXY_ERROR':
      return p.red(p.bold('FAIL · PROXY_ERROR'));
    default:
      return p.yellow(p.bold('INCONCLUSIVE'));
  }
}

function shortUdp(status: UdpStatus, rttMs?: number): string {
  if (status === 'UDP_SUPPORTED') return rttMs !== undefined ? `OK (${rttMs}ms)` : 'OK';
  if (status === 'SKIPPED') return '-';
  return status.replace(/^UDP_/, '');
}

export function formatSingleReport(report: AuditReport, useColor = true): string {
  const p = createPalette(useColor);
  const effectiveAsn = report.bgp.asn ?? report.geo.asn;
  const geoLocation = [report.geo.city, report.geo.region, report.geo.country].filter(Boolean).join(', ') || 'Unknown';
  const lines: string[] = [
    `${p.bold('Target:')}   ${report.target}`,
    `${p.bold('Exit IP:')}  ${report.exitIp ?? 'N/A'}${report.geo.latencyMs ? p.dim(` (${report.geo.latencyMs}ms via ${report.geo.source})`) : ''}`,
    `${p.bold('Verdict:')}  ${colorVerdict(report.verdict, p)}`,
    '',
    p.bold('4-Layer Audit Breakdown'),
    `  1. Exit Geo & Org : ${geoLocation} | ${report.geo.org ?? 'N/A'}`,
    `  2. RIR RDAP       : ${report.rdap.ok ? `${report.rdap.rir ?? 'RIR'} | Country: ${report.rdap.country ?? '?'} | Net: ${report.rdap.netName ?? '?'} | Org: ${report.rdap.orgName ?? '?'}${report.rdap.cidr ? ` (${report.rdap.cidr})` : ''}` : `Failed (${report.rdap.error ?? 'unavailable'})`}`,
    `  3. BGP Origin     : ${report.bgp.ok && effectiveAsn ? `AS${effectiveAsn}${report.bgp.holder ? ` (${report.bgp.holder})` : ''}${report.bgp.prefix ? ` · ${report.bgp.prefix}` : ''}` : `Unavailable (${report.bgp.error ?? 'not announced'})`}`,
    `  4. rDNS Hygiene   : ${report.rdns.hostnames.length ? report.rdns.hostnames.join(', ') : '(none)'} [${report.rdns.status}]`,
    `  5. SOCKS5 UDP     : ${report.udp.status}${report.udp.rttMs !== undefined ? ` (${report.udp.rttMs}ms)` : ''} — ${report.udp.detail}`,
  ];

  if (report.carrierMatch) {
    lines.push('');
    lines.push(
      `${p.bold('Matched Carrier:')} ${report.carrierMatch.name} (${report.carrierMatch.brand}, AS${report.carrierMatch.asn}, ${report.carrierMatch.country})`,
    );
  }

  if (report.notes.length > 0) {
    lines.push('');
    lines.push(p.bold('Notes:'));
    for (const note of report.notes) {
      lines.push(`  • ${note}`);
    }
  }

  if (report.warnings.length > 0) {
    lines.push('');
    lines.push(p.yellow(p.bold('Warnings:')));
    for (const warning of report.warnings) {
      lines.push(`  ! ${p.yellow(warning)}`);
    }
  }

  return lines.join('\n');
}

export function formatSummaryTable(reports: AuditReport[], useColor = true): string {
  if (reports.length === 1) {
    return formatSingleReport(reports[0], useColor);
  }
  const p = createPalette(useColor);
  const headers = ['Exit IP', 'Verdict', 'ASN / Carrier', 'RIR Country', 'Geo', 'rDNS', 'UDP'];
  const rows = reports.map((r) => {
    const asn = r.bgp.asn ?? r.geo.asn;
    const carrierLabel = r.carrierMatch
      ? `AS${asn} ${r.carrierMatch.brand}`
      : r.hostingMatch
        ? `AS${asn} ${r.hostingMatch.name}`
        : asn
          ? `AS${asn}`
          : 'N/A';
    const rirLabel = r.rdap.country ? `${r.rdap.country} (${r.rdap.rir ?? 'RIR'})` : 'N/A';
    const geoLabel = [r.geo.country, r.geo.city].filter(Boolean).join(' / ') || 'N/A';
    const rdnsLabel = r.rdns.hostnames[0] ?? (r.rdns.status === 'UNSET_EXPECTED' ? 'none (expected)' : 'none');
    return [
      r.exitIp ?? r.target,
      r.verdict,
      carrierLabel,
      rirLabel,
      geoLabel,
      rdnsLabel.length > 28 ? `${rdnsLabel.slice(0, 25)}...` : rdnsLabel,
      shortUdp(r.udp.status, r.udp.rttMs),
    ];
  });

  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');
  const formatRow = (cols: string[]) => cols.map((c, i) => c.padEnd(widths[i])).join(' | ');

  const out: string[] = [
    p.bold(formatRow(headers)),
    p.dim(sep),
    ...rows.map((row, idx) => {
      const line = formatRow(row);
      const verdict = reports[idx].verdict;
      if (verdict === 'NATIVE_CARRIER') return p.green(line);
      if (verdict === 'BROADCAST_IP' || verdict === 'INCONCLUSIVE') return p.yellow(line);
      if (verdict === 'HOSTING_ASN' || verdict === 'PROXY_ERROR') return p.red(line);
      return line;
    }),
  ];

  const counts = reports.reduce<Record<string, number>>((acc, r) => {
    acc[r.verdict] = (acc[r.verdict] ?? 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(counts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');
  out.push('');
  out.push(`${p.bold('Summary:')} ${reports.length} audited — ${summary}`);

  return out.join('\n');
}
