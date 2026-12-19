---
title: "Homologação — validação logada efêmera, seed local e contas fictícias"
status: living
audience: [dev, ops, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-19
related: [docs/adr/124-eliminacao-do-ambiente-de-staging.md, docs/engineering/homologacao-cenarios.md, docs/engineering/producao.md, docs/engineering/onboarding.md]
---

# Validação logada e massa fictícia (sem ambiente permanente de staging)

> **Decisão (ADR-124, DEV-240, 2026-12-19):** o ambiente permanente de staging (branch `staging`, Vercel e Neon)
> foi eliminado. A validação logada roda em container Docker efêmero no CI (`validacao-logada.yml`) e como
> exigência obrigatória no SHA exato do `Release deploy`. Produção continua na VPS + Coolify
> ([`producao.md`](producao.md)).

## 1. Ambientes

| | Produção | Validação no CI (efêmera) | Dev local |
| --- | --- | --- | --- |
| Onde | VPS + Coolify | GitHub Actions (`docker compose`) | `npm run dev` ou `npm run ambiente:local` |
| `APP_ENV` | `production` (ou ausente com `NODE_ENV=production`) | `production` no app; `development` só no seed | `development` |
| Banco | Postgres 18 privado | Postgres 18 descartável | Postgres 18 local (`npm run ambiente:local`, [ADR-044](../adr/044-ambiente-local-completo-e-integracao-em-postgres-real.md)) |
| Dados | reais | fictícios (`scripts/seed/run.ts`) | seed opcional (`npm run seed:local`) |
| Integrações | reais | chaves descartáveis (sem envio real) | opcional |
| Ciclo de vida | permanente | criado e destruído a cada execução (`down -v`) | local |

## 2. Validação logada em container efêmero

**O que roda:** `scripts/validacao-logada/container.sh` (também via `npm run validacao-logada`):

1. Sobe Postgres 18 + imagem de produção (`docker-compose.yml`, projeto `estomasystech-validacao`) com segredos
   descartáveis (`POSTGRES_PASSWORD`, `AUTH_SECRET`, `DATA_ENCRYPTION_KEY`, `BLIND_INDEX_PEPPER`) e
   `API_RATE_LIMIT_MAX=100000`.
2. Espera o container `app` ficar `healthy` e `GET /api/health/ready` responder HTTP 200 com `"migrations":"ok"`.
3. Semeia a massa fictícia (`scripts/seed/run.ts`) com as **mesmas** chaves do container (`DATA_ENCRYPTION_KEY` e
   `BLIND_INDEX_PEPPER`).
4. Executa `scripts/validacao-logada/run.mjs` (Playwright): entra com **Admin**, **Atendente** e **Profissional**
   (login real por e-mail e senha), percorre o menu de cada papel (mais `/configuracoes/*` e `/auditoria` no Admin)
   em **360, 390, 768 e 1280**, exigindo:
   - status HTTP `< 400` sem redirecionamento inesperado;
   - `console.error`, `console.warn` e `pageerror` = 0;
   - violação de CSP = 0;
   - nenhuma resposta `4xx`/`5xx` de `/api/*`;
   - sem rolagem horizontal (`scrollWidth <= clientWidth`).
5. Grava uma captura PNG por tela/largura e `resultados.json` em `OUT_DIR` (padrão `qa-validacao-logada/`).
6. No `trap EXIT`, imprime logs do app em caso de falha, derruba os containers e apaga os volumes (`down -v`).

**Onde roda no CI:**

- `.github/workflows/validacao-logada.yml`: PRs prontos de código, pushes na `main` e `workflow_dispatch`.
- `.github/workflows/release-deploy.yml`: job `validacao-logada`, obrigatório no SHA exato junto com `validar`
  (build de produção + E2E completo nos 3 shards + ensaios de migração e rollback).

**Execução local:**

```bash
npm run validacao-logada                                 # constrói a imagem, sobe, semeia, valida e limpa
bash scripts/validacao-logada/container.sh --no-build    # reaproveita a imagem já construída
```

Para rodar só o script Playwright contra um servidor já no ar:

```bash
BASE_URL=http://localhost:3000 \
STAGING_SEED_PASSWORD=<senha do seed> \
OUT_DIR=qa-validacao-logada \
node scripts/validacao-logada/run.mjs
```

- **Variáveis:** `BASE_URL` (padrão `http://localhost:3000`), `STAGING_SEED_PASSWORD` (obrigatória no `run.mjs`;
  gerada automaticamente no `container.sh`), `PAUSE_MS` (padrão `0`; use `2000` se o servidor estiver com o limite
  padrão de 120 req/min em `/api/*`), `OUT_DIR` (padrão `qa-validacao-logada`) e `CHROME` (caminho opcional do
  Chromium).
- **O que não cobre (perda aceita no ADR-124):** URL pública permanente, Traefik/TLS/rate limit de borda (cobertos
  pela fumaça pós-deploy), MSW/R2 reais e estado acumulado entre deploys (esquema coberto por `compat-migracao` e
  `ensaio-migracao.sh`).

## 3. Fluxo de release (resumo)

O caminho até produção está detalhado em [`producao.md`](producao.md) § 3.1:

1. Branch curta a partir da `main`, PR pronto com CI, `Gate do PR` e `Validação logada` verdes.
2. Para publicar: `release:prepare` numa branch curta e PR `chore(release): vX.Y.Z`.
3. Disparo manual do workflow **Release deploy** a partir da `main`: `resumo-classe-3` → `validar` (build + E2E
   completo em 3 shards + ensaios) + `validacao-logada` (container efêmero) no SHA exato → clique do dono no
   Environment `producao` → backup, migração, deploy no Coolify, fumaça e tag.

## 4. Contas fictícias do seed

Senha de todas: `STAGING_SEED_PASSWORD` (mínimo 10 caracteres; `npm run ambiente:local` e
`scripts/validacao-logada/container.sh` geram automaticamente). O seed (`npm run seed:local`) é aditivo e
idempotente: em banco já semeado cria só o que falta e reaplica a senha às contas. O segundo fator (TOTP) é opcional
para toda a equipe ([ADR-118](../adr/118-segundo-fator-opcional-para-todos-os-papeis.md)).

| E-mail | Papel / clínica | Para testar |
| --- | --- | --- |
| `super@homologacao.invalid` | `super_admin` | plataforma, clínicas, suspensão, taxonomia; 403 em rota de clínica |
| `admin@homologacao.invalid` | `company_admin` · principal | tudo da clínica principal |
| `admin2@homologacao.invalid` | `company_admin` · principal | segundo admin: desativar um sem cair no último admin |
| `atendente@homologacao.invalid` | `atendente` · principal | agenda e cadastro, sem dado clínico, 403 em financeiro/estoque/grade |
| `profissional@homologacao.invalid` | `profissional` · principal | evolução e prontuário só de paciente com vínculo (Ana) |
| `profissional2@homologacao.invalid` | `profissional` · principal | outro vínculo e outra comissão (Bruno) |
| `inativo@homologacao.invalid` | `atendente` · principal, **inativa** | **erro**: login recusado |
| `admin-suspensa@homologacao.invalid` | `company_admin` · suspensa | **erro**: clínica suspensa, login negado (403) |
| `admin-vizinha@homologacao.invalid` | `company_admin` · vizinha | isolamento entre empresas; admin único (409 ao desativar); clínica sem CNPJ (recibo bloqueado) |
| `paciente@homologacao.invalid` | `patient` | portal com termo de tratamento e de imagem aceitos: agendar, remarcar, foto |
| `paciente-novo@homologacao.invalid` | `patient` | portal sem nenhum termo: fluxo de aceite, foto bloqueada |
| `responsavel@homologacao.invalid` | `guardian` | portal em nome de menor de idade |
| `parceiro@homologacao.invalid` | `partner` | portal do parceiro |

Os casos de validação que cada conta exercita estão em [`homologacao-cenarios.md`](homologacao-cenarios.md).

Massa (`npm run seed:local`, idempotente; `scripts/seed/`): 3 clínicas (principal, suspensa, vizinha com 3 pacientes),
40 pacientes (sem e-mail, sem CPF, menor com responsável), 2 profissionais, 6 procedimentos, agenda de 7 semanas com
realizadas, cancelamento tardio e falta, faturas pagas e vencidas, avaliações seriadas (ferida melhorando e piorando)
e estoque com lote vencido, estoque baixo e estoque zerado.

Cenários com dado específico (`scripts/seed/cenarios.ts`), aditivos e idempotentes: pausa de almoço 12:00–13:00 na
grade da principal; repasse percentual (40%) da Ana; kits de *Curativo simples* e *Troca de bolsa de estomia*;
responsável técnico da principal (documentos clínicos liberados); consulta concluída e fatura paga na vizinha (recibo
bloqueado por CNPJ); histórico de `paciente@` (consulta daqui a ~2 h, outra daqui a ~10 dias, uma concluída com
fatura pendente, condição com 3 avaliações e retorno pendente); a parceira indica 2 pacientes e um deles já aceitou
compartilhar. A vizinha nasce escura e âmbar.

## 5. Travas anti-produção

- `scripts/seed/run.ts` recusa `APP_ENV=production` e qualquer host listado em `PRODUCTION_DB_HOSTS` (fail-closed).
- `scripts/ambiente/config.ts` recusa `APP_ENV=production`, `NODE_ENV=production`, host em `PRODUCTION_DB_HOSTS` e
  qualquer `DATABASE_URL` que não seja da própria máquina.
- Nunca cadastre dados reais de pacientes em execuções locais ou de CI.
