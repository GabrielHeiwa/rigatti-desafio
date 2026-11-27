import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatStreamHandlers } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";

/** Turno de texto já concluído, mandado como contexto pelo chat público (o da equipe usa o histórico do servidor). */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export type StreamFn = (message: string, history: ChatTurn[], handlers: ChatStreamHandlers, signal: AbortSignal) => Promise<void>;

let idCounter = 0;
export const newMessageId = () => `m${Date.now()}-${idCounter++}`;

/**
 * Estado de uma conversa com o agente (streaming, parar, anúncio para leitor de tela).
 * O transporte é injetado: o chat da equipe fala com /chat, o público com /public/companies/:slug/chat.
 */
export function useAgentChat(stream: StreamFn, initial: ChatMessage[] = []) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [busy, setBusy] = useState(false);
  /** Lido por leitores de tela: só o início e o fim de cada resposta, não cada pedaço do streaming */
  const [announcement, setAnnouncement] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = (id: string, fn: (m: ChatMessage) => ChatMessage) => setMessages((all) => all.map((m) => (m.id === id ? fn(m) : m)));

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setBusy(true);
      setAnnouncement("O assistente está respondendo…");

      const history: ChatTurn[] = messages.filter((m) => m.status === "done" && m.content).map((m) => ({ role: m.role, content: m.content }));
      const assistantId = newMessageId();
      setMessages((all) => [
        ...all,
        { id: newMessageId(), role: "user", content: message, products: [], status: "done" },
        { id: assistantId, role: "assistant", content: "", products: [], toolCalls: [], status: "streaming" },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        await stream(
          message,
          history,
          {
            onText: (delta) => patch(assistantId, (m) => ({ ...m, content: m.content + delta })),
            onToolCall: (call) => patch(assistantId, (m) => ({ ...m, toolCalls: [...(m.toolCalls ?? []), call] })),
            onDone: (result) => {
              patch(assistantId, (m) => ({ ...m, content: result.reply, products: result.products, toolCalls: result.toolCalls, status: "done" }));
              setAnnouncement(`Resposta do assistente: ${result.reply}`);
            },
            onError: (msg) => {
              patch(assistantId, (m) => ({ ...m, content: m.content || msg, status: "error" }));
              setAnnouncement(`Erro: ${msg}`);
            },
          },
          controller.signal,
        );
      } finally {
        // Interrompido (ou qualquer falha): fecha a bolha com o que chegou e libera o campo
        patch(assistantId, (m) => (m.status === "streaming" ? { ...m, status: "done", content: m.content || "(resposta interrompida)" } : m));
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, messages, stream],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  return { messages, setMessages, busy, announcement, send, stop };
}
