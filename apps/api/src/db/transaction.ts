import mongoose from "mongoose";

// Toda operação do Mongoose dentro de transaction(fn) usa a sessão da transação sozinha
// (AsyncLocalStorage): services e repositories não precisam receber nem repassar `session`.
mongoose.set("transactionAsyncLocalStorage", true);

/**
 * Executa `fn` numa transação do MongoDB: tudo que ela grava é confirmado junto, ou nada é.
 * Ex.: apagar o produto + gravar o log "Removeu produto". Se o servidor cair no meio ou o log
 * falhar, o produto continua lá.
 *
 * Regras para `fn`:
 *  - só banco: o driver repete `fn` em erros transitórios (ex.: duas requisições mexendo no
 *    mesmo documento), então nada de chamar LLM, mandar e-mail ou gravar arquivo aqui dentro;
 *  - operações em sequência, nunca em paralelo (Promise.all): uma transação não aceita duas de uma vez;
 *  - um erro lançado (ex.: 404, 403) desfaz tudo e chega à rota normalmente.
 *
 * Exige replica set (o Mongo do Docker e o dos testes são um replica set de um nó).
 */
export function transaction<T>(fn: () => Promise<T>): Promise<T> {
  return mongoose.connection.transaction(fn);
}
