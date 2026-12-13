/** Mensagens em português para os erros do Better Auth. O código e o status são mantidos. */
const byCode: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 12 caracteres.",
  INVALID_EMAIL: "Informe um e-mail válido.",
  SIGN_UP_CLOSED: "O cadastro está encerrado.",
  // O Origin da requisição não confere com o BETTER_AUTH_URL. Sem esta entrada, o 403 caía no
  // texto de cadastro encerrado e escondia a causa real (por exemplo, o primeiro acesso por túnel).
  INVALID_ORIGIN:
    "Este não é o endereço do app. Abra o endereço correto e tente de novo.",
};

const byStatus: Record<number, string> = {
  400: "Confira os dados informados.",
  401: "E-mail ou senha incorretos.",
  403: "Ação não permitida.",
  429: "Muitas tentativas. Tente de novo em instantes.",
};

export function messageFor(status: number, code?: string): string {
  return (
    (code && byCode[code]) ||
    byStatus[status] ||
    "Não foi possível concluir. Tente de novo em instantes."
  );
}
