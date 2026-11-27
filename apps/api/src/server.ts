import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./db/connection.js";
import { createLlmClient, requiredKeyName } from "./modules/chat/llm/index.js";
import { logger } from "./shared/logger.js";

async function main() {
  await connectDatabase(env.MONGO_URI);

  const llm = createLlmClient(env);
  if (llm) logger.info(`Agente de IA: ${llm.provider} / ${llm.model}`);
  else logger.warn(`${requiredKeyName(env)} não definida (LLM_PROVIDER=${env.LLM_PROVIDER}): o chat vai responder 503 até configurar a chave`);

  const server = createApp({ llm }).listen(env.PORT, () => {
    logger.info(`API rodando em http://localhost:${env.PORT}`);
  });

  // Desligamento limpo (Docker manda SIGTERM): para de aceitar conexões e fecha o banco
  const shutdown = (signal: string) => {
    logger.info(`${signal} recebido, encerrando...`);
    server.close(() => void disconnectDatabase().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "Falha ao iniciar a API");
  process.exit(1);
});
