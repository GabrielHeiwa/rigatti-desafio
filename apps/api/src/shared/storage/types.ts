/**
 * Porta de armazenamento de arquivos. Quem faz upload (rotas, services) depende só desta
 * interface; a implementação concreta é criada no server.ts e injetada no app.
 * Hoje: LocalDiskStorage (e um InMemoryStorage nos testes). Para S3/MinIO basta uma
 * classe nova que implemente esta interface e trocar uma linha no server.ts.
 *
 * O app usa DUAS instâncias: uma pública (imagens dos produtos, servidas em /uploads) e uma
 * privada (documentos dos produtos: briefing, estoque), que só sai por rota autenticada.
 */
export interface FileStorage {
  /** Prepara o backend (cria diretório/bucket). Idempotente; chamado uma vez na subida. */
  init(): Promise<void>;

  /** Grava o arquivo na chave informada e devolve a URL pública para o front exibir. */
  save(file: StoredFileInput): Promise<StoredFile>;

  /** Lê o conteúdo (download por rota autenticada, para o storage privado). */
  read(key: string): Promise<Buffer>;

  /** Remove o arquivo. Não falha se ele já não existir. */
  delete(key: string): Promise<void>;
}

export interface StoredFileInput {
  /** Caminho relativo gerado no servidor, ex.: `<companyId>/<uuid>.png`. Nunca vem do cliente. */
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoredFile {
  key: string;
  url: string;
}

/** Garante que a chave é relativa e sem `..`, para nenhum adaptador escrever fora da raiz. */
export function assertSafeKey(key: string): void {
  if (!key || key.startsWith("/") || key.includes("\\") || key.split("/").some((part) => part === "" || part === "." || part === "..")) {
    throw new Error(`Chave de arquivo inválida: ${key}`);
  }
}
