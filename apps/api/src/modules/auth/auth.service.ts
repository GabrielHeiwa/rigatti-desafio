import bcrypt from "bcryptjs";
import { signToken } from "../../middlewares/authenticate.js";
import { conflict, unauthorized } from "../../shared/errors.js";
import { CompanyModel } from "../companies/company.model.js";
import { UserModel, toPublicUser, type UserDoc } from "../users/user.model.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";

const BCRYPT_ROUNDS = 10;
// Hash "falso" para comparar quando o email não existe: o tempo de resposta fica igual
// e não dá para descobrir quais emails estão cadastrados medindo a latência.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", BCRYPT_ROUNDS);

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS);

function buildSession(user: UserDoc, companyName: string) {
  const token = signToken({ sub: user._id.toString(), companyId: user.companyId.toString(), role: user.role });
  return { token, user: { ...toPublicUser(user), companyName } };
}

export const authService = {
  async register(input: RegisterInput) {
    if (await UserModel.exists({ email: input.email })) throw conflict("Email já cadastrado");

    const company = await CompanyModel.create({ name: input.companyName });
    try {
      const user = await UserModel.create({
        companyId: company._id,
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: "admin",
      });
      return buildSession(user, company.name);
    } catch (err) {
      // Compensação: sem replica set não há transação; se o usuário falhar
      // (ex.: corrida no email único), desfaz a empresa órfã.
      await CompanyModel.deleteOne({ _id: company._id });
      throw err;
    }
  },

  async login(input: LoginInput) {
    const user = await UserModel.findOne({ email: input.email }).select("+passwordHash");
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) throw unauthorized("Email ou senha inválidos");

    const company = await CompanyModel.findById(user.companyId).select("name").lean();
    if (!company) throw unauthorized("Email ou senha inválidos");
    return buildSession(user, company.name);
  },
};
