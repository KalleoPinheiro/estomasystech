---
title: "Runbook de produção"
status: living
audience: [dev, ops, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2027-01-01
---

# Runbook de produção

Como manter no ar o EstomaSysTech com dado de saúde (LGPD). Alvo decidido pelo dono do
produto ([#206](https://github.com/KalleoPinheiro/estomasystech/issues/206), 2026-10-11): **VPS
Hetzner**, **uma réplica**, Traefik do Coolify na frente terminando TLS, fotos em volume local.
**No ar desde 2026-10-18**, no formato Dockerfile + Postgres gerenciado pelo Coolify (§ 0).
Desenvolvimento local fica em [`onboarding.md`](onboarding.md); erros conhecidos, em
[`troubleshooting.md`](troubleshooting.md).

## 0. Estado atual da produção (2027-01-01)

Fonte da verdade do que **está rodando**; o resto do runbook diz como montar e operar. O formato
`docker compose` das seções 2 e 5 continua suportado no repositório, mas **não é o que roda**.

A coluna **De onde vem** separa o que uma máquina conferiu do que foi informado ou é registro antigo. Ao atualizar uma
linha, atualize também a origem. *Integridade* é o passo *Verificar a integridade da produção* do *Release deploy*.

| Peça | Como está | De onde vem |
| --- | --- | --- |
| URL | `https://estomasystech.kalleopinheiro.com.br` (DNS no Registro.br, sem curinga) | fumaça, 2027-01-01 |
| Versão em produção | **`v0.19.1`** = commit `9e46128e`, publicada em 2027-01-01 pelo *Release deploy*. Rollback: `redeploy` para `ae18084c` (`v0.18.2`) | run [53147057044](https://github.com/KalleoPinheiro/estomasystech/actions/runs/53147057044) |
| Na `main`, sem publicar | nada que mude o app. A `v0.19.0` não foi publicada: parou no backup em 2026-12-31 (§ 0.1) e foi revertida pela fumaça em 2027-01-01, por changeset pendente na `main` (§ 3.1); saiu dentro da `v0.19.1` | runs [53041496150](https://github.com/KalleoPinheiro/estomasystech/actions/runs/53041496150) e [53140118676](https://github.com/KalleoPinheiro/estomasystech/actions/runs/53140118676) |
| Como se publica | workflow *Release deploy* com um clique do dono no *Environment* `producao` (§ 3.1). Auto Deploy do Coolify **desligado** | preflight do run da v0.19.1 |
| Servidor | Hetzner `ubuntu-8gb-fsn1-1` (Alemanha), Ubuntu 26.04 LTS, 8 GB de RAM, 4 GB de swap | registro de 2026-10-18 |
| Firewall | **Cloud Firewall da Hetzner** `firewall-1`: entrada só em 22, 80 e 443. O `ufw` do servidor está **inativo**, de propósito: porta publicada pelo Docker passa por fora dele (§ 2) | dono, 2026-12-31 |
| Orquestração | Coolify (2FA, registro fechado), GitHub App ligado ao repositório | registro de 2026-10-18 |
| Proxy | Traefik do Coolify, único na borda ([ADR-036](../adr/036-traefik-do-coolify-como-unico-proxy-de-entrada.md)); middlewares `rate-limit-app`, `rate-limit-strict` e `security-headers` (`@file`, sem CSP: o app usa nonce) | registro de 2026-10-18; TLS, HSTS e CSP na fumaça de 2027-01-01 |
| App | recurso "Dockerfile" (porta 3000), **uma réplica**; heap do build no `Dockerfile` | registro de 2026-10-18 |
| Banco | PostgreSQL 18 (`postgres:18-alpine`) gerenciado pelo Coolify, sem porta pública ([ADR-037](../adr/037-postgres-18-em-producao-e-alinhamento-do-dev.md)) | registro de 2026-10-18 |
| Papéis do banco | o app conecta como `estomasystech_login` (sem superusuário e sem `BYPASSRLS`); login, plataforma e jobs usam `estomasystech_sistema` (`BYPASSRLS`); o dono `estomasystech` só migra e faz backup (§ 4.1 a 4.7) | atributos: integridade, 2027-01-01; papel em uso pelo app: [incidente de 2026-11-17](incidentes/2026-11-17-release-v0-9-1-banco-velho.md) |
| Isolamento por clínica | RLS com `FORCE` nas 51 tabelas com política; nenhuma tabela com RLS sem política | integridade, 2027-01-01 |
| Cifra | 0 e-mails de login, nomes, telefones, CPFs e nascimentos em claro; 0 sem índice cego | integridade, 2027-01-01 |
| Migrações | 111 aplicadas, a última é a `0110`. O boot **não migra** (`ESTOMASYSTECH_MIGRATE_ON_BOOT=false`): quem migra é o *Release deploy*, com o dono do banco, antes de trocar a imagem (§ 4.9, [ADR-113](../adr/113-release-deploy-migra-antes-e-reverte-a-imagem.md)) | run da v0.19.1 (`SEM_PENDENCIAS`) |
| Variáveis | 13, só de runtime: `APP_URL`, `TRUSTED_PROXY_HOPS=1`, `AUTH_SECRET`, `DATA_ENCRYPTION_KEY`, `BLIND_INDEX_PEPPER`, `CRON_SECRET`, `DATABASE_URL`, `DATABASE_SYSTEM_URL`, `ESTOMASYSTECH_MIGRATE_ON_BOOT=false`, `RESEND_API_KEY`, `EMAIL_FROM`, `ALERT_EMAIL_TO`, `GLITCHTIP_DSN`. Não existem: `ESTOMASYSTECH_BOOTSTRAP_TOKEN` (removido depois do bootstrap), `GOOGLE_*` e `VIDAAS_*` (integrações ainda desligadas) | documentos; conferir a lista no Coolify na rotina mensal |
| Fotos | volume do Coolify em `/app/uploads`, em claro no disco ([ADR-015](../adr/015-servidor-sem-cifra-de-disco.md)) | registro de 2026-10-18 |
| Backup cifrado | `age`, banco e fotos, timer do host às 02:00 de São Paulo e antes de cada publicação; destino `r2:estomasystech-backups-age/prod` na UE (§ 5). Último com cópia externa provada pelo workflow: `20270101T143105Z` (§ 0.1) | run da v0.19.1 |
| Restauração testada | uma vez, em 2026-10-18, sem paciente nem foto. A próxima é a de janeiro (DEV-263, § 5.3) | § 5.3 |
| Jobs | Scheduled Tasks do Coolify, não crontab do host (§ 7) | registro de 2026-10-18 |
| Monitoramento | UptimeRobot em `/api/health/ready`, no painel do Coolify e no SSH; alertas do app por e-mail (§ 9) | registro de 2026-10-19 |
| GlitchTip | serviço do Coolify (6.0), sem domínio, interface só por túnel SSH (`127.0.0.1:8001` no host), retenção de 30 dias, cadastro aberto desligado (§ 9.5) | registro de 2026-10-19 |
| Homologação | não há staging desde 2026-12-19: validação logada em container efêmero ([ADR-124](../adr/124-eliminacao-do-ambiente-de-staging.md)) | `validacao-logada.yml` |
| Dados | 2 clínicas; paciente real ainda não liberado | contagem de 2026-11-17 |
| Não existe em produção | `docker-compose.glitchtip.yml`, `docker-compose.prod.yml`, `/etc/cron.d`, `/opt/estomasystech`, Caddy | registro de 2026-10-18 |

**Antes de cadastrar paciente real:** parecer jurídico e art. 33 para Resend e Google (DEV-17, no quadro do GitHub Projects; a
issue espelho #376 foi fechada por engano da sincronia em 2026-12-31, a pendência **continua aberta**) e a
restauração testada com foto (DEV-263).

### 0.1 Backup externo: o que parou e como foi corrigido (2026-12-31 e 2027-01-01)

- **Storage `r2-backups`, corrigido em 2026-12-31 (informado pelo dono):** o storage `r2-backups` apontava para o bucket e a jurisdição errados. Agora
  aponta para `estomasystech-backups-age` no endpoint da UE, com execução confirmada.
- **Backup cifrado, corrigido em 2027-01-01:** ele não lê o `r2-backups`. Usa `/etc/estomasystech/rclone.conf` e o
  `BACKUP_RCLONE_DEST` de `/etc/estomasystech/backup.env`, os mesmos do timer das 02:00. Às 22:26 de 2026-12-31 (São
  Paulo) o *Release deploy* parou em `BACKUP_FALHOU destino fora do servidor inacessível`, e a cópia das 02:00 de
  2027-01-01 também não saiu do servidor. O endpoint estava certo; o dono gravou um token novo e o backup voltou
  (`BACKUP_OK 20270101T130910Z`). A causa provável é o token antigo ter deixado de valer em 2026-12-31; não foi
  confirmada no painel.
- **Falta (dono):** recolocar no token novo o filtro de IP do servidor (§ 5.4) e apagar o token antigo.
- **Se voltar a falhar, confira no servidor** (nenhum comando mostra segredo):

  ```bash
  sudo rclone --config /etc/estomasystech/rclone.conf --retries 1 lsf --dirs-only r2:estomasystech-backups-age/prod
  sudo grep -E '^(endpoint|region|provider)' /etc/estomasystech/rclone.conf
  sudo grep -E '^(BACKUP_RCLONE_DEST|RCLONE_CONFIG)' /etc/estomasystech/backup.env
  sudo journalctl -u estomasystech-backup -n 20 --no-pager
  ```

  Decida pelo erro, não pelo sintoma:
  - **o primeiro comando lista as pastas:** o acesso ao R2 está bom e o token não é a causa. O motivo está no log do último
    comando (chave pública `age` ausente, container do banco com outro nome, volume não encontrado; códigos no § 5.1);
  - **`403`, `AccessDenied` ou `InvalidAccessKeyId`:** confira o filtro de IP do token e, se não for ele, troque o token
    ([roteiro, 4.4](backup-passo-a-passo.md#44-rcloneconf-pede-as-chaves-do-token-da-etapa-2));
  - **outro erro no primeiro comando:** confira o endpoint (precisa terminar em `.eu.r2.cloudflarestorage.com`) e o
    `BACKUP_RCLONE_DEST`.

  Consertado, rode `sudo systemctl start estomasystech-backup`, confira a pasta nova e só então dispare o *Release deploy*.
- **Se o `r2-backups` for o backup nativo do Coolify:** ele **não cifra** o dump, e por isso estava desligado desde
  2026-10-18 (§ 5). No bucket `estomasystech-backups-age` a trava de 30 dias impede apagar o que entrar em `prod/`.
  Decida se ele fica ligado; o backup que vale para restaurar é o cifrado.

## 1. Decisões

| Decidido (#206) | Valor |
| --- | --- |
| Hospedagem | VPS Hetzner com Coolify, 1 réplica. Decidido em #206 como `docker compose`; em produção virou Dockerfile + Postgres do Coolify (§ 0, ADR-036) |
| Fotos | volume `uploads` no servidor (`PHOTO_STORAGE` vazio) |
| RPO / RTO | 24 h / 4 h: backup diário cifrado do banco e das fotos, 30 dias fora do servidor, teste de restauração mensal (§ 5). Em produção desde 2026-10-18, com `age` e R2 na UE (ADR-040) |
| Operação e alertas | o dono da plataforma opera; alertas por e-mail ao operador pelo canal da plataforma (§ 9, [#212](https://github.com/KalleoPinheiro/estomasystech/issues/212)) |
| Observabilidade (#212) | `/api/health` e `/api/health/ready`, logs JSON com `requestId`, alertas por e-mail; GlitchTip ligado desde 2026-10-19 como serviço do Coolify (§ 9.5, [ADR-014](../adr/014-observabilidade-sem-pii.md)) |

**Transferência internacional (LGPD art. 33):** o servidor fica fora do Brasil (Alemanha, UE). A
base técnica está decidida no [ADR-018](../adr/018-transferencia-internacional-ue.md): destino na
UE, adequação recíproca Brasil ↔ UE como base e cláusulas-padrão da ANPD como reserva; o backup
sai cifrado (`age`) para um bucket R2 com jurisdição **UE** ([ADR-040](../adr/040-backup-cifrado-no-coolify-para-o-r2-na-ue.md)). **Pendência jurídica
(bloqueia cadastrar paciente real):** a conferência da adequação na fonte primária, o mecanismo
para Resend e Google Agenda (fora da UE) e a revisão jurídica dos cinco textos (aviso, TCLE, imagem, parceiro, direitos do titular; hoje `LEGAL_REVIEW_PENDING`, [ADR-030](../adr/030-textos-lgpd-ligados-sem-revisao-juridica.md)) e a ato da ANPD, na
[#216](https://github.com/KalleoPinheiro/estomasystech/issues/216). Exceção decidida pelo dono em 2027-01-02: o canal de
e-mail compartilhado pode ser ligado antes do parecer ([ADR-125](../adr/125-canal-de-email-compartilhado.md), adendo).

Decisões do dono em 2026-10-12 ([#313](https://github.com/KalleoPinheiro/estomasystech/issues/313),
`.specs/STATE.md` AD-033):

| Tema | Decisão | Onde entra |
| --- | --- | --- |
| Cópia fora do servidor | ~~Hetzner Storage Box~~ substituída em 2026-10-18 por **bucket R2 com jurisdição UE**, trava de objeto de 30 dias ([ADR-040](../adr/040-backup-cifrado-no-coolify-para-o-r2-na-ue.md)) | § 5 — `BACKUP_RCLONE_DEST` |
| Região | **Alemanha** (UE); vale também para a base legal da transferência internacional (#216) | § 2 |
| Cifra do disco | **Sem LUKS**: só os backups cifrados (`age`) e os campos cifrados ([ADR-006](../adr/006-chave-de-dados-clinicos.md)). As fotos ficam em claro no disco da VPS e o servidor volta sozinho após um reboot ([ADR-015](../adr/015-servidor-sem-cifra-de-disco.md)) | § 2 |
| E-mail do host (alertas do cron) | **`msmtp` pela porta 587 com o SMTP do Resend** (a porta 25 é bloqueada) | § 9.3 |
| Lembretes | **08:00 de São Paulo** (mantido) | § 7 |
| Uptime externo | **UptimeRobot**, checando `/api/health/ready` a cada 5 min, com alerta por e-mail | § 9.3 |
| GlitchTip | acesso **só por túnel SSH**; retenção de **30 dias** | § 9.5 |
| Limiares dos alertas | `10` (5xx) e `3` (falha de envio) em 15 min, mantidos; "falha de envio" = só erro do provedor | § 9.2 |
| Erro do navegador | **não capturar por ora** | § 9.5 |

## 2. Topologia e provisionamento

> **Formato `docker compose` (suportado, não é o que roda).** Esta seção e o § 5 descrevem a VPS
> montada à mão (`/opt/estomasystech`, `/etc/cron.d`, `msmtp`). A produção real usa Coolify (§ 0 e
> § 3). Os scripts de backup e restore do § 5 servem aos dois formatos (Coolify e compose).

| Peça | Configuração |
| --- | --- |
| Servidor | Ubuntu LTS (produção: 26.04, 8 GB). **4 GB de RAM** no mínimo: o build do Next usa até 4 GB de heap (`npm run build`), e cada login é um scrypt de ~128 MiB (#208), até 4 em paralelo |
| App + banco | `docker compose up -d --build`; o Postgres só no loopback (`127.0.0.1:5432`) |
| TLS | Traefik do Coolify ([ADR-036](../adr/036-traefik-do-coolify-como-unico-proxy-de-entrada.md)): certificado Let's Encrypt automático; [`docker-compose.prod.yml`](../../docker-compose.prod.yml) tira app e banco das portas do host |
| Região | Hetzner, Alemanha (UE) |
| Fotos | volume `uploads` (uma réplica). Mais de uma réplica exige bucket (`PHOTO_STORAGE=s3`) |
| Disco | **sem LUKS** ([ADR-015](../adr/015-servidor-sem-cifra-de-disco.md)): o servidor volta sozinho após um reboot; as fotos ficam em claro no volume, e o que protege são os backups `age`, os campos cifrados (ADR-006), o acesso SSH só por chave e o Cloud Firewall |
| Cron | `/etc/cron.d/estomasystech` do host (§ 7) |
| Fuso | a imagem define `TZ=America/Sao_Paulo`; o host pode ficar em UTC (as linhas do cron estão em UTC) |

Provisionamento, uma vez:

1. Crie o servidor na região da Alemanha, com chave SSH (sem senha) e um **Cloud Firewall** da Hetzner liberando só
   22 (de preferência restrito ao IP do operador), 80 e 443. Use o firewall da Hetzner, não o
   `ufw`: porta publicada pelo Docker passa por fora do `ufw`.
2. No host: usuário não-root com `sudo`, `PasswordAuthentication no` no SSH,
   `unattended-upgrades` ligado. Instale Docker Engine com o plugin compose (pela documentação
   oficial do Docker), `git`, `age` e `curl`.
3. DNS: registro `A`/`AAAA` do domínio apontando para o servidor (o Traefik precisa dele para emitir
   o certificado).
4. `git clone` do repositório em `/opt/estomasystech` e, ali, um `.env` com `chmod 600`, a partir do
   `.env.example`, contendo pelo menos:

   ```bash
   COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
   APP_URL=https://clinica.exemplo.com.br
   TRUSTED_PROXY_HOPS=1
   POSTGRES_PASSWORD=...      # openssl rand -hex 24
   AUTH_SECRET=...            # openssl rand -hex 32
   DATA_ENCRYPTION_KEY=...    # openssl rand -hex 32 — cópia no cofre (§ 6)
   BLIND_INDEX_PEPPER=...     # openssl rand -hex 32 — só runtime, cópia no cofre (§ 6); sem ela o app não sobe
   CRON_SECRET=...            # openssl rand -hex 24
   ESTOMASYSTECH_BOOTSTRAP_TOKEN=...  # só até o primeiro acesso (§ 8)
   RESEND_API_KEY=...         # canal da plataforma: convite do Super Admin e alertas (§ 9)
   EMAIL_FROM="EstomaSysTech <nao-responda@exemplo.com.br>"
   ALERT_EMAIL_TO=operador@exemplo.com.br
   ```

   Com `COMPOSE_FILE` no `.env`, todo `docker compose` rodado em `/opt/estomasystech` (inclusive
   pelos scripts de backup) já usa o override de produção. No Coolify o domínio é configurado no
   próprio recurso (§ 3); `APP_DOMAIN` não existe mais.
5. `docker compose up -d --build` e confira:
   `curl -fsS https://clinica.exemplo.com.br/api/health/ready` (`200` com banco e migrações `ok`).
6. Backup (§ 5), cron (§ 7), primeiro acesso (§ 8) e alertas (§ 9).

**Atualizar a versão:** `git pull`,
`sudo systemctl start estomasystech-backup` (rollback é restaurar, § 4) e
`docker compose up -d --build`. O app fica fora do ar só enquanto o container novo sobe e migra.

### Homologação e validação pré-release (ADR-124)

O ambiente permanente de staging na Vercel/Neon foi eliminado
([ADR-124](../adr/124-eliminacao-do-ambiente-de-staging.md), [`homologacao.md`](homologacao.md)).
A validação logada roda em container Docker efêmero do build de produção (`validacao-logada.yml`), e o
*Release deploy* exige build + E2E completo (3 shards) + validação logada efêmera no SHA exato antes do clique
do dono. Produção continua nesta VPS. Um banco de produção nunca é apontado para scripts locais ou de seed:
`APP_ENV` e `PRODUCTION_DB_HOSTS` recusam (fail-closed).

## 3. TLS, URL pública e proxy

- **Proxy de entrada: só o Traefik do Coolify** ([ADR-036](../adr/036-traefik-do-coolify-como-unico-proxy-de-entrada.md)).
  Ele já ocupa 80/443 e emite o certificado; nenhum outro proxy sobe no repositório. Dois formatos:
  - **Recomendado: Dockerfile + Postgres gerenciado.** No Coolify, recurso "Dockerfile" apontando
    para o repositório (porta 3000, domínio `estomasystech.kalleopinheiro.com.br`) e um recurso
    PostgreSQL 18 (`postgres:18-alpine`) do próprio Coolify (sem porta pública) com a `DATABASE_URL` interna no app.
  - **Compose** (`docker-compose.yml:docker-compose.prod.yml`): app e banco sem porta no host;
    o domínio entra na variável mágica `SERVICE_FQDN_APP_3000` do recurso.
- **Middlewares do Traefik** (arquivo `shared-middlewares.yaml` do proxy): `rate-limit-app`
  (média 20/s, rajada 60, por IP), `rate-limit-strict` (média 5/s, rajada 10) e `security-headers`
  (`frameDeny` e `nosniff`, redundante com o app). **Existir no arquivo não liga nada**: o recurso
  precisa referenciá-los nas labels. Em produção o recurso usa *Label management = Managed manually*
  (a label persiste entre deploys, mas mudanças de domínio ou porta no Coolify deixam de regenerar
  as labels: edite-as à mão) e o roteador https está com
  `traefik.http.routers.https-0-<id>.middlewares=gzip,0-<id>-noindex,rate-limit-app@file`
  (o `<id>` é o do recurso; o http segue `0-<id>-noindex,redirect-to-https`). Verificado em
  2026-10-19 com rajada de 300 requisições (60 em paralelo): antes 300/300 `200`; depois
  104/300 `429` em `/login` e 219/300 `429` em `/api/health`. Desde 2026-10-19 há um segundo roteador
  `strict-<id>` (`priority=100`, mesmo serviço e `certresolver`, middlewares `gzip,0-<id>-noindex,rate-limit-strict@file`)
  com a regra `Host(...) && (PathPrefix(/api/auth/login) || PathPrefix(/api/auth/forgot-password) || PathPrefix(/api/auth/set-password) || PathPrefix(/api/auth/mfa/verify) || PathPrefix(/api/portal/patient/appointments) || PathPrefix(/api/portal/patient/waitlist))`:
  login, recuperação e definição de senha, MFA e autoagendamento (5/s, rajada 10 por IP); o `/login` é só a página e fica no limite geral.
  Prova após o redeploy: 60 POST em `/api/auth/login` (30 em paralelo) deram 5 × `401` e 55 × `429`; `/api/health` seguiu no limite geral (138 × `200`, 162 × `429` em 300). Voltar atrás: remover as 7 linhas `strict-<id>` e redeploy. As labels `caddy_*`
  do Coolify são inertes com Traefik. O rate limit do app (`TRUSTED_PROXY_HOPS`) continua valendo.
- **Checklist de deploy no Coolify (Dockerfile)** — verificado contra o código em 2026-10-18:
  - *Imagem*: `Dockerfile` já roda como `nextjs` (não-root), `PORT=3000`, `HOSTNAME=0.0.0.0`,
    `HEALTHCHECK` em `/api/health` (liveness, sem banco) e `TZ`/`APP_TIMEZONE=America/Sao_Paulo`. O cliente recebe o mesmo fuso no build (`NEXT_PUBLIC_APP_TIMEZONE`, derivado de `APP_TIMEZONE`; ADR-073); sem variável nova obrigatória.
    No Coolify use a porta 3000 e, como verificação do recurso, `/api/health/ready`.
  - *Memória do build*: o `Dockerfile` define `ENV NODE_OPTIONS=--max-old-space-size=4096` no
    estágio `builder` (só nele; o `runner` não herda). O `--max-old-space-size` do script
    `npm run build` não alcança o processo filho do "Running TypeScript" do Next, que estourava
    memória (OOM) no primeiro deploy. Não é preciso variável de build no Coolify; se você criou
    `NODE_OPTIONS` como *Buildtime only* de contorno, pode apagá-la.
  - *Variáveis* (marque como secreto no Coolify): `DATABASE_URL`, `AUTH_SECRET`,
    `DATA_ENCRYPTION_KEY`, `CRON_SECRET`, `RESEND_API_KEY`, `ESTOMASYSTECH_BOOTSTRAP_TOKEN`;
    não secretas: `APP_URL=https://estomasystech.kalleopinheiro.com.br`, `EMAIL_FROM`,
    `ALERT_EMAIL_TO`, `TRUSTED_PROXY_HOPS=1`. Sem `AUTH_SECRET` tudo responde 503.
  - *Migrações*: com uma réplica, deixe o boot migrar (padrão, com advisory lock). A imagem
    standalone **não** traz `tsx`/`drizzle-kit`: `calendar:minimize`, `clinics:cnpj-review` e
    `db:portal-orphans` rodam de um checkout (`npm ci`) com `DATABASE_URL` alcançável. Como o
    banco do Coolify não tem porta pública, rode-os num container descartável na rede do Docker
    do Coolify (`docker run --rm --network <rede-do-banco> -v "$PWD":/w -w /w node:24-alpine
    sh -c 'npm ci && npm run calendar:minimize -- --confirmar'`) ou por túnel SSH.
  - *Cabeçalhos e CSP*: o app já envia HSTS, `X-Frame-Options`, `Referrer-Policy` etc.
    (`next.config.ts`) e a **CSP com nonce por requisição** (`src/proxy.ts`). O middleware
    `security-headers@file` não pode definir `Content-Security-Policy` (sobrescreveria o nonce e
    quebraria a página); duplicar os demais cabeçalhos é inofensivo.
  - *Cookies*: são `Secure`, `HttpOnly` e `SameSite=Lax` por `NODE_ENV=production`, independente de
    cabeçalho do proxy; basta o acesso ser por HTTPS, que o Traefik garante (HTTP responde `307` para
    HTTPS). Os cookies que expiram (logout, OAuth do Calendar, paciente representado) usam os mesmos
    atributos (`expiredCookieOptions`).
  - *Fotos*: sem bucket, monte um volume persistente do Coolify em `/app/uploads`.
  - *Healthcheck*: vale o `HEALTHCHECK` do `Dockerfile` (liveness em `/api/health`, sem banco); o
    healthcheck próprio do Coolify fica **desligado**. Quem checa o banco e as migrações é o
    `/api/health/ready`, pelo UptimeRobot e pelo alerta por e-mail (§ 9).
  - *Variável nova no Coolify*: nasce marcada como *Buildtime* por padrão. As do app são só
    *Runtime*; desmarque *Buildtime* ao criar (o build não precisa delas, e as marcadas assim entram como argumento de build).
  - *Campo de domínio*: o campo **Domains** do recurso mistura o seletor de protocolo e o host;
    confira que ficou `https://estomasystech.kalleopinheiro.com.br` (sem barra no fim, sem porta).
  - *Git*: o repositório não usa Git LFS nem submódulos; em *Configuration → Source*, deixe
    desligados "Use Git LFS" e "Include Git Submodules" (menos superfície no clone do deploy).
  - *Rótulo dos middlewares*: confira em *Configuration → General → Custom Labels* (ou na aba
    *Advanced*) o `traefik.http.routers.https-0-<id>.middlewares=gzip,0-<id>-noindex,rate-limit-app@file`
    e o roteador `strict-<id>` com `rate-limit-strict@file` (lidos do container em 2026-10-20). O
    `security-headers@file` **não** é referenciado de propósito: o app já envia esses cabeçalhos uma
    vez só e a CSP tem nonce ([ADR-045](../adr/045-borda-atras-do-traefik-app-dono-dos-cabecalhos.md)).
    Leia as labels reais com `docker inspect` (§ 9.6) e prove pela resposta.
- O cookie de sessão é `Secure` em produção: **login não funciona por HTTP** fora de `localhost`.
- `APP_URL` precisa ser `https://…` (compõe os links de convite/reset e o redirect da agenda).
- O app lê o IP do cliente contando `TRUSTED_PROXY_HOPS` saltos a partir do fim do
  `x-forwarded-for` (rate limit do login e da API). O Traefik acrescenta o IP de quem conectou
  ao fim da cadeia, então:
  - Traefik sozinho (o decidido, sem Cloudflare): `TRUSTED_PROXY_HOPS=1`. Provado em 2026-10-20:
    9 `POST /api/auth/login` com corpo `{}` e `x-forwarded-for` forjado diferente em cada um deram
    5 × `401` e 4 × `429` com a mensagem do app (`Muitas tentativas de login…`); com salto errado o
    limite por IP nunca dispararia. Repita sempre que mudar a topologia (ADR-045).
  - Cloudflare (proxy laranja) na frente do Traefik: o Traefik precisa confiar nas faixas de IP
    da Cloudflare (`forwardedHeaders.trustedIPs` no entrypoint, configuração do proxy do Coolify)
    para manter a cadeia; só então use `TRUSTED_PROXY_HOPS=2`. Sem isso o Traefik descarta o
    cabeçalho recebido e `2` junta todo mundo no mesmo balde `unknown`.
  - Valor maior que o número real de proxies deixa o cliente escolher o próprio IP; menor junta
    todo mundo no IP do proxy. O log `[config] Requisição sem x-forwarded-for` indica app exposto
    sem proxy.
- Não publique a porta do app no host: o `docker-compose.prod.yml` faz `ports: !reset []` no
  `app` (exige Docker Compose 2.24 ou mais novo).

### 3.1 Release e rollback com deploy manual

O deploy é **manual** (botão *Deploy* no Coolify): nada sobe sozinho por um push na `main`. Isso é
proposital enquanto as migrações não têm `down`
([ADR-039](../adr/039-deploy-manual-no-coolify-sem-down-de-migracao.md)).

> **Publicar com um clique ([ADR-095](../adr/095-automacao-do-fim-da-release-tag-backup-deploy-e-fumaca.md), #750 a #752, #851):**
> o workflow *Release deploy* faz backup, tag, deploy e fumaça com **uma única aprovação** do dono (o
> *Environment* `producao`). O roteiro manual abaixo continua valendo como reserva (ssh e painel do Coolify).

> **Classe 3 adiada para a release ([ADR-122](../adr/122-classe-3-de-produto-revisada-no-disparo-da-release.md)):**
> a classe 3 só de produto entra na `main` sem clique no PR e é revisada no resumo do *Release deploy*. No roteiro
> manual abaixo, **antes do backup, da migração ou do deploy**, o dono lê o mesmo resumo, gerado à mão com o juiz da
> última publicação aprovada (o SHA do último run do *Release deploy* com o `producao` verde): num worktree desse SHA,
> `npm ci --ignore-scripts` e `npx tsx scripts/release/resumo-release.ts --desde <esse SHA> --ate <SHA da tag> --repo
> KalleoPinheiro/estomasystech`. Sem esse resumo lido, não publique pelo caminho manual. O deploy manual não conta como
> publicação aprovada: o próximo *Release deploy* lista esses commits de novo.

> **Fluxo em transição ([ADR-097](../adr/097-fluxo-enxuto-ate-a-producao-com-portoes-deterministicos.md)):**
> o caminho até a produção será enxugado em fases (checks determinísticos, aprovação humana só em risco alto,
> `main` sem bypass). Nada muda neste roteiro até cada fase ser implementada e este texto, atualizado.

0. **Release pelo Actions (`release-deploy.yml`, ADR-095 e ADR-124), caminho único:** depois do merge do PR
   `chore(release): vX.Y.Z` na `main`, dispare *Release deploy* **da `main`** com `version` (X.Y.Z) e `rollback`.
   **Não pode haver na `main` changeset pendente que suba a versão** (`patch`, `minor` ou `major`): com ele o build
   anuncia a versão seguinte (ADR-066) e a fumaça reverteria a imagem (aconteceu em 2027-01-01). O `validar` recusa esse
   disparo antes do build, também no `dry_run`, e diz quais changesets sobem a versão. Se um entrou depois do PR da
   release, prepare outra versão. Changeset vazio (`--empty`) não muda a versão e não impede a publicação.
   O job `resumo-classe-3` lista as mudanças de classe 3 desde a última publicação aprovada (ADR-122). Em paralelo,
   para o **SHA exato** do disparo:
   - `validar` confere que o HEAD traz a versão em `package.json` e no `CHANGELOG.md`, faz o **build de produção**,
     roda o **E2E completo** (`playwright.prod.config.ts`) nos 3 shards, **ensaia a migração** num Postgres 18
     descartável (banco da tag anterior até esta versão, sem segredo) e **ensaia o rollback automático**;
   - `validacao-logada` sobe um **container Docker efêmero** da imagem de produção com Postgres 18 e massa fictícia
     e valida os 3 papéis nas 4 larguras (`360`, `390`, `768` e `1280`).
   Sem `validar` e `validacao-logada` verdes no SHA exato nada é publicado (`dry_run` exercita os dois e pula
   `producao`, sem exigir aprovação nem tocar produção). Em seguida o run espera o **clique do dono** no
   *Environment* `producao`; aprovado, o job `producao` confere que a `main` não avançou e, nesta ordem
   ([ADR-113](../adr/113-release-deploy-migra-antes-e-reverte-a-imagem.md)):
   registra a versão que está no ar (alvo do rollback) e prova que o token do Coolify consegue reverter;
   **detecta** as migrações pendentes (só leitura); **verifica a integridade da produção** (cifra, RLS e papéis, só
   leitura; qualquer `FALHA` para o job antes de escrever, veja abaixo); faz o **backup** no VPS (só segue com `BACKUP_OK`);
   **migra o banco com o dono** (§ 4.9; se falhar, o job para **antes** do deploy); **deploya** pela API do Coolify
   (`POST /api/v1/deploy`, espera `finished` e confere que o commit implantado é o SHA validado); roda a **fumaça**
   do § 9.6 com a versão; e só com a fumaça verde publica a **tag** e a Release (`release:publish`, idempotente).
   **Fumaça reprovada depois do deploy tenta reverter a imagem** para a versão anterior (o banco fica como está). Só
   vale o rollback confirmado: o run termina vermelho com `ROLLBACK AUTOMÁTICO EXECUTADO` quando o Coolify devolveu a
   imagem e a fumaça confirmou; se o Coolify estiver fora ou a fumaça seguir reprovando, o log traz `Depois do rollback…`
   ou `Recurso preso no SHA antigo` e a recuperação é manual (passos 5 e 6). Nada além da imagem é revertido.
   Qualquer outra falha para ali. Segredos do *Environment* `producao`: `VPS_SSH_KEY`
   (backup), `VPS_MIGRATE_SSH_KEY` (migração, § 4.9), `VPS_KNOWN_HOSTS`, `VPS_HOST`, `COOLIFY_URL`,
   `COOLIFY_TOKEN` (**read, write e deploy**) e `COOLIFY_APP_UUID`; `RELEASE_CUT_TOKEN` segue do repositório
   (rotação: § 6).
   **Verificação de integridade automática (passo *Verificar a integridade da produção*).** Antes do backup, o job
   manda as consultas de `scripts/release/integridade-producao.sql` ao comando `integridade` da chave de migração
   (`deploy/migrate/ci-migrate.sh`), que as roda como o dono numa transação `READ ONLY` terminada em `ROLLBACK`. São as
   linhas `sessao`, `cifra_email_login`, `cifra_paciente`, `cifra_responsavel`, `indice_cego_paciente`, `rls_*` e
   `papel_*` do script de verificação de integridade do dono. Qualquer `FALHA` (por exemplo `sem indice cego` ou
   `nascimento` diferente de `0`) **reprova o run antes de qualquer escrita**; `AVISO` só aparece. O resumo do job traz a
   tabela, só com contagens. Por isso **não é mais preciso rodar o script de integridade à mão antes do clique**: as
   conferências "antes do clique" abaixo agora são feitas pelo workflow, depois do clique e antes do backup. O `dry_run`
   não a roda (o job `validar` não tem segredo de produção, por desenho). O script manual segue útil para o que o
   workflow não cobre: hashes das migrações contra a imagem, isolamento como `estomasystech_login` e `pg_dump` completo.
   **Release que leva a cifra (v0.8.0 em diante):** antes do clique, confira no Coolify que
   `DATA_ENCRYPTION_KEY` e `BLIND_INDEX_PEPPER` estão no runtime (o app não sobe sem elas). Depois do deploy
   e do backup, `npm run data:reencrypt` pelo dono, repetido até "Nada pendente: tudo na chave atual."
   (o workflow não converte dados). A partir da migração `0074` (e-mail de login cifrado, [ADR-111](../adr/111-email-de-login-cifrado-com-indice-cego-global.md))
   o mesmo comando também converte `user_accounts_email`. Desde a `0091` (contração) o login acha a conta só pelo índice
   cego: a release que leva a `0091` exige `sem indice cego=0` na verificação de integridade antes do clique (conta sem
   hash não entra; se houver, `data:reencrypt` e validar à mão, SQL no cabeçalho da `0091`). A contagem, só leitura,
   no `psql` do banco de produção com um usuário que enxerga todas as contas (o dono; o RLS esconde linhas dos outros):
   `SELECT count(*) FILTER (WHERE email NOT LIKE 'v1.%') AS nao_cifrados, count(*) FILTER (WHERE email_hash IS NULL)
   AS sem_indice_cego FROM user_accounts WHERE anonymized_at IS NULL;` Esperado: `0` e `0` (é a linha
   `cifra_email_login` do script de verificação de integridade do dono). Se a contagem não zerar
   porque o `data:reencrypt` pulou a conta (e-mail que não normaliza, só o id no log), **não aprove o deploy** e trate a
   conta antes (ADR-111, "Contração feita").
   **Release que leva a 1ª etapa da contração do nascimento (ADR-096, "Contração do nascimento"):** o código deixa
   de ler `birth_date` em claro. Antes do clique, a mesma conferência de integridade precisa dar `nascimento=0` na
   linha `cifra_paciente` (`SELECT count(*) FROM patients WHERE birth_date IS NOT NULL;` esperado `0`). A tabela tem RLS
   com `FORCE`: o `0` só vale com um papel que a atravessa (o script do dono confere `super=t` ou `bypassrls=t`; à mão,
   `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;` antes). Se não der,
   rode `npm run data:reencrypt` com a versão em produção (ela ainda converte o nascimento) e confira de novo; com
   pendência, **não aprove o deploy**, porque o nascimento dessas linhas sumiria da ficha.
   **Release que leva a `0096` (2ª etapa da contração do nascimento):** a mesma conferência, `nascimento=0` na linha
   `cifra_paciente`, antes do clique. A migração apaga a coluna `birth_date`: o que ainda estivesse só nela se perde.
   Depois dela o rollback por redeploy só vale até a v0.13.0; tag anterior exige restaurar o backup.
   **Depois dessa conversão, voltar o código a uma versão anterior à `0074` trava o login:** aí o rollback é restaurar o
   backup. Da `v0.11.0` em diante o redeploy da tag basta, com ou sem a `0091`.
1. **Antes:** a tag `vX.Y.Z` criada, a `main` com o CI verde (E2E e mutação rodam no Actions,
   [ADR-098](../adr/098-e2e-e-mutacao-de-volta-ao-actions-sem-recibo.md)), e o
   `.specs/archive/handoff-2026.md` do lote escrito. Anote a versão em produção (aparece no rodapé da
   barra lateral e em *Deployments* do recurso, com o SHA) e as migrações novas do lote
   (`drizzle/*.sql`, ordem do § 4).
2. **Backup:** o timer das 02:00 (§ 5) cobre o dia; antes de um deploy com migração, rode o backup
   na hora (`sudo systemctl start estomasystech-backup.service`) e confira que terminou sem erro.
   Sem backup do mesmo dia, não deploye migração.
3. **Deploy:** *Deploy* no recurso do app. Com `ESTOMASYSTECH_MIGRATE_ON_BOOT` vazio o container novo migra no
   boot (advisory lock); com `false` (a configuração do RLS, § 4.5) **migre antes** pelo dono (`npm run db:migrate` com a URL do dono, § 4;
   o § 4.9 descreve só o caminho automático do workflow), senão o
   código novo sobe sobre o banco velho (v0.9.1). O `HEALTHCHECK` passa a `healthy`; o container antigo só sai depois. No mesmo boot o app grava a
   versão em `app_releases` ([ADR-066](../adr/066-versao-do-sistema-registrada-no-banco.md)); sem
   passo manual.
4. **Verificar:** `curl -fsS https://estomasystech.kalleopinheiro.com.br/api/health/ready` (`200`,
   `database` e `migrations` `ok`), a **versão no rodapé** (`GET /api/version`, com sessão, deve trazer a
   da tag) e a fumaça do § 9.6. Se o lote traz script manual (§ 4, § 7.2,
   § 7.3), rode-o agora, primeiro em simulação.
5. **Rollback sem migração nova:** *Deployments* → *Redeploy* do commit anterior. Rápido e seguro. A
   versão do rodapé é a **mais recente gravada** em `app_releases`: depois do redeploy, remova a linha
   da versão revertida (`DELETE FROM app_releases WHERE version = 'X.Y.Z';`, por `psql` no servidor)
   para o rodapé voltar à versão que está de fato no ar. O rollback por backup restaura a tabela e a
   versão volta junto.
6. **Rollback com migração nova:** redeploy do commit anterior **não** desfaz o esquema; só serve se
   a migração for aditiva (coluna, tabela ou índice novo, o caso quase sempre) e o código antigo
   ignorar o que foi adicionado. Do contrário, restaure o backup do passo 2 (perde o que foi escrito
   depois dele) ou escreva uma migração nova que desfaça a mudança. Decida **antes** do deploy qual
   dos dois vale para o lote.
7. **Depois:** apague do Coolify variável de contorno que sobrou e registre a versão e o commit no handoff.
8. **Fechar o lote (ADR-108 § 5):** com a versão conferida em produção, o agente que conduz a release fecha as issues da versão (label `vX.Y.Z`); a integração leva as EST para "Em produção". Remova `aguarda-operador` do que foi ativado. Nenhum script faz isso ainda (#835).

**Lições do primeiro deploy real (v0.8.0):**

- `VPS_KNOWN_HOSTS` colado com quebra de linha invalida a verificação do host; no servidor o sintoma é uma
  conexão `[preauth]` sem usuário. Cole a linha sem quebra (o script já remove CRLF e mostra o stderr do ssh).
- A API do Coolify devolve 403 se *Allowed IPs* estiver restrito, pois os runners do GitHub mudam de IP: deixe vazio.
- Re-disparar o *Release deploy* com a tag já existente funciona (a publicação da tag é idempotente).
- `npm run data:reencrypt` não roda de um checkout comum: precisa das variáveis do container do app e de um túnel
  até o Postgres privado. Passos que funcionaram:
  1. Liste os containers (`ssh vps sudo docker ps --format {{.Names}}`); o do app muda de nome a cada deploy.
  2. Leia `DATABASE_URL`, `DATABASE_SYSTEM_URL`, `DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY_PREVIOUS` (numa rotação) e `BLIND_INDEX_PEPPER` com `ssh vps sudo docker exec <container do app> printenv`, sem gravar em arquivo versionado.
  3. Abra um túnel `ssh -L <porta local livre>:<IP do container do Postgres>:5432 vps` e aponte o `DATABASE_URL` e o `DATABASE_SYSTEM_URL` para a porta local.
  4. Rode `npm run data:reencrypt` num clone descartável da tag, repetindo até «Nada pendente».
  Com porta local fixa e a pasta de desenvolvimento deu «password authentication failed»: use porta livre e clone limpo.

## 4. Migrações

> **Estado de hoje:** as etapas de RLS abaixo (§ 4.1 a 4.7) **já foram feitas** em produção, em 2026-11-17. Os trechos que
> dizem "enquanto a `DATABASE_URL` for do dono" ou "pelo boot-migrate" descrevem o caminho até lá e valem para uma
> instalação nova. Em produção quem migra é o *Release deploy* (§ 4.9).

- **Release deploy (padrão desde o [ADR-113](../adr/113-release-deploy-migra-antes-e-reverte-a-imagem.md)):** o
  workflow migra com o dono **antes** do deploy (§ 4.9), qualquer que seja `ESTOMASYSTECH_MIGRATE_ON_BOOT`.
- Deploy manual com a variável vazia: o app migra no boot com advisory lock. Uma réplica, então o deploy é:
  backup, *Deploy* no Coolify (§ 3.1), o container novo migra e sobe. No formato compose: backup e
  `docker compose up -d --build`. Com o app no papel restrito (§ 4.5) isso **não** migra: use o § 4.9.
- Para migrar como passo separado: `ESTOMASYSTECH_MIGRATE_ON_BOOT=false` e rodar
  `npm run db:migrate` de um checkout com `DATABASE_URL` alcançável. No Coolify o banco não tem
  porta pública: use o container descartável do § 3 (a imagem standalone não tem `drizzle-kit`).
### 4.1 RLS etapa 1: papéis do banco (#870, ADR-110)

A migração `0075` cria o papel de grupo `estomasystech_app` (sem login, sem dono, sem `BYPASSRLS`). **Não muda
nenhuma conexão**: o app segue com a `DATABASE_URL` de hoje. Conferência e preparo no servidor, um comando por linha
(sem aspas; senha pelo `\password`, nunca na linha de comando):

1. Abrir o psql do banco: `ssh -t vps sudo docker exec -it <container do banco> psql -U estomasystech -d estomasystech`
2. `\du` lista os papéis. Confirme que `estomasystech_app` existe e que a linha de `estomasystech` mostra se ele é
   `Superuser` ou `Bypass RLS` (se sim, o Postgres ignora qualquer política: a etapa 3 só protege com o papel novo).
3. `\dt` lista as tabelas com o dono (esperado: `estomasystech`).
4. Se o passo 2 não achou `estomasystech_app` (a migração avisa com `NOTICE` quando o papel que migra não pode criar
   papéis), entre como administrador (superusuário ou `CREATEROLE`) e crie: `CREATE ROLE estomasystech_app NOLOGIN;`.
   A migração já consta como aplicada e **não roda de novo**: reaplique o arquivo `drizzle/0075_rls-papel-aplicacao.sql`
   direto, com o mesmo papel dono das tabelas que migra o app (assim os privilégios por padrão valem para as tabelas
   que ele criar depois).
   Reaplique também `drizzle/0080_rls-leitura-migracoes-aplicadas.sql` com o mesmo papel dono: sem o papel, a `0080` pula o `GRANT EXECUTE` em `public.app__drizzle_migrations()`.
5. Opcional, só para deixar pronto (as etapas seguintes usam): `CREATE ROLE estomasystech_login LOGIN IN ROLE estomasystech_app;`
   e `\password estomasystech_login`; e, como superusuário, `CREATE ROLE estomasystech_sistema LOGIN BYPASSRLS IN ROLE estomasystech_app;`
   e `\password estomasystech_sistema`. Guarde as senhas no Coolify; não as aponte para o app ainda.

Rollback: `DROP OWNED BY estomasystech_app;` e `DROP ROLE estomasystech_app;` (apague antes os logins que herdam dele).
Não exige restaurar backup.

### 4.2 RLS etapa 2: `app.clinic_id` em toda unidade de trabalho (#871, ADR-110)

Sem migração e **sem ação obrigatória no servidor**: com a `DATABASE_URL` de hoje o app só passa a gravar
`app.clinic_id` em cada transação (ainda não há política que o leia). Efeito visível: cada consulta de uma
sessão de clínica roda dentro de uma transação curta (um `begin` e um `commit` a mais). Acompanhe a latência
depois do deploy; se piorar, o rollback é publicar a versão anterior.

Para o escopo de sistema (login, convite, plataforma, cron) usar o pool de sistema, e só quando o dono quiser,
na ordem (um comando por linha, sem aspas):

1. Conferir o dono das tabelas e se `estomasystech` é superusuário (§ 4.1, passos 1 a 3). Esta etapa vale igual
   com ele, mas as etapas 3 e 4 só protegem depois de a aplicação trocar de papel.
2. Criar o papel de sistema, como superusuário: `CREATE ROLE estomasystech_sistema LOGIN BYPASSRLS IN ROLE estomasystech_app;`
   e `\password estomasystech_sistema` (§ 4.1, passo 5).
3. No Coolify, definir `DATABASE_SYSTEM_URL=postgres://estomasystech_sistema:<senha>@<host do banco>:5432/estomasystech`
   (mesmos parâmetros TLS da `DATABASE_URL`) e redeployar. Sem a variável nada muda: o app usa a `DATABASE_URL`.
4. **Não** trocar a `DATABASE_URL` para o papel da aplicação ainda: o boot-migrate precisa de dono e o
   `/api/health/ready` lê o esquema `drizzle`, que o papel da aplicação não enxerga (pendência registrada no ADR-110).

Rollback: apagar `DATABASE_SYSTEM_URL` no Coolify e redeployar (o app volta ao pool único); código: publicar a
versão anterior. `DROP ROLE estomasystech_sistema;` limpa o papel.

### 4.3 RLS etapa 3: políticas em `supplies`, `partners` e `schedule_closures` (#872, ADR-110)

A migração `0076` liga a política `clinic_isolation` nas três tabelas e entra pelo boot-migrate, como as outras. **Sem ação
obrigatória no servidor.** Enquanto a `DATABASE_URL` for do dono das tabelas (`estomasystech`), o Postgres ignora a política:
o app se comporta como antes. A política só passa a filtrar quando a aplicação conectar com `estomasystech_login` (papel
que herda de `estomasystech_app`), o que **não** é feito por este PR.

Conferência opcional depois do deploy (psql do banco, § 4.1 passo 1; um comando por linha, sem aspas):

1. `\d+ partners` mostra `Policies: POLICY clinic_isolation` (idem `supplies` e `schedule_closures`).
2. `select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in (select tablename from pg_policies);`
   deve listar as três com `relrowsecurity` verdadeiro e `relforcerowsecurity` falso.

Para a etapa 3 valer de fato (depois, quando o dono quiser trocar de papel), nesta ordem:

1. `DATABASE_SYSTEM_URL` definida no Coolify (§ 4.2 passo 3), senão login, convite, plataforma e cron veem zero linhas nessas tabelas.
2. #889 resolvida (§ 4.5): a migração `0080` dá ao readiness uma leitura mínima das migrações e o boot-migrate é pulado com aviso com o papel da aplicação.
3. `ESTOMASYSTECH_MIGRATE_ON_BOOT=false` e migrar com `npm run db:migrate` usando a URL do dono.
4. Só então apontar a `DATABASE_URL` para `estomasystech_login`. Testar antes num ambiente local (`npm run ambiente:local`).

Rollback, instantâneo e sem backup: `ALTER TABLE supplies DISABLE ROW LEVEL SECURITY;` e o mesmo em `partners` e
`schedule_closures`. **Não** use `DROP POLICY` sozinho: com o RLS ligado e sem política o Postgres nega tudo ao papel da aplicação; remover a política só vale como limpeza, depois do `DISABLE`. Antes da `0083`, voltar a `DATABASE_URL` para o dono também desfaz o
efeito sem mexer no banco.

### 4.4 RLS etapa 4: políticas nas tabelas clínicas e financeiras (#873, ADR-110)

As migrações `0077` (`procedure_supplies` ganha `clinic_id`, com preenchimento a partir do procedimento), `0078` (29 tabelas
clínicas e operacionais) e `0079` (6 tabelas financeiras) entram pelo boot-migrate. **Sem ação obrigatória no servidor.** Como
na etapa 3, enquanto a `DATABASE_URL` for do dono das tabelas a política é ignorada e o app se comporta como antes. A `0077` é
**não aditiva** para o lint (preenche, `NOT NULL`, chave nova), mas o código anterior segue gravando kits (um gatilho completa a
coluna), então o rollback da versão não exige restaurar backup.

Conferência opcional depois do deploy (psql do banco, § 4.1 passo 1; um comando por linha, sem aspas):

1. `select count(*) from pg_policies where policyname = 'clinic_isolation';` deve dar 38.
2. `select count(*) from procedure_supplies where clinic_id is null;` deve dar 0 (a coluna é `NOT NULL`).
3. `select relname from pg_class where relkind = 'r' and relrowsecurity and relforcerowsecurity;` não deve listar nada (sem `FORCE`).

Para valer de fato, as mesmas condições da § 4.3 (`DATABASE_SYSTEM_URL`, #889 (resolvida, § 4.5), `ESTOMASYSTECH_MIGRATE_ON_BOOT=false`, só então a
`DATABASE_URL` do papel da aplicação, testando localmente antes). `user_accounts`, `google_accounts` e `audit_events` entram na § 4.6.

Rollback, por tabela e sem backup: `ALTER TABLE <tabela> DISABLE ROW LEVEL SECURITY;` (o SQL das migrações lista as tabelas; um
lote inteiro é o mesmo comando repetido). **Não** use `DROP POLICY` sozinho. Antes da `0083`, voltar a `DATABASE_URL` para o dono também desfaz o efeito; depois dela o dono também é filtrado e vale `NO FORCE` (§ 4.7).

### 4.5 Preparo da etapa 5: readiness e boot-migrate com o papel da aplicação (#889, ADR-110)

A migração `0080` cria a função `public.app__drizzle_migrations()` (só os carimbos das migrações, `EXECUTE` só para `estomasystech_app`) e o
`getDb()` passa a **pular o boot-migrate com aviso** quando a conexão não tem `CREATE` no banco (papel da aplicação). **Sem ação obrigatória no
servidor:** com a `DATABASE_URL` do dono nada muda (ele migra no boot e o readiness segue verde).

Ordem para trocar a `DATABASE_URL` para o papel da aplicação, só quando o dono quiser (ambiente local primeiro):

1. Deploy desta versão com a `DATABASE_URL` atual (aplica a `0080`). Confira, no psql do banco (§ 4.1 passo 1): `select count(*) from public.app__drizzle_migrations();` dá o número de migrações.
2. `DATABASE_SYSTEM_URL` definida (§ 4.2 passo 3) e o login do papel da aplicação criado (§ 4.1 passo 5).
3. Daí em diante migrar é passo separado, com a URL do **dono**: `ESTOMASYSTECH_MIGRATE_ON_BOOT=false` e `npm run db:migrate` (§ 4).
4. Trocar a `DATABASE_URL` para `estomasystech_login`, redeployar e conferir `/api/health/ready` (200). No log aparece `boot-migrate pulado`; é o esperado.

Se o readiness der 503 depois da troca com `migrations: pending`, falta migrar com a URL do dono (não é defeito do papel). Rollback: voltar a
`DATABASE_URL` para o dono. `DROP FUNCTION public.app__drizzle_migrations();` desfaz a função, mas o registro da `0080` permanece e `db:migrate` **não** a
recria (o readiness fica `pending`): para recriar, o dono executa o SQL da `0080` à mão no psql (é repetível).

- **Ordem das migrações 0050 e 0051.** O Drizzle só aplica migração com `when` maior que o da
  última aplicada. O `when` da `0051_job-runs` (#306) é maior que o da `0050_data-subject-requests`
  (#303). Por isso **nunca deploye um commit que tenha a 0051 sem a 0050**: se a 0051 rodar antes,
  o migrador pula a 0050 para sempre. Na `main` as duas já vêm juntas e na ordem certa, então o
  deploy normal (`main` inteira) está seguro; o risco é cherry-pick ou deploy de branch. Se
  acontecer, `/api/health/ready` responde `503` com `migrations: "pending"`; restaure o backup
  (§ 3.1 e § 5) e refaça o deploy pelo commit completo. Mesma regra para qualquer par de migrações
  geradas em branches paralelas: confira a ordem de `when` em `drizzle/meta/_journal.json`.
  `npm run check:migracao` confere isso (e se a migração é aditiva) antes do deploy: [`migracoes-aditivas.md`](migracoes-aditivas.md).
- **Rollback:** as migrações não têm `down`. Reverter é restaurar o backup tirado antes do deploy
  (§ 5) ou escrever uma migração nova que desfaça a mudança.
- **Atualizando de uma versão anterior à `0053`**: aplique **todas** as migrações `0053` a `0066`, em ordem,
  pelo commit completo da `main`; o boot as aplica sozinho (acima). Em produção isso já aconteceu
  no primeiro deploy (2026-10-18), então vale só para outra instalação ou para restaurar backup antigo. Resumo do que cada uma faz e
  onde está a regra:

  | Migração | Muda | Regra |
  | --- | --- | --- |
  | `0053`, `0054` | índices da trilha de auditoria; alerta do prazo dos direitos do titular | [Acesso](../domains/acesso/README.md), [Portal](../domains/portal/README.md) |
  | `0055` | quem registrou o consentimento em papel do parceiro | [Portal](../domains/portal/README.md) |
  | `0056` | `appointments.calendar_minimized_at` | § 7.2 |
  | `0057`, `0059` | e-mail de contato opcional (sem `NOT NULL` nem unicidade); responsável do paciente | [ADR-023](../adr/023-email-de-contato-do-paciente-e-login-do-portal.md), [ADR-024](../adr/024-responsavel-do-paciente.md) |
  | `0058` | motivo da suspensão da clínica | [Acesso](../domains/acesso/README.md) |
  | `0060` | CPF do paciente e do pagador (cifrado) | [ADR-025](../adr/025-cpf-no-recibo-e-protecao.md) |
  | `0061`, `0062` | conta de responsável no portal; revogação pelo paciente | [ADR-027](../adr/027-responsavel-acessa-portal-em-nome-do-paciente.md), [ADR-028](../adr/028-paciente-encerra-acesso-do-responsavel.md) |
  | `0063` | marca de CNPJ para correção | § 7.3, [ADR-029](../adr/029-cnpj-antigo-invalido-marcado-para-correcao.md) |
  | `0064` | encarregado por clínica e finalidade do consentimento | [ADR-030](../adr/030-textos-lgpd-ligados-sem-revisao-juridica.md) |
  | `0065`, `0066` | maioridade e quem assinou os termos (paciente e parceiro) | [ADR-032](../adr/032-paciente-menor-no-portal-pelo-representante-legal.md), [ADR-033](../adr/033-direitos-do-menor-pelo-representante-e-prazo-do-aceite.md) |

  Nenhuma apaga dado: quase todas só adicionam colunas, tabelas ou índices; a `0053` troca um
  índice e a `0057` deixa de exigir o e-mail do paciente (e a unicidade dele). Sem `down`: faça o
  backup (§ 5) antes. Depois
  do deploy, na ordem: `npm run db:portal-orphans`, `npm run data:reencrypt` (abaixo),
  `npm run calendar:minimize` (§ 7.2) e `npm run clinics:cnpj-review` (§ 7.3), cada um primeiro
  em simulação e depois com `--confirmar`. Pacientes e parceiros reaceitam o termo da versão
  nova e aceitam o de imagem no primeiro acesso ao portal.
- **Depois das migrações deste lote:**
  1. `npm run db:portal-orphans` — lista contas de portal que a migração `0040` não conseguiu
     vincular ao cadastro pelo e-mail ([#196](https://github.com/KalleoPinheiro/estomasystech/issues/196));
     recrie-as em */configuracoes* escolhendo o paciente/parceiro.
  2. `npm run data:reencrypt` — § 6.

### 4.6 RLS, lote de identidade e auditoria: `user_accounts`, `google_accounts` e `audit_events` (#894, ADR-110)

A migração `0081` liga a política `clinic_isolation` nas três tabelas e entra pelo boot-migrate. **Sem ação obrigatória no servidor e sem mudança de
código**: enquanto a `DATABASE_URL` for do dono das tabelas a política é ignorada e o app se comporta como antes. Linha sem empresa (super_admin, evento de
plataforma, Google do sistema) só o papel de sistema enxerga; login, convite, recuperação de senha, segundo fator, OAuth sem sessão e a auditoria de login
já passam pelo pool de sistema (`DATABASE_SYSTEM_URL`).

Conferência opcional depois do deploy (psql do banco, § 4.1 passo 1; um comando por linha, sem aspas):

1. `select count(*) from pg_policies where policyname = 'clinic_isolation';` deve dar 41 (38 das etapas 3 e 4 mais as três).
2. `select relname from pg_class where relkind = 'r' and relrowsecurity and relforcerowsecurity;` não deve listar nada (sem `FORCE`).

**Vai no próximo deploy:** só a migração `0081` (e, junto, tudo o que já estava na `main`). **Antes de trocar a `DATABASE_URL` para o papel da aplicação**
(mesmas condições da § 4.3, agora com o login dependendo delas): `DATABASE_SYSTEM_URL` definida e testada, senão o login responde "credenciais inválidas"
para todos (o pool de sistema cairia no da aplicação e veria zero contas); depois, em validação local, entrar com os três papéis e recuperar uma senha.

Rollback, por tabela e sem backup: `ALTER TABLE user_accounts DISABLE ROW LEVEL SECURITY;` (idem `google_accounts` e `audit_events`). **Não** use
`DROP POLICY` sozinho. Antes da `0083`, voltar a `DATABASE_URL` para o dono também desfaz o efeito; depois dela o dono também é filtrado e vale `NO FORCE` (§ 4.7). A etapa 5 (`FORCE`, § 4.7) fecha a série.

### 4.7 RLS etapa 5: políticas nas tabelas sem `clinic_id` e FORCE (#874, ADR-110)

As migrações `0082` (política em `clinics`, `auth_tokens`, `user_mfa`, `mfa_recovery_codes`) e `0083` (`FORCE ROW LEVEL SECURITY` nas 45 tabelas) entram pelo boot-migrate ou por `db:migrate`.
**Com FORCE o dono da tabela também é filtrado.** Quem ignora a política é só superusuário e `BYPASSRLS`. Por isso a ordem abaixo é obrigatória; fora dela a aplicação pode passar a ver zero linhas.

**Antes (psql do banco, § 4.1 passo 1; um comando por linha, sem aspas):**

1. Com que usuário a aplicação conecta: `select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user;` rodado com a `DATABASE_URL` atual. Se `rolsuper` for `t`, o FORCE não muda nada para a aplicação (e não protege nada) até a troca do passo 3.
2. O usuário do backup (§ 5, o `POSTGRES_USER` do container) precisa ser superusuário ou `BYPASSRLS`: `select rolsuper, rolbypassrls from pg_roles where rolname = <usuario>;` (`rolsuper` ou `rolbypassrls` `t`). Senão o `pg_dump` falha alto depois da `0083`. Não use `--enable-row-security`.
3. Estados das etapas anteriores prontos (§ 4.1 a 4.6): papel da aplicação e login criados, `DATABASE_SYSTEM_URL` definida e testada, `0080` conferida.
4. **A `DATABASE_URL` já está no login da aplicação** (§ 4.5 passo 4), com `ESTOMASYSTECH_MIGRATE_ON_BOOT=false`. Só então aplique a `0082` e a `0083`.

**Aplicar:** deploy desta versão (o boot pula a migração, é o esperado) e, em seguida, `npm run db:migrate` com a URL do **dono** (§ 4). Não troque a ordem: migrar com a aplicação ainda no dono comum a deixa cega.

**Depois do deploy:**

1. `select count(*) from pg_policies where policyname = 'clinic_isolation';` dá 45.
2. `select relname from pg_class where relkind = 'r' and relrowsecurity and not relforcerowsecurity;` não lista nada.
3. Entrar no app com os três papéis, abrir agenda e ficha, recuperar uma senha e conferir `/api/health/ready` (200).
4. Rodar um backup de teste (`sudo systemctl start estomasystech-backup.service`) e ver `BACKUP_OK`.

**Scripts de operação** (`data:reencrypt`, `admin:recover`, `db:portal-orphans`, o seed) usam a conexão de sistema: rode com `DATABASE_SYSTEM_URL` definida (o login `estomasystech_sistema`, `BYPASSRLS`). Sem ela caem no pool de `DATABASE_URL`, que com o papel da aplicação ou com o dono sob FORCE enxerga zero linhas (o script termina sem fazer nada, não corrompe; o `data:reencrypt` sai com erro). Migração de dado futura, que leia ou grave linhas: o papel de sistema não enxerga o esquema `drizzle` e o dono é filtrado; na janela da migração o superusuário roda `ALTER ROLE <dono> BYPASSRLS;` e, ao terminar, `ALTER ROLE <dono> NOBYPASSRLS;`. Sem `GRANT` novo.

**Rollback**, instantâneo e sem backup. Desligar o FORCE em todas as tabelas (o dono ou superusuário, no psql):

```sql
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relforcerowsecurity
  LOOP EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t); END LOOP;
END $$;
```

O registro da `0083` permanece (o migrador não a reaplica sozinho); para religar, **não** reuse o laço (ele só seleciona tabelas já forçadas): use este, que parte das tabelas com a política:

```sql
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT DISTINCT tablename FROM pg_policies WHERE schemaname = 'public' AND policyname = 'clinic_isolation'
  LOOP EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t); END LOOP;
END $$;
```

Ou repita as instruções de `drizzle/0083_rls-force.sql`. Para desfazer também a política das quatro tabelas novas: `ALTER TABLE <clinics|auth_tokens|user_mfa|mfa_recovery_codes> DISABLE ROW LEVEL SECURITY;` (não use `DROP POLICY` sozinho). Voltar a `DATABASE_URL` para um superusuário também desfaz o efeito para a aplicação.

### 4.8 Login restrito da aplicação em `DATABASE_APP_URL` (#874, ADR-110 — histórico/referência)

> **Nota (ADR-124):** a staging na Vercel/Neon foi eliminada; a variável `DATABASE_APP_URL` continua suportada no
> runtime caso o operador utilize um banco gerenciado em que `DATABASE_URL` não seja editável.

Quando `DATABASE_APP_URL` está definida e não vazia, o runtime da aplicação (`getDb`) usa `DATABASE_APP_URL` no lugar
de `DATABASE_URL` (produção no Coolify e o ambiente local não mudam sem ela). A conexão de sistema segue em
`DATABASE_SYSTEM_URL`.

**Senha: só letras e números.** Símbolo na senha quebra a URL de conexão (foi a causa da falha de 2026-11-17). Defina
com `ALTER ROLE <login> PASSWORD '<texto>';`.

**Comprovado em Postgres 16 local** (dono com `BYPASSRLS` e sem superusuário, `estomasystech_app` já existente,
`estomasystech_sistema` com `BYPASSRLS`, login novo sem `BYPASSRLS` em `estomasystech_app`): `drizzle-kit migrate` e o
seed passam com o dono; `/api/health/ready` responde `database ok, migrations ok` com o login; o login não tem `CREATE`
no banco nem no esquema `public`; com a aplicação servindo como o login, admin, atendente e profissional entram, a
lista de pacientes traz só a clínica da sessão e o paciente da clínica vizinha responde 404.

### 4.9 Migração pelo Release deploy e rollback automático da imagem (ADR-113)

Origem: a publicação da v0.9.1 subiu o código novo com o banco na v0.8.0 (readiness 503, `42501` e `42703`) porque
nada migrava com o dono. Agora o *Release deploy* migra **antes** de trocar o container e reverte a imagem se a
fumaça reprovar. **Preparo único do dono, antes do próximo disparo** (sem ele o workflow para antes do backup):

1. 💻 Gere uma chave **só para migrar** (separada da do backup): `ssh-keygen -t ed25519 -C estomasystech-ci-migrate -f ./ci-migrate-key`
   (Enter duas vezes na senha, para ficar sem frase). Guarde a privada no cofre e apague o arquivo só depois do passo 6 (criar o segredo).
2. 🖥️ No VPS, instale o comando forçado e o sudoers, a partir de um checkout da `main`:
   - `sudo install -d -m 0755 /opt/estomasystech-migrate`
   - `sudo install -m 0755 -o root -g root deploy/migrate/ci-migrate.sh /opt/estomasystech-migrate/ci-migrate.sh`
   - Toda mudança em `deploy/migrate/ci-migrate.sh` exige repetir **só** esta linha do `install` (o sudoers e a chave não
     mudam). Desde o comando `integridade`, sem a reinstalação o passo *Verificar a integridade da produção* reprova com
     "o VPS ainda tem o ci-migrate.sh antigo".
   - `sudo visudo -cf deploy/migrate/estomasystech-ci-migrate.sudoers`
   - `sudo install -m 0440 -o root -g root deploy/migrate/estomasystech-ci-migrate.sudoers /etc/sudoers.d/estomasystech-ci-migrate`
3. 🖥️ Diga ao script qual é o container do Postgres (`sudo docker ps --format {{.Names}}`; é o do banco do app, § 3):
   crie `/etc/estomasystech/migrate.env` (modo 0600, dono root) com a linha `CI_MIGRATE_DB_CONTAINER=<nome do container>`.
   `CI_MIGRATE_DB_USER` e `CI_MIGRATE_DB_NAME` valem `estomasystech` por padrão (o dono das tabelas).
4. 🖥️ Autorize a chave pública, **acrescentando** uma linha ao `authorized_keys` do `estoma-ci` (a da chave de backup
   continua): `restrict,command="sudo /opt/estomasystech-migrate/ci-migrate.sh" <CHAVE_PUBLICA>`.
5. 💻 Prove o canal: `ssh -i ./ci-migrate-key -o IdentitiesOnly=yes estoma-ci@<host> estado` imprime linhas `D <número>`
   (e `F <número>` se a `0080` já está no banco) e termina em `ESTADO_OK`. Qualquer outro comando é recusado.
6. 💻 GitHub, *Environment* `producao`: crie o segredo `VPS_MIGRATE_SSH_KEY` (a chave privada inteira).
7. 💻 Coolify: o token de `COOLIFY_TOKEN` precisa das habilidades **read, write e deploy** (write é o que permite
   reverter). O workflow prova isso antes do backup, sem mudar nada (PATCH com o valor atual).
8. 💻 Coolify: **desligue Auto Deploy** no app (Configurações avançadas). Ligado, todo merge na `main` implanta o código
   sozinho, antes de qualquer migração: foi como a produção ficou com código novo e banco velho. O preflight lê
   `is_auto_deploy_enabled` pela API e **reprova** se estiver ligado; se a API não informar o campo, só avisa, e a
   conferência no painel fica por sua conta. Depois de desligar, publicar só pelo *Release deploy*.

**O que o workflow faz** (`scripts/release/migrar-producao.sh`, `ci-migrate.sh`, `rollback-coolify.sh`):

- Lê `drizzle.__drizzle_migrations` e `public.app__drizzle_migrations()` como o dono e calcula o que falta com a regra do
  migrador do Drizzle. O SQL e o par `(hash, created_at)` gravados vêm do `readMigrationFiles` do drizzle-orm: um
  `db:migrate` posterior concorda com o que foi aplicado.
- Aplica numa transação só (`BEGIN`, `lock_timeout` de 60 s, `COMMIT`); erro desfaz tudo e **para o job antes do deploy**.
- Confere de novo: tabela do Drizzle **e** função do readiness têm de cobrir o journal inteiro.
- Migração antiga ausente (buraco no journal, § 4 "Ordem das migrações") reprova **antes** de escrever.
- Rollback: `rollback-coolify.sh` fixa o `git_commit_sha` da tag anterior, faz deploy forçado, confere o commit e devolve
  o recurso a `HEAD` **sempre**. O banco não é tocado. Depois, `desfazer-versao` apaga de
  `app_releases` a versão revertida e, se o build anunciou outra, também a que ele gravou (nunca a anterior).
  Se o aviso `Recurso preso no SHA antigo` aparecer, volte `Git Commit SHA` para `HEAD` no painel antes do próximo deploy.

**Se der errado:**

| Sintoma no run | O que significa | O que fazer |
| --- | --- | --- |
| Falha em *Conferir que o build anuncia a versão pedida* | Há na `main` changeset que sobe a versão, e o build anunciaria outra (a anotação diz qual e os arquivos) | Nada foi alterado. Prepare outra release com esses changesets (`release:prepare`) e dispare com a versão nova |
| Falha em *Exigir a chave de migração* ou *Detectar migrações pendentes* | O preparo acima não foi feito, ou o ssh não entrou | Nada foi alterado em produção. Refaça o preparo e dispare de novo |
| Falha em *Verificar a integridade da produção* | Uma conferência deu `FALHA` (a anotação diz qual e a contagem), **ou** o VPS tem o `ci-migrate.sh` antigo | Nada foi alterado. Cifra pendente (`sem indice cego`, `nascimento`, `em claro`): `npm run data:reencrypt` pelo dono (§ 3) e dispare de novo. `ci-migrate.sh` antigo: reinstale (passo 2, linha do `install`). RLS ou papel: não publique; abra incidente |
| Falha em *Conferir que o rollback é possível* | Token do Coolify sem `write`, **ou** Auto Deploy ligado no app (a anotação diz qual) | Nada foi alterado. Sem `write`: dê a habilidade ao token. Com Auto Deploy ligado: desligue no app do Coolify (passo 8). Depois dispare de novo |
| Falha em *Migrar o banco com o dono* | Uma migração deu erro, **ou** a resposta do VPS se perdeu depois do commit, **ou** a conferência final falhou | Erro dentro do SQL desfaz a transação; já a falha depois do `COMMIT` (ssh caiu, leitura final) deixa migrações aplicadas sem o deploy. Antes de corrigir ou repetir, rode `bash scripts/release/migrar-producao.sh detectar` (só lê). Com pendências, nada foi gravado: corrija num PR novo. Sem pendências, o esquema novo já está no ar sob o código antigo: siga por PR novo e confira login e busca. O backup já existe |
| `ROLLBACK AUTOMÁTICO EXECUTADO` | Fumaça reprovou; a imagem voltou, o banco ficou com as migrações novas | Veja o erro da fumaça, corrija e dispare de novo (a migração não repete: já está aplicada). Se o aviso de migração não aditiva aparecer, confira login e busca; se falhar, restaure o backup (§ 3.1, passo 6) |
| Fumaça ainda reprova depois do rollback | A produção segue quebrada | Ação humana agora: § 3.1 passos 5 e 6 |
| Falha em *E2E completo contra o build de produção* | Um teste de tela reprovou contra o build de produção | Nada foi alterado. Baixe o artefato `e2e-release` do run (7 dias; relatório, captura e trace por shard) e abra o trace com `npx playwright show-trace <arquivo>.zip`. Não redispare sem ler a causa |

**Prova do rollback (#925).** O caminho de reversão roda em todo `dry_run` e em toda publicação, no job `validar`
(passo *Ensaiar o rollback automático*), sem segredo e sem tocar a produção: `scripts/release/ensaio-rollback.sh` sobe um
simulador do Coolify e do site (`ensaio-coolify.ts`, HTTPS local com certificado descartável) e roda os scripts reais
(`rollback-coolify.sh`, `deploy-coolify.sh`, `fumaca-producao.sh`, `migrar-producao.sh`) e o **texto exato** do passo
*Rollback automático da imagem* lido de `release-deploy.yml`. Quatro cenários: (A) a versão nova sobe quebrada, a fumaça
reprova de propósito, o passo termina vermelho, o commit implantado volta ao da tag anterior, o recurso volta a `HEAD`,
`desfazer-versao` é chamado e a fumaça pós-rollback passa; (B) o Coolify falha ao reimplantar o commit anterior e o
recurso **não** fica preso no SHA antigo; (C) sem alvo de rollback, nada é escrito no Coolify; (D) o build anuncia outra
versão e as duas linhas são desfeitas, nunca a da versão anterior. Para ver verde antes de
publicar: *Actions > Release deploy > Run workflow* com `dry_run` marcado e olhar o passo. Localmente: `npm ci` e
`bash scripts/release/ensaio-rollback.sh` (precisa de `curl`, `jq` e `openssl`).
**Limite:** o Coolify é simulado (o contrato da API que os scripts usam); a troca real de container e o proxy só se
provam num rollback de verdade. A condição de disparo do passo (`failure()` com deploy ok e fumaça vermelha) continua
coberta pelo teste de estrutura do workflow.

**Prova da release.** Primeiro `dry_run` (ensaio da migração num Postgres descartável + validações; não toca produção nem lê o banco real); depois a publicação: confira no run que *Detectar* lista as
pendências, que *Migrar* imprime `Migrações aplicadas pelo dono` e a conferência final termina em `SEM_PENDENCIAS` (`MIGRACAO_OK` e `ESTADO_OK` vêm do servidor), e que a fumaça passa; no fim, login nos três papéis, busca de
paciente e `npm run data:reencrypt` quando a release tocar a cifra.

## 5. Backup e restore

Guarda do prontuário: Lei 13.787/2018 e LGPD art. 46. **Sem restauração testada, não há backup.**
Meta decidida: RPO 24 h, RTO 4 h. Desenho: [ADR-040](../adr/040-backup-cifrado-no-coolify-para-o-r2-na-ue.md).

| O quê | Como |
| --- | --- |
| Banco | [`scripts/backup.sh`](../../scripts/backup.sh): `pg_dump -Fc` por `docker exec` no container do Postgres do Coolify → `db.dump.age` |
| Fotos | o mesmo script: `tar` do volume montado em `/app/uploads`, num container sem rede e sem log (o tar não para em claro no disco) → `uploads.tar.age` |
| Cifra | `age` com chave pública no servidor; a **chave privada fica fora dele** (cofre + cópia offline). O dado em claro não toca o disco |
| Agenda | `systemd` timer do host, **02:00 de São Paulo**, 1 h 30 antes da retenção do Coolify (03:30), que apaga fotos ([`deploy/backup/`](../../deploy/backup/)) |
| Destino | `/var/backups/estomasystech/<data UTC>/` no servidor e cópia num **bucket R2 com jurisdição `eu`** (`BACKUP_RCLONE_DEST`) |
| Retenção | 7 dias no servidor (`BACKUP_KEEP_DAYS`); no R2, **trava de objeto de 30 dias** (nem o token do servidor apaga) e ciclo de vida que apaga com 35 |
| Falha | e-mail ao operador por `msmtp` no SMTP do Resend (`OnFailure`, [`scripts/backup-alert.sh`](../../scripts/backup-alert.sh)) |
| Chaves | `DATA_ENCRYPTION_KEY` e `BLIND_INDEX_PEPPER` (e as anteriores) e a chave privada `age` no cofre de segredos, **nunca** dentro do backup |

O backup nativo do Coolify (03:00, bucket `estomasystech-backups`) **não é cifrado**: desligue o
envio dele para o S3 depois do primeiro backup cifrado conferido e da primeira restauração de
teste, e apague do bucket antigo os dumps em claro (passo 8).

**Retenção e backup (#311, [ADR-013](../adr/013-retencao-por-anonimizacao.md)):** a anonimização
não reescreve cópias antigas. Com a guarda de 30 dias no R2, o dado identificável de um paciente
anonimizado some dos backups 30 a 35 dias depois. Ao restaurar um backup, rode
`POST /api/retention/run` em seguida: o job é idempotente e refaz a anonimização do que já tinha
vencido.

Sem `DATA_ENCRYPTION_KEY` o backup do banco não serve: os textos clínicos estão cifrados com ela.
Sem a chave privada `age`, nenhum backup serve.

### 5.1 Instalar, uma vez

Os comandos do servidor rodam por `ssh vps`; os da máquina do operador, no WSL. **Nenhum segredo
vai para o chat nem para o repositório.** No zsh, para digitar um segredo sem eco, use
`bash -c 'read -rs V; ...'`. Roteiro para leigo, com cada comando e as armadilhas da instalação
real: [`backup-passo-a-passo.md`](backup-passo-a-passo.md).

1. **Chave `age`, na máquina do operador** (nunca no servidor):

   ```bash
   age-keygen -o estomasystech-backup.key
   ```

   Guarde o arquivo no cofre e numa cópia offline. A linha `# public key: age1…` é a única coisa
   que vai para o servidor.

2. **Bucket e token, no painel da Cloudflare (R2):**
   - *Create bucket* `estomasystech-backups-age`, **Location → Specify jurisdiction → European
     Union (`eu`)**. A jurisdição não muda depois de criado.
   - No bucket, *Settings → Bucket lock rules → Add rule*: prefixo `prod/`, retenção **30 dias**.
   - *Settings → Object lifecycle rules → Add rule*: prefixo `prod/`, apagar objetos com **35 dias**.
   - *Manage API tokens → Create Account API token*: permissão **Object Read & Write**, só esse
     bucket. Anote o Access Key ID (32 caracteres) e o Secret (64) da tela de sucesso, não o
     "Token value" (vão direto para o servidor no passo 4). `403 AccessDenied` no passo 4 com
     escopo certo = dupla de chaves de outro token: crie outro.

3. **Pacotes e arquivos no servidor:**

   ```bash
   sudo DEBIAN_FRONTEND=noninteractive apt install -y age msmtp
   cd /tmp && curl -fsSLO https://downloads.rclone.org/rclone-current-linux-amd64.deb \
     && sudo apt install -y ./rclone-current-linux-amd64.deb && rm rclone-current-linux-amd64.deb
   sudo install -d -m 700 /etc/estomasystech /opt/estomasystech-backup
   ```

   O `rclone` do `apt` do Ubuntu (1.60) falha no R2 com `501 NotImplemented`; o pacote oficial
   (1.75+) funciona.

   Da máquina do operador, num checkout atualizado do repositório:

   ```bash
   scp scripts/backup.sh scripts/backup-target.sh scripts/restore.sh scripts/backup-alert.sh \
     deploy/backup/estomasystech-backup.* deploy/backup/estomasystech-backup-alert.service vps:/tmp/
   ssh vps 'cd /tmp && sudo install -m 700 backup.sh backup-target.sh restore.sh backup-alert.sh /opt/estomasystech-backup/ \
     && sudo install -m 644 estomasystech-backup.service estomasystech-backup.timer estomasystech-backup-alert.service /etc/systemd/system/ \
     && rm backup.sh backup-target.sh restore.sh backup-alert.sh estomasystech-backup*'
   ```

4. **Configuração no servidor** (todos `chmod 600`, dono root). Crie cada arquivo com
   `sudo install -m 600 /dev/null <arquivo> && sudo nano <arquivo>` e cole o conteúdo lá, no
   terminal do servidor:
   - `/etc/estomasystech/backup.pub`: a linha `age1…` do passo 1.
   - Nomes do Coolify: `docker ps --format '{{.Names}}\t{{.Image}}'` (o Postgres é o container
     com `postgres:18-alpine`) e `docker volume ls` (o volume termina em `-estomasystech-uploads`).
   - `/etc/estomasystech/rclone.conf` (o `<ACCOUNT_ID>` está na página do R2):

     ```ini
     [r2]
     type = s3
     provider = Cloudflare
     endpoint = https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com
     region = auto
     access_key_id = <Access Key ID do passo 2>
     secret_access_key = <Secret do passo 2>
     no_check_bucket = true
     ```

   - `/etc/estomasystech/backup.env` (formato `CHAVE=valor`, sem `export`, lido pelo systemd):

     ```bash
     BACKUP_AGE_RECIPIENTS_FILE=/etc/estomasystech/backup.pub
     BACKUP_DB_CONTAINER=<nome do container do Postgres>
     BACKUP_UPLOADS_VOLUME=<nome do volume das fotos>
     BACKUP_RCLONE_DEST=r2:estomasystech-backups-age/prod
     BACKUP_KEEP_DAYS=7
     RCLONE_CONFIG=/etc/estomasystech/rclone.conf
     BACKUP_ALERT_TO=<e-mail do operador>
     ```

     Se o app usa um banco diferente do `POSTGRES_DB` do container (compare com a `DATABASE_URL`
     do app), acrescente `BACKUP_DB_NAME=<banco>`.

   - `/etc/msmtprc` (SMTP do Resend; a senha é uma API key do Resend só de envio):

     ```text
     defaults
     auth on
     tls on
     tls_starttls on
     tls_trust_file /etc/ssl/certs/ca-certificates.crt
     account resend
     host smtp.resend.com
     port 587
     user resend
     password <API key do Resend>
     from <só o endereço, de um domínio verificado no Resend>
     from_full_name EstomaSysTech
     account default : resend
     ```

     `from` com nome ou `< >` faz o Resend responder `501 Bad sender address syntax`.

5. **Primeiro backup, à mão:**

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl start estomasystech-backup     # volta quando terminar
   sudo journalctl -u estomasystech-backup -n 20 --no-pager
   sudo rclone --config /etc/estomasystech/rclone.conf lsl r2:estomasystech-backups-age/prod/
   ```

   O log termina em `cópia fora do servidor ok` e o R2 mostra a pasta `<data UTC>/` com
   `db.dump.age`, `uploads.tar.age` e `SHA256SUMS`.

6. **Teste do alerta:** `sudo systemctl start estomasystech-backup-alert` deve chegar no e-mail
   (confira o spam). Depois ligue a agenda:
   `sudo systemctl enable --now estomasystech-backup.timer` e confira em
   `systemctl list-timers estomasystech-backup.timer`.

7. **Restauração de teste** (§ 5.3), na máquina do operador, com o backup do passo 5.

8. Só depois do passo 7 ok: no Coolify, no backup agendado do `estomasystech-db`, desligue o
   envio para o S3 e apague do bucket `estomasystech-backups` os dumps em claro já enviados
   (irreversível: confira antes que o passo 7 passou).

| Saída do `backup.sh` | Significado |
| --- | --- |
| `0` | backup gerado e copiado para fora do servidor; cópias locais além de `BACKUP_KEEP_DAYS` apagadas |
| `2` | configuração: chave pública ausente, `age`/`flock`/`rclone` faltando, container do banco parado ou com outro nome, volume não encontrado ou outro backup rodando. Nada foi gerado |
| `3` | backup gerado **só** no servidor: destino vazio ou cópia falhou. Corrija e rode de novo |
| `1` | falha inesperada (ex.: banco fora do ar, foto apagada no meio do tar). Pasta parcial descartada |

### 5.2 Restaurar

[`scripts/restore.sh`](../../scripts/restore.sh) usa o mesmo alvo do backup (`BACKUP_DB_CONTAINER`,
`BACKUP_UPLOADS_VOLUME`) e a chave privada trazida do cofre **só para isso**:

```bash
# da máquina do operador
scp estomasystech-backup.key vps:/tmp/
# no servidor (troque a data pela pasta escolhida no R2)
sudo install -d -m 700 /root/restore && sudo mv /tmp/estomasystech-backup.key /root/restore/
sudo rclone --config /etc/estomasystech/rclone.conf copy r2:estomasystech-backups-age/prod/20261019T050000Z /root/restore/20261019T050000Z
sudo sh -c 'set -a; . /etc/estomasystech/backup.env; set +a; BACKUP_AGE_IDENTITY_FILE=/root/restore/estomasystech-backup.key /opt/estomasystech-backup/restore.sh /root/restore/20261019T050000Z'
```

Sem `--confirmar` o script só confere: `SHA256SUMS`, decifra os dois arquivos (chave errada sai
com `2`) e lista o dump e o tar das fotos. Para substituir: **pare o app no Coolify** (Stop),
repita com `--confirmar` (recria o banco, restaura o dump e troca o conteúdo do volume de fotos),
faça os dois passos do quadro abaixo, **ligue o app** (Start) e rode `POST /api/retention/run`. Com o app conectado ao banco, o `--confirmar` sai com `2` sem
alterar nada. Saída `0` ok, `2` uso ou pré-condição (nada foi alterado), `1` falha no meio: rode de
novo. Ao terminar, `sudo rm -rf /root/restore` (a chave privada não fica no servidor).

> **Obrigatório em produção, entre o `--confirmar` e o Start.** O `restore.sh` recria o banco sem os `GRANT`
> (`--no-acl`). O app conecta como `estomasystech_login` e, sem eles, responde `42501 permission denied` em todas as telas.
>
> 1. Devolva as permissões, como o dono, num checkout da versão que está no ar (os dois arquivos são repetíveis):
>
>    ```bash
>    cat drizzle/0075_rls-papel-aplicacao.sql drizzle/0080_rls-leitura-migracoes-aplicadas.sql \
>      | ssh vps 'sudo docker exec -i <container do Postgres> psql -U estomasystech -d estomasystech -v ON_ERROR_STOP=1'
>    ```
>
> 2. Se o backup é de versão anterior à do app, migre com o dono antes de ligar (`npm run db:migrate`, § 4): o boot
>    não migra em produção.
>
> Conferência: `/api/health/ready` em `200` **e** login com a lista de pacientes aberta. Só o `ready` não prova os `GRANT`
> das tabelas.

**Desastre (servidor perdido):** provisione outro (§ 2), recrie no Coolify o app e o Postgres com
as variáveis do cofre, crie os três papéis do banco (§ 4.1, passos 4 e 5), instale o backup (§ 5.1, passos 3 e 4 com os nomes novos), traga a pasta mais
recente do R2, restaure com `--confirmar` e siga o quadro acima. O RTO de 4 h cabe nisso só se o teste mensal mostrar
que cabe.

### 5.3 Teste de restauração (mensal)

Numa máquina descartável (o WSL do operador, com o repositório e Docker), sem tocar a produção.
O banco do teste sobe em **Postgres 18**, o mesmo da produção (o `docker-compose.yml` é 18 desde a
[#385](https://github.com/KalleoPinheiro/estomasystech/issues/385); um `pg_restore` de major menor não lê dump do 18). Os `read` são de bash (no zsh, rode `bash` antes). O download usa um token R2 **só de
leitura** (não o do servidor), passado por variáveis de ambiente, sem arquivo:

```bash
export COMPOSE_PROJECT_NAME=estomasystech-restore APP_PORT=3100 POSTGRES_PORT=5433 APP_URL=http://localhost:3100
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
read -rsp "AUTH_SECRET: " AUTH_SECRET; echo; export AUTH_SECRET                       # de produção
read -rsp "DATA_ENCRYPTION_KEY: " DATA_ENCRYPTION_KEY; echo; export DATA_ENCRYPTION_KEY   # de produção
read -rsp "BLIND_INDEX_PEPPER: " BLIND_INDEX_PEPPER; echo; export BLIND_INDEX_PEPPER      # de produção
docker compose up -d --build --wait
read -rp "Access Key ID: " AK; read -rsp "Secret: " SK; echo
RCLONE_CONFIG_R2RO_TYPE=s3 RCLONE_CONFIG_R2RO_PROVIDER=Cloudflare RCLONE_CONFIG_R2RO_REGION=auto \
RCLONE_CONFIG_R2RO_ENDPOINT=https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com \
RCLONE_CONFIG_R2RO_ACCESS_KEY_ID="$AK" RCLONE_CONFIG_R2RO_SECRET_ACCESS_KEY="$SK" \
  rclone copy r2ro:estomasystech-backups-age/prod/<data UTC> ./<data UTC>; unset AK SK
docker compose stop app
BACKUP_AGE_IDENTITY_FILE=./estomasystech-backup.key scripts/restore.sh ./<data UTC> --confirmar
docker compose up -d --wait app
```

Faça o checkout da **tag que está em produção** antes do `up`. O compose exige o `BLIND_INDEX_PEPPER` (sem ele o `up`
nem começa), e a busca por CPF e telefone só funciona com o de produção. Roteiro completo, com a prova das permissões e
das fotos e o que registrar: DEV-263 (`#1212`).

Sem `BACKUP_DB_CONTAINER`, o script usa o `db` e o volume `uploads` desse projeto compose.
Abra `http://localhost:3100`, entre e confira a ficha de um paciente com evolução, anamnese e
foto. Cronometre do início do download até a ficha abrir (é o RTO real). Depois,
`docker compose down -v`, apague a chave e o backup da máquina. Registre abaixo; se algo
falhar, abra issue com o rótulo `bug`.

| Data | Backup de | Quem | Tempo até voltar | Resultado |
| --- | --- | --- | --- | --- |
| 2026-10-18 | `20261018T231224Z` (1º backup) | Kalléo (com Claude, no WSL) | **24 s** do `up` ao app no ar (sem o download, que é de segundos com 160 KB) | **ok**: `SHA256SUMS`, conferência e `--confirmar` (104 tabelas); app com `AUTH_SECRET` e `DATA_ENCRYPTION_KEY` de produção (do cofre), `/api/health/ready` `200`; contagens iguais à produção (1 clínica, 1 conta, 5 eventos de auditoria). Produção ainda sem paciente nem foto: repetir com dado clínico real para provar a decifragem e o volume |

O CI repete o ciclo inteiro a cada PR com uma chave descartável
([`scripts/backup-smoke.sh`](../../scripts/backup-smoke.sh)): grava linha e foto, faz backup, apaga
tudo, restaura com o app parado e confere.

### 5.4 Segurança do backup (checklist)

Estado conferido na instalação de 2026-10-18. Revise junto com o teste mensal (§ 5.3).

| Item | Regra | Estado |
| --- | --- | --- |
| Chave privada `age` | no cofre (Bitwarden) e numa segunda cópia fora dele; **nunca** no servidor nem em disco de máquina de uso diário. Para testar, traga do cofre e apague no fim (`shred -u`) | só no cofre (conferida em 2026-10-19: gera a chave pública do servidor); cópia em claro do WSL apagada em 2026-10-18. Sem segunda cópia por decisão do operador (2026-10-19): risco aceito de perder os backups se perder o acesso ao Bitwarden; reavalie quando houver equipe |
| Token R2 do servidor | **Object Read & Write** só no bucket `estomasystech-backups-age`, com filtro de IP (IPv4 `/32` e IPv6 `/64` do servidor) | escopo ok; filtro de IP recolocado e `R2 OK` em 2026-10-18 (confira no painel na revisão mensal) |
| Token R2 de restauração | **Object Read only**, só o bucket, TTL de 7 dias; apagar depois do teste | o de 2026-10-18 foi criado com escrita por engano e apagado após o teste; nos próximos, marque *Object Read only* |
| Trava de objeto | `prod/` com 30 dias: nem um servidor comprometido apaga os backups recentes | ativa |
| Backup em claro do Coolify | backup agendado desligado, bucket `estomasystech-backups` e token `coolify-backups` apagados, dumps do app em `/data/coolify/backups/databases` apagados (§ 5.1 passo 8). O dump do banco interno do Coolify (`/data/coolify/backups/coolify`) fica: é a recuperação do painel, sem dado de paciente | feito em 2026-10-18 |
| Arquivos no servidor | `/etc/estomasystech/*` e `/etc/msmtprc` com `600 root`; scripts com `700 root` | ok |
| Chave do Resend do servidor | só *Sending access*, nome `estomasystech-backup-alerta`, guardada no cofre | ok |
| Bitwarden CLI | `bw lock` ao terminar; nunca mande print com `BW_SESSION` | travado depois do teste; `~/.bw_session` apagado |
| Alerta de falha | `OnFailure` por e-mail, testado (§ 5.1 passo 6) | ok |

**Se algo vazar:**

| Vazou | Faça |
| --- | --- |
| Token R2 do servidor | R2 → API Tokens → *Roll* (ou apague e crie outro) e regrave `/etc/estomasystech/rclone.conf` ([roteiro, 4.4](backup-passo-a-passo.md#44-rcloneconf-pede-as-chaves-do-token-da-etapa-2)) |
| Chave do Resend | apague no Resend, crie outra e regrave `/etc/msmtprc` |
| Chave privada `age` | gere outra (§ 5.1 passo 1), troque `/etc/estomasystech/backup.pub` e rode um backup. Os backups antigos continuam abertos pela chave vazada até saírem do R2 (35 dias): trate como incidente LGPD (art. 48) |

## 6. Segredos e rotação

Gere com `openssl rand -hex 32` (ou `-hex 24` onde indicado no `.env.example`). Em produção os
segredos moram nas variáveis *Runtime* do recurso no Coolify (marcadas como secretas), com uma cópia
no cofre de segredos do operador; no formato compose, no `.env` com permissão `600`, fora do
controle de versão. Nenhum dos dois entra no backup. Trocar uma variável no Coolify exige novo
*Deploy* (ou *Restart*) do app.

> **Quando remover a chave antiga.** Só depois de o `data:reencrypt` **da versão que traz a DEV-261 ou posterior** terminar
> com "Nada pendente: tudo na chave atual." (saída `0`). Essa versão confere o banco inteiro no fim; a anterior responde
> "Nada pendente" sem olhar tudo. Enquanto a produção estiver numa versão anterior, mantenha a chave antiga em
> `DATA_ENCRYPTION_KEY_PREVIOUS` e no cofre. Confira a versão em `/api/health/version` e no `CHANGELOG.md`.

| Segredo | Rotação | Efeito |
| --- | --- | --- |
| `AUTH_SECRET` | incidente ou troca de pessoal | derruba **todas** as sessões (todos logam de novo). Não afeta o dado clínico ([ADR-006](../adr/006-chave-de-dados-clinicos.md)); mantenha o valor antigo só se ainda houver dado no formato legado (antes de rodar a recifra) |
| `DATA_ENCRYPTION_KEY` | anual ou incidente | 1) valor atual → `DATA_ENCRYPTION_KEY_PREVIOUS`; 2) novo valor em `DATA_ENCRYPTION_KEY`; 3) deploy; 4) `npm run data:reencrypt`; 5) quando o script terminar com "Nada pendente" e saída `0`, remova o antigo de `_PREVIOUS` (veja o aviso acima). Guarde a chave antiga no cofre enquanto houver backup (30 dias) cifrado com ela |
| `BLIND_INDEX_PEPPER` | anual ou incidente | chave do índice cego da PII cifrada ([ADR-096](../adr/096-pii-cifrada-em-repouso-com-indice-cego-e-busca-por-nome-em-memoria.md), `src/lib/blind-index.ts`). **Só runtime**: o build não a exige, e em produção o app recusa subir sem ela (mínimo 32 caracteres). Rotação: 1) valor atual → `BLIND_INDEX_PEPPER_PREVIOUS`; 2) novo valor em `BLIND_INDEX_PEPPER`; 3) deploy (a busca testa o hash atual e os anteriores); 4) reindexar com o `data:reencrypt` estendido (#735 em diante); 5) remover o antigo de `_PREVIOUS`. Perda é recuperável (gera outro e reindexa decifrando o dado), mas a busca por CPF, telefone e e-mail fica fora até lá |
| Senha do Postgres | incidente | no Coolify a senha é do recurso do banco: troque lá e atualize a `DATABASE_URL` do app, depois *Deploy*. No compose: `ALTER ROLE estomasystech PASSWORD '…'` no `db`, novo valor no `.env`, `docker compose up -d` |
| Chave `age` do backup | incidente ou troca de operador | gere outra, troque `/etc/estomasystech/backup.pub`; guarde a privada antiga enquanto houver backup (30 dias) cifrado com ela |
| `ESTOMASYSTECH_BOOTSTRAP_TOKEN` | — | só serve enquanto não existe nenhuma conta; **removido** da produção depois do primeiro acesso (§ 8) |
| `CRON_SECRET` | incidente | troque a variável no Coolify e faça *Deploy*; as Scheduled Tasks leem o valor do ambiente do container (§ 7), então nada mais muda. No compose, atualize também `/etc/estomasystech/cron.headers` |
| `RESEND_API_KEY`, credenciais Google | conforme o provedor | troque no provedor e na variável do Coolify (ou `.env`) |
| `SECRET_KEY` e senha do Postgres do GlitchTip | incidente | gerados pelo Coolify no serviço GlitchTip (`SERVICE_BASE64_64_ENCRYPTION`, `SERVICE_PASSWORD_POSTGRESQL`); a troca derruba as sessões da interface. No compose: `GLITCHTIP_SECRET_KEY`, `GLITCHTIP_DB_PASSWORD` |
| `GLITCHTIP_DSN` | incidente | no GlitchTip, *Project Settings → Client Keys*: crie outra chave; troque a variável do app no Coolify (*Runtime only*) e faça *Restart*; revogue a antiga |
| Chave do Resend do GlitchTip (`EMAIL_URL`) | incidente | crie outra chave só de envio no Resend, troque a variável do serviço GlitchTip no Coolify, *Restart* e revogue a antiga |
| Senha do operador do GlitchTip | incidente ou troca de operador | pela interface (perfil), com 2FA ligado; guardada no Bitwarden |

`npm run data:reencrypt` (a partir de um checkout, com `DATABASE_URL`, `DATABASE_SYSTEM_URL`,
`DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY_PREVIOUS`, `BLIND_INDEX_PEPPER` e, se ainda houver dado legado, o
`AUTH_SECRET` antigo) regrava com a chave atual todo texto clínico em claro, no formato legado ou de
uma chave anterior, e também o segredo do segundo fator, a chave de e-mail da clínica e o token do
Google Agenda. É idempotente: pode ser interrompido e rodado de novo.

No fim o script confere, pelo catálogo do banco, todas as colunas de texto. Se sobrar valor cifrado
fora da chave atual, lista `tabela.coluna` com a contagem (nunca o valor) e sai com erro: **não
remova a chave anterior** e abra uma issue com a linha mostrada. Também sai com erro se o papel do
banco não enxergar todas as clínicas (falta `DATABASE_SYSTEM_URL`).

## 7. Cron (lembretes, backup, retenção, alertas)

Em produção os jobs são **Scheduled Tasks do Coolify** no recurso do app
([ADR-038](../adr/038-scheduled-tasks-do-coolify-no-lugar-do-crontab.md)), não crontab do host. Cada
tarefa roda dentro do container do app, que já tem `CRON_SECRET` e `APP_URL` no ambiente: o segredo
não aparece na linha do comando nem em arquivo. A imagem é `node:alpine`, então o cliente é o
`wget` do busybox. O Coolify roda no fuso de São Paulo, e é esse fuso que vale para as expressões:

| Tarefa | Expressão | Comando (no container do app) |
| --- | --- | --- |
| alertas | `*/5 * * * *` | `wget -q -O /dev/null --post-data='' --header="x-cron-secret: $CRON_SECRET" "$APP_URL/api/alerts/run"` |
| lembretes | `0 8 * * *` | o mesmo, com `/api/reminders/run` |
| retenção | `30 3 * * *` | o mesmo, com `/api/retention/run` |

- `wget` sai com código diferente de zero em resposta não-2xx; o Coolify guarda a execução (status e
  saída) em *Scheduled Tasks → Executions* e avisa por e-mail se a notificação de falha de tarefa
  agendada estiver ligada em *Notifications* (confira uma vez).
- **Não há backup nem `flock` aqui.** O backup cifrado do banco e das fotos é um timer do systemd
  no host às 02:00 de São Paulo (§ 5, [ADR-040](../adr/040-backup-cifrado-no-coolify-para-o-r2-na-ue.md)),
  1 h 30 antes da retenção (03:30): a retenção apaga fotos e não pode cruzar o `tar` do volume.
- Formato compose (alternativa): crontab do host em `/etc/cron.d/estomasystech`, com
  `curl -fsS -X POST -H @/etc/estomasystech/cron.headers …` e o `scripts/backup.sh` do § 5. O
  host fica em UTC, então as horas ali são as de São Paulo + 3 (backup `0 5`, lembretes `0 11`,
  retenção `0 6` atrás de `flock -w 3600 /var/backups/estomasystech/.lock`, alertas `*/5`), com
  `MAILTO` e `msmtp` (§ 9.3) para a falha chegar por e-mail.

- Sem `CRON_SECRET` as rotas de lembretes, retenção e alertas respondem 503 (job desligado). Falha do job: resposta
  não-2xx (a execução da tarefa fica com erro no Coolify) e os logs do app (§ 9.4).
- **Antes do primeiro disparo real:**
  - Nome da empresa em */configuracoes*: a empresa criada pela migração se chama "Clínica
    legada" e o nome vai no texto do e-mail e do `wa.me`. Renomeie
    quando a clínica real for cadastrada.
  - Retornos `pending` antigos: na primeira execução, cada retorno vencido há 30 dias ou mais
    recebe de uma vez a 3ª tentativa (só a mais alta cabível — COM-RN-06). Conclua ou cancele
    os que não devem gerar e-mail. Contagem:
    `SELECT clinic_id, count(*) FROM follow_ups WHERE status = 'pending' AND due_date < now() GROUP BY 1;`
  - Teto do Resend Free: 100 e-mails/dia. Acima disso o envio conta `failed` no resumo, sem
    alarme, e é tentado de novo no dia seguinte.
- **Teste de fumaça** (escreve dado: só com paciente de teste, nunca com dado real): paciente de
  teste com o seu e-mail e consulta `scheduled` amanhã; dispare o job manualmente (*Execute Now* da
  tarefa no Coolify) e espere `channel: "configured"` e `sent: 1` na entrada da clínica, e nenhuma entrada com `error`.
  Disparar de novo no mesmo dia deve devolver `sent: 0`. Na agenda, **Enviar WhatsApp** abre o
  `wa.me` e passa a mostrar "enviado hoje às HH:MM".

### 7.1 Cron de retenção e anonimização (#294, #323)

Anonimiza o que passou do prazo (prontuário e fotos 20 anos após a última atividade, trilha de
auditoria 5 anos, lista de espera e contas inativas 2 anos). Nada é excluído do banco; o arquivo
da foto é apagado do volume `uploads`. Contrato e regras:
[`integrations/retencao.md`](integrations/retencao.md), [ADR-013](../adr/013-retencao-por-anonimizacao.md),
[ADR-031](../adr/031-retencao-em-dias-inteiros-e-fonte-unica.md).
Issues: [#294](https://github.com/KalleoPinheiro/estomasystech/issues/294),
[#323](https://github.com/KalleoPinheiro/estomasystech/issues/323).

- **Agendamento:** Scheduled Task do § 7, uma vez por dia às 03:30 de São Paulo, 1 h 30 depois do backup
  cifrado das 02:00, com o mesmo `CRON_SECRET` dos lembretes. Na alternativa Vercel, o
  (Scheduled Task do Coolify em produção, ADR-038; `vercel.json` foi removido no ADR-124).
- **Prazo e fronteira:** conta em dias inteiros no `APP_TIMEZONE`. O último dia do prazo fica
  inteiro: um evento de auditoria de 18/10/2021 sai na execução de 19/10/2026, não antes. Nenhum
  dado clínico sai dentro dos 20 anos.
- **Trocar um prazo:** não há variável de ambiente. Mude `RETENTION_YEARS`
  (`src/domain/retention/retention-policy.ts`) e suba `PRIVACY_NOTICE_VERSION` no mesmo PR: o aviso
  de privacidade lê os números de lá, e o teste de `legal-text` falha se só um dos dois mudar.
- **Primeira execução:** a trilha de auditoria pode ter muitos eventos com mais de 5 anos e a
  atualização é uma só por empresa; rode fora do horário de uso. (Em produção a primeira execução
  não tem nada a anonimizar: o banco nasceu em 2026-10-18.) Contagem prévia (aproximada: o
  job usa o dia em São Paulo):
  `SELECT clinic_id, count(*) FROM audit_events WHERE occurred_at < date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo' - interval '5 years') AT TIME ZONE 'America/Sao_Paulo' AND actor_id <> 'anonimizado' GROUP BY 1;`
- **Rodar à mão** (depois de restaurar backup, ou para conferir): *Execute Now* na tarefa de
  retenção do Coolify, ou, no terminal do container do app, o mesmo `wget` do § 7 (sem `-O
  /dev/null`, para ver o resumo). É idempotente; a segunda execução no mesmo dia devolve tudo `0`.
  No formato compose, use o mesmo `flock` da linha do cron se o backup estiver rodando.
- **Conferir que rodou:** *Plataforma → Auditoria* (Super Admin) mostra um evento `retention` do
  ator `retention-job` **por execução**, mesmo sem nada vencido. O detalhe traz as contagens da
  trilha de plataforma, `clinics` (empresas processadas), `failedClinics` (quantas falharam) e
  `auditTrailCutoff` (o corte usado). A trilha de cada clínica (*Configurações → Auditoria*) só
  ganha o evento quando algo foi anonimizado nela, com as contagens por tipo. Pelo banco:
  `SELECT occurred_at, detail FROM audit_events WHERE resource_type = 'retention' AND clinic_id IS NULL ORDER BY occurred_at DESC LIMIT 5;`
- **Sem evento de hoje** depois das 03:30: a tarefa não rodou ou o app não respondeu. Veja
  *Scheduled Tasks → Executions* no Coolify e os logs do app, e rode à mão.
- **`failedClinics` acima de zero** ou entrada com `error` na resposta: a empresa que falhou está
  no log (`Retenção da empresa <id>: falha`); as outras seguiram, e o que já tinha sido feito na
  empresa com falha está contado na trilha dela. Corrija a causa e rode à mão; o job retoma de onde
  parou.
- **Backup:** o dado anonimizado continua identificável nos backups até eles expirarem, no
  máximo 30 dias (§ 5), mais o que a retenção do destino fora do servidor guardar. Ao restaurar,
  rode o job à mão em seguida.
- **Tamanho:** a trilha anonimizada continua no banco (ADR-013). Acompanhe com
  `SELECT pg_size_pretty(pg_total_relation_size('audit_events'));`; expurgar ou particionar é
  decisão nova (ADR-031).
- Contas inativas antes da migração `0049` contam os 2 anos a partir dela.

### 7.2 Reescrita dos eventos antigos do Google Agenda (#339)

Roda **uma vez por empresa com Google Agenda conectado**, depois do deploy da migração `0056` (em produção, nenhuma empresa tem Google conectado ainda: só será preciso se houver evento antigo)
(coluna `appointments.calendar_minimized_at`). **Manual**: não está no cron nem no deploy. Regras e
contrato: [`integrations/google-calendar.md`](integrations/google-calendar.md#reescrita-em-lote-dos-eventos-antigos-339-age-rn-19).

1. De um checkout com `DATABASE_URL` alcançável (a imagem standalone não tem `tsx`; no Coolify use o
   container descartável do § 3): `DATABASE_URL=… APP_URL=https://… npm run calendar:minimize` — **simulação**, imprime
   `pendentes=N` por empresa.
2. `npm run calendar:minimize -- --confirmar` — reescreve até 500 consultas por empresa, das mais
   futuras para as mais antigas. Saída `0` = lote sem falha; `1` = houve `falhas` ou a cota do Google
   esgotou (`cota_esgotada=true`).
3. Repita o passo 2 (se a cota esgotou, espere alguns minutos) até o passo 1 mostrar `pendentes=0`.
   Reexecutar é seguro: o que já foi reescrito não é tocado.
- `--empresa=<id>` limita a uma empresa; `--desde=AAAA-MM-DD` limita a consultas a partir da data.
- Precisa das mesmas credenciais do app (`GOOGLE_*` e `DATA_ENCRYPTION_KEY`, que abre o token da clínica); sem integração a empresa é
  pulada. `APP_URL` define o link do evento; sem ela o evento fica sem link.
- Verificação: *Configurações → Auditoria* mostra um evento `calendar-minimization` por execução;
  no Google, o título passa a `Consulta · J.S.` e a descrição a só o link.

### 7.3 Marcar CNPJs antigos inválidos (#355)

Roda **uma vez**, depois da migração `0063`. **Manual**. Regras: ACE-RN-57, [ADR-029](../adr/029-cnpj-antigo-invalido-marcado-para-correcao.md).

1. De um checkout (ou do container descartável do § 3): `DATABASE_URL=… npm run clinics:cnpj-review` — **simulação**, lista
   `id`, nome e CNPJ das empresas com dígito verificador inválido.
2. `npm run clinics:cnpj-review -- --confirmar` — marca cada uma (o número não muda) e audita.
   Reexecutar é seguro. Avise as clínicas listadas: o aviso aparece em *Configurações → Dados da clínica*.

### 7.4 Rotina mensal (1º sábado)

Manutenção feita à mão no 1º sábado de cada mês, com lembrete na agenda do operador (#381). Não é
automática: o Coolify só é atualizado pela interface, depois de conferir o backup.

1. **Backup:** confirme que o backup `age` do dia anterior chegou ao R2
   (`sudo rclone --config /etc/estomasystech/rclone.conf lsf --dirs-only r2:estomasystech-backups-age/prod | tail -3`) e
   faça o teste de restauração do mês (§ 5.3). Se falhou, resolva
   antes de qualquer atualização.
2. **Coolify:** atualize pela interface do Coolify. Não rode atualização às cegas nem em horário de uso.
3. **Host (`ssh vps`):** `sudo apt update && apt list --upgradable`; verifique `/var/run/reboot-required`.
   Reinicie só em janela combinada, porque o app cai junto.
4. **fail2ban:** `sudo fail2ban-client status sshd` (há bans ativos? algum IP conhecido?).
5. **Firewall:** no painel da Hetzner, `firewall-1` aplicado ao servidor e com entrada só em 22, 80 e 443. O `ufw` do
   servidor fica inativo (§ 0).
6. **Monitores:** UptimeRobot verde em `/api/health/ready`; sem falha em *Scheduled Tasks → Executions* (§ 7).
7. **Registro:** anote data, versões e resultado no handoff do mês (`.specs/archive/handoff-2026.md`).

O lembrete existe em `.github/workflows/rotina-mensal.yml`, mas **desligado**: só roda por
`workflow_dispatch` (Actions → *Rotina mensal* → *Run workflow*) e, sem `schedule`, não consome a cota
do Actions. Cada execução abre uma issue «Rotina mensal de manutenção — AAAA-MM» com este checklist
(não duplica se já houver uma aberta). Para ativar:

1. Descomente o bloco `schedule` do workflow (cron de todo sábado às 11:00 UTC; o passo «Só no 1º
   sábado» descarta os que caem depois do dia 7).
2. Abra PR `feat/* → release/*` com a mudança; por tocar `.yml`, ele não é só documentação, então
   siga o fluxo do ADR-052 (changeset e `## Homologação`).
3. Confirme a cota do Actions antes (o job é de poucos segundos, sem checkout).

## 8. Primeiro acesso

Já feito em produção (2026-10-18): o Super Admin foi criado e o token removido. O roteiro vale para
uma instalação nova ou para recriar o banco.

1. Configure as variáveis obrigatórias (`.env.example`), incluindo `ESTOMASYSTECH_BOOTSTRAP_TOKEN`
   (no Coolify, como *Runtime*), e faça o deploy.
2. Chame o bootstrap **sem colocar o token na linha de comando nem no histórico do shell**. O shell do
   operador é o zsh, onde `read -p` não é o prompt (lê de um coprocesso) e o comando falha; por isso
   o `bash -c`:

   ```bash
   bash -c 'read -rs -p "Token: " T; echo; curl -sX POST "https://estomasystech.kalleopinheiro.com.br/api/auth/bootstrap" -H "Content-Type: application/json" -H "x-bootstrap-token: $T" -d "{\"email\":\"responsavel@clinica.com.br\"}"'
   ```

   Cria o Super Admin e envia o convite. A rota só responde enquanto não existe nenhuma conta.
3. Defina a senha pelo link do convite e entre. Com `RESEND_API_KEY`/`EMAIL_FROM`
   ([ADR-011](../adr/011-canal-de-comunicacao-por-clinica.md)) ele chega por e-mail; sem elas, ou se o
   envio falhar, vem no campo `inviteUrl` da resposta do passo 2.
4. **Remova `ESTOMASYSTECH_BOOTSTRAP_TOKEN`** do Coolify (ou do `.env`) e faça o deploy.
5. Cadastre a clínica (a "Clínica legada" da migração pode ser renomeada) e convide o administrador
   dela; em */configuracoes* da clínica: dados (CNPJ, responsável técnico), canal de e-mail, grade
   de horários, profissionais, contas da equipe.
6. Contas de portal: crie a partir do paciente/parceiro já cadastrado (o vínculo é obrigatório).

## 9. Monitoramento e alertas

Decisões do dono ([#212](https://github.com/KalleoPinheiro/estomasystech/issues/212)): tudo
self-hosted, alertas por **e-mail** ao operador pelo canal da plataforma. Desenho e o que sai do
processo: [ADR-014](../adr/014-observabilidade-sem-pii.md).

### 9.1 Health check

| Rota | Checa | Quem usa |
| --- | --- | --- |
| `GET /api/health` | o processo responde (sem banco, sem rate limit) | `HEALTHCHECK` da imagem e do compose |
| `GET /api/health/ready` | `select 1` e todas as migrações de `drizzle/` aplicadas; `503` senão, em até 3 s | verificador externo, alerta `readiness` |

O corpo diz só `database` e `migrations` (`ok`/`fail`/`pending`/`unknown`). Banco recém-criado, nunca migrado (sem a tabela `drizzle.__drizzle_migrations`), responde `503` com `database: "ok"` e `migrations: "pending"`. `docker compose ps`
mostra `unhealthy` quando a liveness falha; `restart: unless-stopped` reinicia o processo que
morre, mas não o que fica `unhealthy`.

### 9.2 Alertas por e-mail

A Scheduled Task `*/5` (§ 7) chama `POST /api/alerts/run`. Precisa de `ALERT_EMAIL_TO` e
do canal da plataforma (`RESEND_API_KEY`/`EMAIL_FROM`) nas variáveis do app. Contrato e detalhes:
[`integrations/alertas.md`](integrations/alertas.md).

| Alerta | Ativo quando |
| --- | --- |
| aplicação não está pronta | `/api/health/ready` falharia (banco fora ou migração pendente) |
| erros 5xx acima do limiar | ≥ `ALERT_5XX_THRESHOLD` (10) erros 500 em 15 min |
| job de lembretes sem rodar | última execução há mais de 26 h |
| falhas de entrega recorrentes | ≥ `ALERT_DELIVERY_FAILURE_THRESHOLD` (3) envios de e-mail recusados em 15 min |

Mesmo alerta ativo volta no máximo a cada 60 min. Os contadores ficam em memória: reiniciar o
app os zera (uma réplica). Sem destinatário ou sem canal, o alerta vira linha `error` no log.

**Teste de fumaça** (derruba o banco: só fora do horário de uso): com o app no ar, pare o recurso do
banco no Coolify; em até 5 min chega "aplicação não está pronta". Inicie o banco em seguida. No
compose: `docker compose stop db` / `start db`.

### 9.3 Outros sinais

| Sinal | Como |
| --- | --- |
| App fora do ar | o UptimeRobot (abaixo) avisa por e-mail; a tarefa de alertas também falha no Coolify |
| Lembretes ou retenção falharam | execução com erro em *Scheduled Tasks → Executions* (e e-mail do Coolify, se ligado); o alerta "job de lembretes sem rodar" (26 h) cobre os lembretes |
| Backup do banco e das fotos | `OnFailure` do timer manda e-mail por `msmtp` (§ 5); confira `systemctl list-timers estomasystech-backup.timer` e a pasta do dia no R2 |
| Disco e atualizações do host | Coolify (alerta de disco do servidor) e a rotina mensal do 1º sábado (#381). No compose: linha no `cron.d` com `df` |
| Backup que não rodou | o verificador de "último backup" segue fora desta entrega |

**E-mail do host (`msmtp`).** Em produção o `msmtp` existe só para o alerta de falha do backup (§ 5); os
demais avisos saem do Coolify e do app, ambos pelo Resend. No formato compose, o `MAILTO` do cron também precisa de um relay no host: a Hetzner bloqueia a
porta 25 de saída, então o decidido é o `msmtp` na **porta 587** com o SMTP do Resend (o mesmo
provedor do canal da plataforma). Uma vez, no servidor:

1. `sudo apt install msmtp-mta` (entrega o `sendmail` que o `cron` usa).
2. `/etc/msmtprc` (`chmod 600`, dono `root`):

   ```text
   defaults
   auth           on
   tls            on
   tls_starttls   on
   tls_trust_file /etc/ssl/certs/ca-certificates.crt
   logfile        /var/log/msmtp.log

   account        resend
   host           smtp.resend.com
   port           587
   user           resend
   password       <RESEND_API_KEY>
   from           nao-responda@exemplo.com.br

   account default : resend
   ```

   `from` é um endereço do domínio verificado no Resend (o mesmo do `EMAIL_FROM`); a senha é a
   `RESEND_API_KEY`, que passa a morar também nesse arquivo: troque nos dois ao rotacionar (§ 6).
3. Teste: `printf 'Subject: teste msmtp\n\nok\n' | sendmail operador@exemplo.com.br`. Se não
   chegar, veja `/var/log/msmtp.log`.

**Uptime externo (UptimeRobot).** Fica fora do servidor, então avisa também quando a VPS inteira
cai. Em produção já monitora `/api/health/ready`, o painel do Coolify e o SSH. Cadastro, uma vez:

1. Crie o monitor do tipo **HTTP(s)** com a URL `https://<domínio>/api/health/ready`.
2. Intervalo de **5 min**.
3. Contato de alerta: o **e-mail** do operador.
4. Confira derrubando o banco (pare o recurso no Coolify; `/api/health/ready` passa a responder
   `503`) e religue depois.

### 9.4 Logs

Os logs do app (aba *Logs* do recurso no Coolify, ou `docker logs <container>` no servidor; no
compose, `docker compose logs app`) trazem uma linha JSON por evento: `time`, `level`, `msg`,
`requestId` e campos. O `x-request-id` volta em toda resposta; com ele, ache todas as linhas do request:

```bash
docker logs <container-do-app> 2>&1 | grep '"requestId":"<id>"' | jq .
docker logs <container-do-app> 2>&1 | jq -c 'select(.level == "error")'
```

Os logs não carregam dado pessoal: `logError` limpa o erro
([#202](https://github.com/KalleoPinheiro/estomasystech/issues/202)) e o logger redige **todo** campo e
mensagem antes de escrever (campo sensível vira `[redigido]`; e-mail, número longo, URL com query e
credencial viram marcador; [ADR-060](../adr/060-redacao-central-de-pii-nos-logs.md)). A auditoria dos
pontos de log, sempre com dado mascarado, está em
[`auditoria-logs-pii-2026-10.md`](auditoria-logs-pii-2026-10.md); repita-a na rotina mensal e **nunca
cole linha crua de log em chat, issue ou PR**. O erro não tratado que o próprio Next escreve (`⨯ …`) segue em texto; o
mesmo erro sai limpo e em JSON (`Erro não tratado na requisição`).

#### 9.4.1 Web Vitals de campo (#559, [ADR-086](../adr/086-web-vitals-de-campo-no-log-estruturado.md))

O navegador logado (casco da clínica e plataforma, por `POST /api/me/web-vitals`; portal do paciente, do responsável e do parceiro, por `POST /api/portal/web-vitals`, #643) manda LCP, INP, CLS, TTFB e FCP da página
que fechou, em uma requisição por visita. Cada medida vira uma linha `web-vital` no log, sem conta, empresa
ou paciente:

```json
{"time":"…","level":"info","msg":"web-vital","metric":"LCP","value":1834.457,"rating":"good","route":"/pacientes/:id","width":400,"role":"profissional"}
```

Campos: `metric` (`LCP`, `INP`, `CLS`, `TTFB`, `FCP`), `value` (ms; o CLS não tem unidade), `rating`
(`good`, `needs-improvement`, `poor`, ou `null`), `route` (sem id, query ou hash), `width` (janela
arredondada de 50 em 50 px: 350 e 400 são celular, 750 tablet, 1300 desktop) e `role`. No portal o `role` é `patient`, `guardian` ou `partner`; a linha nunca leva o paciente, o responsável nem o paciente representado, então a leitura do portal não separa pessoas.

```bash
# p75 do LCP por rota, no celular (width <= 400); para só o portal, acrescente
# `and (.role == "patient" or .role == "guardian" or .role == "partner")` ao select
docker logs <container-do-app> 2>&1 \
  | jq -c 'select(.msg == "web-vital" and .metric == "LCP" and .width <= 400) | {route, value}' \
  | jq -s 'group_by(.route) | map({route: .[0].route, n: length, p75: (map(.value) | sort | .[(length * 0.75 | floor)])})'
# quantas visitas ficaram "poor" por métrica
docker logs <container-do-app> 2>&1 | jq -c 'select(.msg == "web-vital" and .rating == "poor") | .metric' | sort | uniq -c
```

Metas (as mesmas do gate de laboratório): LCP ≤ 2,5 s, CLS < 0,05, INP ≤ 200 ms. Visita que fecha a aba
sem o navegador disparar o envio não conta; a amostra é de tendência, não de contagem exata. O login e as
páginas públicas não enviam (as duas rotas exigem sessão). A equipe da clínica que abre o `/portal`
recebe `403` na rota do portal, sem registro.

### 9.5 GlitchTip (error tracking)

Opcional: sem `GLITCHTIP_DSN` o app funciona igual. **Em produção está ligado desde 2026-10-19**
como serviço de um clique do Coolify (decisão do Kalléo: só GlitchTip, sem OpenTelemetry nem
SaaS; o código do app não mudou). Medição de memória antes de subir: ~360 MiB com carga. O que sai
do app e o que nunca sai: [`integrations/glitchtip.md`](integrations/glitchtip.md).

**Subir (uma vez).** No projeto do Coolify: *+ New → Service → GlitchTip*. Antes do primeiro
*Deploy*, em *Edit Compose File*:

1. Tire `SERVICE_URL_GLITCHTIP_8000` do `web` e a linha `GLITCHTIP_DOMAIN=${SERVICE_URL_GLITCHTIP}`:
   as duas fazem o Coolify gerar domínio público. Em *Domains*, deixe o `web` **vazio**.
2. Em `web` **e** `worker`: `ENABLE_USER_REGISTRATION=false`, `GLITCHTIP_MAX_EVENT_LIFE_DAYS=30` e
   `GLITCHTIP_DOMAIN=http://localhost:8000`.
3. Em `web`, `worker` e `migrate`: o host do `DATABASE_URL` é o **nome do container**
   (`postgres-<uuid>`) e `REDIS_URL=redis://redis-<uuid>:6379/0`. Na rede `coolify`, os nomes curtos
   `postgres` e `redis` são o banco e o redis **do próprio Coolify** (o `createsuperuser` falhou
   com "password authentication failed" por isso).
4. `redis` com tag fixa (`redis:7.4-alpine`); `web` com `ports: ['127.0.0.1:8001:8000']` (a 8000
   do host é do painel do Coolify).
5. Ligue *Connect To Predefined Network* (o app chega ao GlitchTip pela rede `coolify`) e faça
   *Deploy*. O `migrate` roda e sai com 0; `web`, `worker`, `postgres` e `redis` ficam *healthy*.
6. Operador: *Terminal* do Coolify no container `web`, `./manage.py createsuperuser`. Senha no
   Bitwarden e 2FA ligado pela interface.
7. Interface, da máquina do operador: `ssh -N -L 8000:127.0.0.1:8001 vps` e
   `http://localhost:8000`. Se a lista ficar girando, o túnel caiu: reabra e recarregue.
8. Crie organização e projeto (plataforma Node). Copie o DSN trocando o host pelo container `web`:
   `GLITCHTIP_DSN=http://<chave>@web-<uuid>:8000/<projeto>`. No app: variável *Runtime only* e
   *Restart* (sem build).
9. Avisos por e-mail: nas *Environment Variables* do serviço GlitchTip (não no compose, que já lê
   as duas), `EMAIL_URL=smtp+tls://resend:<chave>@smtp.resend.com:587` (chave do Resend só de envio,
   própria do GlitchTip, com *Lock*, sem *Build time*) e `DEFAULT_FROM_EMAIL=alertas@mail.kalleopinheiro.com.br`
   (domínio verificado no Resend); *Restart*. Sem isso o padrão é `consolemail://` e nada sai. No
   projeto: *Settings → Project Alerts*, 1 evento em 1 minuto, destinatário e-mail; o time do
   operador precisa estar ligado ao projeto (*Organization → Teams → Projects*). Provado em
   2026-10-19 (o primeiro aviso caiu no lixo eletrônico: marque o remetente como confiável).

**Prova (feita em 2026-10-19, somente leitura no host).** De dentro do container do app:
`fetch('http://web-<uuid>:8000/_health/')` responde `200`; um evento de teste montado como o
`buildEvent` (sem `request`, `user` nem `breadcrumbs`), lendo o DSN do ambiente sem imprimir a chave,
recebe `200` em `/api/<projeto>/store/` e aparece como issue na interface. Resolva a issue de teste.

**Decisões.** A interface só abre por túnel SSH, sem rota no Traefik. Retenção: **30 dias**. O
banco do GlitchTip **não entra no backup** (§ 5): não guarda dado de paciente e perdê-lo só perde
o histórico de erros. O erro do navegador **não é capturado por ora**: só o servidor envia eventos.
Atualização: tags fixas (GlitchTip 6.0, `redis:7.4-alpine`), trocadas só com nota de versão lida;
depois de atualizar o Coolify, confira se o compose editado do serviço continua igual. Risco
aceito: o `web` do GlitchTip está na rede `coolify`, como o app.

**Desligar.** Parar o envio: apague `GLITCHTIP_DSN` do app e faça *Restart*. Tirar o GlitchTip:
*Stop* e *Delete* do serviço com os volumes.

**Formato compose** (dev e o formato não usado em produção): `docker-compose.glitchtip.yml` no fim
do `COMPOSE_FILE`, com `GLITCHTIP_DB_PASSWORD` (`openssl rand -hex 24`) e `GLITCHTIP_SECRET_KEY`
(`openssl rand -hex 32`) no `.env`; `docker compose up -d glitchtip`,
`docker compose exec glitchtip ./manage.py createsuperuser`, túnel
`ssh -L 8000:127.0.0.1:8000 <servidor>` e `GLITCHTIP_DSN=http://<chave>@glitchtip:8000/<projeto>`.
O modo `all_in_one` usa cerca de 512 MB a mais.

### 9.6 Fumaça pós-deploy (somente leitura)

**Automática (ADR-095):** `FUMACA_URL=https://… FUMACA_VERSAO=X.Y.Z scripts/release/fumaca-producao.sh`
roda a tabela abaixo sem login e sem escrita (liveness, readiness, TLS/HSTS, redirecionamento HTTPS, CSP
com nonce, cabeçalhos, rotas de job fechadas e versão pública em `GET /api/health/version`, que devolve só
`{ version }`, sem SHA). Com `FUMACA_SHA_ESPERADO` e `FUMACA_SHA_IMPLANTADO` (lido no Coolify) confere
também o SHA do deployment. `FUMACA_PESADA=1` liga o passo opcional `fumaca_pesada` (9 logins falhos e rajada
de 300 requisições), que dispara limite por IP: não entra no automático. Imprime `OK <item>` ou
`FALHOU <item>: <motivo>`, nunca corpo de resposta, e sai 1 se algo falhou. Os comandos manuais abaixo
continuam valendo para investigar um item.

Roda depois de todo deploy e em qualquer revisão de produção. Não escreve nada, não usa login nem
dado de paciente. Substitua `U=https://estomasystech.kalleopinheiro.com.br`.

| Confere | Comando | Esperado |
| --- | --- | --- |
| liveness | `curl -s -o /dev/null -w '%{http_code}' $U/api/health` | `200` |
| readiness | `curl -s $U/api/health/ready` | `200`; corpo só com `database` e `migrations`, ambos `ok` |
| TLS e HSTS | `curl -sI $U/login` | `200`; `strict-transport-security` presente; HTTP em `http://…` redireciona para HTTPS |
| CSP única com nonce | `curl -sI $U/login \| grep -ic '^content-security-policy'` | `1`, com `nonce-` na política |
| demais cabeçalhos | `curl -sI $U/login` | `x-frame-options`, `x-content-type-options`, `referrer-policy`, `cross-origin-opener-policy` e `cross-origin-resource-policy` presentes, sem duplicar a CSP |
| rotas de job fechadas | `curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/alerts/run` (sem `x-cron-secret`) | `401` (`503` significa `CRON_SECRET` ausente; `200` seria falha grave) |
| cookies | DevTools → Application → Cookies, depois de um login | cookie de sessão com `Secure`, `HttpOnly` e `SameSite` (exige login: não faz parte da fumaça sem conta) |
| salto do proxy | 9 `POST $U/api/auth/login -H 'content-type: application/json' -d '{}'` com `-H "x-forwarded-for: 203.0.113.$i"` diferente em cada um, 0,5 s entre eles | 5 × `401` e depois `429` com `Muitas tentativas de login`; só `401` = salto errado (o cliente escolhe o próprio IP) |
| rate limit | rajada paralela, ≥ 300 requisições com 60 simultâneas (o `rate-limit-app` é 20/s com rajada 60; um laço sequencial de `curl` fica abaixo disso e **não** dispara): `seq 1 300 \| xargs -P 60 -I{} curl -s -o /dev/null -w '%{http_code}\n' $U/login \| sort \| uniq -c` | dezenas de `429` (em 2026-10-19: 104 em `/login`, 219 em `/api/health`); só `200` = o roteador não referencia `rate-limit-app@file` (confira com `sudo docker inspect <container> --format '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{println}}{{end}}' \| grep middlewares`) |
| imagem | *Deployments* do Coolify | SHA igual ao esperado e `healthy` |

Sem o login, os itens que dependem de sessão (lembretes, evento `retention` na auditoria) se
verificam no painel: *Plataforma → Auditoria* mostra o evento `retention` do dia depois das 03:30
(§ 7.1), e as tarefas de lembretes e alertas mostram execução sem erro no Coolify.

## 10. Recuperação de emergência do Super Admin

Quando o Super Admin perdeu **tudo** — a senha, o e-mail ou o autenticador **e** os códigos de
recuperação. Perdeu só o celular: entre com um código de recuperação, sem script
([ADR-008](../adr/008-segundo-fator-do-super-admin.md)). Não há rota pública para isto: quem
tem `DATABASE_URL` já tem o banco ([ADR-009](../adr/009-recuperacao-de-emergencia-do-super-admin.md)).

1. De um checkout do repositório (Vercel) ou do host (VPS), com `DATABASE_URL` (conexão direta)
   e `APP_URL` (a URL pública `https://`), simule:
   `npm run admin:recover -- --novo-email=novo@clinica.com.br`
   (sem `--novo-email` o e-mail não muda). A simulação mostra a conta, o e-mail novo e o que
   será feito, e não grava nada.
2. Confira e aplique: repita o comando com `--confirmar`. Numa única transação o script:
   - remove o segundo fator e os códigos de recuperação;
   - invalida a senha atual (nenhuma senha entra) e reativa a conta se estiver desativada;
   - troca o e-mail, se pedido;
   - incrementa `session_version`: toda sessão aberta cai em até 60 s, inclusive a de quem
     tomou a conta com o e-mail antigo;
   - invalida convites e links de reset pendentes e grava o evento `account-recovery` na
     auditoria (hoje na trilha da clínica legada, até a trilha de plataforma existir).
3. O script imprime o link de definir senha — **só no terminal, nunca por e-mail**. Ele vale
   **1 hora** e uma vez. Não cole o link em chat ou ticket; se a hora passar, rode de novo (o link
   anterior deixa de valer).
4. Abra o link, defina a senha, entre em `/login` e cadastre o autenticador de novo; guarde os 10
   códigos de recuperação.

| Saída | Significado |
| --- | --- |
| `0` | aplicado, ou simulado sem `--confirmar` |
| `2` | comando ou pré-condição: flag desconhecida, `APP_URL` ausente ou sem `https://`, e-mail inválido, e-mail já usado por outra conta, nenhum Super Admin (use o § 8). Nada foi gravado |
| `1` | falha inesperada. Banco não abriu (ex.: `DATABASE_URL` errada, banco fora do ar): `Falha ao conectar ao banco (confira DATABASE_URL): nada foi alterado.` — nenhuma transação chegou a existir. Erro no meio depois de o banco abrir: a transação foi desfeita, nada foi alterado. Em ambos os casos, corrija e rode de novo |

### 10.1 Converter a trilha antiga de e-mail para id da conta (uma vez)

Depois que a versão com a DEV-262 estiver em produção ([ADR-112](../adr/112-login-na-trilha-pelo-id-da-conta.md)). Antes
não adianta: a versão anterior ainda grava e-mail. Use o mesmo túnel e clone descartável da tag do `data:reencrypt` (§ 3),
com `DATABASE_URL`, `DATABASE_SYSTEM_URL` e `DATA_ENCRYPTION_KEY`.

1. Confira que há backup do dia (`BACKUP_OK`): a troca não tem comando de volta.
2. Simule: `npm run audit:actor-ids`. Mostra só contagens (`a converter` e `sem conta correspondente`) e não grava nada.
3. Aplique: `npm run audit:actor-ids -- --confirmar`. Roda numa transação: ou converte tudo, ou nada muda.
4. Rode o passo 2 de novo: `a converter=0`. O que ficou em `sem conta correspondente` é e-mail de conta que mudou ou não
   existe mais; fica como está até a anonimização por retenção.

A conversão aparece na *Trilha da plataforma* como «Trilha de auditoria». Saída `2`: falta `DATABASE_SYSTEM_URL`.
