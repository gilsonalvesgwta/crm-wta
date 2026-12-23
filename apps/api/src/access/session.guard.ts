import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { Db } from '../infra/db.js';
import { CONFIG, type Config } from '../config.js';
import { timingSafeEqual } from 'node:crypto';
import { tokenHash } from '../domain/secrets.js';
import { PLAN_MODULES, allows, allowsModule, type PlanLimits, type PlanModuleKey } from '../domain/plans.js';
import { tenantLimits } from '../crm/limits.js';
import { actorForMembership } from '../crm/system-actor.js';
import { REQUIRES_MFA, mergeGrants, scopeCovers, type Permission, type Scope } from '../domain/permissions.js';
import { Problem } from '../http/problem.js';
import type { Actor } from './actor.js';
import { META_MODULE, META_NO_CSRF, META_NO_TENANT, META_PENDING_MFA, META_PLATFORM, META_PUBLIC, META_REQUIRE, META_VIEW_AS_OK } from './decorators.js';

export const SESSION_COOKIE = 'crm_session';
export const CSRF_HEADER = 'x-crm-request';
/** Perfil que o administrador está usando para "ver como" (só olhar). */
export const VIEW_AS_COOKIE = 'crm_ver_como';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Limites do plano por empresa, guardados por 30 s para não consultar a cada requisição. */
const planCache = new Map<string, { limits: PlanLimits | null; until: number }>();
export function forgetPlanCache(): void { planCache.clear(); }

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Formato das chaves de API: crm_<prefixo de 12>_<segredo>. */
export const API_KEY = /^crm_([a-z0-9]{12})_[A-Za-z0-9_-]{43}$/;

function readApiKey(req: FastifyRequest): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && /^Bearer crm_/i.test(auth)) return auth.slice(7).trim();
  const x = req.headers['x-api-key'];
  return typeof x === 'string' && x.startsWith('crm_') ? x.trim() : null;
}

