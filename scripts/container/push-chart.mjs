import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const OCI_MANIFEST_MEDIA_TYPE = "application/vnd.oci.image.manifest.v1+json";
const DEFAULT_RETRY_DELAYS_MS = [2000, 3000, 5000, 8000, 10000, 10000];
const REGISTRY_HOST_PATTERN = /^[a-z0-9.-]+(?::\d+)?$/;
const REPOSITORY_PATTERN = /^[a-z0-9._-]+(?:\/[a-z0-9._-]+)+$/;
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
const TAG_PATTERN = /^[A-Za-z0-9._-]+$/;
const TAG_NOT_FOUND_PATTERN =
  /failed to perform "Tag" on destination:\s*(sha256:[0-9a-f]{64}):\s*not found/i;

export function extractTagNotFoundDigest(output) {
  const match = TAG_NOT_FOUND_PATTERN.exec(output);
  if (!match) {
    return null;
  }

  return match[1].toLowerCase();
}

function assertValidReference({ registryHost, repository, digest, tag }) {
  if (!REGISTRY_HOST_PATTERN.test(registryHost)) {
    throw new Error(`Invalid OCI registry host: ${registryHost}`);
  }
  if (!REPOSITORY_PATTERN.test(repository)) {
    throw new Error(`Invalid OCI repository path: ${repository}`);
  }
  if (!DIGEST_PATTERN.test(digest)) {
    throw new Error(`Invalid OCI manifest digest: ${digest}`);
  }
  if (!TAG_PATTERN.test(tag)) {
    throw new Error(`Invalid OCI tag: ${tag}`);
  }
}

async function fetchRegistryToken({
  tokenUrl,
  service,
  repository,
  username,
  password,
  fetchImpl,
}) {
  const credentials = Buffer.from(`${username}:${password}`, "utf8").toString(
    "base64",
  );
  const url =
    `${tokenUrl}?service=${encodeURIComponent(service)}` +
    `&scope=repository:${repository}:pull,push`;
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Basic ${credentials}`,
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to obtain OCI registry token for ${repository} (HTTP ${response.status})`,
    );
  }

  const payload = await response.json();
  const bearerToken = payload.token || payload.access_token;
  if (typeof bearerToken !== "string" || bearerToken.length === 0) {
    throw new Error(`OCI registry token response for ${repository} was empty`);
  }

  return bearerToken;
}

async function fetchManifestWithRetry({
  registryBaseUrl,
  repository,
  digest,
  bearerToken,
  retryDelaysMs,
  fetchImpl,
  sleepImpl,
}) {
  const manifestUrl = `${registryBaseUrl}/v2/${repository}/manifests/${digest}`;

  for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
    const waitMs = retryDelaysMs[attempt];
    if (waitMs > 0) {
      await sleepImpl(waitMs);
    }

    const response = await fetchImpl(manifestUrl, {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        Accept: `${OCI_MANIFEST_MEDIA_TYPE}, application/vnd.docker.distribution.manifest.v2+json`,
      },
    });

    if (response.status === 404) {
      continue;
    }

    if (!response.ok) {
      throw new Error(
        `Failed to fetch uploaded chart manifest ${digest} (HTTP ${response.status})`,
      );
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const actualDigest = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    if (actualDigest !== digest) {
      throw new Error(
        `Uploaded chart manifest digest mismatch: expected ${digest}, got ${actualDigest}`,
      );
    }

    const rawContentType = response.headers.get("content-type") ?? "";
    const contentType =
      rawContentType.split(";")[0].trim() || OCI_MANIFEST_MEDIA_TYPE;

    return { bytes, contentType };
  }

  throw new Error(
    `Uploaded chart manifest ${digest} did not become readable on ${registryBaseUrl} after ${retryDelaysMs.length} retries`,
  );
}

export async function tagManifestWithRetry({
  registryHost,
  registryBaseUrl = `https://${registryHost}`,
  tokenUrl = `https://${registryHost}/token`,
  service = registryHost,
  repository,
  digest,
  tag,
  username,
  password,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  fetchImpl = fetch,
  sleepImpl = delay,
}) {
  assertValidReference({ registryHost, repository, digest, tag });

  if (!username || !password) {
    throw new Error(
      "GITHUB_ACTOR and GHCR_TOKEN are required to complete OCI manifest tagging",
    );
  }

  const bearerToken = await fetchRegistryToken({
    tokenUrl,
    service,
    repository,
    username,
    password,
    fetchImpl,
  });

  const { bytes, contentType } = await fetchManifestWithRetry({
    registryBaseUrl,
    repository,
    digest,
    bearerToken,
    retryDelaysMs,
    fetchImpl,
    sleepImpl,
  });

  const tagUrl = `${registryBaseUrl}/v2/${repository}/manifests/${tag}`;
  const putResponse = await fetchImpl(tagUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": contentType,
    },
    body: bytes,
  });

  if (!putResponse.ok) {
    throw new Error(
      `Failed to tag chart manifest ${repository}:${tag} (HTTP ${putResponse.status})`,
    );
  }

  const taggedDigest = putResponse.headers.get("docker-content-digest")?.trim();
  if (taggedDigest && taggedDigest !== digest) {
    throw new Error(
      `Tagged chart manifest digest mismatch: expected ${digest}, got ${taggedDigest}`,
    );
  }

  return { repository, tag, digest };
}

function runHelmPush(chartArchive, ociDestination) {
  return new Promise((resolve, reject) => {
    const child = spawn("helm", ["push", chartArchive, ociDestination], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      output += text;
      process.stdout.write(text);
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      output += text;
      process.stderr.write(text);
    });

    child.on("error", reject);
    child.on("close", (code, signal) => {
      resolve({ code: code ?? (signal ? 1 : 0), output });
    });
  });
}

async function main() {
  const [chartArchive, registryHost, namespace, chartName, version] =
    process.argv.slice(2);

  if (!chartArchive || !registryHost || !namespace || !chartName || !version) {
    throw new Error(
      "Usage: node scripts/container/push-chart.mjs <chart-tgz> <registry-host> <namespace> <chart-name> <version>",
    );
  }

  const ociDestination = `oci://${registryHost}/${namespace}`;
  const result = await runHelmPush(chartArchive, ociDestination);
  if (result.code === 0) {
    return;
  }

  // Helm v4 with oras-go < 2.7.1 uploads the manifest by digest and immediately
  // reads it back during Tag(), which can hit GHCR eventual consistency (404)
  // before the uploaded manifest is indexed (see oras-project/oras-go#1944).
  const digest = extractTagNotFoundDigest(result.output);
  if (!digest) {
    process.exitCode = result.code;
    return;
  }

  const repository = `${namespace}/${chartName}`;
  console.log(
    `Helm uploaded ${digest}, but ${registryHost} returned 404 on immediate Tag read-back. Retrying manifest fetch and applying tag ${version}...`,
  );

  await tagManifestWithRetry({
    registryHost,
    repository,
    digest,
    tag: version,
    username: (process.env.GITHUB_ACTOR ?? "").trim(),
    password: (process.env.GHCR_TOKEN ?? "").trim(),
  });

  console.log(`Pushed: ${registryHost}/${repository}:${version}`);
  console.log(`Digest: ${digest}`);
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  await main();
}
