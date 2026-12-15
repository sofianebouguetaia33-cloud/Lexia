import crypto from 'node:crypto';

export interface OidcProviderDescriptor {
  configured: boolean;
  issuerUrl: string | null;
  clientId: string | null;
  redirectUri: string | null;
  mfaSupportedViaAcr: boolean;
  firebaseGoogleAuthConfigured: boolean;
}

interface OidcDiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
}

const pkceStateStore = new Map<
  string,
  { codeVerifier: string; cabinetId: string; createdAt: number }
>();

export function isOidcConfigured(): boolean {
  return Boolean(
    process.env.OIDC_ISSUER_URL?.trim() &&
      process.env.OIDC_CLIENT_ID?.trim() &&
      process.env.OIDC_CLIENT_SECRET?.trim()
  );
}

export function getOidcDescriptor(): OidcProviderDescriptor {
  return {
    configured: isOidcConfigured(),
    issuerUrl: process.env.OIDC_ISSUER_URL?.trim() || null,
    clientId: process.env.OIDC_CLIENT_ID?.trim() || null,
    redirectUri:
      process.env.OIDC_REDIRECT_URI?.trim() ||
      (process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, '')}/api/auth/oidc/callback` : null),
    mfaSupportedViaAcr: Boolean(process.env.OIDC_ACR_VALUES?.trim() || true),
    firebaseGoogleAuthConfigured: true,
  };
}

export async function fetchOidcDiscovery(issuerUrl: string): Promise<OidcDiscoveryDoc> {
  const base = issuerUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Échec OIDC discovery (${res.status}).`);
  }
  return (await res.json()) as OidcDiscoveryDoc;
}

export async function buildOidcAuthorizeUrl(cabinetId: string): Promise<{
  authorizeUrl: string;
  state: string;
}> {
  if (!isOidcConfigured()) {
    throw new Error(
      'Fournisseur OIDC externe non configuré (OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET requis).'
    );
  }
  const discovery = await fetchOidcDiscovery(process.env.OIDC_ISSUER_URL!.trim());
  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  pkceStateStore.set(state, { codeVerifier, cabinetId, createdAt: Date.now() });
  // Purge des états expirés (> 10 min)
  for (const [k, v] of pkceStateStore.entries()) {
    if (Date.now() - v.createdAt > 10 * 60_000) pkceStateStore.delete(k);
  }

  const redirectUri =
    process.env.OIDC_REDIRECT_URI?.trim() ||
    `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')}/api/auth/oidc/callback`;

  const url = new URL(discovery.authorization_endpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', process.env.OIDC_CLIENT_ID!.trim());
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (process.env.OIDC_ACR_VALUES?.trim()) {
    url.searchParams.set('acr_values', process.env.OIDC_ACR_VALUES.trim());
  }

  return { authorizeUrl: url.toString(), state };
}

export async function exchangeOidcAuthorizationCode(params: {
  code: string;
  state: string;
}): Promise<{ email: string; fullName: string; sub: string; cabinetId: string; amr?: string[] }> {
  if (!isOidcConfigured()) {
    throw new Error('OIDC externe non configuré.');
  }
  const stored = pkceStateStore.get(params.state);
  if (!stored || Date.now() - stored.createdAt > 10 * 60_000) {
    throw new Error('Paramètre OIDC state invalide ou expiré.');
  }
  pkceStateStore.delete(params.state);

  const discovery = await fetchOidcDiscovery(process.env.OIDC_ISSUER_URL!.trim());
  const redirectUri =
    process.env.OIDC_REDIRECT_URI?.trim() ||
    `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')}/api/auth/oidc/callback`;

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: redirectUri,
    client_id: process.env.OIDC_CLIENT_ID!.trim(),
    client_secret: process.env.OIDC_CLIENT_SECRET!.trim(),
    code_verifier: stored.codeVerifier,
  });

  const tokenRes = await fetch(discovery.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenRes.ok) {
    throw new Error(`Échec d’échange OIDC token (${tokenRes.status}).`);
  }
  const tokens = (await tokenRes.json()) as { access_token?: string; id_token?: string };
  if (!tokens.access_token || !discovery.userinfo_endpoint) {
    throw new Error('Jeton OIDC incomplet ou userinfo_endpoint indisponible.');
  }

  const userRes = await fetch(discovery.userinfo_endpoint, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!userRes.ok) {
    throw new Error(`Impossible de récupérer le profil OIDC (${userRes.status}).`);
  }
  const profile = (await userRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    amr?: string[];
  };
  if (!profile.sub || !profile.email) {
    throw new Error('Profil OIDC dépourvu de sub ou email.');
  }

  return {
    sub: profile.sub,
    email: profile.email.toLowerCase(),
    fullName: profile.name || profile.email,
    cabinetId: stored.cabinetId,
    amr: profile.amr,
  };
}
