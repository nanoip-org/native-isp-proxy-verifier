import type { BgpLayerResult } from '../types.js';

interface RipeNetworkInfoResponse {
  data?: {
    asns?: string[];
    prefix?: string;
  };
}

interface RipeAsOverviewResponse {
  data?: {
    holder?: string;
    announced?: boolean;
  };
}

/**
 * Verify live BGP origin ASN and announced prefix via RIPEstat public JSON APIs.
 */
export async function lookupBgp(ip: string, timeoutMs = 10000): Promise<BgpLayerResult> {
  try {
    const netRes = await fetch(
      `https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}`,
      {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json', 'User-Agent': 'native-isp-proxy-verifier/1.0' },
      },
    );
    if (!netRes.ok) {
      return {
        ok: false,
        asn: null,
        holder: null,
        prefix: null,
        announced: false,
        source: 'RIPEstat',
        error: `RIPEstat network-info HTTP ${netRes.status}`,
      };
    }

    const netJson = (await netRes.json()) as RipeNetworkInfoResponse;
    const rawAsn = netJson.data?.asns?.[0];
    const asn = rawAsn ? Number(rawAsn) : null;
    const prefix = netJson.data?.prefix ?? null;

    if (!asn || !Number.isFinite(asn)) {
      return {
        ok: true,
        asn: null,
        holder: null,
        prefix,
        announced: false,
        source: 'RIPEstat',
      };
    }

    let holder: string | null = null;
    let announced = true;
    try {
      const asRes = await fetch(`https://stat.ripe.net/data/as-overview/data.json?resource=AS${asn}`, {
        signal: AbortSignal.timeout(Math.min(timeoutMs, 6000)),
        headers: { Accept: 'application/json', 'User-Agent': 'native-isp-proxy-verifier/1.0' },
      });
      if (asRes.ok) {
        const asJson = (await asRes.json()) as RipeAsOverviewResponse;
        holder = asJson.data?.holder?.trim() || null;
        if (typeof asJson.data?.announced === 'boolean') {
          announced = asJson.data.announced;
        }
      }
    } catch {
      // AS holder enrichment is best-effort; origin ASN + prefix are already confirmed.
    }

    return {
      ok: true,
      asn,
      holder,
      prefix,
      announced,
      source: 'RIPEstat',
    };
  } catch (err) {
    return {
      ok: false,
      asn: null,
      holder: null,
      prefix: null,
      announced: false,
      source: 'RIPEstat',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
