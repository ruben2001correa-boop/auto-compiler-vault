/**
 * ADAPTADOR DUAL GRATUITO DE CLOUDFLARE PARA TITÁN
 * (src/server/titanCloudflareAdapter.ts)
 *
 * Compatible con:
 *   1) Binding directo `env.AI` cuando TITÁN corre dentro de un Cloudflare Worker.
 *   2) Endpoint HTTP de un Worker gratuito de Cloudflare (`CLOUDFLARE_WORKER_URL`),
 *      con validación SSRF segura y Bearer token opcional solo en servidor.
 *
 * Nunca usa APIs de pago. Si no está configurado, falla la red o se alcanza la cuota
 * gratuita diaria, responde limpiamente para activar el respaldo local natural de TITÁN.
 */

import type { CloudflareAiBinding } from '../../cloudflare/worker.ts';
import type { TitanCoreSpecialistId } from '../titan/titanFourCores.ts';
import { TITAN_FOUR_CORES } from '../titan/titanFourCores.ts';
import { estimateWorkersAiNeuronsFromTokens } from '../titan/titanNeuronModerator.ts';

export const DEFAULT_CLOUDFLARE_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

export type CloudflareAdapterMode = 'binding' | 'http-worker' | 'unconfigured';

export interface CloudflareChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface CloudflareGenerateInput {
  message: string;
  systemPrompt: string;
  history: CloudflareChatMessageInput[];
  maxTokens: number;
  temperature: number;
  model?: string;
}

export interface CloudflareGenerateResult {
  ok: boolean;
  reply?: string;
  model: string;
  adapterMode: CloudflareAdapterMode;
  neuronsEstimated: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  fallbackRequired: boolean;
  fallbackReason?: string;
}

export interface TitanCloudflareAdapter {
  mode: CloudflareAdapterMode;
  isConfigured(): boolean;
  getModel(): string;
  getStatusSummary(): {
    configured: boolean;
    mode: CloudflareAdapterMode;
    model: string;
    hasToken: boolean;
    workerHostPreview?: string;
  };
  generateReply(input: CloudflareGenerateInput): Promise<CloudflareGenerateResult>;
}

const PRIVATE_OR_METADATA_IP_RE =
  /^(?:10\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|0\.|fc00:|fd00:|fe80:|::1$)/i;

/**
 * Valida la URL del Worker de Cloudflare permitiendo únicamente HTTPS público
 * (o HTTP loopback `127.0.0.1` / `localhost` para `wrangler dev` local).
 */
export function validateCloudflareWorkerUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  hostPreview?: string;
  reason?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL vacía.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Formato de URL inválido para Cloudflare Worker.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'La URL no debe incluir credenciales embebidas.' };
  }

  const host = parsed.hostname.toLowerCase();
  const bareHost = host.replace(/^\[|\]$/g, '');
  const isLoopback = bareHost === '127.0.0.1' || bareHost === 'localhost';

  if (parsed.protocol === 'http:') {
    if (!isLoopback) {
      return {
        valid: false,
        reason: 'Solo se permite HTTPS para Workers remotos (HTTP solo en localhost/127.0.0.1).',
      };
    }
  } else if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Protocolo no permitido: usa https://.' };
  }

  if (!isLoopback && PRIVATE_OR_METADATA_IP_RE.test(bareHost)) {
    return { valid: false, reason: 'Host de red privada o metadatos bloqueado por seguridad.' };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const endpointUrl = `${parsed.origin}${cleanPath === '' ? '/chat' : cleanPath}`;

  return {
    valid: true,
    normalizedUrl: endpointUrl,
    hostPreview: parsed.host,
  };
}

