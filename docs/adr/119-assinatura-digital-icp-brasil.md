---
title: "ADR 119 — Assinatura digital ICP-Brasil em nuvem (A3 / PAdES) nos documentos clínicos (#958)"
status: draft
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-03
related:
  - docs/adr/116-receituario-congelado-na-emissao.md
  - docs/adr/115-cliente-autonoma-com-cpf-cifrado.md
  - docs/adr/110-rls-por-clinica-spike-e-plano-de-rollout.md
  - docs/adr/006-chave-de-dados-clinicos.md
  - docs/adr/015-servidor-sem-cifra-de-disco.md
  - docs/adr/013-retencao-por-anonimizacao.md
  - docs/adr/031-retencao-em-dias-inteiros-e-fonte-unica.md
  - docs/clinico/aceleradores-estomaterapia.md
  - docs/domains/pacientes-prontuario/README.md
  - docs/domains/equipe-parceiros/README.md
---

# ADR 119 — Assinatura digital ICP-Brasil em nuvem (A3 / PAdES) nos documentos clínicos (#958)

- **Data:** 2026-12-03
- **Status:** proposto (aguarda decisão do dono sobre provedor, escopo da PoC e eventual custo antes da implementação — regra 5 e critério 4 da `#958`).
- **Domínios afetados:** `pacientes-prontuario` (documentos, receituário), `portal` (entrega ao paciente), `acesso` (identidade/CPF da profissional signatária).

## Contexto

A clínica solicitou assinatura digital ICP-Brasil nos documentos emitidos pelo sistema (issue `#958`, reforçada por achado de uso real em `#improvements` em 2026-10-30). O ecossistema normativo e clínico traz três restrições concretas:

1. **Regulação profissional e legal:** a **Resolução COFEN nº 754/2024** trata do prontuário eletrônico na Enfermagem e exige assinatura digital qualificada ICP-Brasil para o modelo *paperless*; seu Art. 4º atribui o fornecimento do certificado à instituição empregadora ou, no caso de profissional autônoma/liberal, à própria profissional. A **Lei 14.063/2020** classifica a ICP-Brasil como assinatura eletrônica qualificada, e a **Lei 13.787/2018** exige guarda mínima de 20 anos (alinhada à política de retenção em [ADR-013](./013-retencao-por-anonimizacao.md)).
2. **Certificado gratuito do COFEN:** o Conselho Federal de Enfermagem disponibiliza gratuitamente aos profissionais inscritos, ativos, regulares e com e-CIP no aplicativo CD-Enf um **e-CPF A3 ICP-Brasil em nuvem** pelo portal `certificadodigital.cofen.gov.br`, operado em parceria com a **Valid (VIDaaS)**, com autorização por aplicativo mobile (`VIDaaS`, push/QR Code + biometria ou PIN).
3. **Decisão de segurança já fechada (`#958` / [`aceleradores-estomaterapia.md`](../clinico/aceleradores-estomaterapia.md) decisão 3):** **a chave privada nunca fica no servidor**. O uso de certificado A1 guardado no servidor fica descartado em definitivo: um vazamento permitiria assinar em nome da enfermeira.

No estado atual do código, o **Receituário de enfermagem em PDF** (`nursing_prescriptions`, número `RCT-XXXXXXXX`, [ADR-116](./116-receituario-congelado-na-emissao.md), desenhado em `src/lib/documents/prescription-pdf.ts` via `pdf-lib`) já congela o conteúdo na emissão e produz um PDF binário no servidor, sendo o alvo definido pela `#958` para a prova de conceito (PoC).

## Levantamento de provedores em nuvem (A3 / PSC)

