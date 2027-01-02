/** Vaga já reservada nos tetos do dia: ou o e-mail sai, ou ela é devolvida. */
export interface ConfirmationEmailSlot {
  send(message: { subject: string; text: string }): Promise<void>;
  release(): Promise<void>;
}

/** E-mail que confirma o pedido de acesso, com teto próprio (DEV-274). */
export interface ConfirmationEmailChannel {
  /** `null` = teto do endereço ou do dia atingido. */
  reserve(to: string): Promise<ConfirmationEmailSlot | null>;
}
