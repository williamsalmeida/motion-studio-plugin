// Erro de uso ou de regra do fluxo de produção: o CLI mostra a mensagem (pt-BR,
// com o comando que resolve) e sai com código 1, sem stack.
export class ErroProducao extends Error {}
