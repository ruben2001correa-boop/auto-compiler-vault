/**
 * WORKER GRATUITO DE CLOUDFLARE PARA TITÁN (cloudflare/worker.ts)
 *
 * - Usa exclusivamente el binding gratuito `env.AI` de Cloudflare Workers AI.
 * - Soporta invocación directa HTTP (`POST /` o `POST /chat`) desde el servidor de TITÁN
 *   y comprobación ligera (`GET /health`).
 * - Cero bindings pagos, cero secretos en código.
 */

export interface CloudflareAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CloudflareAiBinding {
  run(
    model: string,
    input: {
      messages?: CloudflareAiMessage[];
      prompt?: string;
      max_tokens?: number;
      temperature?: number;
    }
  ): Promise<{
    response?: string;
    result?: { response?: string };
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  }>;
}

export interface TitanCloudflareWorkerEnv {
  AI: CloudflareAiBinding;
  TITAN_WORKER_TOKEN?: string;
  CLOUDFLARE_AI_MODEL?: string;
  CLOUDFLARE_DAILY_NEURON_LIMIT?: string;
}

interface WorkerChatPayload {
  message?: unknown;
  systemPrompt?: unknown;
  history?: unknown;
  model?: unknown;
  maxTokens?: unknown;
  temperature?: unknown;
}

const DEFAULT_FREE_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

const ALLOWED_FREE_MODELS = new Set<string>([
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.1-8b-instruct',
  '@cf/meta/llama-3.2-3b-instruct',
  '@cf/meta/llama-3.2-1b-instruct',
  '@cf/qwen/qwen2.5-7b-instruct-awq',
  '@cf/zai-org/glm-4.7-flash',
  '@cf/openai/gpt-oss-120b',
  '@cf/mistral/mistral-7b-instruct-v0.2-lora',
]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function timingSafeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function resolveAllowedModel(requested: unknown, envDefault?: string): string {
  const candidate =
    typeof requested === 'string' && requested.trim()
      ? requested.trim()
      : (envDefault?.trim() || DEFAULT_FREE_MODEL);
  return ALLOWED_FREE_MODELS.has(candidate) ? candidate : DEFAULT_FREE_MODEL;
}

function sanitizeMessages(payload: WorkerChatPayload): CloudflareAiMessage[] {
  const messages: CloudflareAiMessage[] = [];
  if (typeof payload.systemPrompt === 'string' && payload.systemPrompt.trim()) {
    messages.push({
      role: 'system',
      content: payload.systemPrompt.trim().slice(0, 3200),
    });
  }

  if (Array.isArray(payload.history)) {
    for (const item of payload.history.slice(-6)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { role?: unknown; text?: unknown; content?: unknown };
      const role = rec.role === 'assistant' || rec.role === 'model' ? 'assistant' : 'user';
      const rawText =
        typeof rec.content === 'string'
          ? rec.content
          : typeof rec.text === 'string'
            ? rec.text
            : '';
      const clean = rawText.trim().slice(0, 900);
      if (clean) {
        messages.push({ role, content: clean });
      }
    }
  }

  const userMsg = typeof payload.message === 'string' ? payload.message.trim().slice(0, 1800) : '';
  if (userMsg) {
    messages.push({ role: 'user', content: userMsg });
  }
  return messages;
}

function estimateNeurons(inputChars: number, outputChars: number): number {
  const promptTokens = Math.max(8, Math.ceil(inputChars / 4));
  const completionTokens = Math.max(8, Math.ceil(outputChars / 4));
  // Estimación conservadora para modelos 8B-fast en Cloudflare Workers AI (~0.011 neuronas/token)
  return Math.max(1, Math.ceil((promptTokens * 0.011) + (completionTokens * 0.022)));
}

export default {
  async fetch(request: Request, env: TitanCloudflareWorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'titan-cloudflare-worker',
        model: resolveAllowedModel(undefined, env.CLOUDFLARE_AI_MODEL),
        dailyNeuronLimit: Number(env.CLOUDFLARE_DAILY_NEURON_LIMIT || '10000') || 10000,
        aiBindingReady: Boolean(env.AI && typeof env.AI.run === 'function'),
      });
    }

    if (request.method !== 'POST' || (url.pathname !== '/' && url.pathname !== '/chat')) {
      return jsonResponse({ ok: false, error: 'Ruta o método no permitido.' }, 404);
    }

    const configuredToken = typeof env.TITAN_WORKER_TOKEN === 'string' ? env.TITAN_WORKER_TOKEN.trim() : '';
    if (configuredToken) {
      const authHeader = request.headers.get('Authorization') || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!bearer || !timingSafeEquals(bearer, configuredToken)) {
        return jsonResponse({ ok: false, error: 'Token de autorización inválido.' }, 401);
      }
    }

    if (!env.AI || typeof env.AI.run !== 'function') {
      return jsonResponse(
        { ok: false, error: 'Binding env.AI no disponible en este Worker.' },
        503
      );
    }

    let body: WorkerChatPayload;
    try {
      body = (await request.json()) as WorkerChatPayload;
    } catch {
      return jsonResponse({ ok: false, error: 'Cuerpo JSON inválido.' }, 400);
    }

    const messages = sanitizeMessages(body);
    if (!messages.some((m) => m.role === 'user')) {
      return jsonResponse({ ok: false, error: 'El campo "message" es obligatorio.' }, 400);
    }

    const model = resolveAllowedModel(body.model, env.CLOUDFLARE_AI_MODEL);
    const maxTokens =
      typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)
        ? Math.min(480, Math.max(48, Math.round(body.maxTokens)))
        : 220;
    const temperature =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(1, Math.max(0.1, Number(body.temperature)))
        : 0.65;

    try {
      const aiResult = await env.AI.run(model, {
        messages,
        max_tokens: maxTokens,
        temperature,
      });

      const reply = (aiResult?.response ?? aiResult?.result?.response ?? '').trim();
      if (!reply) {
        return jsonResponse({ ok: false, error: 'Respuesta vacía de Workers AI.' }, 502);
      }

      const inputChars = messages.reduce((sum, item) => sum + item.content.length, 0);
      const neuronsEstimated = estimateNeurons(inputChars, reply.length);

      return jsonResponse({
        ok: true,
        reply,
        model,
        neuronsEstimated,
        usage: aiResult?.usage ?? {
          prompt_tokens: Math.ceil(inputChars / 4),
          completion_tokens: Math.ceil(reply.length / 4),
        },
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Error ejecutando Workers AI.';
      return jsonResponse({ ok: false, error: detail }, 502);
    }
  },
};
