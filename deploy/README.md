# Deploying Quorum

<!-- languages -->

[English](README.md) · [Русский](README.ru.md)

<!-- /languages -->

Production uses matching Core and UI images from one commit. Connect PostgreSQL 17+ and S3 separately. SDK, Kit, Contracts, and bundled plugins build from monorepo source without prior npm publication.

## Docker Compose

Build both targets from one checkout with the same build identifier:

```sh
docker build --target core --build-arg DEPLOYMENT_VERSION=local -t quorum-core:local .
docker build --target ui --build-arg DEPLOYMENT_VERSION=local -t quorum-ui:local .
```

Copy deploy/env.example to a private file outside the repository. Set DATABASE_URL, a random ASMBLYR_SETUP_TOKEN of at least 32 characters, the public AUTH_UI_URL origin, and SECRETS_LOCAL_KEY as described in [connections](../docs/features/connections.md). Configure S3 through admin settings or env; the bucket must already exist.

```sh
export ASMBLYR_CORE_IMAGE=quorum-core:local
export ASMBLYR_UI_IMAGE=quorum-ui:local
export ASMBLYR_ENV_FILE=/private/quorum.env
docker compose -f deploy/compose.yaml up -d --wait
```

Compose runs migrations in a short-lived Core process, then starts Core/UI. The default public address is `http://localhost:3000`, with /api. UI_PORT/BIND_ADDRESS control port publication. Point an external HTTPS reverse proxy to that port. AUTH_UI_URL must match the browser origin. Create the first administrator at /setup.

Core's public listener handles API and forwards pages to UI; Next does not proxy API. UI receives only internal CORE_URL and shared SESSION_COOKIE_PREFIX, without database, S3, or provider secrets. Set SESSION_COOKIE_PREFIX in Compose's environment if changing it. Pin both production images to the same release and their respective digests.

The optional Core `SESSION_COOKIE_DOMAIN` (`sessionCookieDomain` in Helm) shares the main browser session with explicitly trusted applications under one parent domain. The default is host-only. Use HTTPS and a registrable parent, never a public suffix; all receiving subdomains and their servers can obtain the credential. Keep distinct cookie names for independent native sessions. Other products must validate the Core session and map its exact subject to their own ACL; sharing a cookie name does not share account storage or administrator rights. Passkey/SSO challenge cookies remain host-only. A change of hostname requires one sign-in at the new origin; it does not invalidate existing database sessions. See [identity](../docs/features/identity.md).

`AUTH_UI_ALIASES` (comma-separated origins; Helm `publicUrlAliases`) redirects configured old hosts to `AUTH_UI_URL` before authentication. Route all alias paths, including pages, to Core's HTTP port. GET/HEAD preserve the original path and query with a temporary redirect. Mutations receive `421 CANONICAL_ORIGIN_REQUIRED`; API clients must use the canonical origin. Cookies and tokens are not copied to a new host, and forwarded host headers cannot select a redirect destination.

## Kubernetes and Helm

The [chart](helm/quorum) creates two Deployments, two ClusterIP Services, optional Ingress, an optional Core ServiceAccount, and a migration Job, all scoped to the release namespace. It creates no database, bucket, CRDs, cluster roles, ingress controller, or cert-manager.

Prepare the namespace and a quorum-core Secret with Core parameters from deploy/env.example. The Secret and external database must exist before Helm: migrations run as a pre-install/upgrade hook.

Example private values:

```yaml
publicUrl: https://admin.example.com
existingSecret: quorum-core
images:
  core:
    repository: ghcr.io/asmblyr/quorum-core
    digest: sha256:REPLACE_WITH_VERIFIED_CORE_DIGEST
  ui:
    repository: ghcr.io/asmblyr/quorum-ui
    digest: sha256:REPLACE_WITH_VERIFIED_UI_DIGEST
ingress:
  enabled: true
  className: your-ingress-class
  tlsSecretName: admin-tls
core:
  replicas: 1
ui:
  replicas: 1
```

```sh
helm upgrade --install quorum deploy/helm/quorum \
  --namespace quorum --values /private/quorum-values.yaml \
  --wait --timeout 10m
```

TLS Secrets also belong to the release namespace. Use ingress.annotations for controller-specific settings: assistant stream timeouts must cover OPENAI_API_TIMEOUT_MS, response buffering should be disabled, and body limits must match Core uploads. The chart uses ordinary Prefix paths without regex, rewrite-target, or snippets.

For an external Gateway, disable ingress and reproduce these routes:

| Prefix                                        | Target    |
| --------------------------------------------- | --------- |
| /api, /sign/sso, /connections/google/callback | Core:3001 |
| /oauth/interaction                            | UI:3000   |
| /oauth, including /oauth/complete/:uid        | Core:3001 |
| /                                             | UI:3000   |

Longest Prefix wins. OAuth interaction cookies are scoped to /oauth; consent and server completion use separate branches. UI server rendering forwards the user session to Core. Public callbacks and HTTPS origin remain on one domain.

CoreEnv holds nonsecret Core configuration. TRUST_PROXY is a comma-separated allowlist of trusted ingress addresses/CIDRs; forwarded IPs are untrusted by default. Use actual proxy addresses and restrict Core network access: trusting an entire network without NetworkPolicy enables client-IP spoofing. Private images use image.pullSecrets.

Mount OAuth signing keys and other Core files from precreated Secrets. Each key becomes a file under /run/secrets/&lt;name&gt;:

