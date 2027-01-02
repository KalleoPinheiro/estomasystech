# estomasystech

## 0.20.0

### Minor Changes

- 7a2910e: No celular, a Agenda abre no dia de hoje. No computador ela continua abrindo no mês, e a visão que você escolher continua valendo.
- 95ae8a3: A nova consulta abre no próximo horário de atendimento, com a hora sempre em 24h, e avisa quando a data e a hora já passaram. A Agenda ganha a busca por paciente e mostra a consulta cancelada com selo, sem precisar mexer no filtro. No celular, os indicadores da tela Hoje ocupam a largura toda, a consulta do dia não fica atrás da barra inferior, as abas do prontuário mostram setas quando há mais para ver e Desativar pesa menos que as outras ações do paciente.
- 2079bbd: Concluir a consulta mostra o valor, o pagamento e a referência da fatura, ou por que não há fatura (pro bono e plano de acompanhamento). Repasses abre no mês atual, e quem atende sozinha vê primeiro o que recebeu e o que falta receber das faturas do mês.
- b933d13: A consulta de hoje e o detalhe da consulta na Agenda ganham o link "Registrar evolução", que abre a evolução do paciente já ligada àquela consulta. O detalhe mostra o nome do profissional e, no celular, o botão de registrar fica sempre ao alcance.
- bc649a8: Quem atende sozinha agora vê um menu mais curto, com as telas do dia a dia à mão e o resto em "Mais", e a tela Repasses passa a se chamar Recebimentos. A tela Hoje mostra o que falta deixar do seu jeito (horários, procedimentos e e-mail) sem impedir o atendimento. Quando outra profissional entra na equipe, o menu completo volta sozinho.
- 3c0f27d: Página pública para a profissional autônoma pedir acesso, com confirmação do e-mail. A página nasce fechada: só abre quando quem administra o sistema liga a configuração própria dela.
- 52bec89: Plataforma: nova tela "Pedidos de acesso", onde quem administra o sistema aprova ou recusa o pedido de uma profissional autônoma. Aprovar cria a conta e envia o convite, ou devolve o link para copiar quando o e-mail está desligado.
- d7afaa9: Ao registrar um pagamento, dá para informar o dia em que ele entrou (hoje já vem preenchido). Em Repasses, quem atende sozinha vê também o recebido pelo dia do pagamento, mesmo de faturas de outros meses.
- cb79418: Quem não tem canal de e-mail próprio pode enviar convites, redefinições de senha e lembretes pelo EstomaSysTech, quando a plataforma liga esse canal. Configurações e Contas mostram por onde o e-mail sai, e o convite da empresa nova chega por e-mail.

### Patch Changes

- 11c60dc: Quem atende sozinha agora é avisada em Recebimentos quando ainda deve repasse a uma colega que saiu da equipe. Foto ou pedido do titular que chega com o sistema aberto sobe ao menu ao trocar de tela ou voltar para a aba, sem recarregar. Os primeiros passos ocultados podem voltar pela tela Configurações, e quem usa o teclado não perde mais o lugar ao ocultá-los ou ao abrir uma tela de "Mais".
- 1554585: Página pública de pedido de acesso: ajuste de limites e validação, e mensagem clara quando não dá para receber pedidos no momento.
- 74b344b: A trilha de auditoria passa a guardar o id da conta em vez do e-mail; a tela de Auditoria continua mostrando o e-mail. Depois da atualização, todos entram de novo uma vez.
- e9ed336: Aviso de privacidade atualizado (v4): diz quais dados vão ao serviço de e-mail, que ele os guarda nos Estados Unidos e que a base legal dessa transferência está em revisão jurídica. Não pede novo aceite; avise seus pacientes da mudança.
- 85731f6: O nome, o telefone ou o e-mail digitado na busca de paciente deixa de aparecer no endereço dos pedidos ao sistema, em todas as telas. Na lista de Pacientes, a busca começa a partir da segunda letra.
- 6a0eeca: A agenda do mês no tablet mostra a semana inteira: a coluna de sábado saía cortada na borda da tela.
- 38bf0f3: Na pausa de almoço e no horário de cada profissional, a hora agora é digitada e mostrada sempre em 24h (13:30), em qualquer navegador. Hora incompleta ou que não existe não é salva.
- 151315e: No celular, a busca por paciente da Agenda e a nova consulta cabem na tela mesmo com nomes longos, e a situação da consulta (inclusive Cancelada) fica sempre à vista. Ao registrar um pagamento, a data com ano digitado errado é recusada, e a janela aberta antes da meia-noite grava o dia mostrado. A consulta do dia, na tela Hoje, aparece acima da barra inferior também para o Admin.
- 5393806: As ações da ficha do paciente seguem a mesma matriz de papéis da API, e a evolução ligada a uma consulta confere se a consulta é do paciente.
- bb84d1f: A rotação da chave de dados passa a cobrir todos os dados cifrados, inclusive o segundo fator, o e-mail da clínica e o Google Agenda, e o comando confere o banco inteiro antes de liberar a retirada da chave anterior.
- 7d2a438: Em Contas, quando o convite não sai por e-mail, o aviso só diz que o e-mail está desativado se a clínica não tiver canal de e-mail.
- 8c9cd84: Ajuste interno no limite diário do e-mail enviado pelo EstomaSysTech: convites e links enviados pela equipe têm vagas próprias.

## 0.19.1

A 0.19.0 não chegou a ser publicada: o que ela trazia sai nesta versão e está repetido aqui.

### Minor Changes

- f7276d7: Quem administra a clínica e também atende pode ligar a própria conta ao seu cadastro profissional, em Minha conta. Dali em diante, as evoluções, os curativos e os planos de cuidados que escrever saem em nome desse cadastro. Os registros antigos não mudam, e a ligação não se desfaz pela tela.
- 5a9a984: A profissional autônoma já nasce pronta para atender: ao criar o acesso dela, o sistema cria também o cadastro profissional, com o nome e o COREN informados, e liga à conta. As evoluções, os curativos e os planos de cuidados dela saem com o nome de quem atendeu, sem cadastro repetido.
- d24258a: Na nova consulta, quando a clínica tem uma única profissional ativa, ela já vem selecionada. Assim a ausência e o horário semanal dela são respeitados e a sessão sai no nome dela no relatório. O campo continua editável.
- 4f25103: Consulta de valor zero (atendimento pro bono) agora pode ser concluída: ela não gera fatura, programa o retorno normalmente e aparece nos relatórios como atendimento realizado com receita zero, sem gerar repasse de valor fixo ao profissional. Antes, a conclusão era recusada com "Valor da fatura deve ser maior que zero".

### Patch Changes

- a1e0325: Logo da clínica e avatar da equipe: a conferência do arquivo enviado ficou mais rápida e mais rígida com SVG malformado.

## 0.19.0

### Minor Changes

- f7276d7: Quem administra a clínica e também atende pode ligar a própria conta ao seu cadastro profissional, em Minha conta. Dali em diante, as evoluções, os curativos e os planos de cuidados que escrever saem em nome desse cadastro. Os registros antigos não mudam, e a ligação não se desfaz pela tela.
- 5a9a984: A profissional autônoma já nasce pronta para atender: ao criar o acesso dela, o sistema cria também o cadastro profissional, com o nome e o COREN informados, e liga à conta. As evoluções, os curativos e os planos de cuidados dela saem com o nome de quem atendeu, sem cadastro repetido.
- d24258a: Na nova consulta, quando a clínica tem uma única profissional ativa, ela já vem selecionada. Assim a ausência e o horário semanal dela são respeitados e a sessão sai no nome dela no relatório. O campo continua editável.
- 4f25103: Consulta de valor zero (atendimento pro bono) agora pode ser concluída: ela não gera fatura, programa o retorno normalmente e aparece nos relatórios como atendimento realizado com receita zero, sem gerar repasse de valor fixo ao profissional. Antes, a conclusão era recusada com "Valor da fatura deve ser maior que zero".

## 0.18.2

### Patch Changes

- e6c42e1: Atualização da biblioteca visual (Still Void 3.6.1): os botões de ação destrutiva e os selos ficam mais legíveis no tema claro e os campos mantêm a letra de 16 px em todo celular e tablet, sem o zoom automático do iPhone e do iPad. O menu lateral já chega pronto do servidor, sem a página saltar ao abrir.
- b45d995: Telas estreitas sem corte: a agenda do mês mostra sempre o horário inteiro da consulta, a tela Hoje mostra o nome do paciente em até duas linhas no celular, os links do menu ficam mais fáceis de tocar no celular e no tablet, e o contorno de foco aparece inteiro nos campos da avaliação.
- 47a053a: Agenda do mês no tablet: o dia com quatro ou mais consultas sempre mostra o botão "+N mais". Nos formulários, o contorno do campo em foco aparece inteiro também quando o teclado faz a tela rolar.

