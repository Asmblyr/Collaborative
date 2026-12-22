#!/usr/bin/env bash
set -euo pipefail
tags=("sha-${GITHUB_SHA}")
version="0.2.0-edge.${GITHUB_RUN_NUMBER}"
if [[ "$GITHUB_REF" == refs/heads/main ]]; then
  tags+=(edge)
elif [[ "$GITHUB_REF_NAME" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?$ ]]; then
  version="${GITHUB_REF_NAME#v}"
  tags+=("$version")
else
  echo "Release tags must use vMAJOR.MINOR.PATCH[-PRERELEASE]"
  exit 1
fi
owner="${GITHUB_REPOSITORY_OWNER,,}"
registry="ghcr.io/$owner"
trap 'docker logout ghcr.io; helm registry logout ghcr.io' EXIT
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "$GITHUB_ACTOR" --password-stdin
printf '%s' "$GHCR_TOKEN" | helm registry login ghcr.io --username "$GITHUB_ACTOR" --password-stdin
for component in core ui; do
  for tag in "${tags[@]}"; do
    image="$registry/quorum-$component:$tag"
    docker tag "asmblyr-quorum-$component:ci" "$image"
    docker push "$image"
    echo "Published: \`$image\`" >> "$GITHUB_STEP_SUMMARY"
  done
done
mkdir -p /tmp/quorum-chart
helm package deploy/helm/quorum --version "$version" --app-version "sha-$GITHUB_SHA" --destination /tmp/quorum-chart
node scripts/container/push-chart.mjs \
  "/tmp/quorum-chart/quorum-$version.tgz" \
  "ghcr.io" \
  "$owner/charts" \
  "quorum" \
  "$version"
echo "Chart: \`oci://$registry/charts/quorum --version $version\`" >> "$GITHUB_STEP_SUMMARY"
