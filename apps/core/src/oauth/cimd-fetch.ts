import type { LookupAddress } from "node:dns";
import { Resolver } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import {
  CIMD_MAX_BYTES,
  CIMD_TIMEOUT_MS,
  isBlockedCimdIp,
  parseCimdCacheTtl,
  parseCimdMetadata,
  validateCimdClientId,
  type ParsedCimdMetadata,
} from "./cimd.js";
import { DynamicClientError } from "./resource-uri.js";

const JSON_CONTENT_TYPE = /^application\/(?:[a-z0-9.+-]+\+)?json$/i;
const CIMD_MAX_HEADER_SIZE = 8192;

export type CimdDnsLookup = (
  hostname: string,
  signal?: AbortSignal,
) => Promise<LookupAddress[]>;

export interface CimdHttpResponse {
  status: number;
  contentType?: string;
  cacheControl?: string;
  contentLength?: number;
  body?: AsyncIterable<Buffer | Uint8Array> | Buffer | string;
}

export type CimdHttpRequester = (params: {
  url: URL;
  address: string;
  family: 4 | 6;
  headers: Record<string, string>;
  signal: AbortSignal;
}) => Promise<CimdHttpResponse>;

export type CimdFetcher = (
  url: URL,
  signal: AbortSignal,
) => Promise<CimdHttpResponse>;

export interface CimdFetchOptions {
  cimdFetch?: CimdFetcher;
  dnsLookup?: CimdDnsLookup;
  httpRequest?: CimdHttpRequester;
  timeoutMs?: number;
  maxBytes?: number;
}

/** Resolves A/AAAA via c-ares async sockets (never blocking the libuv threadpool). */
export async function resolveCimdDns(
  hostname: string,
  signal?: AbortSignal,
): Promise<LookupAddress[]> {
  if (signal?.aborted) {
    throw new Error("CIMD DNS resolution timed out");
  }

  const resolver = new Resolver({ timeout: CIMD_TIMEOUT_MS, tries: 1 });
  const onAbort = () => resolver.cancel();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const [ipv4Result, ipv6Result] = await Promise.allSettled([
      resolver.resolve4(hostname),
      resolver.resolve6(hostname),
    ]);
    if (signal?.aborted) {
      throw new Error("CIMD DNS resolution timed out");
    }

    const records: LookupAddress[] = [];
    if (ipv4Result.status === "fulfilled") {
      for (const address of ipv4Result.value) {
        records.push({ address, family: 4 });
      }
    }
    if (ipv6Result.status === "fulfilled") {
      for (const address of ipv6Result.value) {
        records.push({ address, family: 6 });
      }
    }

    if (!records.length) {
      throw new Error("CIMD hostname could not be resolved");
    }
    return records;
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

function defaultCimdHttpRequest(params: {
  url: URL;
  address: string;
  family: 4 | 6;
  headers: Record<string, string>;
  signal: AbortSignal;
}): Promise<CimdHttpResponse> {
  const hostname = params.url.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        protocol: "https:",
        hostname,
        port: 443,
        path: params.url.pathname,
        method: "GET",
        agent: false,
        maxHeaderSize: CIMD_MAX_HEADER_SIZE,
        headers: params.headers,
        servername: hostname,
        signal: params.signal,
        lookup: (_host, options, callback) => {
          if (typeof options === "object" && options.all) {
            callback(null, [
              { address: params.address, family: params.family },
            ]);
          } else {
            callback(null, params.address, params.family);
          }
        },
      },
      (res) => {
        const rawLength = res.headers["content-length"];
        const parsedLength =
          typeof rawLength === "string" && /^\d+$/.test(rawLength)
            ? Number(rawLength)
            : undefined;
        resolve({
          status: res.statusCode ?? 0,
          contentType:
            typeof res.headers["content-type"] === "string"
              ? res.headers["content-type"]
              : undefined,
          cacheControl:
            typeof res.headers["cache-control"] === "string"
              ? res.headers["cache-control"]
              : undefined,
          contentLength: parsedLength,
          body: res,
        });
      },
    );
    req.once("error", reject);
    req.end();
  });
}

