---
title: "ADR 120 — Medição de ferida com o Cutimed Wound Navigator (#976)"
status: draft
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-04
related:
  - docs/adr/062-time-completo-na-avaliacao-de-ferida.md
  - docs/adr/015-servidor-sem-cifra-de-disco.md
  - docs/adr/018-transferencia-internacional-ue.md
  - docs/adr/030-textos-lgpd-ligados-sem-revisao-juridica.md
  - docs/domains/pacientes-prontuario/README.md
---

# ADR 120 — Medição de ferida com o Cutimed Wound Navigator (#976)

- **Data:** 2026-12-04
- **Status:** proposto (discovery concluído sem implementação — aguarda confirmação do dono para fechar `#976` ou envio opcional de PDF anonimizado).
- **Domínios afetados:** `pacientes-prontuario` (avaliação de ferida, fotos e compliance LGPD).

## Contexto

A clínica sugeriu integrar ou importar dados do **Cutimed Wound Navigator**, aplicativo móvel utilizado para fotografar feridas com marcador/régua de calibração e gerar relatório com medidas e indicações de cobertura (`#976`, relato no canal `#improvements` out–nov/2026). No EstomaSysTech, a avaliação seriada de ferida (`ConditionAssessment`, `PRO-RN-04`, `PRO-RN-24`, `PRO-RN-50`) já registra comprimento, largura, profundidade (mm), área (`C × L`), tecido predominante, percentuais por tecido, protocolo TIME completo, sinais NERDS/STONEES e biofilme, além de fotos sanitizadas sem EXIF/GPS (`PRO-RN-07`) condicionadas ao termo de imagem (`PRO-RN-23`).

Este ADR responde às perguntas abertas da `#976` e registra a recomendação técnica e de conformidade antes de qualquer código.

## Levantamento técnico e regulatório

### 1. API, exportação estruturada e custo

- **App gratuito da clínica (`Cutimed Wound Navigator`):** desenvolvido pela **Essity** em parceria com a startup suíça **imito AG**. É um aplicativo móvel **fechado (*standalone*)**: reconhece o marcador/régua física da Essity para estimar medidas 2D pela câmera, coleta critérios básicos da lesão, sugere produtos do portfólio comercial *Cutimed* e exporta apenas um **relatório digital em PDF** para o usuário compartilhar no aparelho. **Não oferece API pública, webhook, deep link estruturado nem exportação JSON/CSV.**
- **Plataforma corporativa da fornecedora técnica (`imitoWound Enterprise` / `WoundGenius`):** a **imito AG** comercializa separadamente integração com EHRs via **HL7, FHIR e DICOM**, além de SDKs móveis nativos (Android/iOS). Trata-se de produto corporativo distinto do app gratuito da Essity, sem tabela pública de preços (cotação *enterprise* sob consulta) e **sem SDK web/JavaScript *self-service*** voltado a PWA/Next.js.

### 2. Impacto LGPD (art. 5º II, art. 11, art. 33 e papel de operador)

- **Uso *standalone* do app Cutimed:** segundo a documentação de privacidade publicada pela Essity/imito para o app, as fotos e medições permanecem **armazenadas localmente no dispositivo** da profissional, sem envio automático para nuvem da fabricante, cabendo à profissional gerar e exportar o PDF manualmente. Mesmo assim:
  1. Não há DPA/contrato de operador cobrindo o uso clínico, e eventuais telemetrias da loja/versão brasileira precisariam ser auditadas;
  2. Fotos e PDFs mantidos na galeria ou pasta local do celular pessoal criam risco operacional de permanência de dado sensível de saúde (LGPD art. 5º II) fora do prontuário cifrado e sem ciclo de retenção/anonimização caso a profissional não os apague após o registro.
- **Eventual contratação corporativa em nuvem (*imito Enterprise*):** caracterizaria suboperador de dados clínicos e transferência internacional (Suíça/UE), exigindo DPA formal, revisão jurídica sob art. 33 ([ADR-018](./018-transferencia-internacional-ue.md) e `#376`) e cobertura no termo de consentimento ([ADR-030](./030-textos-lgpd-ligados-sem-revisao-juridica.md)).

### 3. Encaixe na avaliação seriada (`ConditionAssessment`)

