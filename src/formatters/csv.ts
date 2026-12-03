import type { AuditReport } from '../types.js';

function csvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsv(reports: AuditReport[]): string {
  const header = [
    'target',
    'exit_ip',
    'verdict',
    'asn',
    'carrier_brand',
    'carrier_name',
    'rir',
    'rdap_country',
    'rdap_netname',
    'rdap_org',
    'bgp_prefix',
    'geo_country',
    'geo_city',
    'rdns',
    'rdns_status',
    'udp_status',
    'udp_rtt_ms',
    'warnings',
    'audited_at',
  ];

  const rows = reports.map((r) =>
    [
      r.target,
      r.exitIp,
      r.verdict,
      r.bgp.asn ?? r.geo.asn,
      r.carrierMatch?.brand ?? '',
      r.carrierMatch?.name ?? r.hostingMatch?.name ?? '',
      r.rdap.rir,
      r.rdap.country,
      r.rdap.netName,
      r.rdap.orgName,
      r.bgp.prefix,
      r.geo.country,
      r.geo.city,
      r.rdns.hostnames[0] ?? '',
      r.rdns.status,
      r.udp.status,
      r.udp.rttMs ?? '',
      r.warnings.join('; '),
      r.auditedAt,
    ]
      .map(csvCell)
      .join(','),
  );

  return `${[header.join(','), ...rows].join('\n')}\n`;
}