export function buildTitanCloudflarePromptContext(params: {
  personalityInstruction: string;
  activeCores: TitanCoreSpecialistId[];
  userName?: string;
  serverNowIso: string;
  activeTopic?: string;
  activeEntity?: string;
  clarifiedDetail?: string;
  userConfirmedFacts: string[];
  verifiedEvidence: string[];
  trainedHints: string[];
  exposeSources: boolean;
  maxSystemChars?: number;
}): string {
  const activeCoreDescs = params.activeCores
    .map((id) => `- ${TITAN_FOUR_CORES[id].name}: ${TITAN_FOUR_CORES[id].focus}`)
    .join('\n');

  const isExecutorTechnicalCore =
    params.activeCores.includes('programacion') ||
    params.activeCores.includes('soluciones-errores');

  const blocks: string[] = [
    'Eres TITÁN. Respondes en español de forma abierta, natural, clara y directa.',
    'Reglas esenciales:',
    '- Cero plantillas prearmadas, cero eco literal de la frase del usuario y cero muletillas de soporte ("¿qué quieres resolver?", "vamos al grano", "dato verificado:").',
    '- Responde directamente con tu conocimiento general de forma clara y natural; solo aclara matices de fecha si algo pudo cambiar recientemente y nunca inventes cifras exactas ni fuentes falsas.',
    '- No menciones archivos internos, bindings, secretos ni detalles de arquitectura.',
    ...(isExecutorTechnicalCore
      ? [
          '- MODO AGENTE EJECUTOR ACTIVO: para código, diseño técnico, juegos o depuración, ve directo a la solución concreta (arquitectura, pasos ejecutables o código real) desde la primera línea, sin rodeos ni charla de relleno y sin redirigir a Canvas, Diapositivas o Director de Arte salvo petición explícita.',
        ]
      : []),
    params.activeCores.includes('one-piece-juego')
      ? '- El núcleo del juego One Pice está activo en este turno.'
      : '- Mantén completamente aislado cualquier tema de One Pice/piratas salvo que el usuario pregunte por ello.',
    `Voz y trato actual:\n${params.personalityInstruction}`,
    `Núcleos activos en este turno:\n${activeCoreDescs}`,
    `Fecha del servidor (UTC): ${params.serverNowIso}.`,
  ];

  if (params.userName?.trim()) {
    blocks.push(`Nombre del interlocutor: ${params.userName.trim().slice(0, 40)}.`);
  }

  if (!params.exposeSources) {
    blocks.push('No incluyas URLs ni bloques de enlaces salvo que te los pidan.');
  }

  if (
    params.activeTopic ||
    params.activeEntity ||
    params.clarifiedDetail ||
    params.userConfirmedFacts.length > 0
  ) {
    const threadParts: string[] = [];
    if (params.activeTopic) threadParts.push(`tema="${params.activeTopic}"`);
    if (params.activeEntity) threadParts.push(`entidad="${params.activeEntity}"`);
    if (params.clarifiedDetail) threadParts.push(`aclaración="${params.clarifiedDetail}"`);
    if (params.userConfirmedFacts.length > 0) {
      threadParts.push(`confirmado="${params.userConfirmedFacts.slice(-2).join(' | ')}"`);
    }
    blocks.push(`Hilo activo de la charla (sostenlo con coherencia): ${threadParts.join(' · ')}.`);
  }

  if (params.verifiedEvidence.length > 0) {
    blocks.push(
      `Evidencia reciente verificada (úsalas de forma natural, sin etiquetas robóticas):\n${params.verifiedEvidence
        .slice(0, 3)
        .map((line) => `- ${line}`)
        .join('\n')}`
    );
  }

  if (params.trainedHints.length > 0) {
    blocks.push(
      `Notas útiles del índice local de TITÁN:\n${params.trainedHints
        .slice(0, 2)
        .map((h) => `- ${h}`)
        .join('\n')}`
    );
  }

  const maxChars = params.maxSystemChars ?? 2200;
  return blocks.join('\n').slice(0, maxChars);
}

/**
 * Adaptador directo para ejecutarse dentro de un Cloudflare Worker con `env.AI`.
 */
export function createCloudflareBindingAdapter(
  aiBinding: CloudflareAiBinding,
  options?: { defaultModel?: string }
): TitanCloudflareAdapter {
  const defaultModel = options?.defaultModel?.trim() || DEFAULT_CLOUDFLARE_AI_MODEL;

  return {
    mode: 'binding',
    isConfigured: () => Boolean(aiBinding && typeof aiBinding.run === 'function'),
    getModel: () => defaultModel,
    getStatusSummary: () => ({
      configured: Boolean(aiBinding && typeof aiBinding.run === 'function'),
      mode: 'binding',
      model: defaultModel,
      hasToken: false,
      workerHostPreview: 'env.AI (binding directo)',
    }),
    async generateReply(input: CloudflareGenerateInput): Promise<CloudflareGenerateResult> {
      const startedAt = Date.now();
      const selectedModel = input.model?.trim() || defaultModel;
      const messages = [
        { role: 'system' as const, content: input.systemPrompt.slice(0, 2800) },
        ...input.history.map((h) => ({ role: h.role, content: h.text.slice(0, 800) })),
        { role: 'user' as const, content: input.message.slice(0, 1600) },
      ];
      const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0);
      const estInTokens = Math.max(24, Math.ceil(inputChars / 4));

      try {
        const res = await aiBinding.run(selectedModel, {
          messages,
          max_tokens: input.maxTokens,
          temperature: input.temperature,
        });
        const reply = (res?.response ?? res?.result?.response ?? '').trim();
        if (!reply) {
          return {
            ok: false,
            model: selectedModel,
            adapterMode: 'binding',
            neuronsEstimated: 0,
            inputTokens: estInTokens,
            outputTokens: 0,
            latencyMs: Math.max(0, Date.now() - startedAt),
            fallbackRequired: true,
            fallbackReason: 'El binding env.AI devolvió respuesta vacía.',
          };
        }

        const inTokens = res?.usage?.prompt_tokens ?? estInTokens;
        const outTokens =
          res?.usage?.completion_tokens ?? Math.max(8, Math.ceil(reply.length / 4));
        const neuronsEstimated = estimateWorkersAiNeuronsFromTokens(inTokens, outTokens);

        return {
          ok: true,
          reply,
          model: selectedModel,
          adapterMode: 'binding',
          neuronsEstimated,
          inputTokens: inTokens,
          outputTokens: outTokens,
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackRequired: false,
        };
      } catch (err) {
        return {
          ok: false,
          model: selectedModel,
          adapterMode: 'binding',
          neuronsEstimated: 0,
          inputTokens: estInTokens,
          outputTokens: 0,
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackRequired: true,
          fallbackReason:
            err instanceof Error ? err.message : 'Fallo invocando env.AI en Worker.',
        };
      }
    },
  };
}

