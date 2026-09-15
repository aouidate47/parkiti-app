// src/services/claudeService.js

const ANTHROPIC_API_KEY = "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";

export const askClaude = async (message) => {
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1000,
        messages: [{ role: "user", content: message }]
      })
    });

    const data = await response.json();
    if (data.type === "error") {
        console.error("Anthropic error:", data.error.message);
    return null;
  }
    return data.content[0].text;

  } catch (error) {
    console.error("Claude API error:", error);
    return null;
  }
};