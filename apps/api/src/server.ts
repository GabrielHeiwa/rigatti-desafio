import path from "node:path";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./db/connection.js";
import { createLlmClient, requiredKeyName } from "./modules/chat/llm/index.js";
import { logger } from "./shared/logger.js";
import { LocalDiskStorage } from "./shared/storage/index.js";
import { SHUTDOWN_TIMEOUT_MS } from "./shared/constants.js";
import { backfillCompanySlugs } from "./modules/companies/company.service.js";

/**
 * Composition root: o ÚNICO lugar que conhece as implementações concretas.
 * O resto do app recebe interfaces (LlmClient, FileStorage) por parâmetro.
 */
async function main() {
  await connectDatabase(env.MONGO_URI);
  const backfilled = await backfillCompanySlugs(); // empresas de antes do chat público ganham o link
  if (backfilled) logger.info(`Slug do chat público gerado para ${backfilled} empresa(s)`);

  const llm = createLlmClient(env);
  if (llm) logger.info(`Agente de IA: ${llm.provider} / ${llm.model}`);
  else logger.warn(`${requiredKeyName(env)} não definida (LLM_PROVIDER=${env.LLM_PROVIDER}): o chat vai responder 503 até configurar a chave`);

  const storage = new LocalDiskStorage(path.resolve(process.cwd(), env.UPLOAD_DIR), `${env.PUBLIC_URL}/uploads`);
  await storage.init();

  const server = createApp({ llm, storage }).listen(env.PORT, () => {
    logger.info(`API rodando em http://localhost:${env.PORT}`);
  });

  // Desligamento limpo (Docker manda SIGTERM): para de aceitar conexões e fecha o banco
  const shutdown = (signal: string) => {
    logger.info(`${signal} recebido, encerrando...`);
    server.close(() => void disconnectDatabase().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "Falha ao iniciar a API");
  process.exit(1);
});
