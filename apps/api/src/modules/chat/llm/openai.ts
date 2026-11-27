import OpenAI from "openai";
import type { ChatCompletionChunk, ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import { parseToolArguments, type AgentMessage, type LlmClient, type LlmClientOptions, type LlmTurn, type LlmTurnRequest, type StopReason, type ToolSpec } from "./types.js";
import { OPENAI_MAX_COMPLETION_TOKENS } from "../../../shared/constants.js";

/**
 * Adaptador OpenAI (Chat Completions com streaming + tool calling).
 * As funções de conversão são exportadas e puras, para teste sem rede.
 */
export class OpenAiLlmClient implements LlmClient {
  readonly provider = "openai";
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    readonly model: string,
    { timeoutMs, maxRetries }: LlmClientOptions,
  ) {
    this.client = new OpenAI({ apiKey, maxRetries, timeout: timeoutMs });
  }

  async createTurn(request: LlmTurnRequest, onText: (delta: string) => void): Promise<LlmTurn> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: toOpenAiMessages(request.system, request.messages),
      // Sem ferramentas (ex.: sugestão de campos), omite o campo: a API não aceita lista vazia
      tools: request.tools.length ? toOpenAiTools(request.tools) : undefined,
      max_completion_tokens: OPENAI_MAX_COMPLETION_TOKENS,
      stream: true,
    });
    return accumulateStream(stream, onText);
  }
}

export function toOpenAiTools(tools: ToolSpec[]): ChatCompletionTool[] {
  return tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

export function toOpenAiMessages(system: string, messages: AgentMessage[]): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "tool") out.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
    else
      out.push({
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length && {
          tool_calls: m.toolCalls.map((c) => ({
            id: c.id,
            type: "function" as const,
            function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) },
          })),
        }),
      });
  }
  return out;
}

const STOP_REASONS: Record<string, StopReason> = {
  stop: "end",
  tool_calls: "tool_use",
  length: "max_tokens",
  content_filter: "refusal",
};

/**
 * No streaming, o texto chega em pedaços e cada tool call chega fatiada
 * (id e nome no primeiro chunk, os argumentos JSON em vários). Aqui remontamos tudo.
 */
export async function accumulateStream(stream: AsyncIterable<ChatCompletionChunk>, onText: (delta: string) => void): Promise<LlmTurn> {
  let text = "";
  let finish: string | null = null;
  const calls = new Map<number, { id: string; name: string; args: string }>();

  for await (const chunk of stream) {
    const choice = chunk.choices[0];
    if (!choice) continue;
    const delta = choice.delta;
    if (delta?.content) {
      text += delta.content;
      onText(delta.content);
    }
    for (const tc of delta?.tool_calls ?? []) {
      const current = calls.get(tc.index) ?? { id: "", name: "", args: "" };
      if (tc.id) current.id = tc.id;
      if (tc.function?.name) current.name += tc.function.name;
      if (tc.function?.arguments) current.args += tc.function.arguments;
      calls.set(tc.index, current);
    }
    if (choice.finish_reason) finish = choice.finish_reason;
  }

  const toolCalls = [...calls.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, c]) => ({ id: c.id, name: c.name, input: parseToolArguments(c.args) }));

  return {
    text,
    toolCalls,
    // Alguns modelos devolvem "stop" mesmo com tool calls; a presença delas manda
    stopReason: toolCalls.length > 0 ? "tool_use" : (STOP_REASONS[finish ?? "stop"] ?? "end"),
  };
}
