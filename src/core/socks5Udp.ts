import crypto from 'node:crypto';
import dgram from 'node:dgram';
import net from 'node:net';
import type { UdpLayerResult } from '../types.js';
import type { ProxyEndpoint } from './proxyClient.js';
import { SocketReader } from './socketReader.js';

export interface Socks5UdpOptions {
  timeoutMs?: number;
  dnsServer?: string;
  dnsPort?: number;
  queryDomain?: string;
}

const REPLY_CODE_NAMES: Record<number, string> = {
  0x01: 'General SOCKS server failure',
  0x02: 'Connection not allowed by ruleset',
  0x03: 'Network unreachable',
  0x04: 'Host unreachable',
  0x05: 'Connection refused',
  0x06: 'TTL expired',
  0x07: 'Command not supported (UDP ASSOCIATE disabled)',
  0x08: 'Address type not supported',
};

/** Build a standard RFC 1035 DNS A-record query packet. */
export function buildDnsQueryPacket(domain: string, txId = crypto.randomBytes(2)): { txId: Buffer; packet: Buffer } {
  const header = Buffer.alloc(12);
  txId.copy(header, 0, 0, 2);
  header.writeUInt16BE(0x0100, 2); // Standard query, recursion desired (RD=1)
  header.writeUInt16BE(1, 4); // QDCOUNT = 1

  const labels = domain
    .replace(/\.$/, '')
    .split('.')
    .map((part) => {
      const buf = Buffer.from(part, 'ascii');
      return Buffer.concat([Buffer.from([buf.length]), buf]);
    });

  const questionFooter = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01]); // root label + QTYPE=A + QCLASS=IN
  return {
    txId,
    packet: Buffer.concat([header, ...labels, questionFooter]),
  };
}

