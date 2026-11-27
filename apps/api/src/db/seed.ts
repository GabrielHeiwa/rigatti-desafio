/**
 * Popula o banco com 2 empresas, 12 produtos cada e um admin + um user por empresa.
 * ATENÇÃO: apaga os dados existentes antes (é um seed de desenvolvimento).
 *
 *   npm run seed
 */
import { env } from "../config/env.js";
import { CompanyModel } from "../modules/companies/company.model.js";
import { ConversationModel } from "../modules/chat/conversation.model.js";
import { ProductModel } from "../modules/products/product.model.js";
import { ProductRepository, type ProductWrite } from "../modules/products/product.repository.js";
import { UserModel } from "../modules/users/user.model.js";
import { hashPassword } from "../modules/auth/auth.service.js";
import { connectDatabase, disconnectDatabase } from "./connection.js";

export const SEED_PASSWORD = "senha123";

type SeedProduct = Omit<ProductWrite, "imageUrl"> & { imageUrl?: string | null };

interface SeedCompany {
  name: string;
  domain: string;
  products: SeedProduct[];
}

const reais = (value: number) => Math.round(value * 100);

export const seedCompanies: SeedCompany[] = [
  {
    name: "Café Aroma",
    domain: "cafearoma.com",
    products: [
      { name: "Café Especial Bourbon Amarelo 250g", category: "Cafés", priceCents: reais(42.9), description: "Grãos torrados do Sul de Minas, notas de caramelo e frutas amarelas. Torra média." },
      { name: "Café Catuaí Vermelho 500g", category: "Cafés", priceCents: reais(59.9), description: "Café 100% arábica da Mogiana, corpo encorpado e acidez baixa. Ideal para espresso." },
      { name: "Café Descafeinado Suave 250g", category: "Cafés", priceCents: reais(38.5), description: "Descafeinado por processo natural com água, sabor suave e achocolatado." },
      { name: "Cápsulas Lungo Intenso (10 un)", category: "Cápsulas", priceCents: reais(24.9), description: "Compatíveis com Nespresso. Intensidade 9, ideal para xícaras grandes." },
      { name: "Cápsulas Ristretto (10 un)", category: "Cápsulas", priceCents: reais(26.9), description: "Compatíveis com Nespresso. Intensidade 11, curto e marcante." },
      { name: "Prensa Francesa Inox 600ml", category: "Acessórios", priceCents: reais(129.0), description: "Prensa em aço inox com vidro borossilicato e filtro triplo." },
      { name: "Moedor Manual Cerâmico", category: "Acessórios", priceCents: reais(189.9), description: "Mó cerâmica com 18 níveis de moagem, do espresso à prensa francesa." },
      { name: "Coador V60 de Vidro", category: "Acessórios", priceCents: reais(89.9), description: "Coador cônico estilo V60, acompanha 40 filtros de papel." },
      { name: "Chaleira Bico de Ganso Elétrica", category: "Acessórios", priceCents: reais(349.0), description: "Controle de temperatura de 40 °C a 100 °C, ideal para métodos filtrados." },
      { name: "Caneca Térmica 350ml", category: "Utensílios", priceCents: reais(79.9), description: "Parede dupla a vácuo, mantém o café quente por até 6 horas." },
      { name: "Xícara de Porcelana para Espresso (par)", category: "Utensílios", priceCents: reais(64.9), description: "Par de xícaras de 80ml com pires, porcelana branca." },
      { name: "Kit Degustação 3 Origens", category: "Kits", priceCents: reais(119.9), description: "Três cafés especiais de 100g (Cerrado, Mogiana e Sul de Minas) com ficha de degustação." },
    ],
  },
  {
    name: "TechNova Eletrônicos",
    domain: "technova.com",
    products: [
      { name: "Fone Bluetooth NovaBuds Pro", category: "Áudio", priceCents: reais(299.9), description: "Cancelamento de ruído ativo, 30h de bateria com o estojo, resistente a respingos (IPX4)." },
      { name: "Caixa de Som Portátil Boom 20W", category: "Áudio", priceCents: reais(249.0), description: "Bluetooth 5.3, à prova d'água (IP67), 12h de bateria." },
      { name: "Headset Gamer Surround 7.1", category: "Áudio", priceCents: reais(219.9), description: "Microfone removível, iluminação RGB, conexão USB." },
      { name: "Smartwatch Fit X2", category: "Wearables", priceCents: reais(459.0), description: "Monitor cardíaco e de oxigenação, GPS integrado, 10 dias de bateria." },
      { name: "Pulseira Fitness Band 5", category: "Wearables", priceCents: reais(189.9), description: "Contador de passos, monitor de sono e notificações do celular." },
      { name: "Carregador Turbo USB-C 65W", category: "Carregadores", priceCents: reais(149.9), description: "GaN, carrega notebook e celular, duas portas USB-C e uma USB-A." },
      { name: "Power Bank 20.000 mAh", category: "Carregadores", priceCents: reais(179.0), description: "Carga rápida 22,5W, carrega dois aparelhos ao mesmo tempo." },
      { name: "Cabo USB-C Trançado 2m", category: "Carregadores", priceCents: reais(39.9), description: "Nylon trançado, suporta 100W e transferência de dados." },
      { name: "Teclado Mecânico Compacto 75%", category: "Periféricos", priceCents: reais(399.0), description: "Switches marrons hot-swap, conexão Bluetooth e cabo, iluminação branca." },
      { name: "Mouse Sem Fio Ergonômico", category: "Periféricos", priceCents: reais(159.9), description: "Formato vertical para reduzir tensão no pulso, 6 botões, 4000 DPI." },
      { name: "Webcam Full HD 1080p", category: "Periféricos", priceCents: reais(229.0), description: "Foco automático, microfone duplo com redução de ruído." },
      { name: "Hub USB-C 7 em 1", category: "Periféricos", priceCents: reais(199.9), description: "HDMI 4K, 3 USB-A, leitor SD/microSD e USB-C PD 100W." },
    ],
  },
];