/**
 * Adaptador HTTP hacia el Worker gratuito desplegado en Cloudflare Workers.
 */
export function createCloudflareHttpAdapter(options: {
  workerUrl: string;
  token?: string;
  defaultModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): TitanCloudflareAdapter {
  const validation = validateCloudflareWorkerUrl(options.workerUrl || '');
  const defaultModel = options.defaultModel?.trim() || DEFAULT_CLOUDFLARE_AI_MODEL;
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs >= 800
      ? Math.min(12000, Math.round(options.timeoutMs))
      : 4800;
  const fetchFn = options.fetchImpl ?? fetch;
  const cleanToken = options.token?.trim() || '';

  return {
    mode: validation.valid ? 'http-worker' : 'unconfigured',
    isConfigured: () => validation.valid,
    getModel: () => defaultModel,
    getStatusSummary: () => ({
      configured: validation.valid,
      mode: validation.valid ? 'http-worker' : 'unconfigured',
      model: defaultModel,
      hasToken: Boolean(cleanToken),
      ...(validation.hostPreview ? { workerHostPreview: validation.hostPreview } : {}),
    }),
    async generateReply(input: CloudflareGenerateInput): Promise<CloudflareGenerateResult> {
      const startedAt = Date.now();
      const selectedModel = input.model?.trim() || defaultModel;

      if (!validation.valid || !validation.normalizedUrl) {
        return {
          ok: false,
          model: selectedModel,
          adapterMode: 'unconfigured',
          neuronsEstimated: 0,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          fallbackRequired: true,
          fallbackReason: validation.reason || 'Cloudflare Worker no configurado.',
        };
      }

      const estInTokens = Math.max(
        24,
        Math.ceil(
          (input.systemPrompt.length +
            input.message.length +
            input.history.reduce((sum, h) => sum + h.text.length, 0)) /
            4
        )
      );

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (cleanToken) {
          headers.Authorization = `Bearer ${cleanToken}`;
        }

        const res = await fetchFn(validation.normalizedUrl, {
          method: 'POST',
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            message: input.message.slice(0, 1600),
            systemPrompt: input.systemPrompt.slice(0, 2800),
            history: input.history.map((h) => ({
              role: h.role,
              content: h.text.slice(0, 800),
            })),
            model: selectedModel,
            maxTokens: input.maxTokens,
            temperature: input.temperature,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          reply?: string;
          model?: string;
          neuronsEstimated?: number;
          error?: string;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };

        if (!res.ok || !payload.ok || typeof payload.reply !== 'string' || !payload.reply.trim()) {
          return {
            ok: false,
            model: payload.model || selectedModel,
            adapterMode: 'http-worker',
            neuronsEstimated: 0,
            inputTokens: estInTokens,
            outputTokens: 0,
            latencyMs: Math.max(0, Date.now() - startedAt),
            fallbackRequired: true,
            fallbackReason: payload.error || `Respuesta HTTP ${res.status} del Worker.`,
          };
        }

        const cleanReply = payload.reply.trim();
        const inTokens = payload.usage?.prompt_tokens ?? estInTokens;
        const outTokens =
          payload.usage?.completion_tokens ?? Math.max(8, Math.ceil(cleanReply.length / 4));
        const neuronsEstimated =
          typeof payload.neuronsEstimated === 'number' && payload.neuronsEstimated > 0
            ? Math.round(payload.neuronsEstimated)
            : estimateWorkersAiNeuronsFromTokens(inTokens, outTokens);

        return {
          ok: true,
          reply: cleanReply,
          model: payload.model || selectedModel,
          adapterMode: 'http-worker',
          neuronsEstimated,
          inputTokens: inTokens,
          outputTokens: outTokens,
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackRequired: false,
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        return {
          ok: false,
          model: selectedModel,
          adapterMode: 'http-worker',
          neuronsEstimated: 0,
          inputTokens: estInTokens,
          outputTokens: 0,
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackRequired: true,
          fallbackReason: isAbort
            ? `Tiempo de espera agotado en Cloudflare Worker (${timeoutMs} ms).`
            : err instanceof Error
              ? err.message
              : 'Error de red contactando Cloudflare Worker.',
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function createCloudflareAdapterFromEnv(): TitanCloudflareAdapter {
  const workerUrl = process.env.CLOUDFLARE_WORKER_URL?.trim() || '';
  const token = process.env.CLOUDFLARE_WORKER_TOKEN?.trim() || '';
  const defaultModel = process.env.CLOUDFLARE_AI_MODEL?.trim() || DEFAULT_CLOUDFLARE_AI_MODEL;

  return createCloudflareHttpAdapter({
    workerUrl,
    token,
    defaultModel,
    timeoutMs: 4800,
  });
}
