import { notFound } from "../../shared/errors.js";
import type { ProductDoc } from "./product.model.js";
import { ProductRepository } from "./product.repository.js";
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from "./product.schemas.js";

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

  return {
    async list(q: ListProductsQuery) {
      const { items, total } = await repo.search({
        query: q.search,
        category: q.category,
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
      return toProductDTO(await repo.create({ ...input, imageUrl: input.imageUrl ?? null }));
    },

    async update(id: string, input: UpdateProductInput) {
      const product = await repo.update(id, input);
      if (!product) throw notFound("Produto não encontrado");
      return toProductDTO(product);
    },

    async remove(id: string) {
      if (!(await repo.delete(id))) throw notFound("Produto não encontrado");
    },

    categories: () => repo.categories(),
  };
}
