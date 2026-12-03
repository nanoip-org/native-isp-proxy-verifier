import net from 'node:net';
import tls from 'node:tls';
import type { ProxyProtocol } from '../types.js';
import { SocketReader } from './socketReader.js';

export interface ProxyEndpoint {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface ProxiedHttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  latencyMs: number;
}

async function openTcpSocket(host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`TCP connection to proxy ${host}:${port} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });
  });
}

async function openHttpTunnel(
  proxy: ProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number,
): Promise<{ socket: net.Socket; trailing: Buffer }> {
  const rawSocket = await openTcpSocket(proxy.host, proxy.port, timeoutMs);
  const socket: net.Socket =
    proxy.protocol === 'https'
      ? await new Promise<tls.TLSSocket>((resolve, reject) => {
          const tlsSock = tls.connect({ socket: rawSocket, servername: proxy.host }, () => resolve(tlsSock));
          tlsSock.once('error', reject);
        })
      : rawSocket;

  const reader = new SocketReader(socket);
  try {
    const lines = [
      `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
      `Host: ${targetHost}:${targetPort}`,
      'Proxy-Connection: Keep-Alive',
    ];
    if (proxy.username !== undefined || proxy.password !== undefined) {
      const token = Buffer.from(`${proxy.username ?? ''}:${proxy.password ?? ''}`).toString('base64');
      lines.push(`Proxy-Authorization: Basic ${token}`);
    }
    lines.push('', '');
    socket.write(lines.join('\r\n'));

    const head = await reader.readUntil(
      Buffer.from('\r\n\r\n'),
      timeoutMs,
      'Timed out waiting for HTTP proxy CONNECT response',
    );
    const trailing = reader.detach();
    const statusLine = head.toString('utf8').split('\r\n')[0] ?? '';
    const match = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
    const statusCode = match ? Number(match[1]) : 0;
    if (statusCode === 407) {
      socket.destroy();
      throw new Error('HTTP proxy returned 407 Proxy Authentication Required');
    }
    if (statusCode < 200 || statusCode >= 300) {
      socket.destroy();
      throw new Error(`HTTP proxy CONNECT failed: ${statusLine || 'empty response'}`);
    }
    return { socket, trailing };
  } catch (err) {
    reader.detach();
    socket.destroy();
    throw err;
  }
}

const SOCKS5_ERRORS: Record<number, string> = {
  0x01: 'General SOCKS server failure',
  0x02: 'Connection not allowed by ruleset',
  0x03: 'Network unreachable',
  0x04: 'Host unreachable',
  0x05: 'Connection refused',
  0x06: 'TTL expired',
  0x07: 'Command not supported',
  0x08: 'Address type not supported',
};

async function openSocks5Tunnel(
  proxy: ProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number,
): Promise<{ socket: net.Socket; trailing: Buffer }> {
  const socket = await openTcpSocket(proxy.host, proxy.port, timeoutMs);
  const reader = new SocketReader(socket);
  try {
    const hasAuth = proxy.username !== undefined || proxy.password !== undefined;
    const methods = hasAuth ? [0x00, 0x02] : [0x00];
    socket.write(Buffer.from([0x05, methods.length, ...methods]));

    const greeting = await reader.readExact(2, timeoutMs, 'Timed out waiting for SOCKS5 greeting');
    if (greeting[0] !== 0x05) {
      throw new Error(`Invalid SOCKS version 0x${greeting[0].toString(16)}`);
    }
    const chosenMethod = greeting[1];
    if (chosenMethod === 0xff) {
      throw new Error('SOCKS5 proxy rejected all authentication methods');
    }
    if (chosenMethod === 0x02) {
      if (!hasAuth) {
        throw new Error('SOCKS5 proxy requires username/password authentication');
      }
      const userBuf = Buffer.from(proxy.username ?? '', 'utf8');
      const passBuf = Buffer.from(proxy.password ?? '', 'utf8');
      socket.write(
        Buffer.concat([Buffer.from([0x01, userBuf.length]), userBuf, Buffer.from([passBuf.length]), passBuf]),
      );
      const authRes = await reader.readExact(2, timeoutMs, 'Timed out waiting for SOCKS5 auth reply');
      if (authRes[1] !== 0x00) {
        throw new Error('SOCKS5 username/password authentication failed');
      }
    } else if (chosenMethod !== 0x00) {
      throw new Error(`Unsupported SOCKS5 auth method 0x${chosenMethod.toString(16)}`);
    }

    // Remote DNS resolution via ATYP=0x03 (DOMAINNAME), matching socks5h behavior.
    const hostBuf = Buffer.from(targetHost, 'utf8');
    const portBuf = Buffer.alloc(2);
    portBuf.writeUInt16BE(targetPort, 0);
    socket.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]), hostBuf, portBuf]));

    const repHead = await reader.readExact(4, timeoutMs, 'Timed out waiting for SOCKS5 CONNECT reply');
    if (repHead[0] !== 0x05) {
      throw new Error('Invalid SOCKS5 CONNECT reply version');
    }
    if (repHead[1] !== 0x00) {
      const reason = SOCKS5_ERRORS[repHead[1]] ?? `Error code 0x${repHead[1].toString(16)}`;
      throw new Error(`SOCKS5 CONNECT rejected: ${reason}`);
    }

    const atyp = repHead[3];
    if (atyp === 0x01) {
      await reader.readExact(6, timeoutMs);
    } else if (atyp === 0x04) {
      await reader.readExact(18, timeoutMs);
    } else if (atyp === 0x03) {
      const lenBuf = await reader.readExact(1, timeoutMs);
      await reader.readExact(lenBuf[0] + 2, timeoutMs);
    }

    const trailing = reader.detach();
    return { socket, trailing };
  } catch (err) {
    reader.detach();
    socket.destroy();
    throw err;
  }
}