```yaml
coreSecretFiles:
  - name: oauth
    secretName: quorum-oauth
coreEnv:
  OAUTH_ISSUER_URL: https://admin.example.com/oauth
  OAUTH_KEYS_FILE: /run/secrets/oauth/keys.json
```

Here quorum-oauth contains keys.json. See [operations](../docs/development/operations.md) for key creation. Files mount read-only into Core/migrations, never UI. Roll out Core after env/key changes; replicas need identical settings. Compose can mount equivalent files with a private volumes override for Core/migrations.

For workload identity (such as OpenBao / Vault Transit Kubernetes auth, AWS IRSA, GCP WIF, or Yandex OIDC), configure `coreServiceAccount` and `coreProjectedTokens`:

```yaml
coreServiceAccount:
  create: true
  # name: "" # Defaults to <release>-quorum-core when create is true.
  annotations: {} # Optional cloud WIF/IRSA annotations.
coreProjectedTokens:
  - name: openbao
    audience: openbao
    expirationSeconds: 3600
```

`coreServiceAccount.create` defaults to `false` to preserve existing Vault/WIF subject bindings on upgrade. When enabled, the chart creates a dedicated `ServiceAccount` (`automountServiceAccountToken: false`; `name` cannot be `"default"`) and assigns it to Core (never UI). Non-empty `coreServiceAccount.annotations` require `coreServiceAccount.create: true`; roll out Core after changing ServiceAccount annotations (such as AWS EKS IRSA role ARNs) because Kubernetes admission webhooks inject them at Pod creation time.

Because migrations run as a `pre-install,pre-upgrade` hook before regular chart resources are created, a chart-managed `ServiceAccount` (`create: true`) is attached to the migration Job via Helm `lookup` only during live `helm upgrade` against the Kubernetes API once the ServiceAccount already exists in the release namespace — not during offline rendering (`helm template`, Argo CD, or `--dry-run=client`), where `lookup` is disabled and migrations keep using the namespace `default` ServiceAccount. If migrations require the dedicated ServiceAccount on the very first `helm install`, under Argo CD / `helm template` GitOps workflows, or under policies forbidding the `default` ServiceAccount (e.g. CIS 5.1.5), pre-create the `ServiceAccount` in the namespace and set `coreServiceAccount.create: false` with `coreServiceAccount.name: <sa>` so both Core and migrations use it immediately. `coreProjectedTokens` mounts audience-scoped projected ServiceAccount tokens read-only at `/var/run/secrets/quorum/<name>/token` into Core and migrations only, keeping `automountServiceAccountToken: false` and never exposing them to UI.

Core probes: /health for process liveness and /ready for database/migrations. UI /healthz is database-independent. Containers run nonroot, without service-account tokens, and with read-only root filesystems. Bounded emptyDir volumes hold temporary files/UI cache. Configure component resources independently.

## Replicas and upgrades

Core/UI default to one replica each. PostgreSQL shares sessions, credential limits, assistant daily/minute quotas, leases, cancellation requests, and prepared plugin forms across replicas. Active Core checks remote cancellation every 500 ms. Forms are owner-bound and expire after twenty minutes. Process-local limits additionally protect each Core. Custom plugins own their external effects and shared state.

An active response belongs to one connection. Stopping Core interrupts it; generation does not resume seamlessly on another replica. History remains and interrupted requests can be retried. Sticky sessions are unnecessary.

Both images share DEPLOYMENT_VERSION (commit SHA in CI). Next uses it to detect client/server mismatch, not for version-based routing or preserving old JavaScript during rollout. Strict zero-downtime UI upgrades need retained old assets or whole-release switching after readiness. Do not mix arbitrary Core/UI versions.

Back up PostgreSQL before upgrading. Migrations must remain compatible with old Core replicas still serving during rollout. Helm waits for migrations and stops on failure. Helm rollback does not roll back PostgreSQL. Uninstalling the release preserves external database, S3, and precreated Secrets.

## CI and registry

GitHub Actions checks code, builds two images, tests them against disposable PostgreSQL, and validates Helm. Successful main/release-tag workflows publish:

- ghcr.io/asmblyr/quorum-core
- ghcr.io/asmblyr/quorum-ui
- oci://ghcr.io/asmblyr/charts/quorum

Images use sha-&lt;commit&gt;, edge for main, and versions for v\* tags. Main charts use 0.3.1-edge.&lt;run-number&gt;; release charts use the Git-tag version. [GitHub Releases](https://github.com/Asmblyr/quorum/releases) lists artifact versions/digests.

Build unpublished changes locally and install the repository chart. CI does not deploy servers.

```sh
node scripts/test.mjs container-split quorum-core:local quorum-ui:local
node scripts/chart-check.mjs
```

Container checks create/remove disposable PostgreSQL and a Docker network.

## Compatibility and local development stack

The legacy app monolith target and deploy/compose.monolith.yaml remain for existing installations. Current CI publishes split images. Deploy/local/compose.yaml supplies a development stack with external PostgreSQL/MinIO services. MinIO uses AGPL.

Copy deploy/local/env.example to a private file, set secrets, then run:

```sh
docker compose --env-file /private/local.env -p asmblyr-local -f deploy/local/compose.yaml up -d --build --wait
```

Default address: `http://localhost:3300`. Stop with down without -v to retain data. See [operations](../docs/development/operations.md) for backups/recovery.

For Docker Desktop kind with separate images, PostgreSQL and a local ingress,
see [local Kubernetes](local/kubernetes/README.md).

Migration history is append-only. Existing extension metadata migrations and
tables remain in place when integration code is removed; upgrading does not
drop their data or enable an integration. Never delete applied migration files
from an existing installation.