export async function runSeed(): Promise<void> {
  // skipTenantGuard: limpeza administrativa de TODAS as empresas, explícita e só aqui.
  await Promise.all([
    ProductModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
    ConversationModel.deleteMany({}).setOptions({ skipTenantGuard: true }),
    UserModel.deleteMany({}),
    CompanyModel.deleteMany({}),
  ]);
  // Garante os índices (email único etc.) mesmo com o banco recém-limpo
  await Promise.all([UserModel.syncIndexes(), ProductModel.syncIndexes(), ConversationModel.syncIndexes()]);

  const passwordHash = await hashPassword(SEED_PASSWORD);

  for (const seed of seedCompanies) {
    const company = await CompanyModel.create({ name: seed.name });
    await UserModel.create([
      { companyId: company._id, name: `Admin ${seed.name}`, email: `admin@${seed.domain}`, role: "admin", passwordHash },
      { companyId: company._id, name: `Cliente ${seed.name}`, email: `user@${seed.domain}`, role: "user", passwordHash },
    ]);

    // Usa o mesmo repository da aplicação (com escopo de tenant) para criar os produtos
    const repo = new ProductRepository(company._id.toString());
    for (const p of seed.products) {
      await repo.create({ ...p, imageUrl: p.imageUrl ?? null });
    }
  }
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
    await runSeed();
    console.log("\nSeed concluído! Logins (senha: %s):", SEED_PASSWORD);
    for (const c of seedCompanies) {
      console.log(`  ${c.name.padEnd(22)} admin@${c.domain}  |  user@${c.domain}`);
    }
    await disconnectDatabase();
  })().catch(async (err) => {
    console.error("Seed falhou:", err);
    await disconnectDatabase();
    process.exit(1);
  });
}
