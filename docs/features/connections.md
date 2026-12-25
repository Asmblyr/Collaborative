<a id="подключения-и-защита-секретов"></a>

# Connections and secret protection

Superusers manage connections at `/admin/settings/integrations`. Each list entry opens a side panel with safe parameters, key status, connection testing, and an enable switch. Core picks up changes without restart, including other instances using the same database.

[Sentry monitoring](./monitoring.md) has a separate page at `/admin/settings/monitoring`. DSNs use the same write-only secrets, revisions, local encryption/Yandex KMS, and environment priority.

<a id="источники-настроек"></a>

## Configuration sources

Nonempty Core environment parameters take precedence over admin settings. The entire corresponding group becomes read-only; the API rejects changes with 409. Empty example variables do not lock a group. Explicit `ASSISTANT_ENABLED=false` or `FILES_STORAGE=disabled` disables and locks that connection. Incomplete environment configuration is not supplemented with saved admin keys.

Environment changes require a Core restart. Admin changes apply automatically.

The API returns safe values such as API URL, model, bucket, region, source, and key-presence flags. URLs containing credentials, query strings, or fragments are rejected. Secrets are write-only: omission preserves the old value, `null` removes it, and an empty string is invalid. Disabling a connection retains its parameters and secrets.

Read-only S3 settings allow selecting/copying the bucket, region, endpoint, and service-account ID. Access keys cannot be revealed or copied; provider and enable switches remain locked.

`GET /settings/integrations`, `PUT /settings/integrations/:section`, and `POST /settings/integrations/:section/test` require an active human superuser. Sections are `storage`, `assistant`, and `encryption`. Updates supply the current `revision`; stale or concurrent requests return 409. Delegated files/update or assistant/update grants do not expose connection keys. Connection tests allow 12 requests per minute under the credential rate-limit rules.

<a id="фаилы-и-ассистент"></a>

## Files and assistant

S3 supports bucket, region, HTTPS endpoint, and separate access/secret/session keys. Yandex Object Storage also supports OIDC → IAM federation without a permanent S3 key: configure bucket and service-account ID in the admin, and `YC_OIDC_TOKEN_FILE` with a refreshed projected token on the server. Existing `FILES_YC_*` settings continue to work. Operators create the bucket, federation, service account, and IAM policies.

The S3 test runs HeadBucket without uploading files. Core prevents changing storage location while files exist; moving files is a separate operator task. Disabling storage preserves metadata, but uploading/downloading bytes requires an enabled connection.

The AI provider supports OpenAI-compatible Responses and Chat Completions, base URL, model, output limit, timeout, and supported reasoning/thinking settings. Its API key is encrypted. Testing calls `GET /models` without generating content. This checks endpoint availability, not access to a particular model; some compatible providers do not implement model listing. Instructions and telemetry remain on the Assistant page.

<a id="шифрование"></a>

## Encryption

Reversible secrets saved by these admin settings are stored in PostgreSQL as versioned ciphertext. Passwords and session/access tokens remain hashes. OAuth signing keys and environment secrets remain operator configuration.

OAuth application secrets and protocol payloads retain their existing encryption using `OAUTH_KEYS_FILE`. The connection-secret provider does not change active OAuth sessions.

| Mode                    | Admin configuration                                                   | Server bootstrap                                                                                            |
| ----------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Local                   | Select the local provider                                             | `SECRETS_LOCAL_KEY`: 32 random bytes, base64url                                                             |
| Yandex KMS              | Symmetric key and service-account IDs                                 | `YC_OIDC_TOKEN_FILE`: projected OIDC token, federation, and `kms.keys.encrypterDecrypter` on the key        |
| OpenBao / Vault Transit | Transit key name, mount path (`transit`), optional namespace and role | `SECRETS_TRANSIT_ADDR` (HTTPS) + auth (`kubernetes` projected JWT, `token-file`, `approle`, or dev `token`) |

