import { All, Controller, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { AnalyticsTools } from './analytics-tools.js';

/**
 * Те же инструменты для внешних агентов: Claude Code, Codex, Cursor, n8n.
 * Без сессий: каждый запрос обслуживает новый сервер, поэтому нечего хранить и масштабировать.
 */
@Controller('mcp')
export class McpController {
  constructor(private readonly tools: AnalyticsTools) {}

  @Post()
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    const server = new McpServer({ name: 'expim-analytics', version: '0.1.0' });
    for (const { name, description, input } of this.tools.all) {
      server.registerTool(
        name,
        { description, inputSchema: input.shape, annotations: { readOnlyHint: true, openWorldHint: false } },
        async (args: unknown) => {
          const { ok, content } = await this.tools.call(name, args);
          return { content: [{ type: 'text' as const, text: content }], isError: !ok };
        },
      );
    }
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    await server.connect(transport as Parameters<McpServer['connect']>[0]);
    await transport.handleRequest(req, res, req.body);
  }

  @All()
  notAllowed(@Res() res: Response): void {
    res.status(HttpStatus.METHOD_NOT_ALLOWED).json({ message: 'MCP принимает только POST' });
  }
}
