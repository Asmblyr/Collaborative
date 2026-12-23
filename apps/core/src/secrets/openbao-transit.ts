import { SecretError, type Ciphertext, type SecretCipher } from "./cipher.js";
import {
  encodeTransitPath,
  normalizeTransitAddr,
  normalizeTransitKey,
  normalizeTransitNamespace,
  normalizeTransitPath,
  type OpenBaoTokenSource,
} from "./openbao-auth.js";

export interface OpenBaoTransitOptions {
  addr: string;
  mount?: string;
  key: string;
  namespace?: string;
}

const MAX_CIPHERTEXT_LENGTH = 24_000;
const MAX_PLAINTEXT_B64_LENGTH = 12_000;
const MAX_RESPONSE_LENGTH = 32_000;
const CIPHERTEXT_VERSION_PATTERN = /^vault:v([1-9]\d*):/;

function extractKeyVersion(
  ciphertext: string,
  responseVersion: unknown,
): string {
  if (
    typeof responseVersion === "number" &&
    Number.isInteger(responseVersion) &&
    responseVersion > 0
  ) {
    return String(responseVersion);
  }

  if (
    typeof responseVersion === "string" &&
    /^[1-9]\d*$/.test(responseVersion) &&
    responseVersion.length <= 128
  ) {
    return responseVersion;
  }

  const match = CIPHERTEXT_VERSION_PATTERN.exec(ciphertext);
  if (!match) {
    throw new SecretError();
  }

  return match[1];
}

/** Direct OpenBao / Vault Transit AEAD encryption; keys never leave the Transit engine. */
export function openbaoTransitCipher(
  options: OpenBaoTransitOptions,
  auth: OpenBaoTokenSource,
  exchange: typeof fetch = fetch,
): SecretCipher {
  const baseUrl = normalizeTransitAddr(options.addr);
  const mount = normalizeTransitPath(options.mount?.trim() || "transit");
  const key = normalizeTransitKey(options.key);
  const namespace = normalizeTransitNamespace(options.namespace);
  const keyId = namespace ? `${namespace}/${mount}/${key}` : `${mount}/${key}`;
  const encodedMount = encodeTransitPath(mount);
  const encodedKey = encodeURIComponent(key);

  async function request(
    operation: "encrypt" | "decrypt",
    body: Record<string, string>,
  ): Promise<Record<string, unknown>> {
    const url = `${baseUrl}/v1/${encodedMount}/${operation}/${encodedKey}`;
    const payload = JSON.stringify(body);

    const send = async () => {
      const headers: Record<string, string> = {
        "x-vault-token": await auth.getToken(),
        "content-type": "application/json",
      };
      if (namespace) {
        headers["x-vault-namespace"] = namespace;
      }

      return exchange(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers,
        body: payload,
      });
    };

    try {
      let response = await send();
      if (response.status === 403 && auth.canRefresh) {
        await response.body?.cancel();
        auth.invalidate();
        response = await send();
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new SecretError();
      }

      const text = await response.text();
      if (text.length > MAX_RESPONSE_LENGTH) {
        throw new SecretError();
      }

      const parsed = JSON.parse(text) as { data?: unknown };
      if (!parsed.data || typeof parsed.data !== "object") {
        throw new SecretError();
      }

      return parsed.data as Record<string, unknown>;
    } catch {
      throw new SecretError();
    }
  }

  return {
    async encrypt(value, context) {
      const data = await request("encrypt", {
        plaintext: Buffer.from(value, "utf8").toString("base64"),
        associated_data: Buffer.from(context, "utf8").toString("base64"),
      });

      const ciphertext = data.ciphertext;
      if (
        typeof ciphertext !== "string" ||
        !CIPHERTEXT_VERSION_PATTERN.test(ciphertext) ||
        ciphertext.length > MAX_CIPHERTEXT_LENGTH
      ) {
        throw new SecretError();
      }

      const keyVersion = extractKeyVersion(ciphertext, data.key_version);
      return {
        version: 1,
        provider: "openbao-transit",
        keyId,
        keyVersion,
        data: ciphertext,
      };
    },

    async decrypt(value: Ciphertext, context) {
      if (
        value.version !== 1 ||
        value.provider !== "openbao-transit" ||
        value.keyId !== keyId ||
        typeof value.data !== "string" ||
        !CIPHERTEXT_VERSION_PATTERN.test(value.data) ||
        value.data.length > MAX_CIPHERTEXT_LENGTH
      ) {
        throw new SecretError();
      }

      const data = await request("decrypt", {
        ciphertext: value.data,
        associated_data: Buffer.from(context, "utf8").toString("base64"),
      });

      const plaintext = data.plaintext;
      if (
        typeof plaintext !== "string" ||
        plaintext.length > MAX_PLAINTEXT_B64_LENGTH
      ) {
        throw new SecretError();
      }

      return Buffer.from(plaintext, "base64").toString("utf8");
    },
  };
}
