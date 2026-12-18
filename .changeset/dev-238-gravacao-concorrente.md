---
"estomasystech": patch
---

Agenda: quando duas pessoas mexem na mesma consulta ao mesmo tempo (por exemplo, duas recepcionistas cancelando, ou uma remarcando enquanto o Google Agenda liga o evento), a segunda ação relê a consulta e tenta de novo, em vez de apagar o que a primeira fez. Se cruzar de novo, a recepção vê um aviso para recarregar a agenda. Inclui a migração `0110_consulta-versao`, que só acrescenta a coluna `version` em `appointments`.
