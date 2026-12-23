<a id="пакеты-sdk"></a>

# SDK packages

Four MIT packages are available on npm at version `0.3.0`:

| Package                     | Purpose                                                                    | Included files          |
| --------------------------- | -------------------------------------------------------------------------- | ----------------------- |
| `@asmblyr/quorum-contracts` | Shared wire contracts and translation catalogs                             | `src`, `locales`        |
| `@asmblyr/quorum-sdk`       | HTTP client, fluent queries, plugin consumer and isolated schema generator | `dist`                  |
| `@asmblyr/quorum-cli`       | `asm connect`, `generate`, `schema pull/check`                             | `src`                   |
| `@asmblyr/quorum-kit`       | Plugin authoring, model contracts, UI components and build command         | `dist`, `bin`, `styles` |

Each archive also includes package metadata, README and MIT license. Explicit
file allowlists exclude tests, local configuration and intermediate work.
Regular `0.x.y` releases publish under the default `latest` dist-tag; optional
prereleases (`-rc.N` / `-beta.N`) publish under `next` or `beta`.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm packages:check
```

The check leaves archives in ignored `.local-data/packages`, inspects contents and
installs them into a temporary project outside the workspace. Local archive
overrides resolve the locally packed Asmblyr dependencies; the real archive metadata
contains ordinary matching versions. It checks CLI generation, offline schema
verification, standard TypeScript compilation, fluent/plugin calls and Kit export
files. It does not contact an Asmblyr installation or publish anything. Registry
access is needed to install external dependencies. Verify CI runs this check.

A consumer can use:

```sh
npm install @asmblyr/quorum-sdk
npm install --save-dev @asmblyr/quorum-cli
npx asm connect --url https://quorum.example.test
npx asm generate
npx asm schema check --offline
```

For local package development, use workspace commands or the checked archives. See the
[CLI guide](cli-guide.md) for browser approval, CI credentials and generated files,
and the [SDK guide](sdk-guide.md) for runtime clients. Generated code needs ordinary
TypeScript; it does not require a custom compiler or build plugin.

<a id="публикация"></a>

## Release procedure

Publication is a separate maintainer action. Run repository checks and builds,
review the packed contents and publish `contracts`, then `sdk`/`kit`, then `cli`.
Keep all four versions in lockstep and refresh the lockfile before packing.
Regular SemVer releases (`X.Y.Z`) publish under `latest`; prereleases (`-rc.N` /
`-beta.N`) publish under `next` / `beta` so they never overwrite `latest`.

For automated npm releases, configure npm trusted publishing (OIDC) per package
for `Asmblyr/quorum` and `publish-packages.yml` (no long-lived `NPM_TOKEN`
secret required). With `id-token: write`, npm authenticates via OIDC and attaches
provenance attestations automatically. The manual `publish-packages.yml` workflow
runs checks, packs all four lockstep packages, and publishes in dependency order
from `main`; it never runs on a push or pull request. A partially successful
release cannot be rolled back automatically: published versions are immutable;
inspect npm before retrying. See
[npm trusted publishers](https://docs.npmjs.com/trusted-publishers/).
