import type net from 'node:net';

/**
 * Reliable buffered reader over a Node.js net.Socket.
 * Avoids stream flowing-mode race conditions from repeated `socket.on('data')` + `socket.unshift()`.
 */
export class SocketReader {
  private buffer: Buffer = Buffer.alloc(0);
  private ended = false;
  private error: Error | null = null;
  private waiters: Array<() => void> = [];

  constructor(private readonly socket: net.Socket) {
    socket.on('data', this.onData);
    socket.on('end', this.onEnd);
    socket.on('close', this.onEnd);
    socket.on('error', this.onError);
  }

  private onData = (chunk: Buffer) => {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    this.notify();
  };

  private onEnd = () => {
    this.ended = true;
    this.notify();
  };

  private onError = (err: Error) => {
    this.error = err;
    this.notify();
  };

  private notify() {
    const pending = this.waiters;
    this.waiters = [];
    for (const wake of pending) wake();
  }

  private waitForMore(timeoutMs: number, timeoutMessage: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== wake);
        reject(new Error(timeoutMessage));
      }, timeoutMs);

      const wake = () => {
        clearTimeout(timer);
        resolve();
      };

      this.waiters.push(wake);
    });
  }

  async readExact(length: number, timeoutMs: number, timeoutMessage = 'TIMEOUT'): Promise<Buffer> {
    const deadline = Date.now() + timeoutMs;
    while (this.buffer.length < length) {
      if (this.error) throw this.error;
      if (this.ended) throw new Error('Proxy closed connection unexpectedly during handshake');
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(timeoutMessage);
      await this.waitForMore(remaining, timeoutMessage);
    }
    const out = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return out;
  }

  async readUntil(marker: Buffer, timeoutMs: number, timeoutMessage = 'TIMEOUT'): Promise<Buffer> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const idx = this.buffer.indexOf(marker);
      if (idx !== -1) {
        const out = this.buffer.subarray(0, idx);
        this.buffer = this.buffer.subarray(idx + marker.length);
        return out;
      }
      if (this.error) throw this.error;
      if (this.ended) throw new Error('Proxy closed connection before completing response headers');
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(timeoutMessage);
      await this.waitForMore(remaining, timeoutMessage);
    }
  }

  /** Detach listeners and return any unread trailing bytes so the socket can be handed to TLS or HTTP readers. */
  detach(): Buffer {
    this.socket.off('data', this.onData);
    this.socket.off('end', this.onEnd);
    this.socket.off('close', this.onEnd);
    this.socket.off('error', this.onError);
    const trailing = this.buffer;
    this.buffer = Buffer.alloc(0);
    return trailing;
  }
}