| Opção | Provedores analisados | Compatível com certificado gratuito do COFEN? | Protocolo e PAdES | Exposição de dado clínico (LGPD) | Custo e credenciamento |
| --- | --- | --- | --- | --- | --- |
| **A — Integração direta com PSC via OAuth2** | **VIDaaS (Valid)** / IntegraICP (também existem BirdID/Soluti, SafeID/Safeweb e SerproID como PSCs distintos) | **Sim (nativo no VIDaaS).** Outros PSCs (BirdID, SafeID, SerproID) não cobrem o gratuito do COFEN e exigiriam contratos separados. | OAuth2 + push/QR Code no app do celular (`scope=sign` ou sessão de lote de até 12 h) + webhook. Se a API direta devolver assinatura RAW/CMS de hash, o servidor monta e mantém o container PAdES (`/ByteRange`, CMS e eventual TSA RFC 3161). | **Mínima** quando usado o endpoint de assinatura por **hash SHA-256**: nome do paciente e prescrição não deixam o servidor. | Certificado gratuito para a enfermeira via COFEN. **Integração B2B exige credenciamento corporativo na Valid** (`client_id`/`client_secret`, sandbox) e verificação comercial de eventual taxa de canal ou pacote transacional. |
| **B — Agregador multi-PSC especializado em ICP-Brasil** | **Lacuna (Rest PKI / Signer)**, **Certillion**, **BRy Cloud** | **Sim.** Uma única API cobre VIDaaS (COFEN) e demais PSCs ICP-Brasil (BirdID, SafeID, SerproID, RemoteID). | API REST + OAuth2 pronta para **PAdES (DOC-ICP-15 AD-RB, AD-RT e políticas de arquivamento com carimbo do tempo ACT RFC 3161)** e validação contra cadeia ICP-Brasil; elimina montagem manual de ASN.1/PAdES quando usada em nuvem. | **Depende da topologia:** no fluxo padrão em nuvem (como Rest PKI / CloudHub), **o PDF clínico inteiro é enviado ao agregador** para preparar/finalizar o PAdES, embora o PSC receba apenas o hash para assinar. Só mantém conteúdo fora de terceiros se o produto oferecer preparação e finalização PAdES **locais** (SDK local + assinatura remota só de hash); salvo essa configuração, a opção fica sujeita à transferência do PDF ao agregador. | **Custo recorrente obrigatório:** licença de plataforma/API (mensalidade e/ou pacote por documento/assinatura; faixa típica de mercado entre R\$ 0,50 e R\$ 3,00+ por documento, além de planos corporativos sob consulta). |
| **C — Plataforma genérica de assinatura de contratos** | ZapSign, ClickSign, D4Sign | Parcial (algumas aceitam certificado em nuvem como módulo pago). | Envio do PDF completo à nuvem da plataforma; UX voltada a contratos comerciais. | **Alta:** envia PDF com dados clínicos sensíveis em claro para servidor de terceiros fora do controle direto da clínica. | Mensalidade + taxa por documento ICP-Brasil, sem ganho clínico frente à Opção B. **Descartada.** |
| **D — Certificado A1 armazenado no servidor** | — | Não se aplica ao A3 em nuvem do COFEN. | Assinatura local em HSM software/arquivo no servidor. | Incompatível com a política de autoria: servidor teria posse da chave privada. | **Descartada na `#958`.** |

## Decisão (desenho proposto para a PoC e evolução)

**Não iniciar implementação ou contratação antes da escolha do dono (regra 5).** Fica proposto o desenho abaixo em quatro eixos, compatível tanto com a **Opção A** (começando direta na Valid/VIDaaS caso o credenciamento não tenha custo proibitivo e cubra PAdES ou assinatura por hash viável) quanto com a **Opção B** (caso o dono aprove orçamento para agregador multi-PSC, definindo contratualmente e tecnicamente entre preparação PAdES local sem envio do PDF ou transferência do PDF ao agregador sob escopo LGPD):

### 1. Quem assina

