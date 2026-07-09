import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

export function pump(from: Transport, to: Transport, onError: (error: Error) => void): void {
  from.onmessage = (message) => {
    to.send(message).catch(onError);
  };
}
