export const FRENCH_LEGAL_DOMAINS: string[] = [
  'Droit civil',
  'Droit des contrats',
  'Droit des obligations',
  'Droit de la responsabilité',
  'Droit pénal',
  'Droit commercial',
  'Droit des sociétés',
  'Droit des affaires',
  'Droit du travail',
  'Droit administratif',
  'Droit constitutionnel',
  'Droit fiscal',
  'Droit immobilier',
  'Droit de la construction',
  'Droit de la famille',
  'Droit des successions',
  'Droit bancaire et financier',
  'Droit de la propriété intellectuelle',
  'Droit de la consommation',
  'Droit des assurances',
  'Droit des étrangers',
  'Droit de l’environnement',
  'Droit européen',
  'Droit international privé et public',
  'Procédure civile',
  'Procédure pénale',
  'Procédure administrative',
];

export const COMMON_JURISDICTIONS: string[] = [
  'Tribunal judiciaire',
  'Tribunal de proximité',
  'Tribunal de commerce',
  "Conseil de prud'hommes",
  'Tribunal administratif',
  'Tribunal correctionnel',
  'Tribunal de police',
  "Cour d'appel",
  "Cour administrative d'appel",
  'Cour de cassation',
  "Conseil d'État",
  'Conseil constitutionnel',
  "Cour de justice de l'Union européenne (CJUE)",
  'Cour européenne des droits de l’homme (CEDH)',
];

export interface OfficialLegalSourceInfo {
  id: string;
  name: string;
  category: string;
  description: string;
  baseUrl: string;
  buildSearchUrl: (query: string) => string;
}

export const OFFICIAL_LEGAL_SOURCES_CATALOG: OfficialLegalSourceInfo[] = [
  {
    id: 'legifrance',
    name: 'Légifrance',
    category: 'Constitution, Codes, Lois, Décrets, Conventions collectives',
    description:
      'Service public de la diffusion du droit français : versions en vigueur et versions historiques à la date des faits.',
    baseUrl: 'https://www.legifrance.gouv.fr',
    buildSearchUrl: (q) =>
      `https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=${encodeURIComponent(q)}`,
  },
  {
    id: 'judilibre',
    name: 'Judilibre (Cour de cassation)',
    category: 'Jurisprudence judiciaire',
    description:
      'Moteur officiel des décisions de la Cour de cassation et des cours d’appel en open data.',
    baseUrl: 'https://www.courdecassation.fr/recherche-judilibre',
    buildSearchUrl: (q) =>
      `https://www.courdecassation.fr/recherche-judilibre?search_api_fulltext=${encodeURIComponent(q)}`,
  },
  {
    id: 'arianeweb',
    name: 'ArianeWeb (Conseil d’État)',
    category: 'Jurisprudence administrative',
    description:
      'Base officielle des décisions du Conseil d’État, des cours administratives d’appel et du Tribunal des conflits.',
    baseUrl: 'https://www.conseil-etat.fr/ressources/decisions-contentieuses/arianeweb',
    buildSearchUrl: (q) =>
      `https://www.conseil-etat.fr/arianeweb/#/recherche?search=${encodeURIComponent(q)}`,
  },
  {
    id: 'conseil_constitutionnel',
    name: 'Conseil constitutionnel',
    category: 'QPC & Contrôle de constitutionnalité',
    description:
      'Décisions DC, QPC et commentaires officiels relatifs à la conformité à la Constitution et au bloc de constitutionnalité.',
    baseUrl: 'https://www.conseil-constitutionnel.fr',
    buildSearchUrl: (q) =>
      `https://www.conseil-constitutionnel.fr/recherche?keys=${encodeURIComponent(q)}`,
  },
  {
    id: 'eurlex',
    name: 'EUR-Lex',
    category: 'Droit de l’Union européenne & CJUE',
    description:
      'Traités, règlements, directives de l’Union européenne et jurisprudence officielle de la CJUE.',
    baseUrl: 'https://eur-lex.europa.eu/homepage.html?locale=fr',
    buildSearchUrl: (q) =>
      `https://eur-lex.europa.eu/search.html?scope=EURLEX&text=${encodeURIComponent(q)}&lang=fr`,
  },
  {
    id: 'bofip',
    name: 'BOFiP-Impôts',
    category: 'Doctrine fiscale administrative',
    description:
      'Bulletin officiel des finances publiques-impôts regroupant la doctrine fiscale opposable.',
    baseUrl: 'https://bofip.impots.gouv.fr',
    buildSearchUrl: (q) =>
      `https://bofip.impots.gouv.fr/bofip/search?q=${encodeURIComponent(q)}`,
  },
];
