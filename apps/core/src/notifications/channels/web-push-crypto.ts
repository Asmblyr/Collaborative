import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  randomBytes,
  sign,
  verify,
} from "node:crypto";

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

export interface PushEncryptionKeys {
  p256dh: string;
  auth: string;
}

const RECORD_SIZE = 4096;
const MAX_PLAINTEXT_BYTES = 3993;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export function toBase64Url(input: Buffer | Uint8Array): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function fromBase64Url(input: string): Buffer {
  if (!input || !BASE64URL_PATTERN.test(input)) {
    throw new Error("Invalid base64url encoding");
  }
  const padded = input.padEnd(Math.ceil(input.length / 4) * 4, "=");
  return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export function validateP256PublicKey(base64UrlKey: string): Buffer {
  const bytes = fromBase64Url(base64UrlKey);
  if (bytes.length !== 65 || bytes[0] !== 0x04) {
    throw new Error("Expected 65-byte uncompressed P-256 public key");
  }
  return bytes;
}

export function validateAuthSecret(base64UrlAuth: string): Buffer {
  const bytes = fromBase64Url(base64UrlAuth);
  if (bytes.length !== 16) {
    throw new Error("Expected 16-byte Web Push auth secret");
  }
  return bytes;
}

export function validateVapidPrivateKey(base64UrlKey: string): Buffer {
  const bytes = fromBase64Url(base64UrlKey);
  if (bytes.length !== 32) {
    throw new Error("Expected 32-byte P-256 private key");
  }
  return bytes;
}

export function generateVapidKeys(): VapidKeyPair {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: toBase64Url(ecdh.getPublicKey()),
    privateKey: toBase64Url(ecdh.getPrivateKey()),
  };
}

/** Builds an RFC 8292 VAPID Authorization header using ES256 (P-256 ECDSA). */
export function createVapidAuthorizationHeader(options: {
  audience: string;
  subject: string;
  publicKey: string;
  privateKey: string;
  nowSeconds?: number;
  ttlSeconds?: number;
}): string {
  const pubBytes = validateP256PublicKey(options.publicKey);
  validateVapidPrivateKey(options.privateKey);
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp =
    now + Math.min(24 * 3600, Math.max(60, options.ttlSeconds ?? 12 * 3600));

  const header = toBase64Url(
    Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const claims = toBase64Url(
    Buffer.from(
      JSON.stringify({
        aud: options.audience,
        exp,
        sub: options.subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;

  const privateKeyObject = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(pubBytes.subarray(1, 33)),
      y: toBase64Url(pubBytes.subarray(33, 65)),
      d: options.privateKey,
    },
  });

  const signature = sign("sha256", Buffer.from(signingInput), {
    key: privateKeyObject,
    dsaEncoding: "ieee-p1363",
  });

  return `vapid t=${signingInput}.${toBase64Url(signature)}, k=${options.publicKey}`;
}

/** Verifies an RFC 8292 VAPID JWT against a raw uncompressed P-256 public key. */
export function verifyVapidJwt(jwt: string, publicKey: string): boolean {
  const parts = jwt.split(".");
  if (parts.length !== 3) {
    return false;
  }
  const pubBytes = validateP256PublicKey(publicKey);
  const publicKeyObject = createPublicKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(pubBytes.subarray(1, 33)),
      y: toBase64Url(pubBytes.subarray(33, 65)),
    },
  });
  return verify(
    "sha256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    { key: publicKeyObject, dsaEncoding: "ieee-p1363" },
    fromBase64Url(parts[2]),
  );
}

/**
 * Encrypts a Web Push payload using RFC 8291 (aes128gcm content encoding).
 * Optional salt/ephemeralPrivateKey support deterministic RFC test vectors.
 */
export function encryptWebPushPayload(
  plaintextInput: string | Buffer,
  keys: PushEncryptionKeys,
  deterministic?: { salt?: Buffer; serverPrivateKey?: Buffer },
): Buffer {
  const plaintext =
    typeof plaintextInput === "string"
      ? Buffer.from(plaintextInput, "utf8")
      : plaintextInput;
  if (plaintext.length > MAX_PLAINTEXT_BYTES) {
    throw new Error("Web Push payload exceeds maximum length");
  }

  const uaPublic = validateP256PublicKey(keys.p256dh);
  const authSecret = validateAuthSecret(keys.auth);
  const salt = deterministic?.salt ?? randomBytes(16);
  if (salt.length !== 16) {
    throw new Error("Expected 16-byte salt");
  }

  const serverEcdh = createECDH("prime256v1");
  if (deterministic?.serverPrivateKey) {
    serverEcdh.setPrivateKey(deterministic.serverPrivateKey);
  } else {
    serverEcdh.generateKeys();
  }
  const asPublic = serverEcdh.getPublicKey();
  const ecdhSecret = serverEcdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "ascii"),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync("sha256", ecdhSecret, authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: aes128gcm\0", "ascii"),
      16,
    ),
  );
  const nonce = Buffer.from(
    hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: nonce\0", "ascii"),
      12,
    ),
  );

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  const record = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(record), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([header, encrypted, tag]);
}

/** Decrypts an RFC 8291 aes128gcm payload (used for round-trip verification tests). */
export function decryptWebPushPayload(
  ciphertextBody: Buffer,
  uaPrivateKey: Buffer,
  authSecretBase64Url: string,
): Buffer {
  const salt = ciphertextBody.subarray(0, 16);
  const keyLen = ciphertextBody.readUInt8(20);
  const asPublic = ciphertextBody.subarray(21, 21 + keyLen);
  const body = ciphertextBody.subarray(21 + keyLen);
  const encrypted = body.subarray(0, body.length - 16);
  const tag = body.subarray(body.length - 16);

  const uaEcdh = createECDH("prime256v1");
  uaEcdh.setPrivateKey(uaPrivateKey);
  const uaPublic = uaEcdh.getPublicKey();
  const ecdhSecret = uaEcdh.computeSecret(asPublic);
  const authSecret = validateAuthSecret(authSecretBase64Url);

  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "ascii"),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync("sha256", ecdhSecret, authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: aes128gcm\0", "ascii"),
      16,
    ),
  );
  const nonce = Buffer.from(
    hkdfSync(
      "sha256",
      ikm,
      salt,
      Buffer.from("Content-Encoding: nonce\0", "ascii"),
      12,
    ),
  );

  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  let end = decrypted.length;
  while (end > 0 && decrypted[end - 1] === 0x00) {
    end -= 1;
  }
  if (end === 0 || decrypted[end - 1] !== 0x02) {
    throw new Error("Invalid RFC 8291 padding delimiter");
  }
  return decrypted.subarray(0, end - 1);
}
