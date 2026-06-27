#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { SocialApiClient } from "./client.js";

const NETWORKS = z.enum(["facebook", "instagram", "linkedin", "x", "google", "tiktok"]);

const mediaItemSchema = z.object({
  url: z.string().url().optional(),
  tempFileName: z.string().optional(),
  type: z.string().optional(),
});

function jsonResult(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function toolError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: `Erreur : ${message}` }],
    isError: true,
  };
}

function createServer() {
  const client = new SocialApiClient();
  const server = new McpServer({
    name: "social-start-win",
    version: "1.0.0",
  });

  server.registerTool(
    "list_connected_networks",
    {
      title: "Réseaux connectés",
      description:
        "Liste les réseaux sociaux connectés à l'espace de travail et les réseaux publiables supportés.",
    },
    async () => {
      try {
        return jsonResult(await client.listConnections());
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "publish_post",
    {
      title: "Publier un post",
      description:
        "Publie immédiatement un post sur les réseaux sélectionnés. Instagram et TikTok exigent un média.",
      inputSchema: {
        text: z.string().min(1).describe("Contenu du post"),
        networks: z.array(NETWORKS).min(1).describe("Réseaux cibles"),
        media: z.array(mediaItemSchema).optional().describe("Médias (URL publique ou tempFileName après upload)"),
        perNetworkText: z
          .record(z.string())
          .optional()
          .describe("Texte spécifique par réseau, ex. { \"linkedin\": \"Version LinkedIn\" }"),
      },
    },
    async ({ text, networks, media, perNetworkText }) => {
      try {
        return jsonResult(
          await client.createPost({
            text,
            networks,
            media,
            perNetworkText,
            publishAt: "now",
          }),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "schedule_post",
    {
      title: "Programmer un post",
      description:
        "Programme un post pour une date future (ISO 8601, min. 2 min, max. 90 jours). Instagram et TikTok exigent un média.",
      inputSchema: {
        text: z.string().min(1).describe("Contenu du post"),
        networks: z.array(NETWORKS).min(1).describe("Réseaux cibles"),
        scheduledAt: z
          .string()
          .min(1)
          .describe("Date de publication ISO 8601, ex. 2026-06-20T09:00:00+02:00"),
        media: z.array(mediaItemSchema).optional(),
        perNetworkText: z.record(z.string()).optional(),
        perNetworkSchedule: z
          .record(z.string())
          .optional()
          .describe("Date différente par réseau, ex. { \"linkedin\": \"2026-06-20T09:00:00+02:00\" }"),
      },
    },
    async ({ text, networks, scheduledAt, media, perNetworkText, perNetworkSchedule }) => {
      try {
        return jsonResult(
          await client.createPost({
            text,
            networks,
            media,
            perNetworkText,
            perNetworkSchedule,
            publishAt: scheduledAt,
          }),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "upload_media",
    {
      title: "Uploader un média",
      description:
        "Upload temporaire d'une image ou vidéo (~20 min). Retourne tempFileName à passer dans publish_post ou schedule_post.",
      inputSchema: {
        filePath: z
          .string()
          .optional()
          .describe("Chemin local du fichier (prioritaire si fourni)"),
        name: z.string().optional().describe("Nom du fichier, ex. photo.jpg"),
        type: z.string().optional().describe("Type MIME, ex. image/jpeg"),
        contentBase64: z
          .string()
          .optional()
          .describe("Contenu base64 (si filePath absent)"),
      },
    },
    async ({ filePath, name, type, contentBase64 }) => {
      try {
        let payload;
        if (filePath) {
          const absolutePath = path.resolve(filePath);
          const buffer = await fs.readFile(absolutePath);
          payload = {
            name: name ?? path.basename(absolutePath),
            type: type ?? guessMimeType(absolutePath),
            contentBase64: buffer.toString("base64"),
          };
        } else if (contentBase64) {
          payload = {
            name: name ?? "media.bin",
            type: type ?? "application/octet-stream",
            contentBase64,
          };
        } else {
          throw new Error("Fournissez filePath ou contentBase64.");
        }
        return jsonResult(await client.uploadMedia(payload));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "list_scheduled_posts",
    {
      title: "Posts programmés",
      description: "Liste les publications programmées en attente.",
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional().describe("Nombre max de résultats (défaut 20)"),
      },
    },
    async ({ limit }) => {
      try {
        return jsonResult(await client.listScheduledPosts({ limit }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_scheduled_post",
    {
      title: "Détail post programmé",
      description: "Récupère le détail d'une publication programmée par son ID.",
      inputSchema: {
        id: z.string().min(1).describe("ID du post programmé"),
      },
    },
    async ({ id }) => {
      try {
        return jsonResult(await client.getScheduledPost(id));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "cancel_scheduled_post",
    {
      title: "Annuler un post programmé",
      description: "Annule une publication programmée en attente.",
      inputSchema: {
        id: z.string().min(1).describe("ID du post programmé à annuler"),
      },
    },
    async ({ id }) => {
      try {
        return jsonResult(await client.cancelScheduledPost(id));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_post_history",
    {
      title: "Historique des publications",
      description: "Historique des publications récentes (publiées, échecs, etc.).",
      inputSchema: {
        limit: z.number().int().min(1).max(200).optional().describe("Nombre max de résultats (défaut 50)"),
        search: z.string().optional().describe("Recherche textuelle dans le contenu"),
      },
    },
    async ({ limit, search }) => {
      try {
        return jsonResult(await client.getPostHistory({ limit, search }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "suggest_optimal_slots",
    {
      title: "Créneaux optimaux",
      description:
        "Suggère des créneaux de publication optimaux selon les réseaux et le fuseau horaire.",
      inputSchema: {
        networks: z.array(NETWORKS).optional().describe("Réseaux cibles (tous si omis)"),
        timezone: z
          .string()
          .optional()
          .describe("Fuseau IANA, ex. Europe/Paris (défaut : Europe/Paris)"),
      },
    },
    async ({ networks, timezone }) => {
      try {
        return jsonResult(await client.suggestOptimalSlots({ networks, timezone }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
  };
  return map[ext] ?? "application/octet-stream";
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
