import type { GeoLayerResult, ParsedTarget } from '../types.js';
import { fetchOverProxy } from './proxyClient.js';

interface IpinfoPayload {
  ip?: string;
  hostname?: string;
  city?: string;
  region?: string;
  country?: string;
  org?: string;
  bogon?: boolean;
}

interface IpWhoisPayload {
  ip?: string;
  success?: boolean;
  country_code?: string;
  region?: string;
  city?: string;
  connection?: {
    asn?: number;
    org?: string;
    isp?: string;
  };
}

export function parseAsnFromOrg(org?: string | null): number | null {
  if (!org) return null;
  const match = /^AS(\d+)\b/i.exec(org.trim());
  return match ? Number(match[1]) : null;
}

function mapIpinfo(data: IpinfoPayload, latencyMs?: number): GeoLayerResult {
  const org = data.org?.trim() || null;
  return {
    ok: Boolean(data.ip),
    ip: data.ip ?? null,
    country: data.country ? data.country.toUpperCase() : null,
    region: data.region ?? null,
    city: data.city ?? null,
    org,
    asn: parseAsnFromOrg(org),
    hostname: data.hostname ?? null,
    source: 'ipinfo.io',
    latencyMs,
  };
}

function mapIpWhois(data: IpWhoisPayload, latencyMs?: number): GeoLayerResult {
  const asn = typeof data.connection?.asn === 'number' ? data.connection.asn : null;
  const orgName = data.connection?.org || data.connection?.isp || null;
  const org = asn && orgName ? `AS${asn} ${orgName}` : orgName;
  return {
    ok: Boolean(data.ip && data.success !== false),
    ip: data.ip ?? null,
    country: data.country_code ? data.country_code.toUpperCase() : null,
    region: data.region ?? null,
    city: data.city ?? null,
    org,
    asn,
    hostname: null,
    source: 'ipwho.is',
    latencyMs,
  };
}

/**
 * Resolve exit IP, country/city geolocation, and org/ASN either directly (for raw IP mode)
 * or live through the proxy tunnel (for HTTP/HTTPS/SOCKS5 proxy targets).
 */
export async function lookupGeoAndExitIp(
  target: ParsedTarget,
  timeoutMs = 12000,
  ipinfoToken?: string,
): Promise<GeoLayerResult> {
  const tokenQuery = ipinfoToken ? `?token=${encodeURIComponent(ipinfoToken)}` : '';

  if (target.kind === 'ip' && target.ip) {
    const ipinfoUrl = `https://ipinfo.io/${encodeURIComponent(target.ip)}/json${tokenQuery}`;
    try {
      const started = Date.now();
      const res = await fetch(ipinfoUrl, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json', 'User-Agent': 'native-isp-proxy-verifier/1.0' },
      });
      if (res.ok) {
        const json = (await res.json()) as IpinfoPayload;
        if (json.ip) return mapIpinfo(json, Date.now() - started);
      }
    } catch {
      // Fall through to ipwho.is fallback
    }

    try {
      const started = Date.now();
      const fallbackRes = await fetch(`https://ipwho.is/${encodeURIComponent(target.ip)}`, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json', 'User-Agent': 'native-isp-proxy-verifier/1.0' },
      });
      if (fallbackRes.ok) {
        const json = (await fallbackRes.json()) as IpWhoisPayload;
        if (json.ip && json.success !== false) return mapIpWhois(json, Date.now() - started);
      }
    } catch (err) {
      return {
        ok: false,
        ip: target.ip,
        country: null,
        region: null,
        city: null,
        org: null,
        asn: null,
        hostname: null,
        source: 'ipinfo.io',
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return {
      ok: false,
      ip: target.ip,
      country: null,
      region: null,
      city: null,
      org: null,
      asn: null,
      hostname: null,
      source: 'ipinfo.io',
      error: 'Geolocation lookup failed on both ipinfo.io and ipwho.is',
    };
  }

  // Proxy mode: send request through the proxy tunnel to discover the true live exit IP
  if (!target.proxy) {
    return {
      ok: false,
      ip: null,
      country: null,
      region: null,
      city: null,
      org: null,
      asn: null,
      hostname: null,
      source: 'ipinfo.io',
      error: 'Missing proxy configuration',
    };
  }

  const ipinfoUrl = `https://ipinfo.io/json${tokenQuery}`;
  try {
    const res = await fetchOverProxy(target.proxy, ipinfoUrl, timeoutMs);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const json = JSON.parse(res.body) as IpinfoPayload;
      if (json.ip) return mapIpinfo(json, res.latencyMs);
    }
    if (res.statusCode !== 429) {
      throw new Error(`ipinfo.io returned HTTP ${res.statusCode} through proxy`);
    }
  } catch (primaryErr) {
    // Try ipwho.is through proxy if ipinfo failed or rate-limited
    try {
      const fallback = await fetchOverProxy(target.proxy, 'https://ipwho.is/', timeoutMs);
      if (fallback.statusCode >= 200 && fallback.statusCode < 300) {
        const json = JSON.parse(fallback.body) as IpWhoisPayload;
        if (json.ip && json.success !== false) return mapIpWhois(json, fallback.latencyMs);
      }
    } catch {
      // Return primary error so auth/CONNECT failures stay explicit
    }
    return {
      ok: false,
      ip: null,
      country: null,
      region: null,
      city: null,
      org: null,
      asn: null,
      hostname: null,
      source: 'ipinfo.io',
      error: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    };
  }

  return {
    ok: false,
    ip: null,
    country: null,
    region: null,
    city: null,
    org: null,
    asn: null,
    hostname: null,
    source: 'ipinfo.io',
    error: 'Unable to parse exit IP from proxy lookup',
  };
}