- Apenas a **profissional autenticada na sessão** com permissão clínica (`professional`, ou `company_admin` atuando como profissional vinculada/autônoma — `PRO-RN-03`) **que corresponda à prescritora congelada no receituário** (`signer` em `PRO-RN-40`).
- `atendente` e `super_admin` nunca assinam documentos clínicos (`403`), e não existe assinatura em nome de terceiros. Se outra profissional habilitada assumir o caso e precisar assinar, ela deve emitir um **novo receituário** congelado em seu próprio nome (com novo número `RCT-`), mantendo consistência absoluta entre a prescritora impressa no PDF e a signatária criptográfica.
- A autorização criptográfica ocorre **no aparelho da própria profissional** (aplicativo `VIDaaS` ou app do PSC escolhido, via biometria ou PIN), a cada assinatura ou em sessão de curta duração explicitamente autorizada por ela.
- Antes de consolidar a assinatura, o servidor extrai o CPF do certificado ICP-Brasil — suportando **ambos os perfis da ICP-Brasil (DOC-ICP-04)**: `serialNumber` no `Subject` (perfil novo) e `otherName` OID `2.16.76.1.3.1` (perfil legado) — e exige correspondência exata com o CPF cadastrado da profissional signatária.

### 2. O que é assinado

- **PoC (Fase 1 — `#958`):** exclusivamente o **Receituário de enfermagem em PDF** (`nursing_prescriptions`, `RCT-XXXXXXXX`, [ADR-116](./116-receituario-congelado-na-emissao.md)), emitido de forma imutável no servidor.
- **Evolução posterior (Fase 2):** relatório clínico de condição, plano de cuidados, declaração de comparecimento, encaminhamento e termos de consentimento, à medida que tiverem emissão PDF congelada.
- **Padrão criptográfico e preservação de 20 anos:** **PAdES** (DOC-ICP-15) embutido diretamente no arquivo PDF — sem arquivos `.p7s` destacados.
  - **AD-RB** (*Referência Básica*) atende apenas à verificação imediata enquanto o certificado da signatária estiver válido; **AD-RT** (*Referência de Tempo*, com carimbo RFC 3161 de ACT credenciada) estende a validade além da expiração do certificado da signatária, **mas não garante sozinha verificação pelos 20 anos completos** (o certificado da própria ACT também expira e listas de revogação/respostas OCSP podem deixar de estar disponíveis).
  - Para a guarda legal de 20 anos (Lei 13.787/2018 e Res. COFEN 754/2024), a evolução para produção precisará definir explicitamente uma política de arquivamento/longo prazo (ex.: **AD-RA** / **PAdES-LTA**, com incorporação das evidências de revogação na emissão e rotina periódica de renovação de carimbo do tempo antes do vencimento da ACT). Na PoC, valida-se inicialmente o fluxo técnico em **AD-RB** ou **AD-RT** conforme decisão do dono.
- **Minimização LGPD:** priorizar o fluxo em que preparação do `/ByteRange` e finalização do PDF ocorram no servidor EstomaSysTech e apenas o **hash SHA-256** trafegue até o PSC; caso seja escolhido agregador em nuvem que receba o PDF inteiro (como o modo CloudHub padrão), o provedor passa a operar como suboperador LGPD sujeito a DPA e avaliação antes de produção.

### 3. Onde fica a prova

