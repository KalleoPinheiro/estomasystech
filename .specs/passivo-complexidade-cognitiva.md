# Passivo de complexidade cognitiva (#731)

Medido em 2026-11-14 na `release/v0.7.0` (ae82b7c) com `complexity/noExcessiveCognitiveComplexity`
(máximo 10). Eram **71 funções em 56 arquivos de `src/`** acima de 10 (maior: 35); **3 arquivos de `financeiro`**, **4 de `equipe-parceiros`**, **5 de `portal`**, **1 de `relatorios`**, **10 de `agenda`**, **9 compartilhados**, **15 de `pacientes-prontuario`** e **9 de `acesso`** pagos: **o passivo zerou em 2026-12-29**. O `biome.json` liga a regra
como `error` em todo `src/`, sem lista de exceções e sem `biome-ignore`.
`tests/**` fica fora da regra, como já está a regra de linhas.

## Daqui em diante

Não existe mais lista de exceções no `biome.json`: função de `src/` acima de 10 reprova o lint. Nunca recrie a
lista para fazer o lint passar: refatore o código.
