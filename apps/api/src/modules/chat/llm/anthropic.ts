import Anthropic from "@anthropic-ai/sdk";
import type { AgentMessage, LlmClient, LlmClientOptions, LlmTurn, LlmTurnRequest, StopReason } from "./types.js";
import { ANTHROPIC_MAX_TOKENS } from "../../../shared/constants.js";

/**
 * Adaptador Anthropic (Claude, Messages API com streaming + tool use).
 * Alternativa ao OpenAI: LLM_PROVIDER=anthropic.
 */
export class AnthropicLlmClient implements LlmClient {
  readonly provider = "anthropic";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
    { timeoutMs, maxRetries }: LlmClientOptions,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries, timeout: timeoutMs });
  }

  async createTurn(request: LlmTurnRequest, onText: (delta: string) => void): Promise<LlmTurn> {
    const stream = this.client.messages.stream({
      model: this.model,
      max_tokens: ANTHROPIC_MAX_TOKENS,
      system: request.system,
      messages: toAnthropicMessages(request.messages),
      tools: request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters as Anthropic.Tool.InputSchema,
      })),
      // Chat de catálogo não precisa de raciocínio profundo: effort baixo = mais rápido e barato
      output_config: { effort: "low" },
    });
    stream.on("text", onText);
    const message = await stream.finalMessage();

    const toolCalls = message.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ id: b.id, name: b.name, input: b.input }));
    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");

    const stopReason: StopReason =
      message.stop_reason === "tool_use" ? "tool_use" : message.stop_reason === "refusal" ? "refusal" : message.stop_reason === "max_tokens" ? "max_tokens" : "end";

    // providerData: a resposta completa (com blocos de thinking) volta intacta no próximo turno
    return { text, toolCalls, stopReason, providerData: message.content };
  }
}

function toAnthropicMessages(messages: AgentMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "assistant") {
      out.push({ role: "assistant", content: (m.providerData as Anthropic.ContentBlockParam[] | undefined) ?? m.content });
    } else {
      // Na Anthropic, tool_results vão numa mensagem "user"; vários seguidos são agrupados
      const block: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: m.toolCallId, content: m.content, is_error: m.isError };
      const last = out.at(-1);
      if (last?.role === "user" && Array.isArray(last.content)) last.content.push(block);
      else out.push({ role: "user", content: [block] });
    }
  }
  return out;
}
