import {
  ACCESS_REQUEST_RETENTION_DAYS,
  PENDING_RETENTION_DAYS,
} from '@/domain/access-request/access-request';

/**
 * Aviso de privacidade do pedido de acesso (LGPD, art. 9º; DEV-274). Aqui a
 * plataforma é a controladora; o aviso de `/privacidade` é o da clínica com o
 * paciente. Texto aprovado pelo dono em 2027-01-02, sem revisão jurídica: o
 * parecer da DEV-17 pode mudá-lo. Os prazos vêm do domínio.
 */
export function AccessRequestPrivacy({ contact }: { contact: string }) {
  return (
    <section id="privacidade" className="mt-6 text-ink-3 text-sm">
      <h2 className="font-medium text-ink">Como usamos os seus dados</h2>
      <p className="mt-2">
        Kalléo Pinheiro, do EstomaSysTech, é o responsável por estes dados.
        Usamos nome, e-mail, COREN, CPF e telefone só para avaliar o seu pedido
        e, se ele for aprovado, criar a sua conta.
      </p>
      <p className="mt-2">
        O servidor fica na Alemanha, e CPF e telefone são guardados cifrados. O
        e-mail sai pelo Resend, que guarda o seu endereço e a mensagem nos
        Estados Unidos. A base legal dessa transferência (LGPD, art. 33) está em
        revisão jurídica. Não vendemos nem usamos os dados para publicidade.
      </p>
      <p className="mt-2">
        Sem a confirmação do e-mail, apagamos o pedido em até{' '}
        {PENDING_RETENTION_DAYS} dias. Depois de confirmado, em até{' '}
        {ACCESS_REQUEST_RETENTION_DAYS} dias da nossa resposta ou, sem ela, da
        confirmação. Se for aprovado, os dados da sua conta continuam nela.
      </p>
      <p className="mt-2 break-words">
        Para ver, corrigir ou apagar os seus dados, escreva para {contact}.
      </p>
    </section>
  );
}
