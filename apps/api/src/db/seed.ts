/**
 * Popula o banco com 2 empresas, 12 produtos cada e um proprietário, um admin e um user por empresa.
 * ATENÇÃO: apaga os dados existentes antes (é um seed de desenvolvimento).
 *
 *   npm run seed
 */
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { CompanyModel } from "../modules/companies/company.model.js";
import { ConversationModel } from "../modules/chat/conversation.model.js";
import { ProductModel } from "../modules/products/product.model.js";
import { AuditLogModel } from "../modules/audit/audit.model.js";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model.js";
import { ProductDocumentModel } from "../modules/products/documents/document.model.js";
import { ProductRepository, type ProductWrite } from "../modules/products/product.repository.js";
import { UserModel } from "../modules/users/user.model.js";
import { hashPassword } from "../modules/auth/auth.service.js";
import { CENTS_PER_REAL } from "../shared/constants.js";
import { type FileStorage, LocalDiskStorage } from "../shared/storage/index.js";
import { connectDatabase, disconnectDatabase } from "./connection.js";
import { uniqueSlug } from "../modules/companies/company.service.js";

/** `image`: nome do arquivo (sem .jpg) em apps/api/seed-assets/products. Créditos em CREDITS.md lá. */
type SeedProduct = Omit<ProductWrite, "imageUrl"> & { image: string };

// Relativo a este arquivo: funciona em src/db (tsx) e em dist/db (build/Docker)
const SEED_IMAGES_DIR = fileURLToPath(new URL("../../seed-assets/products/", import.meta.url));

interface SeedCompany {
  name: string;
  domain: string;
  products: SeedProduct[];
}

const reais = (value: number) => Math.round(value * CENTS_PER_REAL);

export const seedCompanies: SeedCompany[] = [
  {
    name: "Café Aroma",
    domain: "cafearoma.com",
    products: [
      { name: "Café Especial Bourbon Amarelo 250g", image: "cafe-bourbon-amarelo", category: "Cafés", priceCents: reais(42.9), description: "Grãos torrados do Sul de Minas, notas de caramelo e frutas amarelas. Torra média." },
      { name: "Café Catuaí Vermelho 500g", image: "cafe-catuai-vermelho", category: "Cafés", priceCents: reais(59.9), description: "Café 100% arábica da Mogiana, corpo encorpado e acidez baixa. Ideal para espresso." },
      { name: "Café Descafeinado Suave 250g", image: "cafe-descafeinado", category: "Cafés", priceCents: reais(38.5), description: "Descafeinado por processo natural com água, sabor suave e achocolatado." },
      { name: "Cápsulas Lungo Intenso (10 un)", image: "capsulas-lungo", category: "Cápsulas", priceCents: reais(24.9), description: "Compatíveis com Nespresso. Intensidade 9, ideal para xícaras grandes." },
      { name: "Cápsulas Ristretto (10 un)", image: "capsulas-ristretto", category: "Cápsulas", priceCents: reais(26.9), description: "Compatíveis com Nespresso. Intensidade 11, curto e marcante." },
      { name: "Prensa Francesa Inox 600ml", image: "prensa-francesa", category: "Acessórios", priceCents: reais(129.0), description: "Prensa em aço inox com vidro borossilicato e filtro triplo." },
      { name: "Moedor Manual Cerâmico", image: "moedor-manual", category: "Acessórios", priceCents: reais(189.9), description: "Mó cerâmica com 18 níveis de moagem, do espresso à prensa francesa." },
      { name: "Coador V60 de Vidro", image: "coador-v60", category: "Acessórios", priceCents: reais(89.9), description: "Coador cônico estilo V60, acompanha 40 filtros de papel." },
      { name: "Chaleira Bico de Ganso Elétrica", image: "chaleira-bico-de-ganso", category: "Acessórios", priceCents: reais(349.0), description: "Controle de temperatura de 40 °C a 100 °C, ideal para métodos filtrados." },
      { name: "Caneca Térmica 350ml", image: "caneca-termica", category: "Utensílios", priceCents: reais(79.9), description: "Parede dupla a vácuo, mantém o café quente por até 6 horas." },
      { name: "Xícara de Porcelana para Espresso (par)", image: "xicara-espresso", category: "Utensílios", priceCents: reais(64.9), description: "Par de xícaras de 80ml com pires, porcelana branca." },
      { name: "Kit Degustação 3 Origens", image: "kit-degustacao", category: "Kits", priceCents: reais(119.9), description: "Três cafés especiais de 100g (Cerrado, Mogiana e Sul de Minas) com ficha de degustação." },
    ],
  },
  {
    name: "TechNova Eletrônicos",
    domain: "technova.com",
    products: [
      { name: "Fone Bluetooth NovaBuds Pro", image: "fone-bluetooth", category: "Áudio", priceCents: reais(299.9), description: "Cancelamento de ruído ativo, 30h de bateria com o estojo, resistente a respingos (IPX4)." },
      { name: "Caixa de Som Portátil Boom 20W", image: "caixa-de-som", category: "Áudio", priceCents: reais(249.0), description: "Bluetooth 5.3, à prova d'água (IP67), 12h de bateria." },
      { name: "Headset Gamer Surround 7.1", image: "headset-gamer", category: "Áudio", priceCents: reais(219.9), description: "Microfone removível, iluminação RGB, conexão USB." },
      { name: "Smartwatch Fit X2", image: "smartwatch", category: "Wearables", priceCents: reais(459.0), description: "Monitor cardíaco e de oxigenação, GPS integrado, 10 dias de bateria." },
      { name: "Pulseira Fitness Band 5", image: "pulseira-fitness", category: "Wearables", priceCents: reais(189.9), description: "Contador de passos, monitor de sono e notificações do celular." },
      { name: "Carregador Turbo USB-C 65W", image: "carregador-usb-c", category: "Carregadores", priceCents: reais(149.9), description: "GaN, carrega notebook e celular, duas portas USB-C e uma USB-A." },
      { name: "Power Bank 20.000 mAh", image: "power-bank", category: "Carregadores", priceCents: reais(179.0), description: "Carga rápida 22,5W, carrega dois aparelhos ao mesmo tempo." },
      { name: "Cabo USB-C Trançado 2m", image: "cabo-usb-c", category: "Carregadores", priceCents: reais(39.9), description: "Nylon trançado, suporta 100W e transferência de dados." },
      { name: "Teclado Mecânico Compacto 75%", image: "teclado-mecanico", category: "Periféricos", priceCents: reais(399.0), description: "Switches marrons hot-swap, conexão Bluetooth e cabo, iluminação branca." },
      { name: "Mouse Sem Fio Ergonômico", image: "mouse-sem-fio", category: "Periféricos", priceCents: reais(159.9), description: "Formato vertical para reduzir tensão no pulso, 6 botões, 4000 DPI." },
      { name: "Webcam Full HD 1080p", image: "webcam", category: "Periféricos", priceCents: reais(229.0), description: "Foco automático, microfone duplo com redução de ruído." },
      { name: "Hub USB-C 7 em 1", image: "hub-usb-c", category: "Periféricos", priceCents: reais(199.9), description: "HDMI 4K, 3 USB-A, leitor SD/microSD e USB-C PD 100W." },
    ],
  },
];

