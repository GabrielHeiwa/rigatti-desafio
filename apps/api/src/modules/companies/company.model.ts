import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

/** A empresa É o tenant. Não leva companyId nem o tenantGuard. */
const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { timestamps: true },
);

export type Company = InferSchemaType<typeof companySchema>;
export type CompanyDoc = HydratedDocument<Company>;
export const CompanyModel = model("Company", companySchema);
