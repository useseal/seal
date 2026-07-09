import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import type { Interceptor } from "../interceptor/tools-call.js";

import { pump } from "./relay.js";

export interface ProxySessionOptions {
  clientFacing: Transport;
  upstream: Transport;
  interceptor?: Interceptor | undefined;
  onError?: ((error: Error) => void) | undefined;
  onClose?: (() => void) | undefined;
}

export class ProxySession {
  private readonly clientFacing: Transport;
  private readonly upstream: Transport;
  private readonly interceptor: Interceptor | undefined;
  private readonly onError: ((error: Error) => void) | undefined;
  private readonly onClose: (() => void) | undefined;
  private closing = false;

  constructor(options: ProxySessionOptions) {
    this.clientFacing = options.clientFacing;
    this.upstream = options.upstream;
    this.interceptor = options.interceptor;
    this.onError = options.onError;
    this.onClose = options.onClose;
  }

  async open(): Promise<void> {
    const fail = (error: Error) => this.handleError(error);
    const interceptor = this.interceptor;
    if (interceptor) {
      // Serialize client→upstream handling so non-intercepted messages keep arrival order
      // (handleClientMessage resolves immediately for a gated tools/call — the approval
      // itself runs detached — so the queue is not blocked by a pending decision).
      let queue: Promise<void> = Promise.resolve();
      this.clientFacing.onmessage = (message) => {
        queue = queue
          .then(async () => {
            const handled = await interceptor.handleClientMessage(message);
            if (!handled) await this.upstream.send(message);
          })
          .catch(fail);
      };
      this.upstream.onmessage = (message) => {
        this.clientFacing.send(interceptor.transformUpstreamMessage(message)).catch(fail);
      };
    } else {
      pump(this.clientFacing, this.upstream, fail);
      pump(this.upstream, this.clientFacing, fail);
    }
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
