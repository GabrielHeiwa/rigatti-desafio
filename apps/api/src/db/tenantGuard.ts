import type { Aggregate, MongooseQueryMiddleware, Query, Schema } from "mongoose";

/**
 * Plugin de defesa em profundidade para coleções multi-tenant.
 *
 * A primeira linha de defesa é o repository (todo método recebe o companyId do contexto).
 * Este plugin é a rede de segurança: se ALGUÉM escrever uma query nessa coleção sem
 * `companyId` no filtro (ex.: um service novo que esqueceu o repository), a query
 * falha com erro em vez de vazar dados de outra empresa.
 *
 * Escape explícito e nomeado: `.setOptions({ skipTenantGuard: true })`.
 * Usado só no seed e em tarefas administrativas, nunca em rotas.
 */

const GUARDED_QUERY_OPS = [
  "find",
  "findOne",
  "countDocuments",
  "distinct",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "replaceOne",
  "deleteOne",
  "deleteMany",
] satisfies MongooseQueryMiddleware[];

export class TenantGuardError extends Error {
  constructor(operation: string, model: string) {
    super(`[tenantGuard] ${model}.${operation} executado sem companyId no filtro`);
    this.name = "TenantGuardError";
  }
}

function hasTenantFilter(filter: Record<string, unknown> | undefined): boolean {
  return isConcreteId(filter?.companyId);
}

/** Aceita ObjectId/string, mas rejeita operadores como { $exists: true } ou { $ne: x }. */
function isConcreteId(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.length > 0;
  if (typeof value === "object" && "_bsontype" in (value as object)) return true; // ObjectId
  return false;
}

export function tenantGuardPlugin(schema: Schema): void {
  schema.pre(GUARDED_QUERY_OPS, { query: true, document: false }, function (this: Query<unknown, unknown>) {
    if (this.getOptions().skipTenantGuard) return;
    if (!hasTenantFilter(this.getFilter())) {
      throw new TenantGuardError((this as unknown as { op?: string }).op ?? "query", this.model.modelName);
    }
  });

  schema.pre("aggregate", function (this: Aggregate<unknown>) {
    if (this.options.skipTenantGuard) return;
    const first = this.pipeline()[0] as { $match?: Record<string, unknown> } | undefined;
    if (!first?.$match || !hasTenantFilter(first.$match)) {
      throw new TenantGuardError("aggregate", "aggregate");
    }
  });
}
