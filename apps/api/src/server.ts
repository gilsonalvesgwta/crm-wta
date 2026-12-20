import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConsoleLogger } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module.js';
import type { Config } from './config.js';

/** Monta a aplicação. Usado pelo main.ts e pelos testes. */
export async function createApp(cfg: Config, opts: { logger?: boolean } = {}): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    trustProxy: cfg.TRUST_PROXY,
    bodyLimit: 1_048_576,
    // Endereços assinados de arquivo passam do limite padrão de 100 caracteres.
    maxParamLength: 400,
    genReqId: () => randomUUID(),
    // Endereço dos formulários (f.wtatech.com.br): o Traefik manda todo caminho para a API;
    // o que não começa com /api é a página pública do formulário.
    rewriteUrl: (req: { url?: string }) => {
      const url = req.url ?? '/';
      if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) return url;
      // Webinários: /w/{link} e /w/{link}/sala.
      if (url.startsWith('/w/')) return `/api/w/page${url.slice(2)}`;
      return `/api/p/page${url === '/' ? '' : url}`;
    },
    logger: opts.logger === false || cfg.LOG_LEVEL === 'silent' ? false : { level: cfg.LOG_LEVEL },
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.register(cfg), adapter, {
    logger: opts.logger === false
      ? false
      : cfg.NODE_ENV === 'production'
        ? new ConsoleLogger({ json: true, logLevels: ['error', 'warn', 'log'] })
        : ['error', 'warn', 'log'],
    bufferLogs: false,
    // Corpo original guardado (req.rawBody): os avisos da Meta são conferidos pela assinatura.
    rawBody: true,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await app.register(fastifyCookie as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await app.register(fastifyMultipart as any, { limits: { fileSize: cfg.UPLOAD_MAX_MB * 1024 * 1024, files: 1, fields: 10, parts: 12 } });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    // Página pública do formulário pode ser incorporada (iframe): ela mesma diz onde, pelo frame-ancestors.
    if (!/frame-ancestors/.test(String(reply.getHeader('content-security-policy') ?? ''))) reply.header('x-frame-options', 'DENY');
  });
  // Avisos da Evolution trazem a mídia em base64: limite do tamanho de arquivo, com folga para a codificação.
  fastify.addHook('onRoute', (route) => {
    if (route.url.startsWith('/api/v1/webhooks/evolution/')) route.bodyLimit = Math.ceil(cfg.UPLOAD_MAX_MB * 1.4 + 1) * 1024 * 1024;
    // Planilha de vendas da Greenn (histórico): até 20 mil linhas.
    if (route.url === '/api/v1/greenn-sales/import') route.bodyLimit = 16 * 1024 * 1024;
  });
  await app.init();
  // Operadoras de voz (Twilio, Plivo, Telnyx) avisam em formulário (application/x-www-form-urlencoded).
  if (!fastify.hasContentTypeParser('application/x-www-form-urlencoded')) {
    fastify.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 65_536 }, (_req, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(String(body))));
    });
  }
  await fastify.ready();
  return app;
}
