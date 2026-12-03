import { findKnownCarrier } from '../data/carriers.js';
import type { AuditOptions, AuditReport, ParsedTarget, UdpLayerResult } from '../types.js';
import { lookupBgp } from './bgp.js';
import { lookupGeoAndExitIp } from './geo.js';
import { parseTarget } from './parseTarget.js';
import { lookupRdap } from './rdap.js';
import { lookupRdns } from './rdns.js';
import { verifySocks5Udp } from './socks5Udp.js';
import { evaluateAudit } from './verdict.js';

export async function auditTarget(
  targetInput: string | ParsedTarget,
  options: AuditOptions = {},
): Promise<AuditReport> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const target =
    typeof targetInput === 'string'
      ? parseTarget(targetInput, options.defaultProtocol ?? 'http')
      : targetInput;

  // Step 1: Resolve live exit IP & geolocation (over proxy if target is a proxy)
  const geo = await lookupGeoAndExitIp(target, timeoutMs, options.ipinfoToken);
  const exitIp = geo.ip ?? (target.kind === 'ip' ? (target.ip ?? null) : null);

  if (!exitIp) {
    return evaluateAudit({
      target,
      exitIp: null,
      geo,
      rdap: { ok: false, rir: null, country: null, netName: null, cidr: null, orgName: null, remarks: [], sourceUrl: null },
      bgp: { ok: false, asn: null, holder: null, prefix: null, announced: false, source: 'RIPEstat' },
      rdns: { ok: false, hostnames: [], status: 'UNSET', note: 'Skipped (no exit IP).' },
      udp: { status: 'SKIPPED', detail: 'Skipped (proxy connection failed).' },
      options,
    });
  }

  // Step 2: Run authoritative RIR RDAP, BGP origin, and optional SOCKS5 UDP relay concurrently
  const udpPromise: Promise<UdpLayerResult> =
    options.checkUdp && target.kind === 'proxy' && target.proxy
      ? verifySocks5Udp(
          { ...target.proxy, protocol: 'socks5' },
          { timeoutMs: Math.min(timeoutMs, 8000) },
        )
      : Promise.resolve({
          status: 'SKIPPED',
          detail:
            target.kind === 'ip'
              ? 'Skipped (direct IP mode — pass a SOCKS5 proxy to test UDP ASSOCIATE).'
              : 'Skipped (pass --udp to run RFC 1928 SOCKS5 UDP ASSOCIATE check).',
        });

  const [rdap, bgp, udp] = await Promise.all([
    lookupRdap(exitIp, timeoutMs),
    lookupBgp(exitIp, timeoutMs),
    udpPromise,
  ]);

  // Step 3: Classify reverse DNS using confirmed carrier metadata
  const effectiveAsn = bgp.asn ?? geo.asn ?? null;
  const carrier = findKnownCarrier(effectiveAsn);
  const rdns = await lookupRdns(exitIp, carrier, geo.hostname, Math.min(timeoutMs, 5000));

  return evaluateAudit({
    target,
    exitIp,
    geo,
    rdap,
    bgp,
    rdns,
    udp,
    options,
  });
}

export interface BatchAuditOptions extends AuditOptions {
  concurrency?: number;
  onProgress?: (completed: number, total: number, report: AuditReport) => void;
}

/**
 * Audit a batch of targets (IPs or proxies) with bounded concurrency, preserving input order.
 */
export async function auditBatch(
  targets: Array<string | ParsedTarget>,
  options: BatchAuditOptions = {},
): Promise<AuditReport[]> {
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 20));
  const results: AuditReport[] = new Array(targets.length);
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      const report = await auditTarget(targets[idx], options);
      results[idx] = report;
      completed++;
      options.onProgress?.(completed, targets.length, report);
    }
  }

  const workerCount = Math.min(concurrency, targets.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
