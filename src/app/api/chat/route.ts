import { google } from "@ai-sdk/google";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type UIMessage,
} from "ai";
import { formatAskSearch, searchAsk } from "@/lib/ask/search";
import {
  ASK_MODEL,
  askSystemPrompt,
  geminiConfigured,
  lastUserText,
  loadAskBrain,
  safeAskPath,
} from "@/lib/ask/prompt";
import { requireSessionUser } from "@/lib/auth/server";

export const maxDuration = 60;

const MAX_MESSAGES = 40;

export async function POST(request: Request) {
  const session = await requireSessionUser();
  if ("error" in session) return new Response(session.error, { status: 401 });

  let body: { messages?: UIMessage[]; pathname?: string };
  try {
    body = await request.json();
  } catch {
    return new Response("Send a message to Ask ARK.", { status: 400 });
  }

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return new Response("Send a shorter conversation.", { status: 400 });
  }

  const query = lastUserText(messages);
  if (!query) return new Response("Send a message to Ask ARK.", { status: 400 });

  try {
    const brain = await loadAskBrain();
    const found = searchAsk(query, brain);
    const search = formatAskSearch(found);
    const pathname = safeAskPath(typeof body.pathname === "string" ? body.pathname : "/");

    if (!geminiConfigured()) {
      return createUIMessageStreamResponse({ stream: textStream(search) });
    }

    const modelMessages = await convertToModelMessages(messages);
    return createUIMessageStreamResponse({
      stream: createUIMessageStream({
        async execute({ writer }) {
          writer.write({ type: "start" });
          try {
            const result = streamText({
              model: google(ASK_MODEL),
              instructions: askSystemPrompt({ search, pathname, liveData: found.liveData }),
              messages: modelMessages,
              maxOutputTokens: 800,
            });
            let started = false;
            for await (const delta of result.textStream) {
              if (!started) {
                writer.write({ type: "text-start", id: "ask" });
                started = true;
              }
              writer.write({ type: "text-delta", id: "ask", delta });
            }
            if (started) writer.write({ type: "text-end", id: "ask" });
            else writeSearch(writer, search);
          } catch {
            writeSearch(writer, search);
          }
        },
      }),
    });
  } catch {
    return new Response("Ask ARK could not answer that.", { status: 500 });
  }
}

function textStream(text: string) {
  return createUIMessageStream({
    execute({ writer }) {
      writer.write({ type: "start" });
      writeSearch(writer, text);
    },
  });
}

function writeSearch(writer: { write: (part: { type: string; id?: string; delta?: string }) => void }, text: string) {
  writer.write({ type: "text-start", id: "ask" });
  writer.write({ type: "text-delta", id: "ask", delta: text });
  writer.write({ type: "text-end", id: "ask" });
}
