import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const chart = "deploy/helm/quorum";
const values = [
  "--set",
  "image.tag=verify",
  "--set",
  "publicUrl=https://admin.example.test",
  "--set",
  "existingSecret=private-core",
  "--set",
  "sessionCookieDomain=example.test",
  "--set",
  "publicUrlAliases[0]=http://legacy.example.test",
  "--set",
  "core.replicas=2",
  "--set",
  "ui.replicas=2",
  "--set",
  "ingress.tlsSecretName=admin-tls",
  "--set",
  "coreSecretFiles[0].name=oauth",
  "--set",
  "coreSecretFiles[0].secretName=private-oauth",
  "--set",
  "coreProjectedTokens[0].name=openbao",
  "--set",
  "coreProjectedTokens[0].audience=openbao",
];

const uiForbiddenPattern =
  /private-core|private-oauth|secret-oauth|token-openbao|\/var\/run\/secrets\/quorum\/openbao|DATABASE_URL|SECRETS_LOCAL_KEY|ASMBLYR_SETUP_TOKEN|SESSION_COOKIE_DOMAIN|envFrom|serviceAccountName|verify-quorum-core/;

const helm = (...args) =>
  execFileSync("helm", args, {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

const renderChart = (...extraArgs) => {
  const args = [...values, ...extraArgs];
  const lintOutput = helm("lint", chart, ...args);
  const yaml = helm("template", "verify", chart, ...args);
  const documents = yaml.split(/^---$/m);
  const deployments = documents.filter((entry) =>
    /kind: Deployment/.test(entry),
  );
  const serviceAccounts = documents.filter((entry) =>
    /kind: ServiceAccount/.test(entry),
  );

  return {
    lintOutput,
    yaml,
    documents,
    deployments,
    serviceAccounts,
    core: deployments.find((entry) => /name: verify-quorum-core/.test(entry)),
    ui: deployments.find((entry) => /name: verify-quorum-ui/.test(entry)),
    migration: documents.find((entry) => /kind: Job/.test(entry)),
    ingress: documents.find((entry) => /kind: Ingress/.test(entry)),
  };
};

const assertUiIsolation = (uiDocument, extraForbidden) => {
  assert.ok(uiDocument);
  assert.match(uiDocument, /automountServiceAccountToken: false/);
  assert.match(uiDocument, /readOnlyRootFilesystem: true/);

  const uiWithoutCoreUrl = uiDocument.replace(
    'value: "http://verify-quorum-core:3001"',
    "",
  );
  assert.doesNotMatch(uiWithoutCoreUrl, uiForbiddenPattern);

  if (extraForbidden) {
    assert.doesNotMatch(uiWithoutCoreUrl, extraForbidden);
  }
};

// Default configuration (coreServiceAccount.create=false, name="")
const baseline = renderChart();
console.log(baseline.lintOutput);

assert.equal(baseline.deployments.length, 2);
assert.equal(baseline.serviceAccounts.length, 0);
assert.ok(baseline.core);
assert.ok(baseline.migration);
assertUiIsolation(baseline.ui);
assert.doesNotMatch(baseline.core, /serviceAccountName/);
assert.doesNotMatch(baseline.migration, /serviceAccountName/);

assert.match(
  baseline.core,
  /name: SESSION_COOKIE_DOMAIN\s+value: "example.test"/,
);
assert.match(
  baseline.core,
  /name: AUTH_UI_ALIASES\s+value: "http:\/\/legacy.example.test"/,
);
assert.doesNotMatch(baseline.migration, /SESSION_COOKIE_DOMAIN/);

for (const document of [baseline.core, baseline.migration]) {
  assert.match(document, /mountPath: \/run\/secrets\/oauth/);
  assert.match(document, /secretName: "private-oauth"/);
  assert.match(document, /mountPath: \/var\/run\/secrets\/quorum\/openbao/);
  assert.match(document, /audience: "openbao"/);
  assert.match(document, /readOnly: true/);
  assert.match(document, /fsGroup: 1000/);
}

for (const deployment of baseline.deployments) {
  assert.match(deployment, /replicas: 2/);
  assert.match(deployment, /automountServiceAccountToken: false/);
  assert.match(deployment, /readOnlyRootFilesystem: true/);
}

assert.match(baseline.ingress, /host: "admin.example.test"/);
for (const path of [
  "/api",
  "/oauth",
  "/sign/sso",
  "/connections/google/callback",
]) {
  // Inspect the backend before the next path rather than just checking that a path exists.
  const route = baseline.ingress
    .split(`- path: ${path}\n`)[1]
    ?.split("- path:")[0];
  assert.match(route ?? "", /name: verify-quorum-core/);
}
assert.match(
  baseline.ingress
    .split("- path: /oauth/interaction\n")[1]
    ?.split("- path:")[0] ?? "",
  /name: verify-quorum-ui/,
);
assert.match(baseline.yaml, /helm.sh\/hook: pre-install,pre-upgrade/);

// Null coreServiceAccount (stripped by Helm CoalesceValues) renders safely with no SA
const nullSa = renderChart("--set", "coreServiceAccount=null");
assert.equal(nullSa.serviceAccounts.length, 0);
assert.doesNotMatch(nullSa.core, /serviceAccountName/);
assert.doesNotMatch(nullSa.migration, /serviceAccountName/);
assertUiIsolation(nullSa.ui);

// Dedicated Core ServiceAccount created by the chart with cloud workload-identity annotations
const createdSa = renderChart(
  "--set",
  "coreServiceAccount.create=true",
  "--set",
  "coreServiceAccount.annotations.eks\\.amazonaws\\.com/role-arn=arn:aws:iam::123456789012:role/quorum-core",
  "--set",
  "coreServiceAccount.annotations.iam\\.gke\\.io/gcp-service-account=quorum-core@example.iam.gserviceaccount.com",
);
assert.equal(createdSa.serviceAccounts.length, 1);
const [defaultCoreSa] = createdSa.serviceAccounts;
assert.match(defaultCoreSa, /^\s{2}name: "verify-quorum-core"$/m);
assert.match(defaultCoreSa, /app\.kubernetes\.io\/component: core/);
assert.match(defaultCoreSa, /automountServiceAccountToken: false/);
assert.doesNotMatch(defaultCoreSa, /helm\.sh\/hook/);
assert.match(
  defaultCoreSa,
  /eks\.amazonaws\.com\/role-arn: arn:aws:iam::123456789012:role\/quorum-core/,
);
assert.match(
  defaultCoreSa,
  /iam\.gke\.io\/gcp-service-account: quorum-core@example\.iam\.gserviceaccount\.com/,
);
assert.match(createdSa.core, /serviceAccountName: "verify-quorum-core"/);
assert.match(createdSa.core, /automountServiceAccountToken: false/);
assertUiIsolation(createdSa.ui, /eks\.amazonaws\.com|iam\.gke\.io/);
// Pre-install/pre-upgrade hook omits serviceAccountName when lookup is unavailable or SA is absent.
assert.doesNotMatch(createdSa.migration, /serviceAccountName/);

// Dedicated Core ServiceAccount created by the chart with a custom name
const customCreatedSa = renderChart(
  "--set",
  "coreServiceAccount.create=true",
  "--set",
  "coreServiceAccount.name=custom-core-sa",
);
assert.equal(customCreatedSa.serviceAccounts.length, 1);
assert.match(
  customCreatedSa.serviceAccounts[0],
  /^\s{2}name: "custom-core-sa"$/m,
);
assert.match(
  customCreatedSa.serviceAccounts[0],
  /automountServiceAccountToken: false/,
);
assert.doesNotMatch(customCreatedSa.serviceAccounts[0], /annotations:/);
assert.match(customCreatedSa.core, /serviceAccountName: "custom-core-sa"/);
assertUiIsolation(customCreatedSa.ui, /custom-core-sa/);
assert.doesNotMatch(customCreatedSa.migration, /serviceAccountName/);

// Numeric DNS-1123 ServiceAccount name and YAML-special annotation values stay quoted strings
const numericSa = renderChart(
  "--set",
  "coreServiceAccount.create=true",
  "--set-string",
  "coreServiceAccount.name=12345",
  "--set-string",
  "coreServiceAccount.annotations.bool-like=true",
  "--set-string",
  "coreServiceAccount.annotations.num-like=123",
  "--set-string",
  "coreServiceAccount.annotations.colon-like=a: b",
);
assert.equal(numericSa.serviceAccounts.length, 1);
const [quotedSa] = numericSa.serviceAccounts;
assert.match(quotedSa, /^\s{2}name: "12345"$/m);
assert.match(quotedSa, /bool-like: "true"/);
assert.match(quotedSa, /num-like: "123"/);
assert.match(quotedSa, /colon-like: ['"]a: b['"]/);
assert.match(numericSa.core, /serviceAccountName: "12345"/);
assertUiIsolation(numericSa.ui, /12345|bool-like|num-like|colon-like/);
assert.doesNotMatch(numericSa.migration, /serviceAccountName/);

// Pre-existing cluster ServiceAccount attached to both Core and migrations (never UI)
const existingSa = renderChart(
  "--set",
  "coreServiceAccount.create=false",
  "--set",
  "coreServiceAccount.name=existing-wif-sa",
);
assert.equal(existingSa.serviceAccounts.length, 0);
assert.match(existingSa.core, /serviceAccountName: "existing-wif-sa"/);
assert.match(existingSa.migration, /serviceAccountName: "existing-wif-sa"/);
assert.match(existingSa.migration, /automountServiceAccountToken: false/);
assertUiIsolation(existingSa.ui, /existing-wif-sa/);

// Invalid values rejected by values.schema.json and template assertions
const invalidCases = [
  ["--set", "core.replicas=0"],
  ["--set", "coreEnv.PUBLIC_PORT=3000"],
  ["--set", "coreEnv.SESSION_COOKIE_DOMAIN=other.test"],
  ["--set", "coreServiceAccount.name=UPPER_INVALID"],
  ["--set", "coreServiceAccount.name=bad/name"],
  ["--set", `coreServiceAccount.name=${"a".repeat(254)}`],
  ["--set", "coreServiceAccount.name=-bad"],
  ["--set", "coreServiceAccount.name=bad-"],
  ["--set", "coreServiceAccount.name=a..b"],
  ["--set", "coreServiceAccount.unknownField=true"],
  ["--set", "coreServiceAccount.annotations.count=123"],
  [
    "--set-json",
    'coreServiceAccount={"create":true,"annotations":{"":"empty-key"}}',
  ],
  ["--set", "coreServiceAccount.create=invalid"],
  ["--set-string", "coreServiceAccount.create=true"],
  [
    "--set",
    "coreServiceAccount.create=true",
    "--set",
    "coreServiceAccount.name=default",
  ],
  [
    "--set",
    "coreServiceAccount.annotations.eks\\.amazonaws\\.com/role-arn=arn:aws:iam::123456789012:role/quorum-core",
  ],
  // Defensive template guards still fail when schema validation is skipped.
  [
    "--skip-schema-validation",
    "--set",
    "coreServiceAccount.create=true",
    "--set",
    "coreServiceAccount.name=default",
  ],
  [
    "--skip-schema-validation",
    "--set",
    "coreServiceAccount.annotations.eks\\.amazonaws\\.com/role-arn=arn:aws:iam::123456789012:role/quorum-core",
  ],
];

for (const invalidArgs of invalidCases) {
  assert.throws(() =>
    helm("template", "invalid", chart, ...values, ...invalidArgs),
  );
}

console.log(
  "Chart routing, replicas, probes, secret isolation, service account isolation and invalid values: passed",
);