function decodeChunkedBody(raw: Buffer): string {
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset < raw.length) {
    const lineEnd = raw.indexOf('\r\n', offset);
    if (lineEnd === -1) break;
    const sizeHex = raw.subarray(offset, lineEnd).toString('ascii').split(';')[0].trim();
    const size = Number.parseInt(sizeHex, 16);
    if (!Number.isFinite(size) || size === 0) break;
    const dataStart = lineEnd + 2;
    parts.push(raw.subarray(dataStart, dataStart + size));
    offset = dataStart + size + 2;
  }
  return Buffer.concat(parts).toString('utf8');
}

/**
 * Perform a zero-dependency HTTPS GET request tunneled through an HTTP(S) CONNECT or SOCKS5 proxy.
 */
export async function fetchOverProxy(
  proxy: ProxyEndpoint,
  targetUrl: string,
  timeoutMs = 12000,
  extraHeaders: Record<string, string> = {},
): Promise<ProxiedHttpResponse> {
  const startedAt = Date.now();
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === 'https:';
  const targetPort = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
  const targetHost = parsed.hostname;
  const pathAndQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;

  const { socket: tunnelSocket, trailing } =
    proxy.protocol === 'socks5'
      ? await openSocks5Tunnel(proxy, targetHost, targetPort, timeoutMs)
      : await openHttpTunnel(proxy, targetHost, targetPort, timeoutMs);

  let transport: net.Socket | tls.TLSSocket = tunnelSocket;
  try {
    if (isHttps) {
      transport = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const timer = setTimeout(() => {
          tunnelSocket.destroy();
          reject(new Error(`TLS handshake to ${targetHost} via proxy timed out`));
        }, timeoutMs);
        const tlsSock = tls.connect({ socket: tunnelSocket, servername: targetHost }, () => {
          clearTimeout(timer);
          resolve(tlsSock);
        });
        tlsSock.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
    }

    const requestHeaders: Record<string, string> = {
      Host: parsed.host,
      'User-Agent': 'native-isp-proxy-verifier/1.0',
      Accept: 'application/json',
      Connection: 'close',
      ...extraHeaders,
    };

    const reqLines = [
      `GET ${pathAndQuery} HTTP/1.1`,
      ...Object.entries(requestHeaders).map(([k, v]) => `${k}: ${v}`),
      '',
      '',
    ];
    transport.write(reqLines.join('\r\n'));

    const rawResponse = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = trailing.length > 0 && !isHttps ? [trailing] : [];
      const timer = setTimeout(() => {
        transport.destroy();
        reject(new Error(`Timed out reading HTTP response from ${targetHost} via proxy`));
      }, timeoutMs);

      transport.on('data', (chunk: Buffer) => chunks.push(chunk));
      transport.once('end', () => {
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      transport.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const headerEnd = rawResponse.indexOf('\r\n\r\n');
    if (headerEnd === -1) {
      throw new Error('Malformed HTTP response received through proxy');
    }

    const headerText = rawResponse.subarray(0, headerEnd).toString('utf8');
    const bodyBuf = rawResponse.subarray(headerEnd + 4);
    const [statusLine, ...rawHeaderLines] = headerText.split('\r\n');
    const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine ?? '');
    const statusCode = statusMatch ? Number(statusMatch[1]) : 0;

    const headers: Record<string, string> = {};
    for (const line of rawHeaderLines) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
      }
    }

    const body =
      headers['transfer-encoding']?.toLowerCase().includes('chunked')
        ? decodeChunkedBody(bodyBuf)
        : bodyBuf.toString('utf8');

    return {
      statusCode,
      headers,
      body,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    transport.destroy();
  }
}