Local encryption uses AES-256-GCM with a random nonce and AAD binding each secret to its installation and field. Yandex KMS and OpenBao / Vault Transit use native REST encrypt/decrypt with AAD (`associated_data` in Transit on `aes256-gcm96`, not HKDF `context`) and short-lived tokens; the encryption key never leaves KMS. Each secret is limited to 8000 UTF-8 bytes. Lockbox is not involved: KMS protects ciphertext stored in the database.

Changing provider or KMS key validates the new key, decrypts with the old one, and re-encrypts in one transaction. Failure preserves the previous state; there is no automatic fallback to the local key. Change provider in the admin first, then optionally lock it with `SECRETS_PROVIDER` and the provider-specific env variables (`SECRETS_YC_KMS_KEY_ID` / `SECRETS_YC_SERVICE_ACCOUNT_ID` for Yandex KMS, or `SECRETS_TRANSIT_KEY` / `SECRETS_TRANSIT_MOUNT` / `SECRETS_TRANSIT_NAMESPACE` / `SECRETS_TRANSIT_AUTH_MOUNT` / `SECRETS_TRANSIT_AUTH_ROLE` for OpenBao / Vault Transit). An incompatible environment override blocks secret reads until configuration is consistent again.

### OpenBao / Vault Transit policy and Kubernetes auth

Create a Transit `aes256-gcm96` key (the default type) and grant Quorum only `encrypt` and `decrypt` on that key:

```hcl
path "transit/encrypt/quorum-secrets" {
  capabilities = ["update"]
}

path "transit/decrypt/quorum-secrets" {
  capabilities = ["update"]
}
```

In Kubernetes, configure a dedicated Core ServiceAccount via `coreServiceAccount` and mount a projected ServiceAccount token into Core and migrations (never UI) via `coreProjectedTokens` in the Helm chart:

```yaml
coreServiceAccount:
  create: true
coreProjectedTokens:
  - name: openbao
    audience: openbao
    expirationSeconds: 3600
coreEnv:
  SECRETS_TRANSIT_ADDR: https://openbao-active.openbao.svc:8200
  SECRETS_TRANSIT_AUTH_METHOD: kubernetes
  SECRETS_TRANSIT_JWT_FILE: /var/run/secrets/quorum/openbao/token
```

Bind the OpenBao Kubernetes auth role (`quorum`) to Core's dedicated ServiceAccount (`<release>-quorum-core` by default when `coreServiceAccount.create: true`, or your pre-created `coreServiceAccount.name`), namespace, and audience (`openbao`), and attach the policy above. UI never receives this ServiceAccount or projected token. With `coreServiceAccount.create: true`, the `pre-install,pre-upgrade` migration Job attaches the ServiceAccount via Helm `lookup` only during live `helm upgrade` against the Kubernetes API once it exists — not during offline rendering (`helm template`, Argo CD, `--dry-run=client`). If migrations require the dedicated ServiceAccount on the first `helm install`, under Argo CD / `helm template` workflows, or under policies forbidding the `default` ServiceAccount (e.g. CIS 5.1.5), pre-create the ServiceAccount and set `coreServiceAccount.create: false` with `coreServiceAccount.name`. Quorum caches the client token, refreshes it before lease expiry, and retries once on `403`. For self-signed cluster TLS, pass the CA bundle through `NODE_EXTRA_CA_CERTS` (mounted via `coreSecretFiles`).

The bootstrap key is not set through the admin. Do not replace it with a random new value on an existing installation: old ciphertext requires the old key. Database backups need a separate protected copy of the local key or continued access to the relevant KMS key versions. After moving to KMS, the old local key may still be needed to restore older backups.

Neither secrets nor ciphertext appear in audit logs or API responses. Audit events contain only section, provider, and key count. Settings remain viewable while KMS is unavailable, but connections need successful secret retrieval. Existing clients may retain decrypted keys in memory until configuration changes or the process stops.

See [OpenBao Transit Secrets Engine](https://openbao.org/docs/secrets/transit/), [Yandex Workload Identity Federation](https://yandex.cloud/en/docs/iam/concepts/workload-identity), and [KMS symmetric encryption](https://yandex.cloud/en/docs/kms/concepts/symmetric-encryption).
