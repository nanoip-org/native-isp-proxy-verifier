import type { RdapLayerResult } from '../types.js';

interface RdapEntity {
  roles?: string[];
  vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
  entities?: RdapEntity[];
}

interface RdapResponse {
  country?: string;
  name?: string;
  handle?: string;
  startAddress?: string;
  endAddress?: string;
  cidr0_cidrs?: Array<{ v4prefix?: string; v6prefix?: string; length?: number }>;
  remarks?: Array<{ title?: string; description?: string[] }>;
  entities?: RdapEntity[];
}

interface RipeWhoisRecord {
  key: string;
  value: string;
}

interface RipeWhoisResponse {
  data?: {
    records?: RipeWhoisRecord[][];
    irr_records?: RipeWhoisRecord[][];
  };
}

function detectRirFromUrl(finalUrl: string): string {
  const lower = finalUrl.toLowerCase();
  if (lower.includes('apnic.net')) return 'APNIC';
  if (lower.includes('arin.net')) return 'ARIN';
  if (lower.includes('ripe.net')) return 'RIPE';
  if (lower.includes('lacnic.net')) return 'LACNIC';
  if (lower.includes('afrinic.net')) return 'AFRINIC';
  if (lower.includes('krnic') || lower.includes('kisa.or.kr')) return 'KRNIC';
  if (lower.includes('twnic')) return 'TWNIC';
  return 'RIR';
}

function extractVcardName(entity: RdapEntity): string | null {
  const props = entity.vcardArray?.[1];
  if (!Array.isArray(props)) return null;
  for (const prop of props) {
    if (prop[0] === 'fn' && typeof prop[3] === 'string' && prop[3].trim()) {
      return prop[3].trim();
    }
  }
  return null;
}

function extractOrgFromEntities(entities?: RdapEntity[]): string | null {
  if (!Array.isArray(entities)) return null;
  const preferredRoles = ['registrant', 'administrative', 'technical'];
  for (const role of preferredRoles) {
    for (const entity of entities) {
      if (entity.roles?.includes(role)) {
        const name = extractVcardName(entity);
        if (name) return name;
      }
    }
  }
  for (const entity of entities) {
    const name = extractVcardName(entity);
    if (name) return name;
    const nested = extractOrgFromEntities(entity.entities);
    if (nested) return nested;
  }
  return null;
}

function extractCidr(data: RdapResponse): string | null {
  const first = data.cidr0_cidrs?.[0];
  if (first) {
    const prefix = first.v4prefix ?? first.v6prefix;
    if (prefix && typeof first.length === 'number') {
      return `${prefix}/${first.length}`;
    }
  }
  if (data.startAddress && data.endAddress) {
    return `${data.startAddress} - ${data.endAddress}`;
  }
  return null;
}

/**
 * Supplement NIR-delegated APNIC records (e.g. KRNIC / TWNIC) via RIPEstat JSON WHOIS
 * when APNIC RDAP only displays the national registry placeholder.
 */
