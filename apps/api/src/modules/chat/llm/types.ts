/**
 * Porta (interface) neutra para o modelo de linguagem.
 *
 * O agente fala SÓ com estes tipos, nunca com um SDK. Cada provedor (OpenAI, Anthropic)
 * é um adaptador que traduz este formato para a API dele e de volta.
 * Assim, trocar de provedor é configuração (LLM_PROVIDER), e os testes usam um LLM
 * falso, determinístico e sem custo.
 */

export interface ToolCallRequest {
  id: string;
  name: string;
  /** Argumentos já parseados do JSON. Não confiáveis: as tools validam com Zod. */
  input: unknown;
}

export type AgentMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: ToolCallRequest[];
      /**
       * Resposta original do provedor, opaca para o agente. O adaptador da Anthropic
       * precisa reenviá-la intacta (blocos de "thinking") dentro do mesmo loop.
       */
      providerData?: unknown;
    }
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema dos argumentos */
  parameters: Record<string, unknown>;
}

export type StopReason = "end" | "tool_use" | "max_tokens" | "refusal";

export interface LlmTurn {
  text: string;
  toolCalls: ToolCallRequest[];
  stopReason: StopReason;
  providerData?: unknown;
}

export interface LlmTurnRequest {
  system: string;
  messages: AgentMessage[];
  tools: ToolSpec[];
}

/** Uma chamada = um "turno" do modelo. Deltas de texto saem por onText (para o SSE). */
export interface LlmClient {
  readonly provider: string;
  readonly model: string;
  createTurn(request: LlmTurnRequest, onText: (delta: string) => void): Promise<LlmTurn>;
}

/** Argumentos de tool chegam como string JSON; JSON quebrado vira um objeto que falha na validação. */
export function parseToolArguments(raw: string): unknown {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { __invalidJson: raw };
  }
}

/** Ajustes de rede do SDK do provedor (vêm do .env: LLM_TIMEOUT_MS, LLM_MAX_RETRIES). */
export interface LlmClientOptions {
  timeoutMs: number;
  /** O SDK re-tenta 429/5xx/erros de conexão com backoff */
  maxRetries: number;
}
