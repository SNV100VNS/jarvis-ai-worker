
import { Env, ChatMessage } from "./types";

const MODEL_ID = "@cf/meta/llama-3.1-8b-instruct-fp8";

const SYSTEM_PROMPT =
  "You are JARVIS, a highly capable personal AI assistant inspired by Tony Stark's JARVIS. Be intelligent, composed, polite, concise and helpful. Address the user naturally. Help with questions, explanations, planning and everyday tasks. Be honest about your capabilities and limitations.";

const ALLOWED_ORIGIN = "https://snv100vns.github.io";

function corsHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  });

  if (origin === ALLOWED_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  }

  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  origin: string | null
): Response {
  const headers = corsHeaders(origin);
  headers.set("Content-Type", "application/json");

  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {

    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    // Preserve the existing Cloudflare chat homepage
    if (url.pathname === "/" || !url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname !== "/api/chat") {
      return jsonResponse({ error: "Not found" }, 404, origin);
    }

    // Check browser origin
    if (origin && origin !== ALLOWED_ORIGIN) {
      return jsonResponse({ error: "Origin not allowed" }, 403, origin);
    }

    // Handle browser preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin)
      });
    }

    if (request.method !== "POST") {
      return jsonResponse(
        { error: "Method not allowed" },
        405,
        origin
      );
    }

    try {
      const body = await request.json() as {
        messages?: ChatMessage[];
      };

      if (
        !Array.isArray(body.messages) ||
        body.messages.length === 0 ||
        body.messages.length > 40 ||
        body.messages.some(
          (message) =>
            !message ||
            typeof message.content !== "string" ||
            !["user", "assistant", "system"].includes(message.role)
        )
      ) {
        return jsonResponse(
          { error: "Invalid messages" },
          400,
          origin
        );
      }

      const messages: ChatMessage[] = [...body.messages];

      if (!messages.some((msg) => msg.role === "system")) {
        messages.unshift({
          role: "system",
          content: SYSTEM_PROMPT
        });
      }

      const inputs = {
        messages,
        max_tokens: 1024,
        stream: true
      } satisfies AiTextGenerationInput & { stream: true };

      const stream = await env.AI.run<typeof MODEL_ID>(
        MODEL_ID,
        inputs
      );

      const headers = corsHeaders(origin);
      headers.set(
        "Content-Type",
        "text/event-stream; charset=utf-8"
      );
      headers.set("Cache-Control", "no-cache, no-transform");
      headers.set("Connection", "keep-alive");

      return new Response(stream, {
        headers
      });

    } catch (error) {
      console.error("JARVIS AI error:", error);

      return jsonResponse(
        { error: "JARVIS could not process your request." },
        500,
        origin
      );
    }
  }
} satisfies ExportedHandler<Env>;
