---
title: "Integração: Valid/VIDaaS (assinatura ICP-Brasil do receituário)"
status: living
audience: [dev, ops, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-05
---

# Valid/VIDaaS

## Propósito

A profissional assina o **receituário de enfermagem** com o próprio certificado ICP-Brasil A3 em
nuvem (o e-CPF gratuito do COFEN é emitido pela Valid/VIDaaS). Domínio: `pacientes-prontuario`
(PRO-RN-62). Decisão: [ADR-119](../../adr/119-assinatura-digital-icp-brasil.md).

| Campo | Valor |
| --- | --- |
| Direção | saída (nós chamamos o PSC) e entrada (o PSC devolve o navegador ao retorno OAuth2) |
| Obrigatória? | opcional: sem configuração o botão não aparece e a rota de início responde `503` |
| Gateway | `src/infrastructure/signature/vidaas-gateway.ts` |
| Porta (interface) | `src/application/ports/cloud-signature-gateway.ts` |
| Liga/desliga | `src/infrastructure/signature/signature-config.ts` |
| Fluxo | `src/lib/server/prescription-signature.ts` |
| Rotas | `POST /api/care-plans/:id/receituarios/:prescriptionId/assinatura` (início) e `GET /api/care-plans/assinatura-icp/callback` (retorno) |
| Doc oficial | DOC-ICP-17.01 (OAuth2 + PKCE dos PSCs) e manual de integração da Valid, entregue no credenciamento |

## Credenciais

| Credencial | Obrigatória | Onde obter | Formato |
| --- | --- | --- | --- |
| `VIDAAS_CLIENT_ID` | para ligar | credenciamento corporativo na Valid | texto |
| `VIDAAS_CLIENT_SECRET` | para ligar | idem | texto (segredo) |
| `VIDAAS_BASE_URL` | para ligar | idem: o host de homologação e o de produção vêm no credenciamento | `https://…`, sem barra no fim |
| `ICP_BRASIL_TRUST_ANCHORS` | para ligar | ACs raiz da ICP-Brasil publicadas pelo ITI (repositório da AC Raiz) | pacote PEM, em texto ou em Base64 numa linha |
| `APP_URL` | para ligar | já existe | origem pública do app |

- O recurso só liga com **todas** as variáveis. `VIDAAS_BASE_URL` não tem padrão que ligue o
  recurso: o host de homologação ainda não foi confirmado pela Valid (pendência do dono).
- Registre na Valid a URL de retorno `<APP_URL>/api/care-plans/assinatura-icp/callback`.
- Âncoras: baixe as raízes vigentes da ICP-Brasil no site do ITI, junte os PEM num arquivo e gere
  uma linha com `base64 -w0 raizes.pem`. Em homologação, use a raiz de teste que a Valid fornecer.
  Certificado ilegível ou pacote truncado (bloco `BEGIN` sem `END`) desliga o recurso (aviso no log):
  melhor desligado do que confiando pela metade.
- Rotação do segredo: troque a variável e reinicie o app. Nenhum token fica guardado.

## Contrato

1. **Início** (`POST …/assinatura`, só a prescritora): confere R4, autoria, receituário não
   anonimizado e não assinado, cliente autônoma com CPF (ADR-115). Gera `state` e o par PKCE
   (`S256`), devolve a URL `GET {VIDAAS_BASE_URL}/v0/oauth/authorize?scope=single_signature&…`
   e grava o estado do fluxo num cookie `HttpOnly`, cifrado com `DATA_ENCRYPTION_KEY`, restrito ao
   caminho do retorno e válido por 10 minutos.
2. **Autorização**: a profissional confirma no aplicativo VIDaaS (biometria ou PIN).
3. **Retorno** (`GET /api/care-plans/assinatura-icp/callback?code&state`): confere `state` e a
   sessão de quem iniciou, relê as regras, troca o `code` em `POST /v0/oauth/token`, monta o PDF
   PAdES no servidor e envia **só o hash SHA-256** em `POST /v0/oauth/signature`
   (`hash_algorithm=2.16.840.1.101.3.4.2.1`, `signature_format=CMS`, `alias=Receituario RCT-….pdf`).
   Recebe o CMS, embute no `/Contents`, verifica o PAdES (digest, assinatura, política ICP-Brasil,
   vigência, cadeia até as âncoras e CPF igual ao cadastrado) e só então grava.
4. **Prova**: `prescription_signatures` (migração `0109`, RLS + `FORCE`) guarda PDF assinado e
   Subject cifrados, hash, serial, emissor, política `AD-RB`, PSC e data. A conclusão é o evento
   `create` `receituario` com detalhe `assinatura digital ICP-Brasil`.

Nome do paciente, prescrição e qualquer dado clínico nunca saem do servidor.

## Modos de falha

O retorno volta para `/pacientes/<id>?aba=planoCuidados&plano=<plano>&assinatura=…`, que abre o
plano para mostrar o aviso; sem fluxo legível (cookie ausente ou vencido) volta para
`/pacientes?assinatura=erro&motivo=…`, que avisa na lista. A tela traduz o código por uma lista
fechada (motivo fora dela vira um texto genérico).

| Situação | Código | Visível para |
| --- | --- | --- |
| variável ausente | início `503`; retorno `nao_configurado` | profissional |
| cookie ausente, adulterado ou vencido, `state` ou sessão trocados | `fluxo_invalido` | profissional |
| cancelou no aplicativo (`error` no retorno) | `negado` | profissional |
| não é a prescritora, receituário em nome de outra profissional (nome/conselho diferente do cadastro da autônoma), receituário ou paciente anonimizado (também durante a espera no PSC), clínica com CNPJ ou sem CPF | `nao_permitido` (no início: `403`/`400`) | profissional |
| outra aba assinou antes | `ja_assinado` | profissional |
| PSC fora do ar, `HTTP` de erro ou resposta inesperada | `falha_provedor` | profissional + log (`Assinatura ICP-Brasil: o provedor falhou`, mensagem sem e-mail nem número longo) |
| certificado de outro CPF | `cpf_divergente` | profissional |
| cadeia não confiável, certificado vencido ou CMS inválido | `assinatura_invalida` | profissional |

Em todos os casos nada é gravado.

## Retenção e recifra

- Na anonimização por retenção (20 anos sem atividade, ADR-013), o PDF assinado sai e o CPF sai
  do Subject; nome e conselho da profissional, número `RCT-`, datas e hashes ficam (EQP-RN-08).
- `npm run data:reencrypt` regrava `signed_pdf` e `signer_cert_subject` com a chave atual
  (`CIPHERED_TABLES`).

## Teste local

Sem credencial da Valid não há fluxo real. A suíte cobre o fluxo inteiro com um PSC falso que
assina com uma AC de teste (`tests/support/fake-signature-gateway.ts`,
`tests/lib/server/prescription-signature.test.ts`).

## Limites conhecidos

- Só a profissional **autônoma** (CPF em `clinics.cpf`) assina nesta fase; clínica com várias
  profissionais entra com CPF por profissional na fase 2 (ADR-119).
- Política `AD-RB`: sem carimbo do tempo. A guarda de 20 anos verificável exige evoluir para
  `AD-RT`/`AD-RA` (ADR-119, pergunta aberta).
