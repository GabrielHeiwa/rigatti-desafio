import type { ChatCompletionChunk } from "openai/resources/chat/completions";
import { describe, expect, it } from "vitest";
import { accumulateStream, toOpenAiMessages, toOpenAiTools } from "../src/modules/chat/llm/openai.js";
import { toolDefinitions } from "../src/modules/chat/tools.js";

/** Monta um stream falso com os chunks no formato do Chat Completions. */
async function* chunks(...deltas: { content?: string; tool_calls?: unknown[]; finish?: string }[]) {
  for (const d of deltas) {
    yield {
      id: "c",
      object: "chat.completion.chunk",
      created: 0,
      model: "fake",
      choices: [{ index: 0, delta: { content: d.content, tool_calls: d.tool_calls }, finish_reason: d.finish ?? null }],
    } as unknown as ChatCompletionChunk;
  }
}

describe("adaptador OpenAI", () => {
  it("remonta texto em streaming e repassa cada delta", async () => {
    const deltas: string[] = [];
    const turn = await accumulateStream(chunks({ content: "Olá, " }, { content: "tudo bem?" }, { finish: "stop" }), (d) => deltas.push(d));
    expect(turn).toMatchObject({ text: "Olá, tudo bem?", toolCalls: [], stopReason: "end" });
    expect(deltas).toEqual(["Olá, ", "tudo bem?"]);
  });

  it("remonta tool calls paralelas com argumentos fatiados em vários chunks", async () => {
    const turn = await accumulateStream(
      chunks(
        { tool_calls: [{ index: 0, id: "call_a", function: { name: "search_products", arguments: '{"que' } }] },
        { tool_calls: [{ index: 0, function: { arguments: 'ry":"fone"}' } }] },
        { tool_calls: [{ index: 1, id: "call_b", function: { name: "list_categories", arguments: "" } }] },
        { finish: "tool_calls" },
      ),
      () => {},
    );
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.toolCalls).toEqual([
      { id: "call_a", name: "search_products", input: { query: "fone" } },
      { id: "call_b", name: "list_categories", input: {} },
    ]);
  });

  it("JSON de argumentos quebrado não derruba: vira input que a tool vai rejeitar", async () => {
    const turn = await accumulateStream(
      chunks({ tool_calls: [{ index: 0, id: "x", function: { name: "get_product", arguments: '{"product_id": ' } }] }, { finish: "tool_calls" }),
      () => {},
    );
    expect(turn.toolCalls[0]!.input).toEqual({ __invalidJson: '{"product_id": ' });
  });

  it("mapeia length/content_filter para max_tokens/refusal", async () => {
    expect((await accumulateStream(chunks({ content: "a", finish: "length" }), () => {})).stopReason).toBe("max_tokens");
    expect((await accumulateStream(chunks({ finish: "content_filter" }), () => {})).stopReason).toBe("refusal");
  });

  it("converte a conversa neutra para o formato do Chat Completions", () => {
    const out = toOpenAiMessages("system prompt", [
      { role: "user", content: "tem fone?" },
      { role: "assistant", content: "", toolCalls: [{ id: "call_a", name: "search_products", input: { query: "fone" } }] },
      { role: "tool", toolCallId: "call_a", content: '{"total":0}' },
      { role: "assistant", content: "Não temos." },
    ]);
    expect(out).toEqual([
      { role: "system", content: "system prompt" },
      { role: "user", content: "tem fone?" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "call_a", type: "function", function: { name: "search_products", arguments: '{"query":"fone"}' } }],
      },
      { role: "tool", tool_call_id: "call_a", content: '{"total":0}' },
      { role: "assistant", content: "Não temos." },
    ]);
  });

  it("expõe as tools como function tools com o JSON Schema", () => {
    const tools = toOpenAiTools(toolDefinitions);
    expect(tools.map((t) => (t as { function: { name: string } }).function.name)).toEqual(["search_products", "get_product", "read_product_documents", "list_categories"]);
  });
});
