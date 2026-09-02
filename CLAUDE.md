# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run build` — TypeScript → `dist/` (the only build step; `dist/index.js` is the published bin entrypoint).
- `npm start` — run the compiled server. The server speaks MCP over stdio, so it has no useful interactive output; smoke-test by piping a `tools/list` JSON-RPC request, or wire it into Claude Desktop per `README.md`.
- No test or lint scripts are configured.

## Architecture

This is a thin MCP shim over the external `remindctl` CLI (Homebrew: `steipete/tap/remindctl`). The entire server lives in `src/index.ts` and does three things:

1. **Tool surface** — registers a single `add_reminder` tool. Input schema is defined as a Zod object (`AddReminderInput`) and converted to JSON Schema via `zod-to-json-schema` for the MCP `ListTools` response. When adding tools, follow the same pattern: define a Zod schema, register in the `ListToolsRequestSchema` handler, dispatch by name in the `CallToolRequestSchema` handler.
2. **Shell-out** — `addReminder()` builds an argv for `remindctl add ...` and invokes it with `execFile` (never `exec`/shell strings — argv form is what keeps user input safe). `remindctl`'s stderr is surfaced verbatim as the failure message.
3. **Response formatting** — success returns a Korean-formatted single line (`✅ {title} · {due} · {list}`); the due-date renderer is locked to `ko-KR` / `Asia/Seoul` regardless of system locale. The default list is `Work` (constant `DEFAULT_LIST`).

Errors from any layer (Zod parse, missing title, `remindctl` non-zero exit) are funneled into a `{ isError: true, content: [{ type: "text", text: "❌ 실패: ..." }] }` response — keep this contract when adding new tools.

## Runtime requirements

`remindctl` must be on `PATH` and `remindctl authorize` must have been run once; the server itself does not check this and will only surface the failure when a call is attempted. macOS-only by virtue of Apple Reminders.
