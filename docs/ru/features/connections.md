<a id="connections-and-secret-protection"></a>

# Подключения и защита секретов

Суперпользователь управляет подключениями на `/admin/settings/integrations`.
Список открывает правую панель с безопасными параметрами, состоянием ключей,
проверкой соединения и включением/отключением. Изменения подхватываются ядром
без перезапуска, включая другие экземпляры, подключённые к той же базе.

[Sentry и мониторинг](monitoring.md) настраиваются отдельно на
`/admin/settings/monitoring`. DSN используют те же write-only secrets, revision,
локальное шифрование/Yandex KMS и приоритет env.

<a id="configuration-sources"></a>

## Источники настроек

Непустые параметры подключения в окружении Core имеют приоритет над настройками
админки. Вся соответствующая группа становится read-only: API также отклоняет
изменение с 409. Пустые примеры переменных не блокируют группу. Явное
`ASSISTANT_ENABLED=false` или `FILES_STORAGE=disabled` отключает подключение и
блокирует редактирование. Незавершённая env-конфигурация не дополняется
сохранёнными в админке ключами.
Изменение env-файла требует обычного перезапуска Core; изменения через админку
подхватываются автоматически.

API возвращает адрес API, модель, бакет, регион, источник и признаки наличия
ключей. URL с логином, паролем, query или fragment не допускаются. Секреты
write-only: пропуск сохраняет прежний ключ, `null` удаляет, пустая строка запрещена.
Параметры и секреты сохраняются при отключении подключения.

В read-only настройках S3 бакет, регион, endpoint и ID сервисного аккаунта можно
выделить или скопировать кнопкой рядом с полем. Ключи доступа не раскрываются и
не копируются; провайдер и включение подключения остаются недоступны для изменения.

`GET /settings/integrations`, `PUT /settings/integrations/:section` и
`POST /settings/integrations/:section/test` требуют активной человеческой сессии
superuser. `section`: `storage`, `assistant`, `encryption`. Изменение передаёт
текущую `revision`: устаревший или конкурентный запрос получает 409.
Делегированные `files/update` и `assistant/update` не дают доступа к ключам
подключений. Лимит проверки соединения — 12 запросов в минуту по правилам
credential rate limit.

<a id="files-and-assistant"></a>

## Файлы и ассистент

S3 поддерживает бакет, регион, HTTPS endpoint и отдельные access/secret/session
keys. Yandex Object Storage также поддерживает федеративный обмен OIDC → IAM
без постоянного S3-ключа: в админке задаются бакет и ID сервисного аккаунта,
на сервере — `YC_OIDC_TOKEN_FILE` с обновляемым projected token. Ранее
настроенные `FILES_YC_*` продолжают работать. Создание bucket, федерации,
сервисного аккаунта и IAM-политик выполняет оператор установки.

Проверка S3 выполняет HeadBucket и не загружает файлы. При наличии файлов
ядро запрещает смену местоположения хранилища; перенос файлов — отдельная
операция оператора. Отключение сохраняет метаданные, но загрузка и скачивание
байтов требуют включённого подключения.

AI-провайдер поддерживает OpenAI-compatible Responses и Chat Completions,
base URL, модель, лимит ответа, таймаут и поддерживаемые настройки reasoning /
thinking. API-ключ хранится зашифрованным. Проверка запрашивает `GET /models`
без генерации: она проверяет доступность этого endpoint, но не гарантирует
доступ к конкретной модели. Некоторые совместимые провайдеры не реализуют
список моделей. Инструкции и телеметрия остаются на странице AI-ассистента.

<a id="encryption"></a>

## Шифрование

Все обратимые секреты, сохранённые этими настройками админки, хранятся в
PostgreSQL как версионированный ciphertext. Пароли и session/access tokens
продолжают храниться в виде хешей; OAuth signing keys и env-секреты остаются
конфигурацией оператора.
Секреты OAuth-приложений и OAuth protocol payload сохраняют существующее
шифрование ключом из `OAUTH_KEYS_FILE`; новый провайдер относится к подключениям
S3/AI и не меняет действующие OAuth-сеансы.

| Режим                   | Настройки админки                                                             | Bootstrap на сервере                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Локальный               | Выбор локального провайдера                                                   | `SECRETS_LOCAL_KEY`: 32 случайных байта, base64url                                                          |
| Yandex KMS              | ID симметричного ключа и сервисного аккаунта                                  | `YC_OIDC_TOKEN_FILE`: projected OIDC token, федерация и права `kms.keys.encrypterDecrypter` на ключ         |
| OpenBao / Vault Transit | Имя ключа Transit, mount path (`transit`), опциональные namespace и роль auth | `SECRETS_TRANSIT_ADDR` (HTTPS) + auth (`kubernetes` projected JWT, `token-file`, `approle` или dev `token`) |

