import { isIP } from 'node:net';
import type { ParsedTarget, ProxyProtocol } from '../types.js';

function maskCredential(username?: string, password?: string): string {
  if (!username && !password) return '';
  if (username && password) return `${username}:***@`;
  if (username) return `${username}@`;
  return `:***@`;
}

export function formatRedactedProxy(
  protocol: ProxyProtocol,
  host: string,
  port: number,
  username?: string,
  password?: string,
): string {
  const hostPart = host.includes(':') ? `[${host}]` : host;
  return `${protocol}://${maskCredential(username, password)}${hostPart}:${port}`;
}

function normalizeProtocol(raw: string): ProxyProtocol {
  const lower = raw.toLowerCase().replace(/:$/, '');
  if (lower === 'http') return 'http';
  if (lower === 'https') return 'https';
  if (lower === 'socks5' || lower === 'socks5h' || lower === 'socks') return 'socks5';
  throw new Error(`Unsupported proxy protocol "${raw}". Use http, https, or socks5.`);
}

function parsePort(raw: string, input: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid port "${raw}" in target "${input}".`);
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`Port out of range (${port}) in target "${input}".`);
  }
  return port;
}

/**
 * Parse a direct IP address, standard proxy URL (http://, https://, socks5://, socks5h://),
 * scheme-less user:pass@host:port, or AdsPower/dashboard colon format (host:port:user:pass).
 */
export function parseTarget(rawInput: string, defaultProtocol: ProxyProtocol = 'http'): ParsedTarget {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Target cannot be empty.');
  }

  // 1. Direct IPv4 or IPv6 literal
  const unwrappedIp = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  if (isIP(unwrappedIp) !== 0) {
    return {
      kind: 'ip',
      displayLabel: unwrappedIp,
      ip: unwrappedIp,
    };
  }

  // 2. Standard proxy URL with explicit scheme
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(trimmed);
    const protocol = normalizeProtocol(schemeMatch![1]);
    // Rewrite socks5/socks5h to http temporarily so URL parser extracts host, port, username, password reliably.
    const normalizedForUrl = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, 'http://');
    let parsed: URL;
    try {
      parsed = new URL(normalizedForUrl);
    } catch {
      throw new Error(`Invalid proxy URL "${trimmed}".`);
    }
    if (!parsed.hostname || !parsed.port) {
      throw new Error(`Proxy URL must include host and port: "${trimmed}".`);
    }
    const port = parsePort(parsed.port, trimmed);
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    const username = parsed.username ? decodeURIComponent(parsed.username) : undefined;
    const password = parsed.password ? decodeURIComponent(parsed.password) : undefined;

    return {
      kind: 'proxy',
      displayLabel: formatRedactedProxy(protocol, host, port, username, password),
      proxy: { protocol, host, port, username, password },
    };
  }

  // 3. Scheme-less user:pass@host:port
  if (trimmed.includes('@')) {
    return parseTarget(`${defaultProtocol}://${trimmed}`, defaultProtocol);
  }

  // 4. AdsPower / dashboard colon format: host:port or host:port:user:pass
  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const [host, rawPort] = parts;
    const port = parsePort(rawPort, trimmed);
    return {
      kind: 'proxy',
      displayLabel: formatRedactedProxy(defaultProtocol, host, port),
      proxy: { protocol: defaultProtocol, host, port },
    };
  }

  if (parts.length >= 4) {
    const host = parts[0];
    const port = parsePort(parts[1], trimmed);
    const username = parts[2];
    const password = parts.slice(3).join(':');
    return {
      kind: 'proxy',
      displayLabel: formatRedactedProxy(defaultProtocol, host, port, username, password),
      proxy: { protocol: defaultProtocol, host, port, username, password },
    };
  }

  throw new Error(
    `Could not parse target "${trimmed}". Expected an IP address, proxy URL (http:// or socks5://), or host:port:user:pass.`,
  );
}

/** Parse a multi-line proxy/IP file, skipping blank lines and # comments. */
export function parseTargetList(content: string, defaultProtocol: ProxyProtocol = 'http'): ParsedTarget[] {
  const targets: ParsedTarget[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    targets.push(parseTarget(line, defaultProtocol));
  }
  return targets;
}