function discardBody(body: CimdHttpResponse["body"]): void {
  if (!body || typeof body === "string" || Buffer.isBuffer(body)) {
    return;
  }
  const stream = body as { destroy?: () => void; resume?: () => void };
  if (typeof stream.destroy === "function") {
    stream.destroy();
  } else if (typeof stream.resume === "function") {
    stream.resume();
  }
}

async function readBoundedText(
  body: CimdHttpResponse["body"],
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  if (body === undefined) {
    throw new Error("Empty CIMD response");
  }
  if (typeof body === "string") {
    const size = Buffer.byteLength(body, "utf8");
    if (!size || size > maxBytes) {
      throw new Error("CIMD response exceeds size limit");
    }
    return body;
  }
  if (Buffer.isBuffer(body)) {
    if (!body.length || body.length > maxBytes) {
      throw new Error("CIMD response exceeds size limit");
    }
    return body.toString("utf8");
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body) {
    if (signal.aborted) {
      discardBody(body);
      throw new Error("CIMD fetch timed out");
    }
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      discardBody(body);
      throw new Error("CIMD response exceeds size limit");
    }
    chunks.push(buf);
  }
  if (total === 0) {
    throw new Error("Empty CIMD response");
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

async function resolveSafeTarget(
  hostname: string,
  lookup: CimdDnsLookup,
  signal: AbortSignal,
): Promise<{ address: string; family: 4 | 6 }> {
  const cleaned = hostname.replace(/^\[|\]$/g, "");
  if (isIP(cleaned) !== 0) {
    throw new Error("CIMD IP literals are not allowed");
  }

  const records = await lookup(cleaned, signal);
  if (!records.length) {
    throw new Error("CIMD hostname could not be resolved");
  }

  for (const record of records) {
    if (isBlockedCimdIp(record.address)) {
      throw new Error("CIMD hostname resolved to a blocked IP address");
    }
  }

  const selected = records[0];
  return {
    address: selected.address,
    family: selected.family === 6 ? 6 : 4,
  };
}

export async function fetchCimdDocument(
  clientId: string,
  options: CimdFetchOptions = {},
): Promise<ParsedCimdMetadata> {
  const url = validateCimdClientId(clientId);
  if (!url) {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "Invalid CIMD client_id URL",
    );
  }

  const timeoutMs = options.timeoutMs ?? CIMD_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? CIMD_MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response: CimdHttpResponse;
    if (options.cimdFetch) {
      response = await options.cimdFetch(url, controller.signal);
    } else {
      const dnsLookup: CimdDnsLookup = options.dnsLookup ?? resolveCimdDns;
      const httpRequest = options.httpRequest ?? defaultCimdHttpRequest;
      const target = await resolveSafeTarget(
        url.hostname,
        dnsLookup,
        controller.signal,
      );
      response = await httpRequest({
        url,
        address: target.address,
        family: target.family,
        headers: {
          accept: "application/json",
          "user-agent": "Quorum-OAuth-CIMD/1.0",
        },
        signal: controller.signal,
      });
    }

    if (response.status >= 300 && response.status < 400) {
      discardBody(response.body);
      throw new Error("CIMD redirects are not allowed");
    }

    if (response.status !== 200) {
      discardBody(response.body);
      throw new Error(`CIMD fetch failed with status ${response.status}`);
    }

    const mediaType = (response.contentType ?? "").split(";")[0].trim();
    if (!JSON_CONTENT_TYPE.test(mediaType)) {
      discardBody(response.body);
      throw new Error("CIMD response must have JSON content-type");
    }

    if (
      response.contentLength !== undefined &&
      response.contentLength > maxBytes
    ) {
      discardBody(response.body);
      throw new Error("CIMD response exceeds size limit");
    }

    const rawText = await readBoundedText(
      response.body,
      maxBytes,
      controller.signal,
    );
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "CIMD document is not valid JSON",
      );
    }

    const metadata = parseCimdMetadata(clientId, parsedJson);
    return {
      ...metadata,
      ttlSeconds: parseCimdCacheTtl(response.cacheControl),
    };
  } finally {
    clearTimeout(timer);
  }
}