- A fotometria 2D com marcador entrega apenas **comprimento, largura e área**: a **profundidade em mm** segue exigindo medição física pela estomaterapeuta (sonda/aplicador).
- O relatório exportado traz sugestões comerciais de curativos de uma única fabricante (*Cutimed*), que não devem entrar automaticamente nas prescrições/kits do prontuário.
- A foto tirada fora do EstomaSysTech não registra por si só a verificação de consentimento ativo de imagem (`PRO-RN-23`), nem passa automaticamente pelo fluxo interno de sanitização (`PRO-RN-07`).

## Opções consideradas

| Opção | A favor | Contra |
| --- | --- | --- |
| **A — Integrar via API/SDK corporativo (Essity / imito Enterprise)** | Automatizaria captura e medidas sem digitação. | Inexiste API no app gratuito da clínica; exigiria contratação B2B sob cotação, integração HL7/FHIR ou SDK nativo e DPA + análise art. 33 LGPD. Custo e complexidade desproporcionais. |
| **B — Importar o PDF exportado pelo app no formulário de avaliação** | Sem contrato com terceiro; poderia pré-preencher comprimento e largura no formulário para conferência da profissional. | Parser de PDF de terceiro é frágil (quebra a qualquer mudança de *layout* da Essity); só funciona se o PDF tiver camada de texto selecionável sem OCR; economiza apenas 2 campos numéricos (`C` e `L`), não mede profundidade e não resolve fotos sem consentimento/sanitização. Se o PDF fosse persistido sem cifra em volume local sem LUKS ([ADR-015](./015-servidor-sem-cifra-de-disco.md)), violaria `PRO-RN-12`. |
| **C — Não integrar agora (recomendada)** | Zero custo, zero dependência de fornecedor, zero ampliação de superfície LGPD; profissional pode usar o app como régua externa quando desejar e digitar `C` e `L` na avaliação seriada (orientando exclusão do arquivo local do aparelho). | Mantém a transcrição manual de comprimento e largura após a captura no app externo. |

## Decisão (proposta)

**Opção C — não integrar o Cutimed Wound Navigator agora.**

A combinação entre ausência de API pública no app gratuito da clínica, escopo limitado do ganho (apenas dois campos numéricos, pois a profundidade continua manual) e risco de fragilidade/manutenção de um parser de PDF de terceiro não justifica o esforço nem o acoplamento neste momento.

**Condição de reabertura:** caso o Kalléo deseje testar especificamente a **Opção B** (pré-preenchimento pontual no formulário), basta enviar um PDF exportado **totalmente anonimizado** (sem nome, documento ou foto identificável de paciente real) para verificar se há camada de texto determinística. Mesmo nesse cenário, nenhum PDF importado seria salvo em disco em claro — apenas os números sugeridos iriam para revisão manual antes de salvar a `ConditionAssessment`.

**Alternativa futura independente:** se múltiplas clínicas pedirem medição por foto sem depender de app externo nem enviar imagem para terceiros, avaliar solução 100% *client-side* no navegador do próprio EstomaSysTech usando régua/marcador de calibração aberto, processando a imagem localmente antes de submetê-la ao fluxo já existente (`PRO-RN-07`, `PRO-RN-23`).

## Consequências

**Positivas**

- Nenhum custo de licenciamento corporativo nem novo suboperador de dado sensível de saúde.
- Avaliações seriadas (`ConditionAssessment`), consentimentos de imagem e sanitização de fotos seguem 100% sob controle do EstomaSysTech.

**Negativas / custos aceitos**

- Profissionais que optarem por medir com o app externo continuam digitando manualmente comprimento e largura no sistema e devem remover cópias locais do aparelho após o registro.

**O que esta decisão fecha:** não inicia integração com APIs proprietárias nem parser de PDF externo enquanto não houver demanda validada para pré-preenchimento.

## Relacionado

- Issue [`#976`](https://github.com/KalleoPinheiro/estomasystech/issues/976)
- [ADR-062](./062-time-completo-na-avaliacao-de-ferida.md) e [`docs/domains/pacientes-prontuario/README.md`](../domains/pacientes-prontuario/README.md) (`PRO-RN-04`, `PRO-RN-07`, `PRO-RN-23`, `PRO-RN-24`, `PRO-RN-50`)
- [ADR-015](./015-servidor-sem-cifra-de-disco.md), [ADR-018](./018-transferencia-internacional-ue.md) e [ADR-030](./030-textos-lgpd-ligados-sem-revisao-juridica.md)
