import type { KnownCarrier } from '../types.js';

/**
 * Curated database of verified Tier-1 & major local broadband / wireline carrier ASNs.
 * Community pull requests adding additional verified broadband carriers are welcome.
 */
export const KNOWN_CARRIERS: KnownCarrier[] = [
  // Taiwan
  {
    asn: 3462,
    name: 'Chunghwa Telecom (Data Communication Business Group)',
    brand: 'HiNet',
    country: 'TW',
    rir: 'TWNIC / APNIC',
    expectedNetNames: ['HINET-NET', 'HINET'],
    expectedRdnsPatterns: [/\.hinet-ip\.hinet\.net$/i, /\.dynamic-ip\.hinet\.net$/i],
    unsetPtrExpected: false,
    expectedGeoNote: 'Typically geolocates to Taipei or major Taiwanese cities.',
    referenceUrl: 'https://www.nanoip.net/blog/chunghwa-telecom',
  },
  {
    asn: 24158,
    name: 'Taiwan Mobile Co., Ltd.',
    brand: 'Taiwan Mobile',
    country: 'TW',
    rir: 'TWNIC / APNIC',
    unsetPtrExpected: true,
  },
  {
    asn: 9674,
    name: 'Far EasTone Telecommunications Co., Ltd.',
    brand: 'Far EasTone',
    country: 'TW',
    rir: 'TWNIC / APNIC',
    expectedRdnsPatterns: [/\.fetnet\.net$/i],
  },

  // United States
  {
    asn: 701,
    name: 'Verizon Business (UUNET / Fios)',
    brand: 'Verizon',
    country: 'US',
    rir: 'ARIN',
    expectedNetNames: ['UUNET', 'UUNET63', 'VERIZON'],
    expectedRdnsPatterns: [/\.fios\.verizon\.net$/i, /\.verizon\.net$/i],
    unsetPtrExpected: true,
    expectedGeoNote: 'Static ISP blocks often geolocate to Ashburn, VA (Verizon Business ARIN HQ) with PTR unset.',
    referenceUrl: 'https://www.nanoip.net/blog/verizon-as701-isp-proxy',
  },
  {
    asn: 5650,
    name: 'Frontier Communications (Verizon Fiber)',
    brand: 'Frontier',
    country: 'US',
    rir: 'ARIN',
    expectedRdnsPatterns: [/\.frontiernet\.net$/i],
  },
  {
    asn: 7922,
    name: 'Comcast Cable Communications',
    brand: 'Xfinity / Comcast',
    country: 'US',
    rir: 'ARIN',
    expectedRdnsPatterns: [/\.hsd1\.[a-z]{2}\.comcast\.net$/i, /\.comcastbusiness\.net$/i],
  },
  {
    asn: 7018,
    name: 'AT&T Enterprises, LLC (AT&T Fiber / U-verse)',
    brand: 'AT&T',
    country: 'US',
    rir: 'ARIN',
    expectedNetNames: ['SBCIS-SBIS', 'SBCIS', 'ATT'],
    expectedRdnsPatterns: [/\.lightspeed\.[a-z0-9]+\.sbcglobal\.net$/i, /\.att\.net$/i],
    unsetPtrExpected: false,
    expectedGeoNote: 'Southern California AT&T Fiber/U-verse static ISP space (Irvine/LA, America/Los_Angeles, Cloudflare LAX) with FCrDNS lightspeed.<pop>.sbcglobal.net; Dual-ISP (ASN: ISP + Company: ISP).',
    referenceUrl: 'https://www.nanoip.net/blog/att-as7018-isp-proxy',
  },
  {
    asn: 20115,
    name: 'Charter Communications',
    brand: 'Spectrum',
    country: 'US',
    rir: 'ARIN',
    expectedRdnsPatterns: [/\.res\.spectrum\.com$/i, /\.charter\.com$/i],
  },
  {
    asn: 22773,
    name: 'Cox Communications',
    brand: 'Cox',
    country: 'US',
    rir: 'ARIN',
    expectedRdnsPatterns: [/\.cox\.net$/i],
  },

  // South Korea
  {
    asn: 9848,
    name: 'Sejong Networks (Sejong Telecom fixed-line subsidiary)',
    brand: 'Sejong Networks',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    expectedNetNames: ['SEJONG', 'SEJONG-KR', 'SEJONG NETWORKS'],
    unsetPtrExpected: true,
    expectedGeoNote: 'Geolocates in Seoul, KR (distinct from Sejong City); PTR is normally unset.',
    referenceUrl: 'https://www.nanoip.net/blog/sejong-as9848-isp-proxy',
  },
  {
    asn: 38425,
    name: 'Sejong Networks (secondary allocation)',
    brand: 'Sejong Networks',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    unsetPtrExpected: true,
  },
  {
    asn: 4766,
    name: 'Korea Telecom (KT)',
    brand: 'KT',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    unsetPtrExpected: true,
  },
  {
    asn: 9318,
    name: 'SK Broadband Co., Ltd.',
    brand: 'SK Broadband',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    unsetPtrExpected: true,
  },
  {
    asn: 3786,
    name: 'LG DACOM / LG U+',
    brand: 'LG U+',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    unsetPtrExpected: true,
  },
  {
    asn: 17858,
    name: 'LG Powercomm / LG U+',
    brand: 'LG U+',
    country: 'KR',
    rir: 'KRNIC / APNIC',
    unsetPtrExpected: true,
  },

  // Japan & Asia-Pacific / Europe major wireline ISPs
  {
    asn: 2497,
    name: 'Internet Initiative Japan Inc.',
    brand: 'IIJ',
    country: 'JP',
    rir: 'JPNIC / APNIC',
    expectedNetNames: ['IIJ', 'IIJ-NET'],
    unsetPtrExpected: true,
    expectedGeoNote: 'Tokyo native Dual-ISP space (Asia/Tokyo, non-anycast); PTR is commonly unset on static ISP blocks.',
    referenceUrl: 'https://www.nanoip.net/blog/iij-as2497-japan-isp-proxy',
  },
  { asn: 4713, name: 'NTT Communications (OCN)', brand: 'NTT / OCN', country: 'JP', rir: 'JPNIC / APNIC', expectedRdnsPatterns: [/\.ocn\.ne\.jp$/i] },
  { asn: 2516, name: 'KDDI Corporation', brand: 'KDDI / au', country: 'JP', rir: 'JPNIC / APNIC', expectedRdnsPatterns: [/\.dion\.ne\.jp$/i] },
  { asn: 17676, name: 'SoftBank BB Corp.', brand: 'SoftBank', country: 'JP', rir: 'JPNIC / APNIC', expectedRdnsPatterns: [/\.bbtec\.net$/i] },
  { asn: 3758, name: 'SingNet / Singtel', brand: 'Singtel', country: 'SG', rir: 'APNIC' },
  { asn: 4760, name: 'HKT Limited (PCCW)', brand: 'HKT / Netvigator', country: 'HK', rir: 'APNIC', expectedRdnsPatterns: [/\.netvigator\.com$/i] },
  { asn: 2856, name: 'British Telecommunications PLC', brand: 'BT', country: 'GB', rir: 'RIPE', expectedRdnsPatterns: [/\.btcentralplus\.com$/i] },
  { asn: 5089, name: 'Virgin Media Limited', brand: 'Virgin Media', country: 'GB', rir: 'RIPE', expectedRdnsPatterns: [/\.virginm\.net$/i] },
  { asn: 3320, name: 'Deutsche Telekom AG', brand: 'Deutsche Telekom', country: 'DE', rir: 'RIPE', expectedRdnsPatterns: [/\.dip0\.t-ipconnect\.de$/i] },
  { asn: 3215, name: 'Orange S.A.', brand: 'Orange', country: 'FR', rir: 'RIPE', expectedRdnsPatterns: [/\.abo\.wanadoo\.fr$/i] },
  { asn: 577, name: 'Bell Canada', brand: 'Bell', country: 'CA', rir: 'ARIN' },
  { asn: 812, name: 'Rogers Communications', brand: 'Rogers', country: 'CA', rir: 'ARIN' },
  { asn: 1221, name: 'Telstra Corporation', brand: 'Telstra', country: 'AU', rir: 'APNIC' },
  {
    asn: 10704,
    name: 'ML Telecom (Brazil)',
    brand: 'ML Telecom',
    country: 'BR',
    rir: 'Registro.br / LACNIC',
    unsetPtrExpected: true,
    expectedGeoNote: 'Rio de Janeiro native static ISP allocation (200.234.128.0/18 since 2000); PTR is normally unset.',
    referenceUrl: 'https://www.nanoip.net/blog/ml-telecom-as10704-brazil-isp-proxy',
  },
  { asn: 26599, name: 'Telefônica Brasil (Vivo)', brand: 'Vivo', country: 'BR', rir: 'LACNIC' },
  { asn: 28573, name: 'Claro S.A.', brand: 'Claro', country: 'BR', rir: 'LACNIC' },
];

