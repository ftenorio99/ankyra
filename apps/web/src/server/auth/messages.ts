/** Mensagens em português para os erros do Better Auth. O código e o status são mantidos. */
const byCode: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 12 caracteres.",
  INVALID_EMAIL: "Informe um e-mail válido.",
};

const byStatus: Record<number, string> = {
  400: "Confira os dados informados.",
  401: "E-mail ou senha incorretos.",
  403: "O cadastro está encerrado.",
  429: "Muitas tentativas. Tente de novo em instantes.",
};

export function messageFor(status: number, code?: string): string {
  return (
    (code && byCode[code]) ||
    byStatus[status] ||
    "Não foi possível concluir. Tente de novo em instantes."
  );
}
