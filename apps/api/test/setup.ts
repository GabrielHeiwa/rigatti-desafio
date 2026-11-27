// Variáveis de ambiente de teste. Precisam existir ANTES de importar o config/env.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "segredo-de-teste-com-pelo-menos-32-caracteres";
process.env.SEED_PASSWORD = "senha-de-teste-do-seed";
process.env.MONGO_URI = "mongodb://placeholder"; // substituído pelo mongodb-memory-server
delete process.env.ANTHROPIC_API_KEY; // testes nunca chamam a API real
delete process.env.OPENAI_API_KEY;
process.env.LLM_PROVIDER = "openai";
