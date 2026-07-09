import { z } from "zod";

export const ProxyTransport = z.enum(["stdio", "http"]);
export type ProxyTransport = z.infer<typeof ProxyTransport>;

export const ProxyAsyncMode = z.enum(["hold", "pending"]);
export type ProxyAsyncMode = z.infer<typeof ProxyAsyncMode>;

export const ProxyUpstreamAuth = z.object({
  header: z.string().min(1),
  valueEnv: z.string().min(1),
});
export type ProxyUpstreamAuth = z.infer<typeof ProxyUpstreamAuth>;

const upstreamBase = {
  name: z.string().trim().min(1).max(120),
  policyKey: z.string().trim().min(1).max(120),
};

export const StdioUpstreamConfig = z.object({
  ...upstreamBase,
  transport: z.literal("stdio"),
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  cwd: z.string().optional(),
  envPassthrough: z.array(z.string().min(1)).optional(),
});
export type StdioUpstreamConfig = z.infer<typeof StdioUpstreamConfig>;

export const HttpUpstreamConfig = z.object({
  ...upstreamBase,
  transport: z.literal("http"),
  url: z.string().url(),
  auth: ProxyUpstreamAuth.optional(),
});
export type HttpUpstreamConfig = z.infer<typeof HttpUpstreamConfig>;

export const ProxyUpstreamConfig = z.discriminatedUnion("transport", [
  StdioUpstreamConfig,
  HttpUpstreamConfig,
]);
export type ProxyUpstreamConfig = z.infer<typeof ProxyUpstreamConfig>;

export const SentinelProxyConfig = z.object({
  sentinel: z.object({
    apiUrl: z.string().url(),
    apiKeyEnv: z.string().min(1).default("SENTINEL_API_KEY"),
  }),
  asyncMode: ProxyAsyncMode.optional(),
  port: z.number().int().min(1).max(65535).optional(),
  upstreams: z.array(ProxyUpstreamConfig).min(1),
});
export type SentinelProxyConfig = z.infer<typeof SentinelProxyConfig>;
export type SentinelProxyConfigInput = z.input<typeof SentinelProxyConfig>;

export const ProxyUpstreamInput = z.object({
  name: z.string().trim().min(1).max(120),
  transport: ProxyTransport,
  target: z.string().trim().min(1).max(2000),
  policyKey: z.string().trim().min(1).max(120),
});
export type ProxyUpstreamInput = z.infer<typeof ProxyUpstreamInput>;

export const ProxyUpstreamView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  transport: ProxyTransport,
  target: z.string(),
  policyKey: z.string(),
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
});
export type ProxyUpstreamView = z.infer<typeof ProxyUpstreamView>;
