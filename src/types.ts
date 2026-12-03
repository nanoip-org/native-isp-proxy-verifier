export type ProxyProtocol = 'http' | 'https' | 'socks5';

export type TargetKind = 'ip' | 'proxy';

export interface ParsedTarget {
  kind: TargetKind;
  /** Redacted display string (passwords always masked). */
  displayLabel: string;
  /** Set when kind === 'ip'. */
  ip?: string;
  /** Set when kind === 'proxy'. */
  proxy?: {
    protocol: ProxyProtocol;
    host: string;
    port: number;
    username?: string;
    password?: string;
  };
}

export interface GeoLayerResult {
  ok: boolean;
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  org: string | null;
  asn: number | null;
  hostname: string | null;
  source: string;
  latencyMs?: number;
  error?: string;
}

export interface RdapLayerResult {
  ok: boolean;
  rir: string | null;
  country: string | null;
  netName: string | null;
  cidr: string | null;
  orgName: string | null;
  remarks: string[];
  sourceUrl: string | null;
  error?: string;
}

export interface BgpLayerResult {
  ok: boolean;
  asn: number | null;
  holder: string | null;
  prefix: string | null;
  announced: boolean;
  source: string;
  error?: string;
}

export type RdnsStatus =
  | 'BROADBAND_MATCH'
  | 'UNSET_EXPECTED'
  | 'UNSET'
  | 'UNEXPECTED_CORPORATE_PTR'
  | 'GENERIC_PTR';

export interface RdnsLayerResult {
  ok: boolean;
  hostnames: string[];
  status: RdnsStatus;
  note: string;
  error?: string;
}

export type UdpStatus =
  | 'SKIPPED'
  | 'UDP_SUPPORTED'
  | 'UDP_REJECTED'
  | 'UDP_AUTH_FAILED'
  | 'UDP_TIMEOUT'
  | 'UDP_ERROR';

export interface UdpLayerResult {
  status: UdpStatus;
  rttMs?: number;
  relayAddress?: string;
  replyCode?: number;
  detail: string;
}

export interface KnownCarrier {
  asn: number;
  name: string;
  brand: string;
  country: string;
  rir: string;
  expectedNetNames?: string[];
  expectedRdnsPatterns?: RegExp[];
  /** True when dedicated ISP static blocks normally leave PTR unset (e.g., Verizon AS701, Sejong AS9848). */
  unsetPtrExpected?: boolean;
  expectedGeoNote?: string;
  referenceUrl?: string;
}

export type AuditVerdict =
  | 'NATIVE_CARRIER'
  | 'NATIVE_OTHER'
  | 'BROADCAST_IP'
  | 'HOSTING_ASN'
  | 'PROXY_ERROR'
  | 'INCONCLUSIVE';

export interface AuditReport {
  target: string;
  kind: TargetKind;
  exitIp: string | null;
  verdict: AuditVerdict;
  carrierMatch: {
    asn: number;
    name: string;
    brand: string;
    country: string;
    referenceUrl?: string;
  } | null;
  hostingMatch: {
    asn: number;
    name: string;
  } | null;
  expectedCountry?: string;
  expectedCountryMatch?: boolean;
  expectedAsn?: number;
  expectedAsnMatch?: boolean;
  geo: GeoLayerResult;
  rdap: RdapLayerResult;
  bgp: BgpLayerResult;
  rdns: RdnsLayerResult;
  udp: UdpLayerResult;
  warnings: string[];
  notes: string[];
  auditedAt: string;
}

export interface AuditOptions {
  /** Expected 2-letter ISO country code (e.g. TW, US, KR). */
  expectedCountry?: string;
  /** Expected ASN number (e.g. 3462, 701, 9848). */
  expectedAsn?: number;
  /** Run real RFC 1928 SOCKS5 UDP ASSOCIATE check on proxy targets. */
  checkUdp?: boolean;
  /** Default protocol when parsing bare host:port:user:pass lines. */
  defaultProtocol?: ProxyProtocol;
  /** Network request timeout in milliseconds. */
  timeoutMs?: number;
  /** Optional ipinfo.io API token for higher rate limits. */
  ipinfoToken?: string;
}