Локальный режим использует AES-256-GCM со случайным nonce и AAD, привязывающим
секрет к установке и полю. Yandex KMS и OpenBao / Vault Transit используют
native REST encrypt/decrypt с AAD (`associated_data` в Transit для
`aes256-gcm96`, не HKDF `context`) и краткоживущими токенами; ключ шифрования
не передаётся приложению. Размер одного секрета ограничен 8000 байт UTF-8.
Lockbox в этом механизме не участвует: KMS защищает ключом ciphertext в базе.

Смена провайдера или ключа KMS проверяет новый ключ, расшифровывает секреты
старым и шифрует новым в одной транзакции. Ошибка сохраняет прежнее состояние;
автоматического переключения на локальный ключ нет. Для защиты от потери
данных сначала смените провайдера в админке, затем при необходимости закрепите
его через `SECRETS_PROVIDER` и env-переменные провайдера
(`SECRETS_YC_KMS_KEY_ID` / `SECRETS_YC_SERVICE_ACCOUNT_ID` для Yandex KMS или
`SECRETS_TRANSIT_KEY` / `SECRETS_TRANSIT_MOUNT` / `SECRETS_TRANSIT_NAMESPACE` /
`SECRETS_TRANSIT_AUTH_MOUNT` / `SECRETS_TRANSIT_AUTH_ROLE` для OpenBao / Vault
Transit). Изменение env поверх несовместимого сохранённого провайдера блокирует
чтение секретов до восстановления согласованной настройки.

### Политика OpenBao / Vault Transit и Kubernetes auth

Создайте ключ Transit типа `aes256-gcm96` (тип по умолчанию) и выдайте Quorum
только операции `encrypt` и `decrypt` на этот ключ:

```hcl
path "transit/encrypt/quorum-secrets" {
  capabilities = ["update"]
}

path "transit/decrypt/quorum-secrets" {
  capabilities = ["update"]
}
```

В Kubernetes настройте выделенный ServiceAccount для Core через
`coreServiceAccount` и подключите projected ServiceAccount token в Core и
миграции (но не в UI) через `coreProjectedTokens` в Helm-чарте:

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

Привяжите роль Kubernetes auth в OpenBao (`quorum`) к выделенному ServiceAccount
Core (`<release>-quorum-core` по умолчанию при `coreServiceAccount.create: true`
или к заранее созданному `coreServiceAccount.name`), namespace и audience
(`openbao`) и назначьте ей политику выше. UI не получает этот ServiceAccount и
projected token. При `coreServiceAccount.create: true` Job миграций
(`pre-install,pre-upgrade`) подключает ServiceAccount через Helm `lookup` только
во время живого `helm upgrade` к Kubernetes API, когда он уже существует — но не
при офлайн-рендеринге (`helm template`, Argo CD, `--dry-run=client`). Если
выделенный ServiceAccount нужен миграциям уже на первом `helm install`, в
Argo CD / `helm template` или при политиках, запрещающих `default`
ServiceAccount (например, CIS 5.1.5), создайте ServiceAccount заранее и задайте
`coreServiceAccount.create: false` с `coreServiceAccount.name`. Quorum кэширует
client token, обновляет его до истечения lease и делает один повтор при `403`.
Для собственного CA кластера передайте bundle через `NODE_EXTRA_CA_CERTS`
(через `coreSecretFiles`).

Bootstrap-ключ не задаётся через админку. Его нельзя заменять случайным новым
значением поверх действующей установки: прежние ciphertext требуют прежнего
ключа. Резервная копия базы должна сопровождаться отдельной защищённой копией
локального ключа либо сохранённым доступом к прежним версиям ключа KMS.
После переноса в KMS старый локальный ключ может потребоваться для восстановления
старых резервных копий.

Сохранённые ciphertext и секреты не включаются в журналы изменений или ответы
API. Событие аудита содержит только раздел, провайдер и число ключей.
Настройки можно просмотреть даже при недоступности KMS; работа подключений
требует успешного получения их секретов. Уже созданные клиенты могут держать
расшифрованные ключи в памяти до смены конфигурации или остановки процесса.

См. [OpenBao Transit Secrets Engine](https://openbao.org/docs/secrets/transit/),
[Yandex Workload Identity Federation](https://yandex.cloud/ru/docs/iam/concepts/workload-identity)
и [KMS symmetric encryption](https://yandex.cloud/ru/docs/kms/concepts/symmetric-encryption).
