import { COMPANY_SLUG_MAX_LENGTH } from "../../shared/constants.js";
import { notFound } from "../../shared/errors.js";
import { normalizeText } from "../../shared/text.js";
import { CompanyModel } from "./company.model.js";

/** "Café Aroma & Cia." -> "cafe-aroma-cia" */
export function slugify(name: string): string {
  const slug = normalizeText(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, COMPANY_SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return slug || "empresa";
}

/** Slug livre a partir do nome: "cafe-aroma", senão "cafe-aroma-2", "cafe-aroma-3"... */
export async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const candidate = `${base.slice(0, COMPANY_SLUG_MAX_LENGTH - suffix.length).replace(/-+$/g, "")}${suffix}`;
    if (!(await CompanyModel.exists({ slug: candidate }))) return candidate;
  }
}

/** Empresas criadas antes do chat público não têm slug: gera na subida (idempotente). */
export async function backfillCompanySlugs(): Promise<number> {
  const missing = await CompanyModel.find({ slug: { $exists: false } });
  for (const company of missing) {
    company.slug = await uniqueSlug(company.name);
    await company.save();
  }
  return missing.length;
}

/** Empresa do link público. Inexistente ou com o chat desligado: 404 (não revela qual dos dois). */
export async function findPublicCompany(slug: string) {
  const company = await CompanyModel.findOne({ slug, publicChatEnabled: true }).select("_id name slug").lean();
  if (!company) throw notFound("Chat não encontrado");
  return { id: company._id.toString(), name: company.name, slug: company.slug! };
}

export async function getCompanySettings(companyId: string) {
  const company = await CompanyModel.findById(companyId).select("name slug publicChatEnabled").lean();
  if (!company) throw notFound("Empresa não encontrada");
  return { name: company.name, slug: company.slug ?? null, publicChatEnabled: company.publicChatEnabled ?? true };
}

export async function setPublicChatEnabled(companyId: string, enabled: boolean) {
  await CompanyModel.updateOne({ _id: companyId }, { publicChatEnabled: enabled });
  return getCompanySettings(companyId);
}
