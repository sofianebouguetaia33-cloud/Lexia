import type { LegalConnectorDescriptor } from '../../src/types/lexia.ts';
import { saveLegalSourceSnapshotDb } from '../db/lexiaRepository.ts';

export interface LegalSearchHit {
  title: string;
  identifier: string;
  sourceName: string;
  sourceType:
    | 'législatif'
    | 'réglementaire'
    | 'jurisprudence'
    | 'constitutionnel'
    | 'européen'
    | 'doctrine';
  date?: string;
  statusNote: string;
  url: string;
  excerpt?: string;
  provenanceVerified: boolean;
}

export interface LegalConnectorSearchResult {
  connectorId: string;
  connected: boolean;
  status: 'connected' | 'ready_requires_credentials';
  officialPortalUrl: string;
  hits: LegalSearchHit[];
  message: string;
  checkedAt: string;
  temporalDateUsed?: string;
  rateLimited?: boolean;
}

export interface LegalSourceConnector {
  readonly descriptor: LegalConnectorDescriptor;
  buildOfficialUrl(query: string): string;
  search(query: string, options?: { factsDate?: string }): Promise<LegalConnectorSearchResult>;
}

function hasEnv(...keys: string[]): boolean {
  return keys.every((k) => Boolean(process.env[k]?.trim()));
}

let pisteTokenCache: { token: string; expiresAt: number } | null = null;

async function getPisteAccessToken(): Promise<string> {
  if (pisteTokenCache && pisteTokenCache.expiresAt > Date.now() + 15_000) {
    return pisteTokenCache.token;
  }
  const clientId = process.env.PISTE_CLIENT_ID?.trim();
  const clientSecret = process.env.PISTE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Identifiants PISTE manquants.');
  }
  const oauthUrl =
    process.env.PISTE_OAUTH_URL?.trim() || 'https://oauth.piste.gouv.fr/api/oauth/token';

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'openid',
  });

  const res = await fetch(oauthUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 429) {
    throw new Error('RATE_LIMIT_PISTE');
  }
  if (!res.ok) {
    throw new Error(`Erreur OAuth2 PISTE (${res.status}).`);
  }
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error('Réponse OAuth2 PISTE dépourvue de access_token.');
  }
  pisteTokenCache = {
    token: json.access_token,
    expiresAt: Date.now() + (json.expires_in || 3600) * 1000,
  };
  return json.access_token;
}

class LegifrancePisteConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    const connected = hasEnv('PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET');
    return {
      id: 'legifrance',
      name: 'Légifrance (API PISTE)',
      category: 'Codes, Lois, Décrets & Conventions collectives',
      status: connected ? 'connected' : 'ready_requires_credentials',
      description:
        'Connecteur OAuth2 PISTE (DILA) pour textes consolidés, versions historiques à la date des faits et textes abrogés.',
      baseUrl: 'https://www.legifrance.gouv.fr',
      requiredEnvVars: ['PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET'],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=${encodeURIComponent(query)}`;
  }

  async search(query: string, options?: { factsDate?: string }): Promise<LegalConnectorSearchResult> {
    const url = this.buildOfficialUrl(query);
    const checkedAt = new Date().toISOString();
    if (!hasEnv('PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET')) {
      return {
        connectorId: 'legifrance',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        temporalDateUsed: options?.factsDate,
        message:
          'API PISTE non configurée (PISTE_CLIENT_ID / PISTE_CLIENT_SECRET manquants) : aucune donnée simulée. Consultez le portail officiel.',
      };
    }

    try {
      const token = await getPisteAccessToken();
      const apiBase =
        process.env.PISTE_LEGIFRANCE_API_URL?.trim() ||
        'https://api.piste.gouv.fr/dila/legifrance/lf-engine-app/search';
      const targetDate = options?.factsDate ? Date.parse(options.factsDate) : Date.now();
      const res = await fetch(apiBase, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fond: 'ALL',
          recherche: {
            champs: [
              {
                typeChamp: 'ALL',
                criteres: [{ typeRecherche: 'EXACTE', valeur: query.slice(0, 140), operateur: 'ET' }],
                operateur: 'ET',
              },
            ],
            filtres: Number.isFinite(targetDate)
              ? [{ facette: 'DATE_VERSION', singleDate: targetDate }]
              : [],
            pageNumber: 1,
            pageSize: 5,
            operateur: 'ET',
            typePagination: 'DEFAUT',
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 429) {
        return {
          connectorId: 'legifrance',
          connected: true,
          status: 'connected',
          officialPortalUrl: url,
          hits: [],
          checkedAt,
          rateLimited: true,
          message: 'Limite de débit PISTE atteinte (HTTP 429). Réessayez dans un instant.',
        };
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        results?: Array<{
          titles?: Array<{ id?: string; cid?: string; title?: string }>;
          nature?: string;
          etat?: string;
        }>;
      };
      const hits: LegalSearchHit[] = (data.results || []).slice(0, 5).map((r, idx) => {
        const t = r.titles?.[0];
        const cid = t?.cid || t?.id || '';
        return {
          title: t?.title || `Texte Légifrance #${idx + 1}`,
          identifier: cid || `LEGITEXT-${idx + 1}`,
          sourceName: 'Légifrance (PISTE)',
          sourceType: 'législatif',
          date: options?.factsDate || checkedAt.slice(0, 10),
          statusNote: r.etat || r.nature || 'Vérifié via API PISTE',
          url: cid ? `https://www.legifrance.gouv.fr/loda/id/${encodeURIComponent(cid)}` : url,
          provenanceVerified: true,
        };
      });

      await saveLegalSourceSnapshotDb({
        connectorId: 'legifrance',
        queryText: query,
        factsDate: options?.factsDate,
        officialUrl: url,
        status: 'connected',
        hitsPayload: hits,
      });

      return {
        connectorId: 'legifrance',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits,
        checkedAt,
        temporalDateUsed: options?.factsDate,
        message: `${hits.length} résultat(s) officiel(s) récupéré(s) via API PISTE.`,
      };
    } catch (err) {
      return {
        connectorId: 'legifrance',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        temporalDateUsed: options?.factsDate,
        message: `Erreur d’interrogation API PISTE : ${err instanceof Error ? err.message : 'indisponible'}. Utilisez le lien officiel.`,
      };
    }
  }
}

class JournalOfficielConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    const connected = hasEnv('PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET');
    return {
      id: 'journal_officiel',
      name: 'Journal officiel (JORF)',
      category: 'Publication officielle des lois, décrets et arrêtés',
      status: connected ? 'connected' : 'ready_requires_credentials',
      description:
        'Vérification des dates de publication au JORF, entrées en vigueur et dispositions transitoires (flux DILA / PISTE).',
      baseUrl: 'https://www.legifrance.gouv.fr/jorf/jo',
      requiredEnvVars: ['PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET'],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://www.legifrance.gouv.fr/search/jorf?tab_selection=jorf&query=${encodeURIComponent(query)}`;
  }

  async search(query: string, options?: { factsDate?: string }): Promise<LegalConnectorSearchResult> {
    const checkedAt = new Date().toISOString();
    const url = this.buildOfficialUrl(query);
    if (!hasEnv('PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET')) {
      return {
        connectorId: 'journal_officiel',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: 'Vérification manuelle requise sur le JORF tant que le jeton PISTE n’est pas actif.',
      };
    }
    const legi = await new LegifrancePisteConnector().search(query, options);
    return {
      ...legi,
      connectorId: 'journal_officiel',
      officialPortalUrl: url,
    };
  }
}

class JudilibreConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    const connected = hasEnv('JUDILIBRE_API_KEY');
    return {
      id: 'judilibre',
      name: 'Cour de cassation — Judilibre',
      category: 'Jurisprudence judiciaire',
      status: connected ? 'connected' : 'ready_requires_credentials',
      description:
        'API Open Data Judilibre (décisions de la Cour de cassation, des cours d’appel et des tribunaux judiciaires).',
      baseUrl: 'https://www.courdecassation.fr/recherche-judilibre',
      requiredEnvVars: ['JUDILIBRE_API_KEY'],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://www.courdecassation.fr/recherche-judilibre?search_api_fulltext=${encodeURIComponent(query)}`;
  }

  async search(query: string, options?: { factsDate?: string }): Promise<LegalConnectorSearchResult> {
    const url = this.buildOfficialUrl(query);
    const checkedAt = new Date().toISOString();
    if (!hasEnv('JUDILIBRE_API_KEY')) {
      return {
        connectorId: 'judilibre',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message:
          'Clé JUDILIBRE_API_KEY non configurée : vérification directe requise sur courdecassation.fr.',
      };
    }

    try {
      const endpoint =
        process.env.JUDILIBRE_API_URL?.trim() ||
        'https://api.piste.gouv.fr/cassation/judilibre/v1.0/search';
      const searchUrl = new URL(endpoint);
      searchUrl.searchParams.set('query', query.slice(0, 150));
      searchUrl.searchParams.set('page_size', '5');
      if (options?.factsDate) {
        searchUrl.searchParams.set('date_end', options.factsDate);
      }

      const res = await fetch(searchUrl.toString(), {
        headers: {
          KeyId: process.env.JUDILIBRE_API_KEY!.trim(),
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 429) {
        return {
          connectorId: 'judilibre',
          connected: true,
          status: 'connected',
          officialPortalUrl: url,
          hits: [],
          checkedAt,
          rateLimited: true,
          message: 'Limite de débit Judilibre atteinte (HTTP 429).',
        };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = (await res.json()) as {
        results?: Array<{
          id?: string;
          number?: string;
          decision_date?: string;
          chamber?: string;
          jurisdiction?: string;
          summary?: string;
        }>;
      };

      const hits: LegalSearchHit[] = (data.results || []).slice(0, 5).map((r) => ({
        title: `${r.jurisdiction || 'Cour de cassation'}${r.chamber ? ` (${r.chamber})` : ''} — Pourvoi ${r.number || r.id || 'N/C'}`,
        identifier: r.number || r.id || 'JUDILIBRE',
        sourceName: 'Judilibre (Cour de cassation)',
        sourceType: 'jurisprudence',
        date: r.decision_date,
        statusNote: 'Décision récupérée via API Judilibre',
        url: r.id
          ? `https://www.courdecassation.fr/decision/${encodeURIComponent(r.id)}`
          : url,
        excerpt: r.summary?.slice(0, 220),
        provenanceVerified: true,
      }));

      await saveLegalSourceSnapshotDb({
        connectorId: 'judilibre',
        queryText: query,
        factsDate: options?.factsDate,
        officialUrl: url,
        status: 'connected',
        hitsPayload: hits,
      });

      return {
        connectorId: 'judilibre',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits,
        checkedAt,
        message: `${hits.length} décision(s) récupérée(s) via API Judilibre.`,
      };
    } catch (err) {
      return {
        connectorId: 'judilibre',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: `Erreur API Judilibre : ${err instanceof Error ? err.message : 'indisponible'}.`,
      };
    }
  }
}

class ArianeWebConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    const connected = hasEnv('ARIANE_OPENDATA_ENDPOINT');
    return {
      id: 'arianeweb',
      name: "Conseil d'État — ArianeWeb",
      category: 'Jurisprudence administrative (CE, CAA, TA)',
      status: connected ? 'connected' : 'ready_requires_credentials',
      description:
        'Accès structuré aux arrêts du Conseil d’État, des cours administratives d’appel et aux conclusions des rapporteurs publics.',
      baseUrl: 'https://www.conseil-etat.fr/arianeweb/',
      requiredEnvVars: ['ARIANE_OPENDATA_ENDPOINT'],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://www.conseil-etat.fr/arianeweb/#/recherche?search=${encodeURIComponent(query)}`;
  }

  async search(query: string): Promise<LegalConnectorSearchResult> {
    const url = this.buildOfficialUrl(query);
    const checkedAt = new Date().toISOString();
    const endpoint = process.env.ARIANE_OPENDATA_ENDPOINT?.trim();
    if (!endpoint) {
      return {
        connectorId: 'arianeweb',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: 'Portail ArianeWeb non raccordé en API temps réel ; lien officiel généré.',
      };
    }
    try {
      const target = `${endpoint}?q=${encodeURIComponent(query.slice(0, 120))}`;
      const res = await fetch(target, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return {
        connectorId: 'arianeweb',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: 'Endpoint ArianeWeb OpenData interrogé avec succès.',
      };
    } catch (err) {
      return {
        connectorId: 'arianeweb',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: `Erreur ArianeWeb : ${err instanceof Error ? err.message : 'indisponible'}`,
      };
    }
  }
}

class ConseilConstitutionnelConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    return {
      id: 'conseil_constitutionnel',
      name: 'Conseil constitutionnel',
      category: 'Décisions DC, QPC & Constitution',
      status: 'ready_requires_credentials',
      description:
        'Contrôle des déclarations de conformité, réserves d’interprétation et effets différés des abrogations QPC.',
      baseUrl: 'https://www.conseil-constitutionnel.fr',
      requiredEnvVars: [],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://www.conseil-constitutionnel.fr/recherche?keys=${encodeURIComponent(query)}`;
  }

  async search(query: string): Promise<LegalConnectorSearchResult> {
    return {
      connectorId: 'conseil_constitutionnel',
      connected: false,
      status: 'ready_requires_credentials',
      officialPortalUrl: this.buildOfficialUrl(query),
      hits: [],
      checkedAt: new Date().toISOString(),
      message: 'Lien officiel Conseil constitutionnel généré pour vérification manuelle.',
    };
  }
}

class EurLexConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    return {
      id: 'eurlex',
      name: 'EUR-Lex & CJUE',
      category: "Droit de l'Union européenne",
      status: 'ready_requires_credentials',
      description:
        'Règlements UE, directives transposables et arrêts de la Cour de justice de l’Union européenne.',
      baseUrl: 'https://eur-lex.europa.eu',
      requiredEnvVars: [],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://eur-lex.europa.eu/search.html?scope=EURLEX&text=${encodeURIComponent(query)}&lang=fr`;
  }

  async search(query: string): Promise<LegalConnectorSearchResult> {
    return {
      connectorId: 'eurlex',
      connected: false,
      status: 'ready_requires_credentials',
      officialPortalUrl: this.buildOfficialUrl(query),
      hits: [],
      checkedAt: new Date().toISOString(),
      message: 'Lien officiel EUR-Lex généré pour vérification manuelle.',
    };
  }
}

