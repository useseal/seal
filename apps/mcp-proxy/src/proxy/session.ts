import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import { pump } from "./relay.js";

export interface ProxySessionOptions {
  clientFacing: Transport;
  upstream: Transport;
  onError?: ((error: Error) => void) | undefined;
  onClose?: (() => void) | undefined;
}

export class ProxySession {
  private readonly clientFacing: Transport;
  private readonly upstream: Transport;
  private readonly onError: ((error: Error) => void) | undefined;
  private readonly onClose: (() => void) | undefined;
  private closing = false;

  constructor(options: ProxySessionOptions) {
    this.clientFacing = options.clientFacing;
    this.upstream = options.upstream;
    this.onError = options.onError;
    this.onClose = options.onClose;
  }

  async open(): Promise<void> {
    const fail = (error: Error) => this.handleError(error);
    pump(this.clientFacing, this.upstream, fail);
    pump(this.upstream, this.clientFacing, fail);
    this.clientFacing.onerror = fail;
    this.upstream.onerror = fail;
    this.clientFacing.onclose = () => void this.close();
    this.upstream.onclose = () => void this.close();
    await this.upstream.start();
    await this.clientFacing.start();
  }

  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    await Promise.allSettled([this.upstream.close(), this.clientFacing.close()]);
    this.onClose?.();
  }

  private handleError(error: Error): void {
    this.onError?.(error);
    void this.close();
  }
}
