import { z } from "zod";

import { PolicyDefinition } from "./policy.js";

export const ProxyTransport = z.enum(["stdio", "http"]);
export type ProxyTransport = z.infer<typeof ProxyTransport>;

export const ProxyAsyncMode = z.enum(["hold", "pending"]);
export type ProxyAsyncMode = z.infer<typeof ProxyAsyncMode>;

export const ProxyUpstreamAuth = z.object({
  header: z.string().min(1),
  valueEnv: z.string().min(1),
});
export type ProxyUpstreamAuth = z.infer<typeof ProxyUpstreamAuth>;

const PolicyKeyName = z.string().trim().min(1).max(120);

export const PolicyKeyMap = z
  .object({
    default: PolicyKeyName.optional(),
    overrides: z.record(z.string().trim().min(1).max(200), PolicyKeyName).default({}),
  })
  .refine((v) => v.default !== undefined || Object.keys(v.overrides).length > 0, {
    message: "policyKey map needs a default or at least one override",
  });

export const PolicyKeySpec = z.union([PolicyKeyName, PolicyKeyMap]);
export type PolicyKeySpec = z.infer<typeof PolicyKeySpec>;

export function resolvePolicyKey(spec: PolicyKeySpec, toolName: string): string | undefined {
  if (typeof spec === "string") return spec;
  if (Object.hasOwn(spec.overrides, toolName)) return spec.overrides[toolName];
  return spec.default;
}

const upstreamBase = {
  name: z.string().trim().min(1).max(120),
  policyKey: PolicyKeySpec,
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

export const ProxyMode = z.enum(["local", "cloud"]);
export type ProxyMode = z.infer<typeof ProxyMode>;

export const DEFAULT_LOCAL_AUDIT_PATH = "seal-audit.jsonl";

export const SealProxyConfig = z
  .object({
    mode: ProxyMode.optional(),
    seal: z
      .object({
        apiUrl: z.string().url(),
        apiKeyEnv: z.string().min(1).default("SEAL_API_KEY"),
      })
      .optional(),
    policies: z.record(z.string().trim().min(1).max(200), PolicyDefinition).optional(),
    auditPath: z.string().min(1).optional(),
    asyncMode: ProxyAsyncMode.optional(),
    port: z.number().int().min(1).max(65535).optional(),
    upstreams: z.array(ProxyUpstreamConfig).min(1),
  })
  // `mode` is inferred from what the config actually declares, so an existing cloud
  // config keeps working untouched and a local one never has to name a mode.
  .transform((config) => ({ ...config, mode: config.mode ?? (config.seal ? "cloud" : "local") }))
  .superRefine((config, ctx) => {
    if (config.mode === "cloud" && !config.seal) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seal"],
        message: 'mode "cloud" requires a `seal` block with apiUrl',
      });
    }
    if (config.mode === "local" && config.seal) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seal"],
        message: 'mode "local" must not declare a `seal` block — it never calls the API',
      });
    }
  });
export type SealProxyConfig = z.infer<typeof SealProxyConfig>;
export type SealProxyConfigInput = z.input<typeof SealProxyConfig>;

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
