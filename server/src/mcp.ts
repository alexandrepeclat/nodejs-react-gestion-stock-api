import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { partFields, type Part } from '@stock/shared';

export interface ApiTarget {
  url: () => string;
  token?: string;
}

/** Les outils MCP ne touchent jamais au stockage : ils appellent l'API REST. */
function createMcpServer(api: ApiTarget): McpServer {
  async function call<T>(method: string, route: string, body?: unknown): Promise<T> {
    const response = await fetch(`${api.url()}/api${route}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(api.token && { Authorization: `Bearer ${api.token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    const payload = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? `Erreur HTTP ${response.status}`);
    return payload;
  }

  // Une erreur levée par un outil est renvoyée au client MCP avec `isError`.
  const reply = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] });
  const one = (id: string) => `/parts/${encodeURIComponent(id)}`;
  const id = z.string().describe('Identifiant de la pièce');

  const server = new McpServer({ name: 'gestion-stock', version: '1.0.0' });

  server.registerTool(
    'search_parts',
    {
      title: 'Chercher des pièces',
      description:
        'Cherche par mots-clés (nom, référence, tags, emplacement, description), catégorie ou tag. ' +
        'Sans argument, liste tout. La description complète s’obtient avec get_part.',
      inputSchema: { q: z.string().optional(), category: z.string().optional(), tag: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const query = new URLSearchParams(Object.entries(args).filter((e): e is [string, string] => !!e[1]));
      const parts = await call<Part[]>('GET', `/parts?${query}`);
      return reply(
        parts.map(({ id, name, reference, category, tags, quantity, location }) => ({
          id,
          name,
          reference,
          category,
          tags,
          quantity,
          location,
        })),
      );
    },
  );

  server.registerTool(
    'get_part',
    {
      title: 'Détail d’une pièce',
      description: 'Fiche complète, avec la description markdown (liens compris).',
      inputSchema: { id },
      annotations: { readOnlyHint: true },
    },
    async (args) => reply(await call('GET', one(args.id))),
  );

  server.registerTool(
    'list_categories',
    { title: 'Catégories et tags', description: 'Catégories et tags existants.', annotations: { readOnlyHint: true } },
    async () => reply(await call('GET', '/categories')),
  );

  server.registerTool(
    'create_part',
    {
      title: 'Créer une pièce',
      description: 'Ajoute une pièce au stock. Vérifier avec search_parts qu’elle n’existe pas déjà. ' +
        'Les liens vers la documentation se mettent dans description (markdown).',
      inputSchema: z.object(partFields).partial().required({ name: true }).shape,
    },
    async (args) => reply(await call('POST', '/parts', args)),
  );

  server.registerTool(
    'update_part',
    {
      title: 'Modifier une pièce',
      description:
        'Modifie les champs fournis. tags et description remplacent entièrement la valeur existante ; ' +
        'une image retirée de la description est supprimée du serveur.',
      inputSchema: { id, ...z.object(partFields).partial().shape },
      annotations: { destructiveHint: true },
    },
    async ({ id: partId, ...patch }) => reply(await call('PATCH', one(partId), patch)),
  );

  server.registerTool(
    'adjust_stock',
    {
      title: 'Changer le stock',
      description: 'Fournir soit delta (ajout ou retrait), soit quantity (valeur absolue).',
      inputSchema: {
        id,
        delta: z.number().int().optional(),
        quantity: z.number().int().min(0).optional(),
      },
    },
    async ({ id: partId, ...change }) => reply(await call('PATCH', `${one(partId)}/stock`, change)),
  );

  server.registerTool(
    'delete_part',
    {
      title: 'Supprimer une pièce',
      description: 'Suppression définitive de la pièce et de ses images. Demander confirmation à l’utilisateur.',
      inputSchema: { id },
      annotations: { destructiveHint: true },
    },
    async (args) => {
      await call('DELETE', one(args.id));
      return reply({ deleted: args.id });
    },
  );

  return server;
}

/** Sans état : un serveur et un transport par requête. */
export function mcpHandler(api: ApiTarget): RequestHandler {
  return async (req, res) => {
    const server = createMcpServer(api);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
}