/**
 * Guarda global. Toda rota exige sessão, salvo as marcadas com @Public().
 * Mutações exigem o cabeçalho x-crm-request, que um site de terceiros não
 * consegue enviar sem CORS: é a proteção contra CSRF, somada a SameSite=Lax.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const flag = (key: string) => this.reflector.getAllAndOverride<boolean>(key, targets) === true;
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();

    // Chave de API (integrações como o n8n): sem cookie, então sem CSRF.
    const apiKey = readApiKey(req);
    if (apiKey) {
      req.actor = (await this.loadApiKeyActor(apiKey)) ?? undefined;
      if (!req.actor && !flag(META_PUBLIC)) throw new Problem(401, 'Chave de API inválida, revogada ou sem o recurso no plano.', 'invalid-api-key');
    } else {
      if (!SAFE_METHODS.has(req.method) && req.headers[CSRF_HEADER] !== '1' && !flag(META_NO_CSRF)) {
        throw Problem.forbidden('Requisição recusada.', 'csrf');
      }
      const token = req.cookies?.[SESSION_COOKIE];
      const viewAs = req.cookies?.[VIEW_AS_COOKIE];
      if (token) req.actor = (await this.loadActor(token, typeof viewAs === 'string' && UUID.test(viewAs) ? viewAs : null)) ?? undefined;
    }

    if (flag(META_PUBLIC)) return true;

    const actor = req.actor;
    if (!actor) throw Problem.unauthorized();

    if (actor.totpEnabled && !actor.mfaVerified && !flag(META_PENDING_MFA)) {
      throw Problem.forbidden('Confirme o código de verificação para continuar.', 'mfa-pending');
    }

    if (flag(META_PLATFORM)) {
      // No "ver como" o administrador da plataforma vê só o que o perfil vê.
      if (!actor.isPlatformAdmin || actor.viewAs) throw Problem.notFound();
      if (this.cfg.REQUIRE_MFA && !actor.mfaVerified) {
        throw Problem.forbidden('Ative a verificação em duas etapas para administrar a plataforma.', 'mfa-required');
      }
      return true;
    }

    if (!actor.tenantId && !flag(META_NO_TENANT)) {
      throw Problem.forbidden('Escolha uma empresa para continuar.', 'tenant-required');
    }

    // Ver como: o administrador olha o sistema com outro perfil, sem salvar nada.
    if (actor.viewAs && !SAFE_METHODS.has(req.method) && !flag(META_VIEW_AS_OK)) {
      throw Problem.forbidden(`Você está vendo como "${actor.viewAs.roleName}": nada é salvo. Saia da visualização para fazer alterações.`, 'view-as');
    }

    const mod = this.reflector.getAllAndOverride<PlanModuleKey | undefined>(META_MODULE, targets);
    // Só as ações (criar, alterar, enviar): as listas continuam abrindo para não quebrar telas que só consultam.
    if (mod && actor.tenantId && !SAFE_METHODS.has(req.method) && !allowsModule(await this.planLimits(actor.tenantId, actor.userId), mod)) {
      throw new Problem(403, `O plano da empresa não inclui: ${PLAN_MODULES[mod].label}.`, 'plan-module');
    }

    const need = this.reflector.getAllAndOverride<{ permission: Permission; scope: Scope } | undefined>(META_REQUIRE, targets);
    if (need) {
      if (!scopeCovers(actor.permissions.get(need.permission), need.scope)) throw Problem.forbidden();
      if (this.cfg.REQUIRE_MFA && REQUIRES_MFA.has(need.permission) && !actor.mfaVerified) {
        throw Problem.forbidden('Ative a verificação em duas etapas para acessar esta área.', 'mfa-required');
      }
    }
    return true;
  }

  private async planLimits(tenantId: string, userId: string): Promise<PlanLimits | null> {
    const hit = planCache.get(tenantId);
    if (hit && hit.until > Date.now()) return hit.limits;
    const limits = await this.db.app({ tenantId, userId }, (q) => tenantLimits(q));
    planCache.set(tenantId, { limits, until: Date.now() + 30_000 });
    return limits;
  }

  /**
   * A chave age em nome de quem a criou, com as permissões atuais dessa pessoa
   * na empresa. Pessoa desativada ou plano sem "API" invalida a chave.
   */
  private async loadApiKeyActor(key: string): Promise<Actor | null> {
    const m = API_KEY.exec(key);
    if (!m) return null;
    return this.db.auth(async (q) => {
      const k = (await q.query<{ id: string; tenant_id: string; key_hash: Buffer; created_by: string | null }>(
        'select id, tenant_id, key_hash, created_by from app.api_key_lookup($1)', [m[1]])).rows[0];
      if (!k || !k.created_by) return null;
      const h = tokenHash(key);
      if (h.length !== k.key_hash.length || !timingSafeEqual(h, k.key_hash)) return null;
      await q.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', '', true)", [k.tenant_id]);
      if (!allows(await tenantLimits(q), 'api_access')) return null;
      const actor = await actorForMembership(q, k.tenant_id, k.created_by);
      if (!actor) return null;
      await q.query('select app.api_key_touch($1)', [k.id]);
      return { ...actor, sessionId: `api:${k.id}`, mfaVerified: true, apiKeyId: k.id };
    });
  }

  private async loadActor(token: string, viewAsRole: string | null = null): Promise<Actor | null> {
    if (token.length > 100) return null;
    return this.db.auth(async (q) => {
      const s = await q.query<{
        session_id: string; user_id: string; tenant_id: string | null; membership_id: string | null; mfa_verified_at: Date | null;
      }>('select session_id, user_id, tenant_id, membership_id, mfa_verified_at from app.session_find($1)', [tokenHash(token)]);
      const row = s.rows[0];
      if (!row) return null;
      const p = await q.query<{ email: string; name: string; totp_enabled: boolean; is_platform_admin: boolean }>(
        'select email, name, totp_enabled, is_platform_admin from app.auth_user_profile($1)', [row.user_id]);
      const prof = p.rows[0];
      if (!prof) return null;

      let permissions = new Map<Permission, Scope>();
      let teamIds: string[] = [];
      let viewAs: Actor['viewAs'];
      if (row.tenant_id && row.membership_id) {
        await q.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [row.tenant_id, row.user_id]);
        const perms = await q.query<{ permission: string; scope: Scope }>(
          `select rp.permission, rp.scope
             from membership_roles mr
             join role_permissions rp on rp.role_id = mr.role_id
            where mr.membership_id = $1`, [row.membership_id]);
        permissions = mergeGrants(perms.rows);
        // Ver como: só quem administra usuários da empresa toda; troca as permissões pelas do perfil.
        if (viewAsRole && permissions.get('users:admin') === 'tenant') {
          const role = (await q.query<{ name: string }>('select name from roles where id = $1', [viewAsRole])).rows[0];
          if (role) {
            const rp = await q.query<{ permission: string; scope: Scope }>('select permission, scope from role_permissions where role_id = $1', [viewAsRole]);
            permissions = mergeGrants(rp.rows);
            viewAs = { roleId: viewAsRole, roleName: role.name };
          }
        }
        const teams = await q.query<{ team_id: string }>('select team_id from team_members where membership_id = $1', [row.membership_id]);
        teamIds = teams.rows.map((t) => t.team_id);
      }
      return {
        sessionId: row.session_id,
        userId: row.user_id,
        email: prof.email,
        name: prof.name,
        isPlatformAdmin: prof.is_platform_admin,
        totpEnabled: prof.totp_enabled,
        mfaVerified: row.mfa_verified_at !== null,
        tenantId: row.tenant_id,
        membershipId: row.membership_id,
        teamIds,
        permissions,
        ...(viewAs ? { viewAs } : {}),
      };
    });
  }
}
