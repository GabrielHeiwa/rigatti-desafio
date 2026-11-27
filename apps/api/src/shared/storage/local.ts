import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertSafeKey, type FileStorage, type StoredFile, type StoredFileInput } from "./types.js";

/**
 * Grava em disco, dentro de `rootDir`. Os arquivos são servidos pela própria API
 * (express.static em /uploads, ver app.ts), então a URL pública é `${publicBaseUrl}/<key>`.
 * Bom para desenvolvimento e para uma instância só; com várias réplicas, o caminho é um
 * adaptador de object storage (S3/MinIO) implementando a mesma interface.
 */
export class LocalDiskStorage implements FileStorage {
  constructor(
    readonly rootDir: string,
    private readonly publicBaseUrl: string,
  ) {}

  async init(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true });
  }

  async save({ key, body }: StoredFileInput): Promise<StoredFile> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body, { flag: "wx" }); // wx: nunca sobrescreve um arquivo existente
    return { key, url: `${this.publicBaseUrl.replace(/\/$/, "")}/${key}` };
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  private resolve(key: string): string {
    assertSafeKey(key);
    const target = path.resolve(this.rootDir, key);
    // Defesa extra além do assertSafeKey: o caminho final precisa ficar dentro da raiz
    if (!target.startsWith(path.resolve(this.rootDir) + path.sep)) throw new Error(`Chave fora do diretório de uploads: ${key}`);
    return target;
  }
}
