import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { runSeed } from "../src/db/seed.js";
import { ProductModel } from "../src/modules/products/product.model.js";
import { CompanyModel } from "../src/modules/companies/company.model.js";
import { LocalDiskStorage } from "../src/shared/storage/index.js";
import { auth, InMemoryStorage, login, useTestDatabase } from "./helpers.js";

// PNG 1x1 válido
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("LocalDiskStorage", () => {
  let dir: string;
  let storage: LocalDiskStorage;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "uploads-"));
    storage = new LocalDiskStorage(dir, "http://api.test/uploads/");
    await storage.init();
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("grava em subdiretório, devolve a URL pública e apaga", async () => {
    const saved = await storage.save({ key: "empresa/a.png", body: PNG, contentType: "image/png" });
    expect(saved).toEqual({ key: "empresa/a.png", url: "http://api.test/uploads/empresa/a.png" });
    expect(await readFile(path.join(dir, "empresa/a.png"))).toEqual(PNG);

    await storage.delete("empresa/a.png");
    await expect(readFile(path.join(dir, "empresa/a.png"))).rejects.toThrow();
    await storage.delete("empresa/a.png"); // idempotente
  });

  it("recusa chaves que escapariam do diretório", async () => {
    for (const key of ["../fora.png", "/abs.png", "a/../../b.png", "a//b.png", "a\\b.png", ""]) {
      await expect(storage.save({ key, body: PNG, contentType: "image/png" })).rejects.toThrow(/inválida/);
    }
  });

  it("não sobrescreve um arquivo existente", async () => {
    await storage.save({ key: "dup.png", body: PNG, contentType: "image/png" });
    await expect(storage.save({ key: "dup.png", body: PNG, contentType: "image/png" })).rejects.toThrow();
  });
});

describe("POST /products/images", () => {
  useTestDatabase();

  it("grava pelo storage injetado, com chave prefixada pela empresa", async () => {
    const storage = new InMemoryStorage();
    const app = createApp({ llm: null, storage, documentStorage: new InMemoryStorage() });
    const token = await login(app, "admin@cafearoma.com");
    const company = await CompanyModel.findOne({ name: "Café Aroma" });

    const res = await request(app).post("/products/images").set(auth(token)).attach("image", PNG, { filename: "../../x.png", contentType: "image/png" });

    expect(res.status).toBe(201);
    const [key] = [...storage.files.keys()];
    expect(key).toMatch(new RegExp(`^${company!._id}/[0-9a-f-]{36}\\.png$`)); // nome enviado é ignorado
    expect(res.body.data.url).toBe(`memory://${key}`);
    expect(storage.files.get(key!)?.contentType).toBe("image/png");
  });

  it("user comum não faz upload e formato inválido responde 400", async () => {
    const storage = new InMemoryStorage();
    const app = createApp({ llm: null, storage, documentStorage: new InMemoryStorage() });
    const user = await login(app, "user@cafearoma.com");
    const admin = await login(app, "admin@cafearoma.com");

    const forbidden = await request(app).post("/products/images").set(auth(user)).attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(forbidden.status).toBe(403);

    const bad = await request(app).post("/products/images").set(auth(admin)).attach("image", Buffer.from("x"), { filename: "a.gif", contentType: "image/gif" });
    expect(bad.status).toBe(400);
    expect(storage.files.size).toBe(0);
  });

  it("no driver local a API serve o arquivo enviado em /uploads", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "uploads-"));
    try {
      const storage = new LocalDiskStorage(dir, "http://localhost:3333/uploads");
      await storage.init();
      const app = createApp({ llm: null, storage, documentStorage: new InMemoryStorage() });
      const token = await login(app, "admin@cafearoma.com");

      const res = await request(app).post("/products/images").set(auth(token)).attach("image", PNG, { filename: "a.png", contentType: "image/png" });
      const served = await request(app).get(new URL(res.body.data.url).pathname);
      expect(served.status).toBe(200);
      expect(served.body).toEqual(PNG);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("seed com imagens", () => {
  useTestDatabase();

  it("grava a foto de cada produto pelo storage e salva a URL no produto", async () => {
    const storage = new InMemoryStorage();
    await runSeed({ storage });

    const products = await ProductModel.find({}).setOptions({ skipTenantGuard: true });
    expect(products.length).toBeGreaterThanOrEqual(20);
    for (const p of products) {
      expect(p.imageUrl).toMatch(/^memory:\/\/seed\/[a-z0-9-]+\.jpg$/);
      const file = storage.files.get(p.imageUrl!.replace("memory://", ""));
      expect(file?.contentType).toBe("image/jpeg");
      expect(file?.body.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // assinatura JPEG
    }

    await runSeed({ storage }); // rodar de novo não acumula arquivos
    expect(storage.files.size).toBe(products.length);
  });
});
