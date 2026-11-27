import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import { runSeed, SEED_PASSWORD } from "../src/db/seed.js";
import type { LlmClient, LlmTurn, LlmTurnRequest, ToolCallRequest } from "../src/modules/chat/llm/index.js";

/** Sobe um Mongo em memória para o arquivo de teste e roda o seed antes de cada teste. */
export function useTestDatabase() {
  let mongo: MongoMemoryServer;
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });
  beforeEach(async () => {
    await runSeed();
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  });
}

export async function login(app: Parameters<typeof request>[0], email: string, password = SEED_PASSWORD) {
  const res = await request(app).post("/auth/login").send({ email, password });
  if (res.status !== 200) throw new Error(`login falhou para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/**
 * LLM falso e roteirizado: devolve os turnos na ordem e grava cada requisição recebida,
 * para o teste inspecionar o que o agente mandou ao modelo (inclusive os resultados das tools).
 */
export class ScriptedLlm implements LlmClient {
  readonly provider = "fake";
  readonly model = "scripted";
  readonly requests: LlmTurnRequest[] = [];
  constructor(private readonly script: ((req: LlmTurnRequest) => LlmTurn)[]) {}

  async createTurn(request: LlmTurnRequest, onText: (delta: string) => void): Promise<LlmTurn> {
    // structuredClone: o agente continua mutando o array depois
    this.requests.push(structuredClone(request));
    const step = this.script[Math.min(this.requests.length - 1, this.script.length - 1)]!;
    const turn = step(request);
    if (turn.text) onText(turn.text);
    return turn;
  }
}

export const toolUse = (id: string, name: string, input: unknown): ToolCallRequest => ({ id, name, input });
export const toolTurn = (...calls: ToolCallRequest[]): LlmTurn => ({ text: "", toolCalls: calls, stopReason: "tool_use" });
export const textTurn = (text: string): LlmTurn => ({ text, toolCalls: [], stopReason: "end" });

/** Resultados de tools que o agente devolveu ao modelo numa requisição (mensagens role "tool" no fim). */
export function toolResultsOf(req: LlmTurnRequest): { id: string; content: string; isError?: boolean }[] {
  const results: { id: string; content: string; isError?: boolean }[] = [];
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const m = req.messages[i]!;
    if (m.role !== "tool") break;
    results.unshift({ id: m.toolCallId, content: m.content, isError: m.isError });
  }
  return results;
}

export const appWithoutLlm = () => createApp({ llm: null });
