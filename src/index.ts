#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

const execFileAsync = promisify(execFile);

const AddReminderInput = z.object({
  title: z.string().describe("할 일 제목"),
  due_date: z
    .string()
    .optional()
    .describe("마감 일시 (ISO8601, 예: 2026-04-20T10:00:00+09:00)"),
  list: z.string().optional().describe("리마인더 리스트 이름 (기본: Work)"),
  notes: z.string().optional().describe("메모"),
});

type AddReminderInput = z.infer<typeof AddReminderInput>;

const DEFAULT_LIST = "Work";

const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Seoul",
});

function formatDue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`유효하지 않은 due_date: ${iso}`);
  }
  return dateFormatter.format(d);
}

async function addReminder(input: AddReminderInput): Promise<string> {
  const title = input.title.trim();
  if (!title) {
    throw new Error("title이 비어 있습니다");
  }

  const list = input.list?.trim() || DEFAULT_LIST;
  const args: string[] = ["add", "--title", title, "--list", list];

  let formattedDue: string | undefined;
  if (input.due_date) {
    formattedDue = formatDue(input.due_date);
    args.push("--due", input.due_date);
  }

  if (input.notes) {
    args.push("--notes", input.notes);
  }

  try {
    await execFileAsync("remindctl", args);
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    const msg = (e.stderr?.trim() || e.message || "알 수 없는 오류").trim();
    throw new Error(msg);
  }

  const parts = [`✅ ${title}`];
  if (formattedDue) parts.push(formattedDue);
  parts.push(list);
  return parts.join(" · ");
}

const server = new Server(
  { name: "quick-reminder-mcp", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "add_reminder",
      description:
        "Apple 미리 알림(Reminders)에 할 일을 즉시 추가합니다. 자연어로 입력받은 내용을 title/due_date/list/notes로 정리해서 호출하세요.",
      inputSchema: zodToJsonSchema(AddReminderInput, {
        $refStrategy: "none",
      }) as Record<string, unknown>,
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== "add_reminder") {
    return {
      content: [{ type: "text", text: `❌ 실패: 알 수 없는 도구 ${request.params.name}` }],
      isError: true,
    };
  }

  const parsed = AddReminderInput.safeParse(request.params.arguments ?? {});
  if (!parsed.success) {
    return {
      content: [
        { type: "text", text: `❌ 실패: ${parsed.error.issues.map((i) => i.message).join(", ")}` },
      ],
      isError: true,
    };
  }

  try {
    const text = await addReminder(parsed.data);
    return { content: [{ type: "text", text }] };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `❌ 실패: ${msg}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("quick-reminder-mcp fatal:", err);
  process.exit(1);
});
