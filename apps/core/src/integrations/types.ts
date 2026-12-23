import type {
  EncryptionConnection,
  IntegrationValues,
} from "@asmblyr/quorum-contracts";
import type { Ciphertext } from "../secrets/cipher.js";
import { monitoringDefaults } from "../monitoring/defaults.js";

export interface IntegrationRow {
  id: number;
  revision: string;
  binding: string;
  updated_at?: Date;
  values: Partial<IntegrationValues>;
  secrets: Record<string, Ciphertext>;
}

export const initialValues: IntegrationValues = {
  monitoring: monitoringDefaults,
  google: { enabled: false, clientId: "", redirectUri: "" },
  storage: {
    enabled: false,
    provider: "s3",
    bucket: "",
    region: "",
    endpoint: "",
    serviceAccountId: "",
  },
  assistant: {
    enabled: false,
    baseURL: "https://api.openai.com/v1/",
    model: "",
    api: "responses",
    timeoutMs: 120000,
    maxOutputTokens: 4096,
    effort: "",
    thinking: null,
  },
  encryption: {
    provider: "local",
    keyId: "",
    serviceAccountId: "",
    transitMount: "",
    transitKey: "",
    transitNamespace: "",
    transitAuthMount: "",
    transitAuthRole: "",
  },
};

export function normalizeEncryption(
  value?: Partial<EncryptionConnection>,
): EncryptionConnection {
  const provider =
    value?.provider === "yandex-kms" || value?.provider === "openbao-transit"
      ? value.provider
      : "local";
  return {
    provider,
    keyId: value?.keyId ?? "",
    serviceAccountId: value?.serviceAccountId ?? "",
    transitMount: value?.transitMount ?? "",
    transitKey: value?.transitKey ?? "",
    transitNamespace: value?.transitNamespace ?? "",
    transitAuthMount: value?.transitAuthMount ?? "",
    transitAuthRole: value?.transitAuthRole ?? "",
  };
}

export function encryptionChanged(
  stored: Partial<EncryptionConnection> | undefined,
  effective: Partial<EncryptionConnection> | undefined,
): boolean {
  const current = normalizeEncryption(stored);
  const next = normalizeEncryption(effective);
  if (current.provider !== next.provider) {
    return true;
  }
  if (next.provider === "yandex-kms") {
    return (
      current.keyId !== next.keyId ||
      current.serviceAccountId !== next.serviceAccountId
    );
  }
  if (next.provider === "openbao-transit") {
    const currentMount = current.transitMount || "transit";
    const nextMount = next.transitMount || "transit";
    return (
      currentMount !== nextMount ||
      current.transitKey !== next.transitKey ||
      current.transitNamespace !== next.transitNamespace
    );
  }
  return false;
}

export function integrationError(code: string, statusCode = 400) {
  return Object.assign(new Error(code), { code, statusCode });
}