- **Binário do PDF assinado (imutável e cifrado em repouso):** o PDF contém texto clínico do paciente (`PRO-RN-12`). Como o volume local de produção não possui cifra de disco LUKS ([ADR-015](./015-servidor-sem-cifra-de-disco.md)), **gravar em `UPLOADS_DIR` exige cifrar o binário na aplicação antes de escrever em disco** (nos moldes do [ADR-006](./006-chave-de-dados-clinicos.md), com `DATA_ENCRYPTION_KEY`), ou restringir o armazenamento sem cifra de aplicação a bucket privado com SSE comprovada (`PHOTO_STORAGE=s3`). Em ambos os casos o arquivo fica sob o prefixo isolado por empresa `<clinic_id>/signed-documents/prescriptions/<prescriptionId>.pdf` (nunca exposto por URL pública), e o download passa pelas rotas autenticadas da equipe e do portal do paciente ("Meus receituários", `PRO-RN-13` / [ADR-116](./116-receituario-congelado-na-emissao.md)) com `Cache-Control: no-store`, escopo de empresa (`sessionScope`), vínculo R4 e evento `read` em auditoria.
- **Metadados da prova no PostgreSQL:** em migração aditiva futura sobre `nursing_prescriptions` (ou tabela dedicada ligada por `(clinic_id, prescription_id)` com política `clinic_isolation` e `FORCE ROW LEVEL SECURITY`, [ADR-110](./110-rls-por-clinica-spike-e-plano-de-rollout.md)), guardar apenas: `signed_pdf_key`, `signed_pdf_sha256`, `signer_cert_subject`, `signer_cert_serial`, `signer_cert_issuer`, `signature_policy` (`AD-RB` | `AD-RT` | `AD-RA`), `psc_provider`, `signed_at` e `tsa_timestamp_at`. **Nenhuma chave privada, PIN ou token de longa duração** é persistido.
- **Auditoria e retenção LGPD (`EQP-RN-08`):** cada conclusão de assinatura grava auditoria write-ahead (`create` / `sign` em `receituario`, sem dado clínico em claro). Em certificados ICP-Brasil PF, o `Subject` carrega o CPF em `serialNumber` (DOC-ICP-04); portanto, na anonimização por retenção após 20 anos sem atividade clínica ([ADR-013](./013-retencao-por-anonimizacao.md), [ADR-031](./031-retencao-em-dias-inteiros-e-fonte-unica.md), [ADR-116](./116-receituario-congelado-na-emissao.md)), o processo exclui o PDF assinado do storage, zera `content = null` **e remove o CPF de `signer_cert_subject`**, mantendo apenas o nome e o conselho da profissional conforme `EQP-RN-08`, além do número `RCT-`, datas e hashes não identificadores.

### 4. Como validar

- **Validação oficial externa (paciente, farmácia, COREN, auditoria):** por usar PAdES ICP-Brasil padrão embutido no PDF, qualquer destinatário valida a assinatura de forma independente no portal oficial **VALIDAR do ITI** (`https://validar.iti.gov.br/`) ou em leitores padrão como Adobe Acrobat Reader, sem depender de consulta online ao EstomaSysTech.
- **Validação interna no servidor antes de confirmar a assinatura:** o servidor deve **verificar criptograficamente a assinatura CMS/PAdES sobre o `/ByteRange` do PDF final** (provando que a chave do certificado de fato assinou os bytes exatos do documento), além de conferir o hash SHA-256 do documento preparado, a cadeia ICP-Brasil, a validade temporal do certificado e eventual carimbo do tempo no momento da assinatura, e a correspondência do CPF (`Subject.serialNumber` ou `otherName` OID `2.16.76.1.3.1`) com a prescritora autenticada.
- **Representação visual no PDF:** bloco informativo complementar na área de assinatura de `src/lib/documents/prescription-pdf.ts` indicando assinatura eletrônica qualificada ICP-Brasil, nome e COREN da profissional, data/hora explícita no fuso `APP_TIMEZONE` e orientação de conferência em `validar.iti.gov.br`. O selo visual não substitui a assinatura criptográfica PAdES.

## Decisões pendentes do dono antes da PoC

Antes de escrever código ou habilitar credenciais para a PoC da `#958`, o Kalléo precisa decidir:

