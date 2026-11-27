import { notFound } from "../../shared/errors.js";
import type { ProductDoc } from "./product.model.js";
import { ProductRepository } from "./product.repository.js";
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from "./product.schemas.js";
import { normalizeText } from "../../shared/text.js";

export interface ProductDTO {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  category: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toProductDTO(p: ProductDoc): ProductDTO {
  return {
    id: p._id.toString(),
    name: p.name,
    description: p.description ?? "",
    priceCents: p.priceCents,
    category: p.category,
    imageUrl: p.imageUrl ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/**
 * Regras de negócio de produtos para UMA empresa.
 * Não conhece Express (req/res): recebe dados validados e devolve DTOs ou lança AppError.
 * Produto de outra empresa = 404, nunca 403, para não revelar que o id existe.
 */
export function productService(companyId: string) {
  const repo = new ProductRepository(companyId);

  /**
   * "cafes", "CAFÉS" e "Cafés " viram a categoria que já existe ("Cafés"), em vez de criar
   * quase-duplicatas que dividem o filtro do catálogo e confundem o agente. Categoria nova fica como veio.
   */
  async function canonicalCategory(category: string): Promise<string> {
    const wanted = normalizeText(category);
    const existing = (await repo.categories()).find((c) => normalizeText(c.category) === wanted);
    return existing?.category ?? category;
  }

  return {
    async list(q: ListProductsQuery) {
      const { items, total } = await repo.search({
        query: q.search,
        category: q.category,
        sort: q.sort,
        limit: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
      });
      return { data: items.map(toProductDTO), meta: { total, page: q.page, pageSize: q.pageSize } };
    },

    async get(id: string) {
      const product = await repo.findById(id);
      if (!product) throw notFound("Produto não encontrado");
      return toProductDTO(product);
    },

    async create(input: CreateProductInput) {
      const category = await canonicalCategory(input.category);
      return toProductDTO(await repo.create({ ...input, category, imageUrl: input.imageUrl ?? null }));
    },

    async update(id: string, input: UpdateProductInput) {
      const data = input.category === undefined ? input : { ...input, category: await canonicalCategory(input.category) };
      const product = await repo.update(id, data);
      if (!product) throw notFound("Produto não encontrado");
      return toProductDTO(product);
    },

    async remove(id: string) {
      if (!(await repo.delete(id))) throw notFound("Produto não encontrado");
    },

    categories: () => repo.categories(),
  };
}
