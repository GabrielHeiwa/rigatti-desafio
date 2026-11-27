import { z } from "zod";
import { formatBRL } from "../../shared/text.js";
import type { ProductDoc } from "../products/product.model.js";
import { ProductRepository } from "../products/product.repository.js";
import { toProductDTO, type ProductDTO } from "../products/product.service.js";
import type { ToolSpec } from "./llm/index.js";
import { CENTS_PER_REAL, OBJECT_ID_PATTERN, PRODUCT_CATEGORY_MAX_LENGTH, SEARCH_QUERY_MAX_LENGTH, TOOL_MAX_RESULTS } from "../../shared/constants.js";
import { documentNamesByProduct, documentsForModel, documentTextFor, type Audience } from "../products/documents/documents.service.js";

/**
 * Tools que o agente pode chamar.
 *
 * REGRA DE OURO DO MULTI-TENANT NO AGENTE:
 * nenhuma tool tem parâmetro de empresa. O companyId vem do contexto da requisição
 * autenticada (ToolContext), injetado pelo executor. Mesmo que o modelo sofra
 * prompt injection e "peça" dados de outra empresa, não existe como expressar isso.
 */
export interface ToolContext {
  companyId: string;
  /**
   * Quem está sendo atendido: a equipe (chat logado) ou um cliente (chat público).
   * Decide quais documentos dos produtos o agente enxerga: o cliente só os marcados como públicos.
   */
  audience: Audience;
}

export interface ToolExecution {
  /** JSON enviado de volta ao modelo como tool_result */
  content: string;
  isError?: boolean;
  /** Produtos encontrados, para o front mostrar como cards */
  products?: ProductDTO[];
}


// Entrada vinda do LLM é tratada como entrada de usuário: validada e limitada.
// .nullish(): alguns modelos mandam null em vez de omitir o campo opcional.
const searchInput = z.object({
  query: z.string().max(SEARCH_QUERY_MAX_LENGTH).nullish(),
  category: z.string().max(PRODUCT_CATEGORY_MAX_LENGTH).nullish(),
  min_price: z.number().min(0).nullish(),
  max_price: z.number().min(0).nullish(),
  limit: z.number().int().min(1).max(TOOL_MAX_RESULTS).nullish(),
});
const getProductInput = z.object({ product_id: z.string() });
const emptyInput = z.object({}).passthrough();

export const toolDefinitions: ToolSpec[] = [
  {
    name: "search_products",
    description:
      "Busca produtos no catálogo da empresa do usuário. Todos os filtros são opcionais e combináveis. " +
      "Use para perguntas sobre disponibilidade, preços, faixas de preço, comparações ou recomendações. " +
      "A busca por texto ignora acentos e maiúsculas e exige todas as palavras. " +
      "Se não encontrar nada, tente termos mais genéricos ou sem a categoria.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Palavras-chave (nome, descrição ou categoria). Ex.: 'fone bluetooth'" },
        category: { type: "string", description: "Categoria exata. Use list_categories para ver as existentes." },
        min_price: { type: "number", description: "Preço mínimo em reais. Ex.: 50" },
        max_price: { type: "number", description: "Preço máximo em reais. Ex.: 199.90" },
        limit: { type: "integer", description: `Máximo de resultados (1-${TOOL_MAX_RESULTS}, padrão ${TOOL_MAX_RESULTS})` },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_product",
    description: "Retorna todos os detalhes de um produto pelo id (o id vem de search_products).",
    parameters: {
      type: "object",
      properties: { product_id: { type: "string", description: "Id do produto" } },
      required: ["product_id"],
      additionalProperties: false,
    },
  },
  {
    name: "read_product_documents",
    description:
      "Lê os documentos anexados a um produto (briefing, ficha técnica, planilha, apresentação). Use quando a pergunta " +
      "precisar de detalhes que não estão na descrição, e o produto tiver documentos (campo documents nas outras ferramentas).",
    parameters: {
      type: "object",
      properties: { product_id: { type: "string", description: "Id do produto" } },
      required: ["product_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_categories",
    description: "Lista as categorias do catálogo com a quantidade de produtos em cada uma.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
];

/** Formato enxuto para o modelo: só o que ele precisa para responder (menos tokens). */
function toToolProduct(p: ProductDoc, documents: string[] = []) {
  return {
    id: p._id.toString(),
    name: p.name,
    description: p.description,
    category: p.category,
    price: formatBRL(p.priceCents),
    // Só os nomes; o conteúdo vem por read_product_documents, quando a pergunta precisar
    ...(documents.length && { documents }),
  };
}

const ok = (data: unknown, products?: ProductDTO[]): ToolExecution => ({ content: JSON.stringify(data), products });
const fail = (message: string): ToolExecution => ({ content: JSON.stringify({ error: message }), isError: true });

export async function executeTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolExecution> {
  // O repository é criado com o companyId do CONTEXTO. É aqui que o isolamento acontece.
  const repo = new ProductRepository(ctx.companyId);

  switch (name) {
    case "search_products": {
      const parsed = searchInput.safeParse(rawInput);
      if (!parsed.success) return fail(`Parâmetros inválidos: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      const input = parsed.data;
      const { items, total } = await repo.search({
        query: input.query ?? undefined,
        category: input.category ?? undefined,
        minPriceCents: input.min_price != null ? Math.round(input.min_price * CENTS_PER_REAL) : undefined,
        maxPriceCents: input.max_price != null ? Math.round(input.max_price * CENTS_PER_REAL) : undefined,
        limit: input.limit ?? TOOL_MAX_RESULTS,
      });
      const docs = await documentNamesByProduct(ctx.companyId, items.map((p) => p._id.toString()), ctx.audience);
      return ok({ total, returned: items.length, products: items.map((p) => toToolProduct(p, docs.get(p._id.toString()))) }, items.map(toProductDTO));
    }

    case "get_product": {
      const parsed = getProductInput.safeParse(rawInput);
      if (!parsed.success || !OBJECT_ID_PATTERN.test(parsed.data.product_id)) return fail("product_id inválido");
      const product = await repo.findById(parsed.data.product_id);
      // Produto de outra empresa cai aqui também: para o agente, simplesmente não existe.
      if (!product) return fail("Produto não encontrado no catálogo desta empresa");
      const docs = await documentNamesByProduct(ctx.companyId, [product._id.toString()], ctx.audience);
      return ok(toToolProduct(product, docs.get(product._id.toString())), [toProductDTO(product)]);
    }

    case "read_product_documents": {
      const parsed = getProductInput.safeParse(rawInput);
      if (!parsed.success || !OBJECT_ID_PATTERN.test(parsed.data.product_id)) return fail("product_id inválido");
      const product = await repo.findById(parsed.data.product_id);
      if (!product) return fail("Produto não encontrado no catálogo desta empresa");
      // Cliente no chat público: só documentos marcados como "pode usar com clientes"
      const docs = await documentTextFor(ctx.companyId, parsed.data.product_id, ctx.audience);
      if (docs.length === 0) return ok({ product: product.name, documents: [], note: "Este produto não tem documentos disponíveis para esta conversa." });
      return ok({ product: product.name, content: documentsForModel(docs) }, [toProductDTO(product)]);
    }

    case "list_categories": {
      emptyInput.parse(rawInput ?? {});
      return ok({ categories: await repo.categories() });
    }

    default:
      return fail(`Ferramenta desconhecida: ${name}`);
  }
}
