import { Types, type QueryFilter } from "mongoose";
import { escapeRegex, normalizeText } from "../../shared/text.js";
import { ProductModel, type Product, type ProductDoc } from "./product.model.js";
import { DEFAULT_PAGE_SIZE, SEARCH_MAX_TERMS } from "../../shared/constants.js";

/** Ordenações da listagem. O _id no fim desempata: a paginação não repete nem pula produto. */
export const PRODUCT_SORTS = {
  recent: { createdAt: -1, _id: -1 },
  name: { name: 1, _id: 1 },
  "price-asc": { priceCents: 1, _id: 1 },
  "price-desc": { priceCents: -1, _id: -1 },
} as const;
export type ProductSort = keyof typeof PRODUCT_SORTS;
export const PRODUCT_SORT_KEYS = Object.keys(PRODUCT_SORTS) as [ProductSort, ...ProductSort[]];

/** Ordem alfabética do português: ignora acento e maiúscula ("Café" junto de "cafe") */
const PT_COLLATION = { locale: "pt", strength: 1 } as const;

export interface ProductSearch {
  query?: string;
  sort?: ProductSort;
  category?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  limit?: number;
  skip?: number;
}

export type ProductWrite = Pick<Product, "name" | "description" | "priceCents" | "category" | "imageUrl">;

/**
 * Acesso a dados de produtos, SEMPRE com escopo de uma empresa.
 *
 * O companyId entra no construtor e todo método o aplica no filtro, então não existe
 * método "sem tenant" para alguém chamar por engano. O tenantGuard no model é a
 * segunda camada caso alguém fure este repository.
 */
export class ProductRepository {
  private readonly companyId: Types.ObjectId;

  constructor(companyId: string) {
    this.companyId = new Types.ObjectId(companyId);
  }

  private scoped(filter: QueryFilter<Product> = {}): QueryFilter<Product> {
    return { ...filter, companyId: this.companyId };
  }

  async search(params: ProductSearch): Promise<{ items: ProductDoc[]; total: number }> {
    const filter = this.scoped(this.buildSearchFilter(params));
    const [items, total] = await Promise.all([
      ProductModel.find(filter)
        .sort(PRODUCT_SORTS[params.sort ?? "recent"])
        .collation(PT_COLLATION)
        .skip(params.skip ?? 0)
        .limit(params.limit ?? DEFAULT_PAGE_SIZE),
      ProductModel.countDocuments(filter),
    ]);
    return { items, total };
  }

  findById(id: string): Promise<ProductDoc | null> {
    return ProductModel.findOne(this.scoped({ _id: id }));
  }

  findByIds(ids: string[]): Promise<ProductDoc[]> {
    return ProductModel.find(this.scoped({ _id: { $in: ids } }));
  }

  create(data: ProductWrite): Promise<ProductDoc> {
    return ProductModel.create({ ...data, companyId: this.companyId, searchText: buildSearchText(data) });
  }

  async update(id: string, data: Partial<ProductWrite>): Promise<ProductDoc | null> {
    const current = await this.findById(id);
    if (!current) return null;
    current.set(data);
    current.searchText = buildSearchText(current);
    return current.save();
  }

  async delete(id: string): Promise<boolean> {
    const result = await ProductModel.deleteOne(this.scoped({ _id: id }));
    return result.deletedCount === 1;
  }

  async categories(): Promise<{ category: string; count: number }[]> {
    const rows = await ProductModel.aggregate<{ _id: string; count: number }>([
      { $match: { companyId: this.companyId } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    return rows.map((r) => ({ category: r._id, count: r.count }));
  }

  private buildSearchFilter(params: ProductSearch): QueryFilter<Product> {
    const filter: QueryFilter<Product> = {};

    // Cada palavra precisa aparecer (AND) e casar com o INÍCIO de uma palavra:
    // "fone" acha "Fone Bluetooth", mas não "microfone"; "camiseta azul" não traz toda camiseta.
    const terms = normalizeText(params.query ?? "").split(/\s+/).filter(Boolean).slice(0, SEARCH_MAX_TERMS);
    if (terms.length > 0) {
      filter.$and = terms.map((t) => ({ searchText: { $regex: `(?:^|[^a-z0-9])${escapeRegex(t)}` } }));
    }
    if (params.category) {
      filter.category = { $regex: `^${escapeRegex(params.category.trim())}$`, $options: "i" };
    }
    if (params.minPriceCents !== undefined || params.maxPriceCents !== undefined) {
      filter.priceCents = {
        ...(params.minPriceCents !== undefined && { $gte: params.minPriceCents }),
        ...(params.maxPriceCents !== undefined && { $lte: params.maxPriceCents }),
      };
    }
    return filter;
  }
}

function buildSearchText(p: Pick<Product, "name" | "description" | "category">): string {
  return normalizeText([p.name, p.description ?? "", p.category].join(" "));
}
