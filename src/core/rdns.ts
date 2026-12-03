import dns from 'node:dns/promises';
import type { KnownCarrier, RdnsLayerResult } from '../types.js';

export function classifyRdns(hostnames: string[], carrier: KnownCarrier | null): RdnsLayerResult {
  if (hostnames.length === 0) {
    if (carrier?.unsetPtrExpected) {
      return {
        ok: true,
        hostnames: [],
        status: 'UNSET_EXPECTED',
        note: `No PTR hostname (expected on dedicated ${carrier.brand} AS${carrier.asn} static ISP blocks; verify via RIR RDAP & BGP).`,
      };
    }
    return {
      ok: true,
      hostnames: [],
      status: 'UNSET',
      note: 'No reverse DNS (PTR) record published.',
    };
  }

  if (carrier?.expectedRdnsPatterns?.length) {
    const matched = hostnames.some((h) => carrier.expectedRdnsPatterns!.some((re) => re.test(h)));
    if (matched) {
      return {
        ok: true,
        hostnames,
        status: 'BROADBAND_MATCH',
        note: `PTR matches expected ${carrier.brand} broadband hostname pattern (${hostnames[0]}).`,
      };
    }
    return {
      ok: true,
      hostnames,
      status: 'UNEXPECTED_CORPORATE_PTR',
      note: `PTR (${hostnames[0]}) does not match ${carrier.brand} consumer broadband pattern — may be a legacy corporate subscriber hostname.`,
    };
  }

  return {
    ok: true,
    hostnames,
    status: 'GENERIC_PTR',
    note: `PTR record: ${hostnames[0]}`,
  };
}

/**
 * Run live reverse DNS (PTR) lookup and classify against known broadband carrier conventions.
 */
export async function lookupRdns(
  ip: string,
  carrier: KnownCarrier | null,
  fallbackHostname?: string | null,
  timeoutMs = 5000,
): Promise<RdnsLayerResult> {
  try {
    const hostnames = await Promise.race([
      dns.reverse(ip),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('rDNS timeout')), timeoutMs)),
    ]);
    return classifyRdns(hostnames, carrier);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') {
      const fallback = fallbackHostname ? [fallbackHostname] : [];
      return classifyRdns(fallback, carrier);
    }
    if (fallbackHostname) {
      return classifyRdns([fallbackHostname], carrier);
    }
    return {
      ok: false,
      hostnames: [],
      status: carrier?.unsetPtrExpected ? 'UNSET_EXPECTED' : 'UNSET',
      note: 'Reverse DNS lookup unavailable.',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
