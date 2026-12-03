import { findKnownCarrier, findKnownHosting } from '../data/carriers.js';
import type {
  AuditOptions,
  AuditReport,
  AuditVerdict,
  BgpLayerResult,
  GeoLayerResult,
  ParsedTarget,
  RdapLayerResult,
  RdnsLayerResult,
  UdpLayerResult,
} from '../types.js';

export interface EvaluateInputs {
  target: ParsedTarget;
  exitIp: string | null;
  geo: GeoLayerResult;
  rdap: RdapLayerResult;
  bgp: BgpLayerResult;
  rdns: RdnsLayerResult;
  udp: UdpLayerResult;
  options: AuditOptions;
}

/**
 * Pure deterministic 4-layer verdict engine combining live exit geo, authoritative RIR RDAP,
 * BGP origin ASN, rDNS hygiene, and optional SOCKS5 UDP relay verification.
 */
export function evaluateAudit(inputs: EvaluateInputs): AuditReport {
  const { target, exitIp, geo, rdap, bgp, rdns, udp, options } = inputs;
  const warnings: string[] = [];
  const notes: string[] = [];

  if (!exitIp) {
    return {
      target: target.displayLabel,
      kind: target.kind,
      exitIp: null,
      verdict: target.kind === 'proxy' ? 'PROXY_ERROR' : 'INCONCLUSIVE',
      carrierMatch: null,
      hostingMatch: null,
      geo,
      rdap,
      bgp,
      rdns,
      udp,
      warnings: [geo.error ?? 'Unable to resolve exit IP'],
      notes: [],
      auditedAt: new Date().toISOString(),
    };
  }

  // Prefer authoritative BGP origin ASN over ipinfo's cached org ASN when both exist.
  const effectiveAsn = bgp.asn ?? geo.asn ?? null;
  const carrier = findKnownCarrier(effectiveAsn);
  const hosting = findKnownHosting(effectiveAsn);

  const rdapCountry = rdap.country?.toUpperCase() ?? null;
  const geoCountry = geo.country?.toUpperCase() ?? null;
  const carrierCountry = carrier?.country ?? null;

  let verdict: AuditVerdict;

  if (hosting) {
    verdict = 'HOSTING_ASN';
    warnings.push(`ASN AS${hosting.asn} belongs to cloud/hosting provider ${hosting.name}, not a native consumer ISP.`);
  } else if (rdapCountry && geoCountry && rdapCountry !== geoCountry) {
    verdict = 'BROADCAST_IP';
    warnings.push(
      `Country mismatch (Broadcast IP): RIR RDAP registered in ${rdapCountry}, but geolocation places IP in ${geoCountry}.`,
    );
  } else if (carrier && carrierCountry && geoCountry && carrierCountry !== geoCountry) {
    verdict = 'BROADCAST_IP';
    warnings.push(
      `Carrier country mismatch: ${carrier.brand} (AS${carrier.asn}) is a ${carrierCountry} carrier, but geolocation reports ${geoCountry}.`,
    );
  } else if (carrier) {
    verdict = 'NATIVE_CARRIER';
    notes.push(`Confirmed native ${carrier.country} carrier: ${carrier.name} (AS${carrier.asn}, ${carrier.rir}).`);
    if (carrier.expectedGeoNote) {
      notes.push(carrier.expectedGeoNote);
    }
  } else if (rdap.ok && geo.ok && rdapCountry && geoCountry && rdapCountry === geoCountry && effectiveAsn) {
    verdict = 'NATIVE_OTHER';
    notes.push(
      `RIR RDAP country (${rdapCountry}) and geolocation (${geoCountry}) agree on AS${effectiveAsn} (not yet in curated Tier-1 carrier list).`,
    );
  } else {
    verdict = 'INCONCLUSIVE';
    warnings.push('One or more verification layers failed; verify network connectivity or re-run.');
  }

  // Cross-layer consistency & hygiene checks
  if (bgp.asn && geo.asn && bgp.asn !== geo.asn) {
    warnings.push(`ASN disagreement: BGP origin reports AS${bgp.asn}, while geolocation feed reports AS${geo.asn}.`);
  }

  if (rdns.status === 'UNEXPECTED_CORPORATE_PTR') {
    warnings.push(rdns.note);
  } else if (rdns.status === 'UNSET_EXPECTED') {
    notes.push(rdns.note);
  }

  if (udp.status === 'UDP_REJECTED' || udp.status === 'UDP_TIMEOUT' || udp.status === 'UDP_AUTH_FAILED') {
    warnings.push(`SOCKS5 UDP check failed: ${udp.detail}`);
  } else if (udp.status === 'UDP_SUPPORTED') {
    notes.push(udp.detail);
  }

  // Optional user expectations (--expect-country / --expect-asn)
  const expectedCountry = options.expectedCountry?.trim().toUpperCase();
  let expectedCountryMatch: boolean | undefined;
  if (expectedCountry) {
    expectedCountryMatch = geoCountry === expectedCountry && (!rdapCountry || rdapCountry === expectedCountry);
    if (!expectedCountryMatch) {
      warnings.push(
        `Expected country ${expectedCountry}, got geo=${geoCountry ?? 'unknown'} / rdap=${rdapCountry ?? 'unknown'}.`,
      );
    }
  }

  const expectedAsn = options.expectedAsn;
  let expectedAsnMatch: boolean | undefined;
  if (expectedAsn) {
    expectedAsnMatch = effectiveAsn === expectedAsn;
    if (!expectedAsnMatch) {
      warnings.push(`Expected AS${expectedAsn}, but exit IP originated from ${effectiveAsn ? `AS${effectiveAsn}` : 'unknown'}.`);
    }
  }

  return {
    target: target.displayLabel,
    kind: target.kind,
    exitIp,
    verdict,
    carrierMatch: carrier
      ? {
          asn: carrier.asn,
          name: carrier.name,
          brand: carrier.brand,
          country: carrier.country,
          referenceUrl: carrier.referenceUrl,
        }
      : null,
    hostingMatch: hosting,
    expectedCountry,
    expectedCountryMatch,
    expectedAsn,
    expectedAsnMatch,
    geo,
    rdap,
    bgp,
    rdns,
    udp,
    warnings,
    notes,
    auditedAt: new Date().toISOString(),
  };
}
