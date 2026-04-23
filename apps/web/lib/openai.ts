function getOpenAiKey() {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY in apps/web/.env.local.");
  }

  return apiKey;
}

function formatObjectKey(key: string) {
  return key
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseJsonString(value: string): unknown {
  const trimmed = value.trim();

  if (!trimmed) {
    return value;
  }

  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) {
    return value;
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function coerceText(value: unknown): string {
  if (value == null) {
    return "";
  }

  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === value ? value : coerceText(parsed);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => coerceText(entry)).filter(Boolean).join("\n");
  }

  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, nestedValue]) => {
        const formattedValue = coerceText(nestedValue);
        return formattedValue ? `${formatObjectKey(key)}: ${formattedValue}` : formatObjectKey(key);
      })
      .filter(Boolean)
      .join("\n\n");
  }

  return "";
}

export async function createEmbeddings(input: string[]) {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getOpenAiKey()}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
      input,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Embedding request failed: ${response.status} ${errorText}`);
  }

  const payload = (await response.json()) as {
    data: Array<{ embedding: number[] }>;
  };

  return payload.data.map((item) => item.embedding);
}

export async function generateGroundedAnswer(
  context: string,
  question: string,
): Promise<{
  answer: string;
  confidence: "low" | "medium" | "high";
  abstained: boolean;
  nextStep?: string;
}> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getOpenAiKey()}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_CHAT_MODEL || "gpt-4.1-mini",
      temperature: 0,
      response_format: {
        type: "json_object",
      },
      messages: [
        {
          role: "system",
          content:
            "You answer only from the provided research excerpts. If the evidence is insufficient, abstain. Return JSON with keys answer, confidence, abstained, nextStep. The answer field must be plain-language text, not a nested object, array, or JSON string.",
        },
        {
          role: "user",
          content: `Question: ${question}\n\nResearch excerpts:\n${context}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Answer generation failed: ${response.status} ${errorText}`);
  }

  const payload = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
  };

  const rawContent = payload.choices[0]?.message.content;
  if (!rawContent) {
    throw new Error("The answer model returned no content.");
  }

  const parsed = JSON.parse(rawContent) as {
    answer?: unknown;
    confidence?: unknown;
    abstained?: unknown;
    nextStep?: unknown;
  };

  return {
    answer: coerceText(parsed.answer),
    confidence:
      parsed.confidence === "high" || parsed.confidence === "medium" || parsed.confidence === "low"
        ? parsed.confidence
        : "low",
    abstained: Boolean(parsed.abstained),
    nextStep: parsed.nextStep == null ? undefined : coerceText(parsed.nextStep),
  };
}