/** Wrap a payload in an RFC 1928 SOCKS5 UDP request header targeting an IPv4 destination. */
export function encodeSocks5UdpPacket(dstIpv4: string, dstPort: number, payload: Buffer): Buffer {
  const octets = dstIpv4.split('.').map((n) => Number(n));
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4 destination "${dstIpv4}" for UDP probe.`);
  }
  const header = Buffer.alloc(10);
  header[0] = 0x00; // RSV
  header[1] = 0x00; // RSV
  header[2] = 0x00; // FRAG (standalone packet)
  header[3] = 0x01; // ATYP = IPv4
  header[4] = octets[0];
  header[5] = octets[1];
  header[6] = octets[2];
  header[7] = octets[3];
  header.writeUInt16BE(dstPort, 8);
  return Buffer.concat([header, payload]);
}

/** Unwrap an RFC 1928 SOCKS5 UDP reply header and return the inner payload. */
export function decodeSocks5UdpPacket(datagram: Buffer): Buffer | null {
  if (datagram.length < 10) return null;
  if (datagram[0] !== 0x00 || datagram[1] !== 0x00) return null;
  const atyp = datagram[3];
  if (atyp === 0x01) {
    return datagram.subarray(10);
  }
  if (atyp === 0x04 && datagram.length >= 22) {
    return datagram.subarray(22);
  }
  if (atyp === 0x03 && datagram.length >= 7) {
    const hostLen = datagram[4];
    const payloadOffset = 5 + hostLen + 2;
    return datagram.length >= payloadOffset ? datagram.subarray(payloadOffset) : null;
  }
  return null;
}

/**
 * Perform a real RFC 1928 SOCKS5 UDP ASSOCIATE handshake and relay a DNS-over-UDP probe
 * through the returned UDP relay endpoint to verify true end-to-end UDP forwarding.
 */
export async function verifySocks5Udp(proxy: ProxyEndpoint, options: Socks5UdpOptions = {}): Promise<UdpLayerResult> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const dnsServer = options.dnsServer ?? '1.1.1.1';
  const dnsPort = options.dnsPort ?? 53;
  const queryDomain = options.queryDomain ?? 'example.com';

  let tcpSocket: net.Socket | null = null;
  let udpSocket: dgram.Socket | null = null;

  try {
    // 1. Open SOCKS5 TCP control channel (must stay open for the lifetime of the UDP association)
    tcpSocket = await new Promise<net.Socket>((resolve, reject) => {
      const sock = net.createConnection({ host: proxy.host, port: proxy.port });
      const timer = setTimeout(() => {
        sock.destroy();
        reject(new Error('TIMEOUT'));
      }, timeoutMs);
      sock.once('connect', () => {
        clearTimeout(timer);
        resolve(sock);
      });
      sock.once('error', (err) => {
        clearTimeout(timer);
        sock.destroy();
        reject(err);
      });
    });

    const reader = new SocketReader(tcpSocket);

    // 2. Method negotiation + optional RFC 1929 username/password auth
    const hasAuth = proxy.username !== undefined || proxy.password !== undefined;
    const methods = hasAuth ? [0x00, 0x02] : [0x00];
    tcpSocket.write(Buffer.from([0x05, methods.length, ...methods]));

    const greeting = await reader.readExact(2, timeoutMs);
    if (greeting[0] !== 0x05) {
      return {
        status: 'UDP_ERROR',
        detail: `Proxy did not respond with SOCKS5 (got 0x${greeting[0].toString(16)})`,
      };
    }
    if (greeting[1] === 0xff) {
      return {
        status: 'UDP_AUTH_FAILED',
        detail: 'SOCKS5 proxy rejected authentication methods',
      };
    }
    if (greeting[1] === 0x02) {
      if (!hasAuth) {
        return {
          status: 'UDP_AUTH_FAILED',
          detail: 'SOCKS5 proxy requires username/password authentication',
        };
      }
      const userBuf = Buffer.from(proxy.username ?? '', 'utf8');
      const passBuf = Buffer.from(proxy.password ?? '', 'utf8');
      tcpSocket.write(
        Buffer.concat([Buffer.from([0x01, userBuf.length]), userBuf, Buffer.from([passBuf.length]), passBuf]),
      );
      const authReply = await reader.readExact(2, timeoutMs);
      if (authReply[1] !== 0x00) {
        return {
          status: 'UDP_AUTH_FAILED',
          detail: 'SOCKS5 username/password authentication failed',
        };
      }
    }

    // 3. Send CMD=0x03 (UDP ASSOCIATE) with 0.0.0.0:0
    tcpSocket.write(Buffer.from([0x05, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]));
    const repHead = await reader.readExact(4, timeoutMs);
    if (repHead[0] !== 0x05) {
      return { status: 'UDP_ERROR', detail: 'Invalid SOCKS5 reply version for UDP ASSOCIATE' };
    }
    const repCode = repHead[1];
    if (repCode !== 0x00) {
      return {
        status: 'UDP_REJECTED',
        replyCode: repCode,
        detail: REPLY_CODE_NAMES[repCode] ?? `SOCKS5 UDP ASSOCIATE rejected (code 0x${repCode.toString(16)})`,
      };
    }

    // 4. Parse relay BND.ADDR and BND.PORT
    const atyp = repHead[3];
    let relayHost: string;
    let relayPort: number;
    if (atyp === 0x01) {
      const addrPort = await reader.readExact(6, timeoutMs);
      relayHost = `${addrPort[0]}.${addrPort[1]}.${addrPort[2]}.${addrPort[3]}`;
      relayPort = addrPort.readUInt16BE(4);
    } else if (atyp === 0x03) {
      const lenBuf = await reader.readExact(1, timeoutMs);
      const addrPort = await reader.readExact(lenBuf[0] + 2, timeoutMs);
      relayHost = addrPort.subarray(0, lenBuf[0]).toString('utf8');
      relayPort = addrPort.readUInt16BE(lenBuf[0]);
    } else if (atyp === 0x04) {
      const addrPort = await reader.readExact(18, timeoutMs);
      const groups: string[] = [];
      for (let i = 0; i < 16; i += 2) {
        groups.push(addrPort.readUInt16BE(i).toString(16));
      }
      relayHost = groups.join(':');
      relayPort = addrPort.readUInt16BE(16);
    } else {
      return { status: 'UDP_ERROR', detail: `Unsupported relay address type 0x${atyp.toString(16)}` };
    }

    // Per common SOCKS5 server practice, 0.0.0.0 / :: means use the proxy control server's IP.
    if (relayHost === '0.0.0.0' || relayHost === '::' || relayHost === '0:0:0:0:0:0:0:0') {
      relayHost = tcpSocket.remoteAddress?.replace(/^::ffff:/, '') ?? proxy.host;
    }

    if (relayPort === 0) {
      return { status: 'UDP_REJECTED', detail: 'Proxy returned UDP relay port 0 (UDP relay unavailable)' };
    }

    // 5. Relay a real DNS-over-UDP query through the SOCKS5 UDP relay and measure RTT
    const useIpv6 = net.isIPv6(relayHost);
    udpSocket = dgram.createSocket(useIpv6 ? 'udp6' : 'udp4');
    const { txId, packet: dnsQuery } = buildDnsQueryPacket(queryDomain);
    const wrapped = encodeSocks5UdpPacket(dnsServer, dnsPort, dnsQuery);
    const probeStart = Date.now();

    const udpResult = await new Promise<UdpLayerResult>((resolve) => {
      const timer = setTimeout(() => {
        resolve({
          status: 'UDP_TIMEOUT',
          relayAddress: `${relayHost}:${relayPort}`,
          detail: `UDP ASSOCIATE succeeded (${relayHost}:${relayPort}), but no DNS-over-UDP reply arrived within ${timeoutMs}ms`,
        });
      }, timeoutMs);

      udpSocket!.on('message', (msg) => {
        const inner = decodeSocks5UdpPacket(msg);
        if (!inner || inner.length < 12) return;
        // Verify matching DNS transaction ID and response flag (QR=1 in byte 2 bit 7)
        if (inner[0] === txId[0] && inner[1] === txId[1] && (inner[2] & 0x80) !== 0) {
          clearTimeout(timer);
          const rttMs = Date.now() - probeStart;
          resolve({
            status: 'UDP_SUPPORTED',
            rttMs,
            relayAddress: `${relayHost}:${relayPort}`,
            detail: `RFC 1928 UDP ASSOCIATE + DNS-over-UDP relay verified (${rttMs}ms via ${relayHost}:${relayPort})`,
          });
        }
      });

      udpSocket!.once('error', (err) => {
        clearTimeout(timer);
        resolve({
          status: 'UDP_ERROR',
          relayAddress: `${relayHost}:${relayPort}`,
          detail: `UDP socket error: ${err.message}`,
        });
      });

      udpSocket!.send(wrapped, relayPort, relayHost, (err) => {
        if (err) {
          clearTimeout(timer);
          resolve({
            status: 'UDP_ERROR',
            relayAddress: `${relayHost}:${relayPort}`,
            detail: `Failed to send UDP probe: ${err.message}`,
          });
        }
      });
    });

    reader.detach();
    return udpResult;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === 'TIMEOUT') {
      return { status: 'UDP_TIMEOUT', detail: `SOCKS5 UDP handshake timed out after ${timeoutMs}ms` };
    }
    return { status: 'UDP_ERROR', detail: message };
  } finally {
    if (udpSocket) {
      try {
        udpSocket.close();
      } catch {
        // ignore
      }
    }
    if (tcpSocket) {
      tcpSocket.destroy();
    }
  }
}