async function fetchRipestatWhoisSupplement(
  ip: string,
  timeoutMs: number,
): Promise<{ orgName?: string; netName?: string; country?: string; remarks: string[] } | null> {
  try {
    const res = await fetch(`https://stat.ripe.net/data/whois/data.json?resource=${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json', 'User-Agent': 'native-isp-proxy-verifier/1.0' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as RipeWhoisResponse;
    const records = json.data?.records ?? [];
    let orgName: string | undefined;
    let netName: string | undefined;
    let country: string | undefined;
    const remarks: string[] = [];

    for (const group of records) {
      for (const item of group) {
        const key = item.key.toLowerCase();
        const val = item.value.trim();
        if (!val) continue;
        if ((key === 'descr' || key === 'orgname' || key === 'org-name' || key === 'organization name') && !orgName) {
          if (!/korea internet|twnic|apnic/i.test(val)) {
            orgName = val;
          }
        }
        if ((key === 'netname' || key === 'network name') && !netName) {
          netName = val;
        }
        if (key === 'country' && !country && /^[A-Z]{2}$/i.test(val)) {
          country = val.toUpperCase();
        }
        if (key === 'descr' || key === 'remarks') {
          remarks.push(val);
        }
      }
    }
    return { orgName, netName, country, remarks: [...new Set(remarks)].slice(0, 6) };
  } catch {
    return null;
  }
}

/**
 * Query authoritative RIR RDAP (pure HTTPS JSON via rdap.org bootstrap -> APNIC/ARIN/RIPE/LACNIC/AFRINIC)
 * without requiring an external `whois` system binary.
 */
export async function lookupRdap(ip: string, timeoutMs = 10000): Promise<RdapLayerResult> {
  const url = `https://rdap.org/ip/${encodeURIComponent(ip)}`;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: 'application/rdap+json, application/json',
        'User-Agent': 'native-isp-proxy-verifier/1.0',
      },
    });

    if (!res.ok) {
      const sup = await fetchRipestatWhoisSupplement(ip, Math.min(timeoutMs, 8000));
      if (sup && (sup.country || sup.orgName || sup.netName)) {
        return {
          ok: true,
          rir: 'RIR (RIPEstat WHOIS)',
          country: sup.country ?? null,
          netName: sup.netName ?? null,
          cidr: null,
          orgName: sup.orgName ?? null,
          remarks: sup.remarks,
          sourceUrl: `https://stat.ripe.net/data/whois/data.json?resource=${encodeURIComponent(ip)}`,
        };
      }
      return {
        ok: false,
        rir: null,
        country: null,
        netName: null,
        cidr: null,
        orgName: null,
        remarks: [],
        sourceUrl: res.url || url,
        error: `RDAP HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as RdapResponse;
    const rir = detectRirFromUrl(res.url || url);
    let country = data.country ? data.country.toUpperCase() : null;
    let netName = data.name?.trim() || null;
    let orgName = extractOrgFromEntities(data.entities);
    const remarks: string[] = [];
    for (const r of data.remarks ?? []) {
      for (const line of r.description ?? []) {
        const clean = line.trim();
        if (clean) remarks.push(clean);
      }
    }

    // For APNIC NIR-delegated ranges (Taiwan TWNIC, Korea KRNIC, Japan JPNIC) or missing orgName,
    // enrich via RIPEstat JSON WHOIS so carrier organization names resolve cleanly.
    const needsNirSupplement =
      !orgName ||
      !country ||
      /korea internet|krnic|twnic|jpnic|apnic/i.test(orgName) ||
      (rir === 'APNIC' && (country === 'KR' || country === 'TW'));

    if (needsNirSupplement) {
      const sup = await fetchRipestatWhoisSupplement(ip, Math.min(timeoutMs, 6000));
      if (sup) {
        if (sup.orgName && (!orgName || /korea internet|krnic|twnic|apnic/i.test(orgName))) {
          orgName = sup.orgName;
        }
        if (sup.netName && !netName) {
          netName = sup.netName;
        }
        if (sup.country && !country) {
          country = sup.country;
        }
        for (const r of sup.remarks) {
          if (!remarks.includes(r)) remarks.push(r);
        }
      }
    }

    const rirDisplay =
      rir === 'APNIC' && country === 'TW'
        ? 'TWNIC / APNIC'
        : rir === 'APNIC' && country === 'KR'
          ? 'KRNIC / APNIC'
          : rir;

    return {
      ok: true,
      rir: rirDisplay,
      country,
      netName,
      cidr: extractCidr(data),
      orgName,
      remarks: remarks.slice(0, 6),
      sourceUrl: res.url || url,
    };
  } catch (err) {
    // Fallback to RIPEstat JSON WHOIS when rdap.org bootstrap times out or rate-limits under batch load.
    const sup = await fetchRipestatWhoisSupplement(ip, Math.min(timeoutMs, 8000));
    if (sup && (sup.country || sup.orgName || sup.netName)) {
      return {
        ok: true,
        rir: 'RIR (RIPEstat WHOIS)',
        country: sup.country ?? null,
        netName: sup.netName ?? null,
        cidr: null,
        orgName: sup.orgName ?? null,
        remarks: sup.remarks,
        sourceUrl: `https://stat.ripe.net/data/whois/data.json?resource=${encodeURIComponent(ip)}`,
      };
    }
    return {
      ok: false,
      rir: null,
      country: null,
      netName: null,
      cidr: null,
      orgName: null,
      remarks: [],
      sourceUrl: url,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