1. **Caminho de integração e orçamento:** tentar primeiro a **Opção A** (solicitar credenciamento de integrador direto na Valid/VIDaaS, cobrindo o certificado gratuito do COFEN e apurando eventual custo B2B) **ou** aprovar orçamento para a **Opção B** (contratar agregador multi-PSC como Lacuna Rest PKI / Signer, Certillion ou BRy Cloud — e definir se aceita transferência do PDF ao agregador ou exige preparação/finalização PAdES local).
2. **Política PAdES na PoC e guarda de 20 anos:** validar a PoC inicialmente em **AD-RB** ou **AD-RT** (com Autoridade de Carimbo do Tempo RFC 3161), e confirmar se a meta de produção adotará política de arquivamento com renovação de carimbo e evidências de revogação (**AD-RA** / **PAdES-LTA**) para cobrir integralmente os 20 anos.
3. **Credenciais de homologação:** disponibilizar chaves de sandbox do provedor escolhido e acesso a um certificado de homologação (ou VIDaaS de teste) para validar o PDF gerado no `validar.iti.gov.br`.
4. **CPF da signatária em clínicas multi-profissional:** limitar a PoC inicial à profissional autônoma (que já possui CPF cifrado em `clinics`, [ADR-115](./115-cliente-autonoma-com-cpf-cifrado.md)) ou incluir campo opcional de CPF cifrado em `professionals` (mudança classe 3) para conferência do CPF no certificado (`Subject.serialNumber` / OID `2.16.76.1.3.1`) em equipes?

## Consequências

**Positivas**

- Nenhuma chave privada ou credencial sensível do certificado reside no servidor do EstomaSysTech.
- O receituário já congelado pelo [ADR-116](./116-receituario-congelado-na-emissao.md) oferece uma base determinística para assinar o documento exato entregue ao paciente sem precisar refazer os demais documentos antes da PoC, garantindo vínculo entre prescritora impressa e signatária criptográfica.
- O padrão PAdES garante verificação externa independente no `validar.iti.gov.br`, atendendo à Res. COFEN nº 754/2024 e às exigências de cifra em repouso e retenção LGPD (`PRO-RN-12`, `EQP-RN-08`).

**Negativas / custos aceitos**

- Toda assinatura em nuvem exige interação ou sessão ativa autorizada pelo app móvel da profissional no momento da emissão (fluxo assíncrono/OAuth2 em vez de clique instantâneo local).
- Caso o caminho escolhido no futuro limite-se inicialmente ao VIDaaS (Opção A), profissionais que utilizarem outros PSCs pagos (BirdID, SafeID, SerproID) exigirão adaptação posterior ou migração para agregador multi-PSC (Opção B).
- A implementação da PoC permanece bloqueada até definição comercial, de política de arquivamento e credenciamento do provedor pelo dono.

**O que esta decisão fecha:** descarta de forma definitiva o armazenamento e o uso de certificados A1 do lado do servidor, recusa gravação em claro de PDF clínico em volume local sem LUKS ([ADR-015](./015-servidor-sem-cifra-de-disco.md)) e impede envio irrestrito de prontuários em claro para plataformas genéricas de assinatura.

## Relacionado

- Issue [`#958`](https://github.com/KalleoPinheiro/estomasystech/issues/958) e [`docs/clinico/aceleradores-estomaterapia.md`](../clinico/aceleradores-estomaterapia.md) (§ 2.5, proposta P2-5 e decisão 3).
- [ADR-116](./116-receituario-congelado-na-emissao.md) — Receituário de enfermagem congelado na emissão (`PRO-RN-40`).
- [ADR-115](./115-cliente-autonoma-com-cpf-cifrado.md) — Cliente autônoma com CPF cifrado.
- [ADR-110](./110-rls-por-clinica-spike-e-plano-de-rollout.md) — RLS por clínica e `FORCE ROW LEVEL SECURITY`.
- [ADR-006](./006-chave-de-dados-clinicos.md) e [ADR-015](./015-servidor-sem-cifra-de-disco.md) — Cifra de dados clínicos na aplicação e servidor sem LUKS.
- [ADR-013](./013-retencao-por-anonimizacao.md), [ADR-031](./031-retencao-em-dias-inteiros-e-fonte-unica.md) e [`docs/domains/equipe-parceiros/README.md`](../domains/equipe-parceiros/README.md) (`EQP-RN-08`) — Retenção de 20 anos e anonimização.
