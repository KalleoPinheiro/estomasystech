import { randomInt } from "node:crypto";

/** Dígito verificador de CPF, no mesmo cálculo de `src/domain/shared/cpf.ts`. */
function digitoVerificador(base: string): string {
  const soma = [...base].reduce(
    (total, digito, indice) => total + Number(digito) * (base.length + 1 - indice),
    0,
  );
  return String(((soma * 10) % 11) % 10);
}

/**
 * CPF sintético, válido e com máscara, novo a cada chamada. A clínica recusa dois pacientes com o
 * mesmo CPF, e specs do mesmo shard dividem o banco: CPF fixo em duas delas vira 409.
 */
export function cpfSintetico(): string {
  // O prefixo «10» impede a sequência de dígitos iguais, que o domínio recusa.
  const base = `10${String(randomInt(10_000_000)).padStart(7, "0")}`;
  const comPrimeiro = base + digitoVerificador(base);
  const cpf = comPrimeiro + digitoVerificador(comPrimeiro);
  return cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}