/** Well-known cloud, datacenter, and transit-hosting ASNs frequently mislabeled as ISP proxies. */
export const KNOWN_HOSTING_ASNS: Record<number, string> = {
  174: 'Cogent Communications',
  8075: 'Microsoft Azure',
  9009: 'M247 Europe',
  13335: 'Cloudflare',
  14061: 'DigitalOcean',
  14618: 'Amazon AWS',
  15169: 'Google Cloud',
  16276: 'OVHcloud',
  16509: 'Amazon AWS',
  20473: 'The Constant Company (Vultr)',
  24940: 'Hetzner Online',
  31898: 'Oracle Cloud',
  36352: 'ColoCrossing',
  45102: 'Alibaba Cloud',
  46562: 'Performive / Total Server Solutions',
  51167: 'Contabo',
  60068: 'Datacamp / CDN77',
  63949: 'Akamai / Linode',
  6939: 'Hurricane Electric',
  132203: 'Tencent Cloud',
  212238: 'Datacamp Limited',
  396982: 'Google Cloud',
};

export const CARRIER_BY_ASN = new Map<number, KnownCarrier>(KNOWN_CARRIERS.map((c) => [c.asn, c]));

export function findKnownCarrier(asn: number | null | undefined): KnownCarrier | null {
  if (!asn) return null;
  return CARRIER_BY_ASN.get(asn) ?? null;
}

export function findKnownHosting(asn: number | null | undefined): { asn: number; name: string } | null {
  if (!asn) return null;
  const name = KNOWN_HOSTING_ASNS[asn];
  return name ? { asn, name } : null;
}
