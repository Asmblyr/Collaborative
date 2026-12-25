{{- define "quorum.name" -}}
{{- printf "%s-quorum" .Release.Name | trunc 48 | trimSuffix "-" -}}
{{- end -}}

{{- define "quorum.labels" -}}
app.kubernetes.io/name: quorum
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | quote }}
{{- end -}}

{{- define "quorum.image" -}}
{{- $image := index .root.Values.images .component -}}
{{- if $image.digest -}}
{{ printf "%s@%s" $image.repository $image.digest }}
{{- else -}}
{{ printf "%s:%s" $image.repository (required "Set image.tag or both images.*.digest to one verified release" .root.Values.image.tag) }}
{{- end -}}
{{- end -}}

{{- define "quorum.coreEnv" -}}
- name: AUTH_UI_URL
  value: {{ required "publicUrl is required" .Values.publicUrl | trimSuffix "/" | quote }}
- name: SESSION_COOKIE_PREFIX
  value: {{ .Values.sessionCookiePrefix | quote }}
- name: SESSION_COOKIE_DOMAIN
  value: {{ .Values.sessionCookieDomain | quote }}
- name: AUTH_UI_ALIASES
  value: {{ join "," .Values.publicUrlAliases | quote }}
- name: HOST
  value: "0.0.0.0"
- name: PORT
  value: "3001"
- name: PUBLIC_PORT
  value: ""
{{- range $key, $value := .Values.coreEnv }}
{{- if has $key (list "AUTH_UI_URL" "AUTH_UI_ALIASES" "SESSION_COOKIE_PREFIX" "SESSION_COOKIE_DOMAIN" "PORT" "HOST" "PUBLIC_PORT" "UI_URL" "NODE_ENV") }}
{{- fail (printf "%s is managed by the chart" $key) }}
{{- end }}
- name: {{ $key }}
  value: {{ $value | toString | quote }}
{{- end }}
{{- end -}}

{{- define "quorum.secretMounts" -}}
{{- range .Values.coreSecretFiles }}
- name: secret-{{ .name }}
  mountPath: /run/secrets/{{ .name }}
  readOnly: true
{{- end }}
{{- end -}}

{{- define "quorum.secretVolumes" -}}
{{- range .Values.coreSecretFiles }}
- name: secret-{{ .name }}
  secret:
    secretName: {{ .secretName | quote }}
    defaultMode: 0440
{{- end }}
{{- end -}}

{{- define "quorum.projectedTokenMounts" -}}
{{- range .Values.coreProjectedTokens }}
- name: token-{{ .name }}
  mountPath: /var/run/secrets/quorum/{{ .name }}
  readOnly: true
{{- end }}
{{- end -}}

{{- define "quorum.projectedTokenVolumes" -}}
{{- range .Values.coreProjectedTokens }}
- name: token-{{ .name }}
  projected:
    defaultMode: 0440
    sources:
      - serviceAccountToken:
          path: token
          {{- with .audience }}
          audience: {{ . | quote }}
          {{- end }}
          expirationSeconds: {{ .expirationSeconds | default 3600 }}
{{- end }}
{{- end -}}

{{- define "quorum.coreServiceAccountName" -}}
{{- $sa := .Values.coreServiceAccount | default dict -}}
{{- if $sa.name -}}
{{- $sa.name -}}
{{- else if $sa.create -}}
{{- printf "%s-core" (include "quorum.name" .) -}}
{{- end -}}
{{- end -}}

{{- define "quorum.migrateServiceAccountName" -}}
{{- $sa := .Values.coreServiceAccount | default dict -}}
{{- $saName := include "quorum.coreServiceAccountName" . -}}
{{- if $saName -}}
{{- if not $sa.create -}}
{{- $saName -}}
{{- else if (lookup "v1" "ServiceAccount" .Release.Namespace $saName) -}}
{{- $saName -}}
{{- end -}}
{{- end -}}
{{- end -}}