## 0.18.1

### Patch Changes

- a875a1a: Segurança: Next.js atualizado para 16.5.2, com as correções da release de segurança de 15 de dezembro de 2026. Nada muda no uso do sistema.
- 6649b39: Agenda: quando duas pessoas mexem na mesma consulta ao mesmo tempo (por exemplo, duas recepcionistas cancelando, ou uma remarcando enquanto o Google Agenda liga o evento), a segunda ação relê a consulta e tenta de novo, em vez de apagar o que a primeira fez. Se cruzar de novo, a recepção vê um aviso para recarregar a agenda. Inclui a migração `0110_consulta-versao`, que só acrescenta a coluna `version` em `appointments`.
- 4fb8dae: Agenda: cancelar ou remarcar uma consulta logo depois de agendá-la, enquanto o Google Agenda ainda cria o evento, não é mais desfeito; a consulta fica como a recepção deixou e o evento acompanha. Séries semanais mantêm o mesmo horário em todas as sessões mesmo quando atravessam uma troca de horário de verão.

## 0.18.0

### Minor Changes

- 2b19457: Receituário de enfermagem pode ser assinado pela profissional autônoma com o certificado ICP-Brasil em nuvem (VIDaaS, inclusive o gratuito do COFEN): só o hash sai do sistema, o PDF assinado é conferido, guardado cifrado e entregue à equipe e ao portal. O recurso fica desligado até a configuração do credenciamento na Valid (#958).

## 0.17.0

### Minor Changes

- 4b4d727: Anamnese ganha checklists estruturados de comorbidades (com indicador de diálise e tratamento oncológico opcional) e de medicamentos que atrasam a cicatrização (com aviso visual não bloqueante), preservando todos os campos de texto livre (#967 parte 1).
- 52a8926: Anamnese estruturada passa a registrar peso, altura e perda ponderal em 3 meses com cálculo automático de IMC e alerta visual não bloqueante quando a perda ponderal for de 5% ou mais (#967 parte 2).
- bb165e6: Anamnese estruturada passa a registrar exame vascular e sensitivo (pulsos por artéria, temperatura comparada, TEC, ITB com leitura de faixa e alerta não bloqueante para terapia compressiva, edema em cruzes e sensibilidade por monofilamento 10 g, diapasão 128 Hz e térmica) (#967 parte 3).
- c791821: Aba Anamnese da ficha passa a registrar e comparar exames laboratoriais em série por data com valor de referência sugerido (#967 parte 4).

### Patch Changes

- 2cdf6d5: Refina os filtros de status, o seletor de visão e a barra da agenda para uma apresentação mais limpa e sem legenda duplicada (#974).

## 0.16.0

### Minor Changes

- d525205: Verificação em duas etapas (2FA) passa a ser opcional para toda a equipe, inclusive para o administrador da clínica.
  Quem não ativou entra só com a senha; quem ativou continua recebendo o pedido do código. Em Minha conta, cada pessoa
  pode desativar o próprio 2FA confirmando a senha atual e um código do autenticador (ou de recuperação); ao desativar, as
  outras sessões da conta são encerradas. Administradores sem 2FA veem a recomendação de ativá-lo.

### Patch Changes

- 3f82795: No celular, o título das janelas (diálogos) não fica mais escondido atrás do botão Fechar: um título longo quebra a linha
  antes do X, em qualquer largura de tela.

## 0.15.0

### Minor Changes

- adcb01a: Plano de cuidados com cuidados para paciente e família: cada diagnóstico do catálogo da clínica pode trazer um texto em linguagem simples, que entra no plano já preenchido e pode ser ajustado só para aquele paciente. O plano impresso mostra a seção "Cuidados para você e sua família".
- 10ae77e: Metas no plano de cuidados: cada meta tem nível (segurança, transição e treino, reabilitação) e prazo sugerido pelo nível. A meta escrita é marcada como atingida no retorno; a meta de área parte da última medida da ferida, calcula o alvo (padrão: reduzir 30% em 4 semanas) e mostra sozinha quando foi atingida. As metas também saem no plano impresso.
- df4a507: Timbre nos documentos: em Configurações → Identidade, o Admin de Empresa escolhe uma cor de destaque e o texto do rodapé
  (contatos, COREN, CNPJ ou CPF). Relatório, plano de cuidados, termos, receituário e os demais documentos passam a sair com a
  logo, uma faixa lateral e a linha do cabeçalho na cor escolhida, e o rodapé abaixo da assinatura. Sem escolha, nada muda.

### Patch Changes

- 6b3069b: Configurações › Diagnósticos: quando duas pessoas editam o mesmo item do catálogo ao mesmo tempo (desativar, reativar ou salvar
  os cuidados para a família), a segunda a salvar agora recebe o aviso de que o item foi alterado e precisa atualizar a página.
  Antes a segunda gravação podia desfazer a primeira sem avisar.
- 031e745: Meta de área do plano de cuidados: o nível agora acompanha o prazo. A meta nova vem em "Transição e treino" com prazo de 4 semanas, e ao trocar o prazo o nível se ajusta sozinho (até 15 dias, Segurança; até 45 dias, Transição e treino; acima de 45 dias, Reabilitação). O rótulo de Reabilitação passa a ser "acima de 45 dias".
- 1087072: Ficha do paciente no celular: o botão "+ Novo plano" da aba Plano de Cuidados mostra o rótulo inteiro, sem ficar cortado em telas estreitas.
- 45bc27c: Relatório de evolução no celular e série de avaliações na ficha a 768 px: a linha "Estomia: …" agora quebra dentro da parte
  visível da tabela e continua legível ao rolar a tabela para o lado. Antes ela cortava na borda da tela.
- eb31418: O receituário de enfermagem e a proposta do plano de acompanhamento em PDF passam a sair com o timbre da clínica: a
  faixa lateral e a linha do cabeçalho na cor escolhida e o rodapé abaixo da assinatura, como os demais documentos. O
  receituário guarda o timbre da emissão: os já emitidos não mudam. Na tela dos documentos, a faixa colorida não cobre
  mais a barra Voltar/Imprimir.

## 0.14.1

### Patch Changes

- 67f1b08: Materiais: quando duas pessoas editam o mesmo insumo ao mesmo tempo, a segunda a salvar agora recebe o aviso de que o insumo
  foi alterado e precisa abrir de novo. Antes a segunda gravação apagava a mudança da primeira sem avisar.

## 0.14.0

### Minor Changes

- 2b37339: A avaliação registra a escala de Braden (ferida e estomia) e a RESVECH 2.0 (ferida), com o escore calculado enquanto se preenche e a faixa de risco da Braden. A série na ficha mostra as escalas com o risco alto em destaque, e o relatório de evolução ganha a tabela Escalas.
- 850d2e8: A avaliação de estomia registra a mucosa, o formato, o diâmetro, a altura com a medida, o ângulo de drenagem, o efluente e o débito em 24 h, com alto débito (acima de 1000 ml) em destaque. Também registra o equipamento (peças, bolsa, placa, recorte, frequência de troca e origem), os adjuvantes em uso e o que o paciente já faz sozinho. Na gastrostomia, registra o cateter: tipo, calibre, balão, anteparo, rotação e a data da última troca. A série na ficha e o relatório de evolução mostram o resumo.
- 01d5395: A nova estomia registra a cirurgia de confecção (eletiva ou urgência, com ou sem demarcação pré-operatória), se é temporária ou definitiva, a construção (em alça, terminal ou duplo barril) e o quadrante. Transversostomia e gastrostomia entram na lista de tipos. A ficha e o relatório de evolução mostram o resumo.
- 3e1e9d3: A avaliação de ferida segue o modelo da clínica: classificação da etiologia (estágio da lesão por pressão, grau da queimadura, tipo da lesão por fricção, categoria da DAI e outras), túnel com a posição no relógio, pele adjacente, dor no curativo e sinais de biofilme. Ao marcar os sinais de infecção, a tela conta NERDS e STONEES e, com qualquer sinal sistêmico, avisa para encaminhar o paciente na hora. A série da ficha e o relatório mostram esses campos.
- 2539c11: A nova ferida registra a etiologia (lesão por pressão, queimadura, deiscência, venosa, pé diabético e outras), se é aguda ou crônica e se é recidiva. A ficha numera as feridas do paciente (Ferida 1, Ferida 2) e mostra o tempo de evolução pela data de início; o relatório de evolução traz o mesmo resumo.

### Patch Changes

- f1358a2: Ficha do paciente no celular: na aba Estomias e feridas, o botão "+ Nova condição" mostra o rótulo inteiro e as
  ações de cada condição (Ver avaliações, + Avaliação, Marcar resolvida, Relatório p/ parceiro) quebram linha dentro
  do card em vez de sair da tela.
- ee2282c: Avaliação de ferida no celular: ao marcar febre, mal-estar, letargia ou perda do apetite, o alerta de encaminhar
  para avaliação médica agora aparece logo abaixo dos sinais e a tela rola até ele. Antes ele ficava fora da tela.
  O mesmo vale para os avisos de NERDS e STONEES.
- e500089: Segurança do prontuário: o atendente não abre mais o relatório de evolução nem o plano de cuidados, nem pelo
  endereço da página; recebe "acesso negado", como já acontecia na aba clínica da ficha. Declaração de
  comparecimento, termo de consentimento e recibo seguem disponíveis para o atendente.
- e3aa30f: Comprovante de repasse: o atendente não abre mais a página do comprovante (recebe "Acesso negado" antes de qualquer
  leitura) e não consegue gerar número de comprovante de repasse pela emissão. Admin segue emitindo qualquer repasse e o
  profissional, só o próprio.
- e945815: Segurança do cadastro: a coluna antiga da data de nascimento sem cifra e os índices de busca que ficaram sem uso
  saíram do banco. O nascimento do paciente segue guardado só cifrado; nada muda na tela. Migração não aditiva: o
  rollback por redeploy vale só até a v0.13.0.
- d4c0ba9: Datas sem hora não aparecem mais um dia antes: o início da condição (Estomias e feridas) na lista e no relatório,
  o nascimento que diferencia pacientes de mesmo nome nas listas e a validade do lote no aviso de vencimento mostram o
  dia que foi digitado.
- 225f8d9: A RESVECH 2.0 passa a pontuar o exsudato como o instrumento: seco 3, úmido 0, molhado 1, saturado 2 e com vazamento 3. Um sinal de infecção marcado duas vezes conta uma vez. Na tabela Escalas do relatório, a estomia mostra o DET e a ferida o PUSH.
- 7e618d4: Avaliação de estomia: na série da ficha e no relatório de evolução, o resumo da estomia (efluente, débito, mucosa,
  equipamento, adjuvantes, cateter e autocuidado) agora aparece numa linha própria, de largura total, logo abaixo de
  cada avaliação, em vez de espremido nas colunas "Complicações" e "Infecção / Bordas". No celular ele fica visível sem
  rolar a tabela para o lado. O alto débito segue em vermelho na ficha e sai em negrito no relatório impresso.
- a223883: Avaliação de estomia: a altura "Protusa" passa a aparecer com a grafia correta, "Protrusa", no formulário, na série e no relatório.
- 3c90422: Relatório de evolução de uma estomia não chama mais a condição de "Ferida": o tempo de evolução aparece na linha "Estomia", junto do perfil da estomia.
- 580e4e9: Avaliação de ferida: a posição do túnel gravada sem a profundidade agora aparece na série da ficha e no relatório
  de evolução como "Túnel às 6h (profundidade não medida)". Antes o dado ficava gravado, mas não aparecia.
- 14302b1: O lote de insumo vale até o fim do dia da validade: com validade 01/08 ele aparece vencido a partir de 02/08, e não
  mais na noite de 31/07. O tempo de evolução da ferida passa a contar dias de calendário e não ganha um dia a mais
  depois das 21h.

## 0.13.0

### Minor Changes

- e97d0ad: Configurações: a profissional autônoma que abriu CNPJ troca o CPF pelo CNPJ em "Dados cadastrais". Os documentos novos saem com o CNPJ, e pacientes, agenda e financeiro continuam como estão. A troca fica na auditoria.
- 5c1386e: Avaliação de ferida com os critérios na tela: cada lista (tecido, exsudato, infecção, aspecto da drenagem e bordas) mostra abaixo o que a opção escolhida quer dizer, o exsudato mostra a faixa de saturação da cobertura (menos de 25%, de 25% a 75%, mais de 75%) e os percentuais de tecido mostram a soma, com aviso quando passa de 100%.
- c8dc4f0: Na aba Evoluções da ficha do paciente, a nova seção Curativos registra o curativo da consulta em etapas (dor antes e depois, limpeza, desbridamento, coberturas, fixação, orientações e próxima troca), com laser por região, PDT e ILIB, e os insumos usados em cada etapa, que saem do estoque. Falta de saldo aparece como aviso e não impede o registro. O curativo registrado não se edita: para corrigir, registre outro.
- f46ef20: Cada curativo registrado na ficha oferece "Programar retorno" na data da próxima troca. A equipe confirma com um clique e o retorno pendente entra na lista de retornos, ligado à consulta. Confirmar de novo não duplica.
   Ao abrir a ficha, o retorno já programado aparece no lugar do botão, e a troca que já passou aparece como atrasada.
- a470569: Tela Hoje com o botão «+ Novo agendamento»: abre a agenda já com a nova consulta aberta, sem precisar entrar na agenda primeiro.
- 1c0595c: Materiais: o insumo ganha categoria opcional (Cobertura, Solução, Proteção ou Outro) no cadastro e na edição. É a base para o registro do curativo separar coberturas de soluções.
- c1db9b2: Ficha do paciente, aba de planos: o Admin gera a proposta do plano de acompanhamento em PDF, com objetivo, frequência, duração, modalidade, terapias, preço da consulta avulsa e do plano (com o preço por consulta), materiais, pagamento, próxima consulta e contato. A proposta vale 1 mês e sempre traz o aviso de que o resultado depende de fatores individuais.

### Patch Changes

- 39e251f: Lista de pacientes: os botões Prontuário, Editar e Desativar (ou Reativar) ficam lado a lado e alinhados em cada paciente, também no celular, onde antes apareciam um embaixo do outro e fora de posição.
- 83e8405: Lista de pacientes: Prontuário, Editar e Desativar/Reativar ficam numa linha só no celular, no tablet e no computador, e a coluna Ações volta a caber na tela em 768 px; o e-mail longo quebra dentro da coluna Contato.
- 083e991: Segurança do cadastro: o sistema deixa de ler a antiga coluna da data de nascimento sem cifra; a data de nascimento do paciente vem só da versão cifrada. Nada muda na tela.
- 653ffa5: Base da baixa no estoque dos insumos do curativo: ao registrar o curativo, os insumos usados nas etapas saem do estoque ligados à consulta, além do kit; falta de saldo vira aviso e não impede o registro. Ainda sem tela; nada muda para a clínica nesta versão.
- 7cddd90: O curativo só é aceito numa consulta de hoje ou já realizada, também quando a chamada não vem da tela.
- d4f138a: Base dos insumos usados no curativo: o banco passa a guardar quais insumos do estoque foram usados em cada etapa do curativo e em que quantidade. Ainda sem tela e sem baixa no estoque; nada muda para a clínica nesta versão.
- 8494d85: Base do laser no curativo: o registro do curativo passa a guardar, cifrado, o laser por região da ferida (comprimento de onda, energia por ponto e número de pontos) e se houve PDT ou ILIB. Ainda sem tela; nada muda para a clínica nesta versão.
- c0fb84a: Base para registrar o curativo em etapas pela ficha: a gravação confere que a consulta, a ferida e os insumos são do paciente e da empresa, entra na trilha de auditoria e o curativo passa a sair na exportação de dados do titular. Ainda sem tela; nada muda para a clínica nesta versão.
- e884494: Base do registro do curativo em etapas: o banco passa a guardar, cifrado, cada etapa do curativo da consulta. Ainda sem tela; nada muda para a clínica nesta versão.
- 756bcb9: A evolução de uma consulta mostra o resumo do curativo feito nela: cobertura, laser quando houve e a próxima troca. No celular (360 px), o botão "+ Nova evolução" volta a aparecer inteiro.
   A nova evolução pode ser ligada a uma consulta de hoje ou já realizada (a mais recente vem escolhida), ou seguir avulsa.
- 3ef9267: Materiais: editar um insumo sem mexer na categoria não desfaz mais uma troca de categoria feita por outra pessoa enquanto o formulário estava aberto.

## 0.12.0

### Minor Changes

- 447c1b2: Antes de cadastrar um paciente, no cadastro rápido da nova consulta e no cadastro completo, o sistema avisa quando já existe alguém com o mesmo celular, ou com o mesmo nome e a mesma data de nascimento. A equipe escolhe usar o paciente já cadastrado ou cadastrar mesmo assim. A data de nascimento não pode mais ser no futuro.
- 7379c2d: Nova consulta: quando a busca não acha o paciente, dá para cadastrá-lo ali mesmo só com nome, celular e data de nascimento, e ele já fica selecionado. A ficha mostra o aviso de cadastro rápido até a equipe completar o cadastro, lembrando de colher o termo de consentimento no 1º atendimento.
- 25f8f32: Receituário de enfermagem: agora tem um campo de observações além das intervenções do plano, e o conteúdo fica congelado na emissão. Baixar de novo traz exatamente o que foi emitido; se o plano mudar, a próxima emissão sai com outro número. Os receituários emitidos aparecem listados no plano de cuidados. No portal, o paciente vê a seção "Meus receituários" e baixa cada receituário emitido para ele.
- 7d3f62f: Plano de cuidados: novo botão "Emitir receituário (PDF)". O receituário de enfermagem sai em PDF de verdade, sem precisar do "Salvar como PDF" do navegador, com o timbre de quem emite (CNPJ da clínica ou CPF e COREN da profissional autônoma), o paciente, as intervenções prescritas com a frequência, a data e a assinatura de quem prescreveu.

### Patch Changes

- ed4c381: Segurança: o login acha a conta só pelo índice cego do e-mail (`email_hash`), nunca pelo e-mail em claro. Saíram a busca pelo e-mail em claro e os
  índices antigos sobre ele, e o banco passa a conferir que toda conta ativa tem o índice cego. Antes de publicar, a
  verificação de integridade precisa mostrar `sem indice cego=0`.
- cf1eb62: "Pacotes" agora se chama "Plano de acompanhamento": a aba da ficha do paciente, o botão e a janela de venda no Faturamento, as mensagens e a descrição da fatura da venda. A aba traz uma frase que explica o saldo de sessões, a validade e o preço por sessão. Nada muda no funcionamento.
- 6c4fdd0: Duas emissões quase simultâneas do receituário, com o plano de cuidados alterado no meio, não geram mais um receituário com o plano de segundos antes nem um número a mais: a emissão sempre congela o plano como ele está.

## 0.11.0

### Minor Changes

- a4c6ad4: A profissional autônoma, sem CNPJ, já pode ser cliente: no cadastro pela plataforma escolha "Profissional autônoma (pessoa física)" e informe só o CPF. O CPF fica cifrado, os documentos saem com nome, CPF e COREN dela, e o recibo segue o modelo do Receita Saúde (CPF da profissional, de quem pagou e, se outra pessoa pagou, do paciente atendido). As clínicas com CNPJ continuam como antes.
- a3af075: A clínica cadastra os diagnósticos de enfermagem que usa (Configurações › Diagnósticos de enfermagem), um a um ou importando a planilha em CSV, com código NANDA-I opcional. No plano de cuidados, a busca mostra primeiro os diagnósticos da clínica, aceita um diagnóstico escrito à mão (marcado «Sem código») e ganha o tipo síndrome.

### Patch Changes

- f4736af: Agenda: ao abrir uma consulta (inclusive pelo link do Google Agenda), o modal "Detalhes da consulta" só aparece com os dados já carregados; enquanto carrega, mostra "Abrindo a consulta".
- 60bb9f4: Nova consulta: a data passa a ocupar uma linha própria e Início e Duração ficam lado a lado, sem cortar o valor no celular. Os campos de data e hora (como a data de nascimento do paciente) não passam mais da largura da tela no iPhone.

## 0.10.0

### Minor Changes

- 10d955e: Agenda: quando uma consulta é cancelada, a vaga é oferecida por e-mail ao próximo da lista de espera. A oferta vale 2 horas (ou até o horário da consulta, se faltar menos que isso) e passa sozinha ao próximo.
- 899c62b: Parceiros que indicam pacientes passam a receber, uma vez por mês, um e-mail só com o nome de cada indicado e se houve consulta realizada nos últimos 24 meses. O texto não traz dado clínico.

### Patch Changes

- 5aff55d: Agenda: a vaga cancelada não é oferecida ao paciente daquela consulta. Se ele está na lista do mesmo dia e profissional, o e-mail vai para o próximo.
- 6bc00eb: O e-mail mensal ao parceiro que indica passa a citar o mês anterior já fechado. O envio continua uma vez por mês, na primeira execução do job.

## 0.9.1

### Patch Changes

- 243d6d4: A ficha da condição lista as fotos em ordem de data mais depressa, com um índice novo no banco. Nada muda na tela.
- f4b9bab: A lista de pacientes volta a carregar. No ambiente publicado, abrir Pacientes respondia erro interno.

## 0.9.0

### Minor Changes

- 1980c29: Ficha do paciente: na galeria da condição, a equipe agora escolhe quais duas fotos comparar (por data e hora), vendo lado a lado cada foto com a avaliação TIME mais próxima. O padrão continua sendo a primeira e a última foto; no celular as duas empilham.
- 3e613d6: Configurações e Minha conta abrem mais rápido no celular: os dados de cada seção já chegam na página, sem esperar uma fila de chamadas e sem a tela pular depois de carregar.
- 07e54e2: O e-mail usado para entrar no sistema passa a ficar cifrado no banco, como já acontece com os dados dos pacientes: quem lesse uma cópia do banco ou do backup não veria mais os e-mails de login da equipe. Entrar, convidar, recuperar a senha e o segundo fator continuam iguais. Depois da publicação, o dono roda a conversão dos cadastros existentes (`npm run data:reencrypt`).
- 04133fc: A área da Plataforma abre mais rápido no celular: a lista de clínicas, o detalhe da clínica, a trilha de auditoria e Minha conta do operador já chegam com os dados na página, sem esperar uma fila de chamadas e sem a tela pular depois de carregar.

### Patch Changes

- 9df8b9f: A agenda carrega um pouco menos código na abertura: o formulário e o detalhe da consulta só descem quando o modal abre.
- 3861bda: A conexão da aplicação com o banco passa a aceitar uma variável própria, `DATABASE_APP_URL`, para o usuário restrito do banco. Serve para quem usa um banco cuja variável `DATABASE_URL` é gerenciada por uma integração e não pode ser editada. Sem a nova variável, nada muda: a aplicação segue usando `DATABASE_URL`.
- 5e57846: Ficha do paciente no celular: o selo «Ativo» fica sempre ao lado do nome e a tela não salta mais quando as fontes terminam de carregar (em 390 px a tela dava dois saltos de 36 px).
- 10d7e2a: A trilha de auditoria do login deixa de guardar o e-mail. Quando a entrada identifica uma conta, o evento usa o id dessa conta. Quando o e-mail não identifica uma conta (desconhecido, senha errada ou a mesma senha em mais de uma empresa), o id fica em branco.
- a0fb3b0: Lista de pacientes: a página passa a ser lida de uma única visão do banco, então uma renomeação feita no mesmo instante por outra pessoa não troca o nome de um paciente na página nem faz o «carregar mais» retomar na posição errada.
- 55a613e: Trilha da plataforma: a primeira página respeita o limite de 100 eventos e «Carregar mais» só aparece quando há mais. No detalhe da clínica, o selo «Aguardando primeiro acesso» quebra linha em vez de ser cortado em telas estreitas.
- de1a494: Segunda barreira de isolamento entre clínicas no banco, agora também nos dados de pacientes, prontuário, agenda, estoque e financeiro: o Postgres passa a recusar linha de outra clínica mesmo que a aplicação erre o filtro. Nada muda para quem usa o sistema hoje; a barreira só passa a valer quando o dono trocar o usuário do banco, num passo separado.
- 0c0e31e: Última etapa do isolamento entre clínicas no banco: o Postgres passa a aplicar a regra de isolamento também ao dono das tabelas e cobre as tabelas de clínicas, tokens de acesso e segundo fator. Atenção ao publicar: a conexão da aplicação precisa já estar no usuário restrito do banco antes desta versão migrar; se ela ainda usar o dono comum, passa a ver zero linhas assim que a migração rodar. A ordem exata está no runbook (§ 4.7). Para quem usa o sistema com a conexão já ajustada, nada muda.
- a7f2769: Segunda barreira de isolamento entre clínicas no banco, agora também nas contas de acesso, na conexão com o Google Agenda e na trilha de auditoria: o Postgres passa a recusar linha de outra clínica mesmo que a aplicação erre o filtro. Nada muda para quem usa o sistema hoje; a barreira só passa a valer quando o dono trocar o usuário do banco, num passo separado.
- 93d8185: Preparo para o sistema conectar ao banco com um usuário de menos poder: a checagem de saúde passa a conferir as migrações por uma leitura mínima e o sistema deixa de tentar alterar o banco na subida quando o usuário não tem esse direito. Nada muda para quem usa o sistema hoje.
- 1e6082a: No detalhe de clínica da Plataforma, em telas estreitas, o título não parte mais a palavra no meio: o selo «Cadastro completo» passa para a linha de baixo do título.

## 0.8.0

### Minor Changes

- 62b45f0: O cadastro do paciente (nome, e-mail, telefone e data de nascimento) passa a ficar cifrado no banco, como já ficavam o CPF e o texto do prontuário. Depois que a recifra roda no banco, quem ler o disco ou um backup novo não identifica mais o paciente (backups feitos antes continuam como estavam). A busca por nome continua achando por trecho, sem diferenciar acento ou maiúscula; CPF, telefone e e-mail passam a ser achados pelo valor completo.
- 3070540: Nome, telefone e e-mail do responsável passam a ficar cifrados no banco. Na busca de responsáveis, o nome continua achado por trecho (sem acento nem caixa), mas telefone e e-mail agora só por valor completo.
- ec62677: Não é mais possível cadastrar dois pacientes com o mesmo CPF na mesma clínica: a tela avisa «Já existe um paciente com este CPF nesta clínica». Clínicas diferentes podem ter o mesmo CPF. Pacientes antigos com CPF repetido continuam no sistema e achados por nome até a clínica corrigir o cadastro.

### Patch Changes

- 0b93990: Corrige a busca de pacientes que dava «Erro interno do servidor» depois de cadastrar um paciente como primeira ação depois de iniciar o sistema. A busca por nome voltou a funcionar logo após o cadastro.

## 0.7.0

### Minor Changes

- d284811: Nova variável obrigatória em produção: `BLIND_INDEX_PEPPER` (mínimo 32 caracteres, gere com `openssl rand -hex 32`). É a chave do índice cego que vai permitir buscar o CPF, o telefone e o e-mail do paciente sem deixá-los legíveis no banco. O app passa a recusar subir em produção sem ela; o build não a exige. Configure-a no Coolify (e na Vercel da homologação) e guarde uma cópia no cofre antes do deploy. Esta versão só prepara a chave; nenhum dado é alterado.

### Patch Changes

- 3b9dbbc: Formulários: o envio feito antes de a página terminar de carregar não coloca mais e-mail, nome ou outros dados no endereço da página. Esqueci a senha e os demais formulários do sistema esperam o carregamento antes de responder.
- c414f6c: Login: o e-mail, a senha e o botão «Entrar» só passam a responder depois que a página termina de carregar. Antes, em conexão lenta, o que se digitava podia sumir ou o envio sair como um GET com a senha no endereço da página.

## 0.6.2

### Patch Changes

- 27c0a28: Novo comando interno `check:migracao` que confere se as migrações de banco novas são compatíveis com o código anterior e se a ordem do journal está correta. Não muda nada para a clínica.

## 0.6.1

### Patch Changes

- 48e49d2: Dependências atualizadas para corrigir 9 avisos moderados do `npm audit` (inclusive os do caminho do Google Agenda, que roda em produção). Nada muda para a clínica.
- c859963: Na agenda, o ponto de cor dos filtros de status (Cancelada, Confirmada marcada e os demais) agora tem preenchimento sólido e contraste mínimo de 3:1, nos temas claro e escuro.
- f00c441: A imagem de produção agora usa o mesmo npm fixado do projeto na instalação das dependências, eliminando o aviso de versão incompatível no build do Coolify.
- fe13701: Sair com a sessão vencida agora leva ao login em vez de mostrar um erro cru, e a etapa do código de verificação (2FA) abre com o campo já focado.
- b2a182d: A conexão com o banco passa a exigir verificação completa do certificado em todas as ocorrências de `sslmode` da URL, não só na primeira.

## 0.6.0

### Minor Changes

- 2de2d7d: Agenda: os filtros de status ficam mais leves e legíveis, com ponto da cor do status e contagem ao lado, e o botão da integração com o Google Agenda deixa de dizer «Conectar» quando a conta já está conectada.

### Patch Changes

- 84911da: Atualização de dependências: `zod` 4.4.3 para 4.6.7 (validação de entrada, com correção que confere os limites de tamanho de array, set e map antes de validar os elementos), `qs` 6.16.0 para 6.17.1 e `vite` 8.2.2 para 8.3.6. Para clientes externos da API: desde o zod 4.5, `z.iso.datetime()` exige segundos, então uma data como `2026-01-01T06:15Z` passa a ser rejeitada nas rotas de agendamento, fatura, pacote, follow-up, auditoria e portal; `2026-01-01T06:15:00Z` continua valendo. A interface da clínica já envia segundos, então nada muda para quem a usa.
- 465f942: Conexão com o banco com `sslmode=verify-full` explícito quando a URL pede `prefer`, `require` ou `verify-ca` (eram só apelido no `pg` e mudariam de significado na próxima versão); `no-verify` e `disable` não são reescritos. Exige Node 24.11 ou mais nos `engines` e zera os avisos de instalação do build (peer do `msw` e `allowScripts` do `esbuild`).

## 0.5.0

### Minor Changes

- 539984c: Emissão de documento exige o vínculo do Profissional com o recurso. Profissional sem vínculo recebe 403 ao emitir atestado, consentimento, plano de cuidados, relatório, recibo ou repasse de paciente que não é dele (e só emite o próprio repasse); recurso inexistente ou de outra empresa responde 404. Admin e Atendente seguem como antes. A página do recibo passa a dizer «Fatura não encontrada».

### Patch Changes

- 8f0b0ea: Cadastro e edição de profissionais e parceiros feitos pela API passam a registrar o evento de auditoria na mesma operação da gravação, como já acontecia nas telas: se a trilha falhar, nada é gravado.
- 57853a7: Emitir um documento (atestado, termo de consentimento, plano de cuidados, relatório, recibo ou comprovante de repasse) para um item que não existe, ou que é de outra clínica, agora responde «não encontrado» para todos os perfis, inclusive administrador e atendente, e não gera número nem registro de emissão.
- d91f9d8: Google Agenda: quando a integração não está configurada, o botão «Conectar Google Agenda» fica desabilitado com a mensagem «Integração com Google Agenda não está configurada no momento.», e quem abrir o link direto volta para Configurações com o aviso, em vez de ver um JSON de erro.
- efc714d: Endereço que não existe agora mostra uma página "Página não encontrada" no padrão do sistema, com link para voltar ao início, em vez da tela padrão do navegador de rotas, que gerava erro de segurança no console.
- 1b97561: Portal: passa a medir o desempenho de campo (LCP, INP, CLS, TTFB e FCP) das telas de paciente, responsável e parceiro, sem identificar ninguém. Nada muda na tela.

## 0.4.0

### Minor Changes

- a6ec65c: Agendar, remarcar, confirmar, cancelar, registrar falta e concluir uma consulta (inclusive a série semanal) agora ficam registrados na auditoria junto com a gravação: se o registro falhar, nada é salvo. A mensagem de horário indisponível continua a mesma, e o Google Agenda, a baixa do kit e o aviso da lista de espera acontecem logo depois, sem nunca desfazer a consulta.
- 0f81d03: A agenda agora chega pronta do servidor: consultas, contagens por status, feriados, profissionais e lista de espera aparecem sem a tela «montar» e sem esperar chamadas extras, inclusive no celular. O período (mês, semana ou dia), o dia escolhido, os status e o profissional ficam no endereço da página, então o link compartilhado e o recarregar abrem a mesma agenda. Ao trocar de período a agenda anterior continua na tela, marcada como carregando, até a nova chegar.
- 2e587fa: - **Faturamento e Repasses abrem com os dados prontos**: as faturas, os totais a receber e recebido, as opções de venda de pacote e o extrato de repasses do mês chegam já na página, sem a tela em branco e sem chamadas extras ao carregar. Valores, totais e comissões são os mesmos de antes.
  - **Filtros e mês viram links**: «Todas / Pendentes / Pagas / Canceladas» e a troca de mês dos repasses mudam o endereço da página, então voltar e compartilhar o link funcionam.
  - **Mais segurança nos registros**: receber pagamento, dar desconto, cancelar, emitir fatura, vender pacote, fechar e cancelar repasse gravam e registram na auditoria juntos; se o registro falhar, nada fica gravado. Emitir fatura avulsa e vender pacote passam a aparecer na auditoria.
- 1fed701: Ficha do paciente: salvar a anamnese, registrar condição, avaliação, evolução, plano de cuidados, responsável e consentimento do parceiro passa a gravar e registrar a trilha de auditoria juntos, de uma vez só: se o registro de auditoria falha, nada é salvo. As abas de Condições, Evoluções e Plano de cuidados passam a carregar só quando abertas, deixando a abertura da ficha mais leve. A evolução registrada por um Profissional também garante o vínculo dele com o paciente na mesma operação.
- 3d3f12a: Ficha do paciente: o prontuário (dados do paciente, anamnese, condições, evoluções, plano de cuidados, pacotes e consentimento do parceiro) chega pronto na primeira carga, sem esperar buscas depois de abrir a tela. A recepção continua sem ver as seções clínicas e o Profissional continua vendo só os pacientes vinculados a ele.
- af61c8a: A tela Hoje agora chega pronta do servidor: a agenda do dia, os retornos, o resumo do mês e o estoque aparecem sem a tela «montar» e sem esperar chamadas extras, inclusive no celular. Concluir ou cancelar um retorno, decidir a triagem de uma foto e manter o responsável após a maioridade passam a gravar e registrar a auditoria juntos: se o registro falhar, nada é salvo. O Profissional só age nos retornos e fotos dos pacientes vinculados a ele.
- 2b7692c: A lista de pacientes e a triagem de fotos agora chegam prontas do servidor: a primeira página de pacientes, os parceiros do formulário e a fila de fotos aparecem sem a tela «montar» e sem esperar chamadas extras, inclusive no celular, onde o número de fotos aguardando na barra de baixo do Profissional também já vem pronto. Cadastrar um paciente passa a gravar o paciente, o acesso do Profissional a ele e o registro de auditoria juntos: se qualquer parte falhar, nada é salvo (antes, uma falha ao dar o acesso ao Profissional podia deixá-lo sem ver o paciente que acabou de cadastrar). Buscar e «Carregar mais» continuam como antes. O Profissional segue vendo só os pacientes e as fotos dos pacientes vinculados a ele.
- 5a0682e: O portal do paciente, do responsável e do parceiro agora abre já pronto, com consultas, termos, faturas e evolução clínica na primeira tela, sem a tela de carregamento que trocava de tamanho no celular. O conteúdo não pula mais enquanto carrega, e o rodapé mostra a versão sem espera.
  
  O cabeçalho do portal também não pula mais no celular: a descrição abaixo da marca reserva duas linhas e não muda de tamanho quando a fonte termina de carregar.

### Patch Changes

- 10d9db1: Agenda: quando a busca das consultas ou da contagem por status falha (por exemplo, limite de requisições), a tela mostra «Não foi possível carregar as consultas.» com o botão «Tentar de novo», os chips mostram «—» e a grade deixa de exibir o recorte anterior.
- 8b831d3: Agenda no celular: os cinco chips de status ficam à vista (quebram em linhas, sem rolagem horizontal) e o seletor de visão passa a oferecer Mês e Dia.
- 4003754: Agenda: quando a busca das consultas falha ao ser refeita para o mesmo período, a grade antiga deixa de aparecer ao lado do aviso de erro; só o aviso com «Tentar de novo» fica no lugar dela.
- 4384d1f: Agenda no celular: ao marcar um dia no mês e trocar para a visão Dia, a agenda abre nesse dia, e não mais no dia 1 do mês.
- eb27585: Segurança: Profissional só confirma, conclui, cancela, marca falta e remarca consulta de paciente vinculado a ele (sem vínculo recebe «acesso negado» e nada é alterado), e só agenda no próprio nome. Série semanal com paciente inexistente ou de outra clínica agora responde «Paciente não encontrado» em vez de sucesso com tudo pulado, e não grava mais evento de auditoria.
- b54d92b: Agenda: ao trocar de semana ou de dia, as colunas da grade continuam na tela enquanto a busca corre (marcadas como ocupadas), sem as consultas do período anterior e sem o aviso «Nenhuma consulta» antes da hora.
- 8651685: Quem não tem permissão para uma tela (por exemplo, o Atendente em Faturamento) agora recebe «acesso negado» na hora, sem a tela piscar nem tentar carregar dados antes. Os links de «Dados cadastrais» e «Voltar ao início» do aviso de clínica incompleta passam a navegar sem recarregar a página. Gravações feitas pelas telas só valem se o registro de auditoria também for gravado: se a trilha falhar, nada é salvo.
- 4fe794f: Agenda: com a grade configurada até 24 h, a consulta que termina exatamente à meia-noite (por exemplo 23:00–24:00) passa a ser aceita, inclusive ao remarcar; a janela do profissional deixa de aceitar um fim às 00:00 de um dia mais distante.
- 7f37af4: Documentos para imprimir (declaração, termo de consentimento, plano de cuidados, relatório, recibo e comprovante de repasse) abrem mais rápido: o conteúdo já vem pronto e o número do documento aparece sem a página se mexer. Abrir o mesmo documento em duas abas ao mesmo tempo não gera mais dois números, e reimprimir mantém o número da primeira emissão. O plano de cuidados passa a sair assinado pelo profissional que o prescreveu.
- b51d62e: Profissionais e Parceiros: as telas chegam prontas do servidor, sem esperar o carregamento no navegador, e cadastrar, editar, ativar, desativar e salvar o horário do profissional passam a registrar o evento na trilha de auditoria junto com a gravação (se um falhar, nenhum fica). O repasse segue visível e editável só para o Admin de Empresa. As regras de cadastro, e-mail único do parceiro e horário semanal não mudaram.
- b2d3f16: Segurança: concluir ou cancelar um retorno pela API agora respeita o vínculo do Profissional com o paciente. Profissional sem vínculo recebe «acesso negado» e nada é alterado; admin e atendente seguem como antes. A alteração do retorno passa a ficar registrada na auditoria.
- 9ca9bc1: Base técnica para as telas carregarem mais rápido: a tela «Mais» do celular, o menu lateral, o papel da conta e a versão no rodapé agora já chegam prontos com a página, sem esperar chamadas extras depois de abrir (menos saltos na tela). Também entram telas padrão de carregando, erro, página não encontrada e acesso negado em todas as áreas, e um limite de requisições para as ações enviadas pelas telas.
- b6a7257: Materiais e estoque: a tela chega pronta do servidor, sem esperar o carregamento no navegador, e cadastrar, editar e movimentar o estoque passam a registrar o evento na trilha de auditoria junto com a gravação (se um falhar, nenhum fica). As regras de estoque, preço e validade não mudaram.
- 4168e00: Portal: cancelar consulta, sair da lista de espera, encerrar o acesso do responsável e escolher em nome de quem agir passam a gravar e auditar na mesma transação, e o leitor de tela só anuncia o aceite do termo depois de gravado.
- eefbed1: No portal, o aceite e a revogação dos termos, a autorização do parceiro e o pedido de correção ou eliminação de dados agora são gravados junto com o registro de auditoria: se o registro de auditoria falhar, o ato não é gravado e a tela avisa o erro. Nada muda na tela para o paciente.
  
  Aceitar ou revogar o termo atualiza o cartão na hora, sem a tela saltar no celular.
- 7e083b1: Procedimentos: a tela chega pronta do servidor, sem esperar o carregamento no navegador, e cadastrar, editar, ativar, desativar e definir o kit de insumos passam a registrar o evento na trilha de auditoria junto com a gravação (se um falhar, nenhum fica). As regras de nome, preço, duração e kit não mudaram.
- 2e9342e: Sem mudança para a clínica: teste novo garante que editar um profissional inativo não o reativa.
- 4ed78d9: Relatórios, Auditoria e Pedidos do titular passam a ser montados no servidor: as telas abrem já com os dados, sem o indicador de carregamento, e trocar de mês, filtro ou situação fica no endereço da página. A Auditoria mostra 25 eventos por página, com o controle «Eventos por página» (25 ou 50) e «Próxima página». A decisão do Admin sobre um pedido do titular agora grava a decisão e o registro de auditoria juntos: se o registro falha, o pedido continua pendente.
- a83f11a: Limpeza interna (#595): remove o `RoleGate` do cliente, que já não era montado desde que cada segmento decide o papel no servidor (`requireStaffPageFor`, ADR-075). Nada muda para a clínica.
  - **TESTE-ALTERADO**: componente sem uso, papel por tela decidido no servidor (ADR-075; cenário coberto por tests/lib/server/session.test.ts e e2e/casca-equipe-servidor.spec.ts). Saem de `tests/pages/staff-nav-role.test.tsx` os quatro cenários do `RoleGate` (C41 e três de render); os do `StaffNav` ficam.
- a488272: Login, esqueci a senha, definir senha e aviso de privacidade passam a ser montados no servidor: o formulário do login aparece sem esperar uma chamada extra à API e a tela carrega mais rápido no celular. O comportamento (mensagens, segundo fator, convite) não muda.
- 66ddcf6: Depois de decidir uma foto na triagem, o foco do teclado e do leitor de tela vai para a próxima foto da fila (ou para o conteúdo, quando a fila esvazia) em vez de voltar ao topo da página. O contador de fotos da triagem na barra do celular mostra o número inteiro, sem limite. A página também passa a medir, sem identificar ninguém, o tempo de carregamento percebido no celular da equipe, para a equipe acompanhar a velocidade real; e o cadastro do segundo fator carrega o gerador de QR só quando é aberto.

## 0.3.0

### Minor Changes

- b9fb108: Configurações agora abre num índice de seções, e cada seção (Dados cadastrais, Identidade, Horários e agenda, Feriados e ausências, Contas de acesso e as demais) tem a própria tela, com «Voltar ao índice» no topo. No celular a tela deixa de ser uma página de mais de 8 mil pixels. Links antigos com âncora (por exemplo, /configuracoes#horarios) continuam funcionando, e cada papel vê as mesmas seções de antes.
- 5c2023f: A agenda ganhou o filtro por status da consulta: chips de Agendada, Confirmada, Concluída, Cancelada e Faltou, com a quantidade de cada uma no período e no profissional escolhidos. Dá para marcar mais de um, o recorte fica no endereço da página (o link compartilhado mostra a mesma lista) e, por padrão, as consultas canceladas ficam de fora até o chip «Cancelada» ser marcado.

### Patch Changes

- 2ca880e: Na agenda por dia e por semana, a consulta curta (15 ou 30 minutos) agora mostra hora, paciente e procedimento legíveis numa linha só, em vez de ter o texto cortado ou sobreposto à consulta seguinte.
- 5eafaef: As miniaturas das fotos clínicas voltam a aparecer na triagem, na ficha e no portal (o otimizador de imagem as recusava com 401), e abrir um modal ou folha deixa de gerar erro de CSP no console; a rolagem do fundo passa a ser travada de fato.
- c33b683: Horários e dias da agenda, do portal, dos resumos, dos relatórios e dos repasses agora seguem sempre o fuso da clínica (São Paulo por padrão), mesmo quando o computador ou o celular de quem usa está em outro fuso. Corrige a janela do profissional, o dia de feriado e os horários oferecidos no autoagendamento quando o servidor roda em UTC.

## 0.2.0

### Minor Changes

- f256b48: A agenda ganhou a visão por dia (botão Mês/Semana/Dia no computador): uma coluna só, com cada consulta no horário real e do tamanho da duração do procedimento, e navegação de dia em dia.
- f897d75: A agenda ganhou a visão por semana (botão Mês/Semana no computador): cada consulta aparece como um bloco do tamanho da duração do procedimento, no horário em que acontece, com as sobrepostas lado a lado e o almoço da clínica sombreado. No mês, "+N mais" agora abre a lista completa do dia e consulta cancelada deixa de ocupar uma das três linhas do dia.
- 68fea46: A fila de triagem de fotos agora destaca, em vermelho, os pacientes cuja última avaliação de ferida registra infecção local, com disseminação ou sistêmica. No formulário de avaliação, o sistema avisa quando o nível de infecção e os sinais marcados não combinam (por exemplo, febre com infecção apenas local), sem impedir o registro. O percentual de tecido continua fora do cálculo do PUSH.
- 76840fd: Configurações ganhou atalhos para as seções (Dados cadastrais, Identidade, Horários e agenda, Feriados e ausências, Canal de e-mail e outras): uma coluna ao lado no computador e uma lista no topo no celular. Cada papel vê só os atalhos das seções que pode usar.
- 1935052: Parceiros e Profissionais agora têm lista e ficha lado a lado: ao tocar em Editar, a ficha abre ao lado da lista no computador e sobe como folha de baixo no celular, sem janela por cima.
- 2cdf769: A equipe pode alternar entre o tema claro e o escuro pelo botão "Tema escuro / Tema claro" na barra lateral. A escolha fica salva no próprio aparelho e a página já abre no tema certo, sem piscar. Quem nunca escolheu continua vendo o visual claro de sempre.
- 05da88e: O ícone do app instalado e o favicon agora usam a logo nova do EstomaSysTech. O favicon acompanha o tema do navegador: grafite na aba clara e branco na aba escura. O ícone da tela inicial do celular é grafite, para se destacar em qualquer papel de parede.
- bfac781: O sistema agora pode ser instalado na tela inicial do celular (Android e iPhone), com ícone próprio e abertura em tela cheia. Os documentos impressos (atestado, recibo, relatório, plano de cuidados, consentimento e repasse) passam a mostrar a logo da clínica no cabeçalho quando ela foi enviada.
- 6f03027: A tela de entrada ganhou o visual novo: no computador, painel da marca ao lado do formulário; no celular, só o formulário. Dá para mostrar e ocultar a senha digitada, e o aviso de que os dados de saúde seguem a LGPD aparece junto do link de privacidade.
- b608218: A clínica agora pode colocar a própria logo, e cada pessoa da equipe pode enviar a sua foto. A logo é enviada pelo administrador em Configurações e a foto, por cada pessoa em Minha conta; as duas aparecem no menu. Sem imagem, o sistema mostra as iniciais. Aceita PNG, JPEG, WebP, GIF, AVIF e SVG de até 5 MB (no iPhone, escolha a foto pela galeria). O sistema reduz e limpa a imagem ao enviar, sem guardar localização nem outros dados escondidos na foto.
- 603bcfd: O EstomaSysTech ganhou logo própria: um "E" minimalista em barras arredondadas, que segue a cor de destaque da clínica. Ela aparece na tela de entrada.
- 4f2ac83: Materiais agora têm lista e ficha lado a lado: ao tocar em Editar, a ficha do insumo abre ao lado da lista no computador e sobe como folha de baixo no celular, sem janela por cima. Movimentar e Histórico continuam em janela.
- 731ce06: No celular, a ficha do procedimento agora sobe como folha de baixo (com botão Cancelar) em vez de aparecer empilhada abaixo da lista. No computador nada muda: a ficha continua ao lado da lista.
- b242283: Procedimentos agora têm lista e ficha lado a lado: ao tocar em Editar, a ficha abre ao lado da lista (abaixo dela no celular), sem janela por cima, e a linha escolhida fica destacada. O título da tela passa a ser "Procedimentos".
- 4b80294: Acabamentos da equipe: cada tela tem título próprio na aba e há link «Pular para o conteúdo»; erro de formulário rola até aparecer e o cadastro de paciente mostra telefone e CPF inválidos juntos; consultas que já passaram sem desfecho aparecem destacadas na agenda e num cartão na tela Hoje; o menu lateral não pula ao carregar e mantém Tema e Sair à vista; Repasses explica «A pagar» e «A liberar».
- 8567315: O aceite do termo no portal passa a exigir a marcação «Li e concordo» antes do botão; ao concluir uma consulta o retorno vem como «Sem retorno»; o telefone do parceiro aparece com máscara; o índice de Configurações não lista «Canal de e-mail» a quem não tem a seção. O portal segue agendando só retorno.
- 66c9060: Ajustes da segunda validação da staging: cada tela da equipe tem o próprio título na aba; o menu lateral mantém Tema e Sair à vista em janelas baixas e não rola na horizontal; o portal só diz que a área da ferida reduziu ou aumentou quando as medições têm pelo menos um dia de distância; o termo de tratamento deixa de listar o responsável técnico e passa a versão v3 (pacientes aceitam de novo); a Auditoria mostra o acesso do responsável e o aceite dos termos em português; a conta recém-convidada aparece na lista sem recarregar; o botão «+ Nova consulta» fica desabilitado até a página responder.
- 7bc351f: No celular, a equipe ganha uma barra de atalhos no rodapé (Hoje, Agenda, Pacientes e o que cada papel mais usa, como Faturas para o administrador e Triagem com contador para o profissional) e a tela "Mais" com o resto das telas, já filtrado pelo que o papel pode abrir. A tela respeita o entalhe e a barra de gestos do iPhone e do Android, os campos não dão mais zoom ao focar no iPhone e a barra do navegador acompanha o tema.
- 8beae8d: A tela inicial da equipe agora se chama "Hoje" e destaca o próximo atendimento do dia (paciente, horário e procedimento) e quantas consultas do dia já foram concluídas, acima da agenda de hoje.
- 9d33be6: O administrador da clínica agora escolhe, em Configurações, o tema padrão (claro, escuro ou seguir o aparelho) e a cor do sistema entre quatro opções, com prévia. A cor vale para toda a equipe na próxima vez que a página for aberta. Cada pessoa continua podendo alternar entre claro e escuro pelo botão do menu, e essa escolha vale só naquele aparelho. Atendente e profissional veem a escolha, mas não alteram.
- bd5d28c: Os termos de consentimento deixam de imprimir texto de preenchimento: sem responsável técnico cadastrado a linha dele some do termo, e sem nome do encarregado aparece só o canal de contato. Quando quem assina é o representante legal de um paciente menor, o termo de tratamento e a autorização de imagem passam a ser redigidos em nome dele (e não em primeira pessoa do paciente), no portal e no documento impresso pela clínica. Aceites já registrados continuam valendo.
- d01895f: A avaliação de ferida agora cobre o protocolo TIME inteiro. Além das medidas, do tecido predominante, do exsudato e da dor, o profissional registra o nível de infecção ou inflamação (sem sinais, inflamação, infecção local, com disseminação, sistêmica) e os sinais observados, as bordas (aderidas, descoladas, epíbole, maceradas, solapadas, hiperqueratósicas, em epitelização), o tipo de exsudato e o percentual de granulação, epitelização, esfacelo e necrose.
  
  A tabela de avaliações e o relatório impresso mostram infecção, bordas e perfil de tecido. Avaliações anteriores continuam como estavam e mostram "—" nos campos novos.
- a23c75f: O rodapé da barra lateral e do portal passa a mostrar a versão registrada no banco a cada implantação, e não mais a do `package.json` embutida no build, que na homologação ainda mostrava a release anterior (`v0.1.0`). Se o banco falhar, o rodapé cai para a versão do build. A homologação continua mostrando o código curto da versão; a produção só a versão.
- a65fb70: A versão da aplicação passa a aparecer no rodapé da barra lateral da equipe e do portal, e o projeto ganha versionamento semântico com changelog, tag e GitHub Release.

### Patch Changes

- 26bb244: No portal do paciente, o texto dos termos de consentimento (que rola dentro do cartão) agora pode ser lido e rolado pelo teclado, e é anunciado como região por leitores de tela.
- 9a102bb: Ajustes de acessibilidade nas telas da equipe: o rótulo dos cartões de números da tela Hoje agora é lido junto com o valor, o dia de hoje e o filtro ativo ficam legíveis também no tema escuro, e os dias de outros meses no calendário do celular ganham contraste suficiente.
- a69af05: No tablet, botões, campos, abas, links e o botão Fechar das janelas agora têm pelo menos 44 px de área de toque, como já tinham no celular. Os seletores de foto e de logo mostram «Escolher arquivo» e «Nenhum arquivo selecionado» em português.
- b05464d: A tela de Auditoria ficou leve no celular: os eventos vêm em páginas de 25 (50 no computador), com «Carregar mais» e contador de eventos. Os filtros de período e paciente agora ficam no endereço da página, então o link abre já filtrado.
- 3ef89c1: O avatar e o logo sem imagem agora mostram as iniciais só com letras: "Clínica Homologação (fictícia)" aparece como "CF" em vez de "C(".
  
  Na lista de fotos aguardando triagem do painel "Hoje", a linha de observação e espera ganhou contraste maior sobre o fundo âmbar do aviso.
- 9689cd7: Na barra lateral, o bloco da clínica e do usuário foi arrumado: a logo e o avatar aparecem inteiros, e o nome da clínica, o e-mail e o perfil ficam em uma linha cada, com reticências quando não cabem. O e-mail completo continua visível ao passar o mouse.
- 82e65f1: Nenhuma mudança visível para a clínica: ramos inalcançáveis foram simplificados e as regras de negócio ganharam testes de exceção.
- 5c14fd1: Em Configurações, no celular, o índice das seções fica fixo no topo da tela e cada seção termina com «Voltar ao índice», então não é preciso rolar a página inteira para trocar de seção. Os links atuais continuam funcionando.
- 89b9e0a: Convidar uma pessoa não cria mais a conta e falha em seguida quando o endereço público do sistema não está configurado: a falha vem antes de gravar, e na homologação o endereço da própria Vercel é usado quando falta a configuração. Na tela de contas de acesso, a tabela ganhou a coluna de papel, o formulário de nova conta abre com o papel de menor privilégio (Atendente) e o texto diz se o convite sai por e-mail ou se o link aparece para copiar.
- 7a6bf2a: Os cookies que expiram (sair da conta, fim da conexão com o Google Agenda e troca do paciente representado) agora saem com os mesmos atributos de segurança do cookie de sessão: Secure, HttpOnly e SameSite.
- 0818492: Abrir a página de um documento que está bloqueado (clínica sem CNPJ ou responsável técnico, ou declaração de comparecimento de consulta que não foi realizada) não registra mais "emissão de documento" na auditoria. A trilha passa a mostrar emissão só quando o documento foi de fato emitido.
- 4686f82: Quando um documento clínico está bloqueado por falta de dados da clínica (CNPJ, responsável técnico ou registro profissional), a página diz exatamente o que falta cadastrar e leva direto para Configurações → Dados cadastrais. A declaração de comparecimento só é oferecida na consulta realizada.
- e21dc72: Receber uma fatura agora tem uma etapa de confirmação com valor, forma de pagamento e saldo restante antes de gravar. No relatório, procedimento sem custo de insumo apurado mostra "Não apurado" em vez de uma margem igual à receita.
- 18220f2: Na gaveta do menu em celular com tela baixa, a lista de telas rola por dentro com um esmaecimento que mostra onde ainda há itens, e Minha conta, Tema e Sair ficam fixos embaixo, sem se sobrepor.
- 2d8f558: Quando dois pacientes aparecem com o mesmo nome abreviado na mesma lista (consultas do dia, agenda, faturas e retornos), os dois passam a mostrar a data de nascimento ao lado do nome, para não trocar um paciente pelo outro.
- 1ae6b66: No celular, o índice de Configurações agora fica fixo no topo enquanto a página rola, e a marca EstomaSysTech aparece inteira no menu lateral, sem ficar cortada na última letra.
- ec39018: Quando a conta de uma pessoa da equipe é anonimizada pela rotina de retenção, a foto dela também é apagada do armazenamento, e não só desvinculada da conta.
- aa0307e: Nenhuma mudança para a clínica: só o ambiente de homologação ficou sem segundo fator e ganhou contas fictícias para testar mais cenários.
- 94f94a3: No celular, a avaliação de ferida ou estomia abre em tela cheia com o botão "Registrar avaliação" sempre à vista e pede confirmação antes de descartar o que foi preenchido; a barra de atalhos inferior não aparece mais por cima de janelas abertas. Na ficha do paciente, as abas mostram que há mais para rolar e as ações do cabeçalho ficam no menu "Mais ações". No portal, o gráfico de evolução fica legível no celular, com legenda por série, lista das medições com a variação da área e rótulo visível no campo de observação da foto.
- 7a468f7: Nas listas (pacientes, faturas, agenda do dia, retornos e lista de espera) o nome do paciente aparece abreviado, com o primeiro e o último nome inteiros e as iniciais dos nomes do meio (por exemplo, "Mateus P. C. Silva"). O nome completo continua onde ele identifica o paciente, como no prontuário e no próximo atendimento.
- adc8dfd: Receber um valor maior que o saldo da fatura agora é recusado na tela, com a mensagem do valor máximo, em vez de quitar a fatura sem aviso.
- 9e5f6e7: Portal do parceiro: o cabeçalho não mostra mais "·" solto quando o CRM ou a especialidade não estão cadastrados.
- 65e9ccc: O tecido da ferida agora aparece em português (Granulação, Esfacelo, Necrose…) na tabela de avaliações, no relatório impresso e no portal do paciente, em vez de "granulation" e "slough". A trilha de auditoria mostra papéis, recursos e detalhes em português, e o resumo da retenção deixa de aparecer como JSON. A mensagem "Área reduziu X%" deixa de aparecer quando duas medições têm o mesmo horário e a ordem entre elas não é certa.
- 6707222: O profissional passa a abrir o prontuário do paciente quando a consulta com ele foi marcada em série recorrente, como já acontecia com a consulta avulsa.
- 1be0180: Os logs do sistema e os erros enviados ao GlitchTip passam a ser redigidos automaticamente: CPF, e-mail, telefone, nome, conteúdo de prontuário, senhas e tokens nunca são gravados, mesmo que uma tela ou rotina nova esqueça de cuidar disso.
- 013e257: Nada muda para as clínicas. Na homologação, o seed agora cria as contas e a clínica vizinha que faltam em banco já semeado, sem apagar nem duplicar.
- 1b10e2a: A clínica criada com cor e modo próprios agora guarda a escolha desde o início (antes toda clínica nascia violeta, mesmo quando o cadastro pedia outra cor). Na homologação, a clínica vizinha passa a abrir escura e âmbar como o roteiro diz, e o seed ganhou os cenários que faltavam: pausa de almoço, repasse percentual da Ana, kits de insumo, responsável técnico, histórico do paciente do portal, indicações da parceira e prontuário com anamnese e evolução.
- 8902341: Na homologação, o código curto do commit no rodapé passa a acompanhar o deploy mais recente da mesma versão, em vez de ficar preso ao primeiro. Em produção continua aparecendo só a versão, sem código de commit.
- 0b2b53a: Atualização da biblioteca visual (Still Void 3.5.1): botões, campos, abas e o botão Fechar das janelas passam a ter área de toque de 44 px no tablet, sem mudar o visual.
- 4b2fe93: Textos de destaque e de estado do modo claro ficam um pouco mais escuros, para continuarem legíveis sobre fundos tingidos (selos, linha ativa). Nada muda de lugar nem de função.