class BofipConnector implements LegalSourceConnector {
  get descriptor(): LegalConnectorDescriptor {
    return {
      id: 'bofip',
      name: 'BOFiP-Impôts',
      category: 'Doctrine fiscale administrative',
      status: 'ready_requires_credentials',
      description:
        'Bulletin officiel des finances publiques-impôts (opposabilité art. L. 80 A LPF) avec interrogation OpenData DGFiP optionnelle.',
      baseUrl: 'https://bofip.impots.gouv.fr',
      requiredEnvVars: ['BOFIP_OPENDATA_ENABLED'],
    };
  }

  buildOfficialUrl(query: string): string {
    return `https://bofip.impots.gouv.fr/bofip/search?q=${encodeURIComponent(query)}`;
  }

  async search(query: string): Promise<LegalConnectorSearchResult> {
    const url = this.buildOfficialUrl(query);
    const checkedAt = new Date().toISOString();
    if (process.env.BOFIP_OPENDATA_ENABLED !== 'true') {
      return {
        connectorId: 'bofip',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: 'Lien officiel BOFiP généré pour vérification manuelle.',
      };
    }
    try {
      const apiUrl = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/bofip-vigueur/records?where=${encodeURIComponent(`search("${query.slice(0, 80)}")`)}&limit=5`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        results?: Array<{ identifiant?: string; titre?: string; date_publication?: string; url?: string }>;
      };
      const hits: LegalSearchHit[] = (data.results || []).map((r) => ({
        title: r.titre || r.identifiant || 'Référence BOFiP',
        identifier: r.identifiant || 'BOFIP',
        sourceName: 'BOFiP-Impôts (OpenData DGFiP)',
        sourceType: 'doctrine',
        date: r.date_publication,
        statusNote: 'Doctrine administrative en vigueur (OpenData)',
        url: r.url || url,
        provenanceVerified: true,
      }));
      return {
        connectorId: 'bofip',
        connected: true,
        status: 'connected',
        officialPortalUrl: url,
        hits,
        checkedAt,
        message: `${hits.length} référence(s) BOFiP OpenData récupérée(s).`,
      };
    } catch (err) {
      return {
        connectorId: 'bofip',
        connected: false,
        status: 'ready_requires_credentials',
        officialPortalUrl: url,
        hits: [],
        checkedAt,
        message: `OpenData BOFiP indisponible (${err instanceof Error ? err.message : 'erreur'}).`,
      };
    }
  }
}

const CONNECTORS: LegalSourceConnector[] = [
  new LegifrancePisteConnector(),
  new JournalOfficielConnector(),
  new JudilibreConnector(),
  new ArianeWebConnector(),
  new ConseilConstitutionnelConnector(),
  new EurLexConnector(),
  new BofipConnector(),
];

export function getAllLegalConnectorsDescriptors(): LegalConnectorDescriptor[] {
  return CONNECTORS.map((c) => c.descriptor);
}

export async function searchOfficialLegalConnectors(
  query: string,
  options?: { connectorIds?: string[]; factsDate?: string }
): Promise<LegalConnectorSearchResult[]> {
  const targets = options?.connectorIds?.length
    ? CONNECTORS.filter((c) => options.connectorIds!.includes(c.descriptor.id))
    : CONNECTORS;

  return Promise.all(targets.map((c) => c.search(query, { factsDate: options?.factsDate })));
}

export function buildOfficialSearchUrl(target: string, query: string): string {
  const t = (target || '').toLowerCase();
  if (t.includes('judilibre') || t.includes('cassation')) {
    return CONNECTORS[2].buildOfficialUrl(query);
  }
  if (t.includes('jorf') || t.includes('journal officiel')) {
    return CONNECTORS[1].buildOfficialUrl(query);
  }
  if (t.includes('ariane') || t.includes('conseil d')) {
    return CONNECTORS[3].buildOfficialUrl(query);
  }
  if (t.includes('constitutionnel')) {
    return CONNECTORS[4].buildOfficialUrl(query);
  }
  if (t.includes('eur-lex') || t.includes('cjue')) {
    return CONNECTORS[5].buildOfficialUrl(query);
  }
  if (t.includes('bofip')) {
    return CONNECTORS[6].buildOfficialUrl(query);
  }
  return CONNECTORS[0].buildOfficialUrl(query);
}
