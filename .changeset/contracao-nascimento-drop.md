---
"estomasystech": patch
---

Segurança do cadastro: a coluna antiga da data de nascimento sem cifra e os índices de busca que ficaram sem uso
saíram do banco. O nascimento do paciente segue guardado só cifrado; nada muda na tela. Migração não aditiva: o
rollback por redeploy vale só até a v0.13.0.