/**
 * @param storage onde gravar as fotos dos produtos (o mesmo FileStorage do upload).
 *   Sem storage (testes), os produtos ficam sem imagem e nada é gravado em disco.
 */
export async function runSeed({ storage }: { storage?: FileStorage } = {}): Promise<void> {
  // skipTenantGuard: limpeza administrativa de TODAS as empresas, explícita e só aqui.
  await Promise.all([
    ProductModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
    ConversationModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
    UserModel.deleteMany({}),
    CompanyModel.deleteMany({}),
    AuditLogModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
    RefreshTokenModel.deleteMany({}),
    ProductDocumentModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
  ]);
  // Garante os índices (email único etc.) mesmo com o banco recém-limpo
  await Promise.all([CompanyModel.syncIndexes(), UserModel.syncIndexes(), ProductModel.syncIndexes(), ConversationModel.syncIndexes(), AuditLogModel.syncIndexes()]);

  const passwordHash = await hashPassword(env.SEED_PASSWORD);

  for (const seed of seedCompanies) {
    const company = await CompanyModel.create({ name: seed.name, slug: await uniqueSlug(seed.name) });
    await UserModel.create([
      { companyId: company._id, name: `Proprietário ${seed.name}`, email: `owner@${seed.domain}`, role: "owner", passwordHash },
      { companyId: company._id, name: `Admin ${seed.name}`, email: `admin@${seed.domain}`, role: "admin", passwordHash },
      { companyId: company._id, name: `Atendente ${seed.name}`, email: `user@${seed.domain}`, role: "user", passwordHash },
    ]);

    // Usa o mesmo repository da aplicação (com escopo de tenant) para criar os produtos
    const repo = new ProductRepository(company._id.toString());
    for (const { image, ...product } of seed.products) {
      await repo.create({ ...product, imageUrl: storage ? await saveSeedImage(storage, image) : null });
    }
  }
}

/**
 * Chave fixa (`seed/<nome>.jpg`): rodar o seed de novo substitui as fotos em vez de acumular cópias.
 * Apaga antes porque o storage nunca sobrescreve um arquivo existente.
 */
async function saveSeedImage(storage: FileStorage, image: string): Promise<string> {
  const key = `seed/${image}.jpg`;
  await storage.delete(key);
  const { url } = await storage.save({ key, body: await readFile(path.join(SEED_IMAGES_DIR, `${image}.jpg`)), contentType: "image/jpeg" });
  return url;
}

// Executa só quando chamado direto (npm run seed), não quando importado nos testes
if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    await connectDatabase(env.MONGO_URI);
    // --if-empty: usado no Docker para não apagar os dados a cada "docker compose up"
    if (process.argv.includes("--if-empty") && (await CompanyModel.countDocuments()) > 0) {
      console.log("Banco já populado, seed ignorado (--if-empty).");
      await disconnectDatabase();
      return;
    }
    // Mesmo storage que o server.ts monta: as fotos ficam onde os uploads ficam
    const storage = new LocalDiskStorage(path.resolve(process.cwd(), env.UPLOAD_DIR), `${env.PUBLIC_URL}/uploads`);
    await storage.init();
    await runSeed({ storage });
    console.log("\nSeed concluído! Logins (senha definida em SEED_PASSWORD):");
    for (const c of seedCompanies) {
      console.log(`  ${c.name.padEnd(22)} owner@${c.domain}  |  admin@${c.domain}  |  user@${c.domain}`);
    }
    await disconnectDatabase();
  })().catch(async (err) => {
    console.error("Seed falhou:", err);
    await disconnectDatabase();
    process.exit(1);
  });
}
