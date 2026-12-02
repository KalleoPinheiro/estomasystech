-- Verificação de integridade da produção antes do Release deploy (só leitura).
-- Enviado por `integridade-producao.sh` ao comando `integridade` do `deploy/migrate/ci-migrate.sh`, que roda este SQL
-- como o dono, numa transação READ ONLY terminada em ROLLBACK, e devolve só as linhas `CHECK|nome|STATUS|detalhe`.
-- Cada linha é uma contagem ou um nome de tabela/papel: NUNCA selecione valor de coluna de paciente ou conta.
-- STATUS: OK, AVISO (não bloqueia) ou FALHA (bloqueia o deploy). Origem: prod-verifica-integridade-v0.9.1.sh (§ 2, 3, 5).

-- Sem superusuário nem BYPASSRLS o FORCE RLS esconde as linhas e as contagens abaixo dariam 0 falso.
SELECT 'CHECK|sessao|' || CASE WHEN rolsuper OR rolbypassrls THEN 'OK' ELSE 'FALHA' END
  || '|usuario=' || current_user || ' super=' || rolsuper || ' bypassrls=' || rolbypassrls
  FROM pg_roles WHERE rolname = current_user;

-- ADR-111 / migração 0091: o login acha a conta só pelo índice cego. Conta sem hash não entra.
SELECT 'CHECK|cifra_email_login|' || CASE WHEN a + b = 0 THEN 'OK' ELSE 'FALHA' END
  || '|e-mails de login nao cifrados=' || a || ' sem indice cego=' || b
  FROM (SELECT count(*) FILTER (WHERE email NOT LIKE 'v1.%') a, count(*) FILTER (WHERE email_hash IS NULL) b
        FROM user_accounts WHERE anonymized_at IS NULL) s;

-- ADR-096: nada do paciente em claro; `to_jsonb` lê `birth_date` com ou sem a coluna (dropada na 0096).
SELECT 'CHECK|cifra_paciente|' || CASE WHEN a + b + c + d + e = 0 THEN 'OK' ELSE 'FALHA' END
  || '|em claro: nome=' || a || ' telefone=' || b || ' email=' || c || ' cpf=' || d || ' nascimento=' || e
  FROM (SELECT count(*) FILTER (WHERE anonymized_at IS NULL AND full_name <> '' AND full_name NOT LIKE 'v1.%') a,
               count(*) FILTER (WHERE anonymized_at IS NULL AND phone <> '' AND phone NOT LIKE 'v1.%') b,
               count(*) FILTER (WHERE anonymized_at IS NULL AND email IS NOT NULL AND email <> '' AND email NOT LIKE 'v1.%') c,
               count(*) FILTER (WHERE anonymized_at IS NULL AND cpf IS NOT NULL AND cpf <> '' AND cpf NOT LIKE 'v1.%') d,
               count(*) FILTER (WHERE to_jsonb(p) ->> 'birth_date' IS NOT NULL
                                   OR (birth_date_enc IS NOT NULL AND birth_date_enc NOT LIKE 'v1.%')) e
        FROM patients p) s;

SELECT 'CHECK|cifra_responsavel|' || CASE WHEN a + b + c = 0 THEN 'OK' ELSE 'FALHA' END
  || '|em claro: nome=' || a || ' telefone=' || b || ' email=' || c
  FROM (SELECT count(*) FILTER (WHERE full_name <> '' AND full_name NOT LIKE 'v1.%') a,
               count(*) FILTER (WHERE phone <> '' AND phone NOT LIKE 'v1.%') b,
               count(*) FILTER (WHERE email IS NOT NULL AND email <> '' AND email NOT LIKE 'v1.%') c
        FROM guardians) s;

SELECT 'CHECK|indice_cego_paciente|' || CASE WHEN a + b = 0 THEN 'OK' ELSE 'AVISO' END
  || '|sem indice: cpf=' || a || ' telefone=' || b
  FROM (SELECT count(*) FILTER (WHERE cpf IS NOT NULL AND cpf <> '' AND cpf_hash IS NULL) a,
               count(*) FILTER (WHERE phone <> '' AND phone_hash IS NULL) b
        FROM patients WHERE anonymized_at IS NULL) s;

-- ADR-001: isolamento por empresa com FORCE em todas as tabelas com política.
SELECT 'CHECK|rls_politicas|' || CASE WHEN n >= 45 AND n = f THEN 'OK' ELSE 'FALHA' END
  || '|clinic_isolation=' || n || ' tabelas com FORCE=' || f
  FROM (SELECT (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname = 'clinic_isolation') n,
               (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relforcerowsecurity) f) s;

SELECT 'CHECK|rls_sem_force|' || CASE WHEN n = 0 THEN 'OK' ELSE 'FALHA' END || '|' || n || ' ' || coalesce(l, '')
  FROM (SELECT count(*) n, string_agg(relname, ',') l FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relrowsecurity AND NOT relforcerowsecurity) s;

SELECT 'CHECK|rls_tabela_sem_politica|' || CASE WHEN n = 0 THEN 'OK' ELSE 'FALHA' END || '|' || n || ' ' || coalesce(l, '')
  FROM (SELECT count(*) n, string_agg(c.relname, ',') l FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
          AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname)) s;

-- Papéis do incidente de 11-17: a app entra sem BYPASSRLS; o sistema (jobs) com.
SELECT 'CHECK|papel_login|' || CASE WHEN r.oid IS NOT NULL AND NOT r.rolbypassrls AND NOT r.rolsuper AND r.rolcanlogin
    AND pg_has_role('estomasystech_login', 'estomasystech_app', 'member') THEN 'OK' ELSE 'FALHA' END
  || '|existe=' || (r.oid IS NOT NULL) || ' bypassrls=' || coalesce(r.rolbypassrls::text, 'n/a')
  || ' super=' || coalesce(r.rolsuper::text, 'n/a') || ' login=' || coalesce(r.rolcanlogin::text, 'n/a')
  FROM (SELECT 1) x LEFT JOIN pg_roles r ON r.rolname = 'estomasystech_login';

SELECT 'CHECK|papel_sistema|' || CASE WHEN r.oid IS NOT NULL AND r.rolbypassrls AND r.rolcanlogin THEN 'OK' ELSE 'FALHA' END
  || '|existe=' || (r.oid IS NOT NULL) || ' bypassrls=' || coalesce(r.rolbypassrls::text, 'n/a')
  || ' login=' || coalesce(r.rolcanlogin::text, 'n/a')
  FROM (SELECT 1) x LEFT JOIN pg_roles r ON r.rolname = 'estomasystech_sistema';

SELECT 'CHECK|papel_app|' || CASE WHEN r.oid IS NOT NULL AND NOT r.rolbypassrls AND NOT r.rolsuper THEN 'OK' ELSE 'FALHA' END
  || '|existe=' || (r.oid IS NOT NULL) || ' bypassrls=' || coalesce(r.rolbypassrls::text, 'n/a')
  FROM (SELECT 1) x LEFT JOIN pg_roles r ON r.rolname = 'estomasystech_app';
