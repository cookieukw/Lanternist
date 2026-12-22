import type { ProviderConfig } from "../storage/settings.js";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export async function chatCompletion({ endpoint, key, model, temperature, messages }: {
  endpoint: string;
  key: string;
  config?: ProviderConfig;
  model?: string;
  temperature: number;
  messages: ChatMessage[];
}) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, temperature, messages }),
  });
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
  if (!response.ok) throw new Error(data.error?.message ?? "The provider rejected the request.");
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("The provider did not return a response.");
  return content;
}

export async function anthropicCompletion({ endpoint = "https://api.anthropic.com/v1/messages", key, model, temperature, messages }: {
  endpoint?: string;
  key: string;
  model?: string;
  temperature: number;
  messages: ChatMessage[];
}) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: model || "claude-sonnet-4-20250514",
      max_tokens: 8192,
      temperature,
      system: messages.find((message) => message.role === "system")?.content,
      messages: messages.filter((message) => message.role !== "system"),
    }),
  });
  const data = await response.json() as { content?: Array<{ type?: string; text?: string }>; error?: { message?: string } };
  if (!response.ok) throw new Error(data.error?.message ?? "Anthropic rejected the request.");
  const content = data.content?.filter((item) => item.type === "text").map((item) => item.text ?? "").join("\n").trim();
  if (!content) throw new Error("Anthropic did not return a text response.");
  return content;
}
