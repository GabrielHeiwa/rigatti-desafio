import path from "node:path";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./db/connection.js";
import { createLlmClient, LLM_KEY_NAME } from "./modules/chat/llm/index.js";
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
  else logger.warn(`${LLM_KEY_NAME} não definida: o chat vai responder 503 até configurar a chave`);

  const storage = new LocalDiskStorage(path.resolve(process.cwd(), env.UPLOAD_DIR), `${env.PUBLIC_URL}/uploads`);
  await storage.init();
  // Pasta separada e NÃO servida em /uploads: documentos internos só saem por rota autenticada
  const documentStorage = new LocalDiskStorage(path.resolve(process.cwd(), env.DOCUMENTS_DIR), "");
  await documentStorage.init();

  const server = createApp({ llm, storage, documentStorage }).listen(env.PORT, () => {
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
