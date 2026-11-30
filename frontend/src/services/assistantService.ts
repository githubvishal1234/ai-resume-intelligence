import type { components } from "@/types/api";
import { api } from "./apiClient";

export type ChatMessage = components["schemas"]["ChatMessage"];
export type ChatReply = components["schemas"]["ChatOut"];

export const assistantService = {
  /** The conversation so far, ending with the user's question. Nothing is stored server-side. */
  chat: (messages: ChatMessage[]) => api.post<ChatReply>("/assistant/chat", { messages }),
};
