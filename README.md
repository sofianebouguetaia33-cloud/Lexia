# LEXIA — Assistant Juridique Intelligent & Plateforme Cabinet

LEXIA est une application professionnelle de pointe conçue spécifiquement pour les avocats en France. Elle combine un assistant juridique intelligent propulsé par les modèles Gemini (SDK `@google/genai`), un pipeline RAG d'analyse documentaire multi-formats (PDF, DOCX, TXT, Images), un moteur de recherche juridique multi-branches, une gestion complète de dossiers (échéances, tâches administratives, chronologie, contradictions, rapport I–XI, stratégie contentieuse), une génération de courriers et d'actes juridiques en PDF A4 (avec respect des règles déontologiques et du PNF), ainsi qu'un profil professionnel permanent multi-cabinet isolé avec contrôle d'accès RBAC et persistance en base de données PostgreSQL.

---

## 1. Architecture & Structure du Projet

```text
/
├── server.ts                       # Point d'entrée du serveur Express (API + statiques SPA)
├── server/                         # Logique backend
│   ├── db/
│   │   └── lexiaRepository.ts      # Requêtes Drizzle & persistance PostgreSQL (cabinets, users, dossiers, profils)
│   ├── documentExtractor.ts        # Extracteur multi-formats (PDF.js, mammoth DOCX, OCR image)
│   ├── geminiService.ts            # Services IA, RAG, Structured JSON, streaming SSE
│   ├── legal/
│   │   └── legalConnectors.ts      # Connecteurs bases juridiques officielles (Légifrance, Judilibre, EUR-Lex, etc.)
│   ├── modelRouter.ts              # Routeur de modèles adaptatif (fast, balanced, deep)
│   ├── observability/
│   └── perfCache.ts                # Cache LRU avec TTL et hachage SHA-256
│   ├── providers/
│   │   └── aiProvider.ts           # Abstraction multi-fournisseur (Gemini & OpenAI-compatible)
│   ├── ragEngine.ts                # Moteur RAG BM25 et fenêtrage de contexte
│   ├── routes/
│   │   └── phase2Routes.ts         # Routes API (Authentification, OAuth, profil pro, RGPD, S3, audit)
│   ├── security/
│   │   ├── oidcProvider.ts         # Intégration OIDC / Google Workspace
│   │   ├── securityManager.ts      # Gestion des sessions signées, HMAC, Scrypt, rate limiting
│   │   └── totp.ts                 # Authentification multifacteur (MFA / TOTP)
│   ├── storage/
│   │   └── documentStorage.ts      # Stockage S3 (AWS SDK v3) ou local chiffré
│   └── utils/
│       └── zipBuilder.ts           # Générateur d'archives ZIP (exports RGPD)
├── src/                            # Frontend React (SPA TypeScript + Tailwind CSS)
│   ├── App.tsx                     # Composant racine & routeur d'onglets
│   ├── components/                 # Vues et composants modulaires (Dashboard, Assistant, Drafting, Research, Settings, etc.)
│   ├── data/                       # Données de référence et dossiers de démonstration
│   ├── db/                         # Schéma Drizzle ORM et configuration PostgreSQL
│   ├── lib/                        # Intégrations Firebase Auth / Client
│   ├── services/
│   │   └── lexiaApi.ts             # Client API typé (appels REST et flux SSE)
│   ├── store/
│   │   └── useLexiaStore.ts        # Store global d'état et persistance locale
│   ├── types/
│   │   └── lexia.ts                # Définitions de types TypeScript partagées
│   └── utils/
│       └── frenchLegalPdf.ts       # Moteur de génération de PDF A4 (jsPDF, logo PNG, mentions CNB)
├── tests/                          # Suite de tests d'intégration et qualité (tsx)
├── docs/                           # Documentation technique et guide de déploiement production
├── infra/                          # Configurations Nginx et Prometheus
├── scripts/                        # Scripts utilitaires (sauvegarde / restauration PostgreSQL)
├── Dockerfile                      # Image Docker multi-stage de production (Node.js 22 Alpine)
├── docker-compose.yml              # Stack locale complète (PostgreSQL + application LEXIA)
├── package.json                    # Dépendances et scripts npm
├── tsconfig.json                   # Configuration TypeScript
└── vite.config.ts                  # Configuration Vite & plugins React / Tailwind
```

---

## 2. Stack Technique

- **Frontend** : React 19, TypeScript, Tailwind CSS, Lucide React, Motion (Framer Motion), jsPDF.
- **Backend** : Node.js (>= 22.18.0), Express, TypeScript (exécution native).
- **Base de données & ORM** : PostgreSQL (Cloud SQL, Neon, Supabase ou local), Drizzle ORM (`drizzle-orm`, `drizzle-kit`).
- **IA & NLP** : SDK Google GenAI (`@google/genai`) avec les modèles Gemini, routage de prompts, streaming SSE, et RAG hybride.
- **Sécurité & Stockage** : Hachage Scrypt, jetons de session signés HMAC-SHA256, rate limiting IP (auth / global), stockage AWS S3 (SDK v3) ou stockage local chiffré.

---

## 3. Prérequis d’Installation

1. **Node.js** version `>= 22.18.0` installée sur la machine.
2. **npm** (inclus avec Node.js).
3. Optionnel : **Docker** et **Docker Compose** pour un lancement conteneurisé.
4. Une **clé API Gemini** valide (`GEMINI_API_KEY`) obtenue sur Google AI Studio.
5. Optionnel : Une instance **PostgreSQL** (locale ou cloud) pour la persistance multi-cabinet et les profils professionnels permanents.

---

## 4. Installation et Démarrage en Local

### Étape 4.1 — Cloner et installer les dépendances
```bash
git clone <url-du-depot-lexia>
cd lexia
npm install
```

### Étape 4.2 — Configurer les variables d'environnement
Copiez le fichier d’exemple `.env.example` vers `.env` et renseignez vos clés :
```bash
cp .env.example .env
```
Éditez `.env` :
```env
GEMINI_API_KEY="votre_cle_api_gemini_ici"
NODE_ENV="development"
PORT="3000"

# Optionnel : PostgreSQL (si persistance serveur activée)
SQL_HOST="localhost"
SQL_PORT="5432"
SQL_USER="lexia_admin"
SQL_PASSWORD="votre_mot_de_passe_postgres"
SQL_DB_NAME="lexia_prod"
```

### Étape 4.3 — Lancer l'application en mode développement
Pour lancer simultanément le serveur backend Express et le serveur de développement Vite (HMR) :
```bash
npm run dev
```
Ouvrez votre navigateur sur **`http://localhost:3000`**.

---

## 5. Commandes Principales (npm scripts)

- **`npm run dev`** : Lance le serveur de développement (backend + middleware Vite).
- **`npm run build`** : Compile le frontend React de production dans le dossier `dist/`.
- **`npm start`** : Lance le serveur Node.js en mode production (sert l'API et les fichiers statiques de `dist/`).
- **`npm run lint`** : Vérifie l'absence d'erreurs de typage TypeScript (`tsc --noEmit`).
- **`npm test`** : Exécute la suite de tests d'intégration et de qualité de LEXIA.

---

## 6. Configuration de PostgreSQL & Migrations

LEXIA utilise **Drizzle ORM**. Pour initialiser ou mettre à jour le schéma dans PostgreSQL :

1. Renseignez les variables `SQL_*` dans votre `.env`.
2. Générez et appliquez les migrations via Drizzle Kit :
   ```bash
   npx drizzle-kit push
   ```
   *(ou utilisez l'outil de synchronisation intégré de l'application)*.

---

## 7. Configuration du Stockage Documentaire

Par défaut, si S3 n’est pas configuré, LEXIA stocke les fichiers de manière chiffrée dans le dossier local `.lexia-storage/`.
Pour activer **AWS S3** ou un stockage compatible S3 (MinIO, Scaleway Object Storage) :
```env
S3_BUCKET_NAME="votre-bucket-lexia"
S3_REGION="eu-west-3"
AWS_ACCESS_KEY_ID="votre-access-key"
AWS_SECRET_ACCESS_KEY="votre-secret-key"
```

---

## 8. Lancement avec Docker Compose (Stack complète)

Pour démarrer LEXIA et une base de données PostgreSQL isolée en un seule commande :
```bash
docker-compose up --build
```
L'application sera accessible sur **`http://localhost:3000`**.

---

## 9. Guide de Déploiement sur un Hébergeur Externe

Pour déployer LEXIA sur un VPS Linux (OVH, DigitalOcean, Scaleway) ou un service cloud compatible Docker (AWS ECS, Google Cloud Run, Render) :

1. **Préparer l'environnement** : Définissez les variables d'environnement de production (`NODE_ENV=production`, `PORT=3000`, `GEMINI_API_KEY`, et les accès PostgreSQL).
2. **Builder l'image Docker** :
   ```bash
   docker build -t lexia-legal-assistant:latest .
   ```
3. **Lancer le conteneur** :
   ```bash
   docker run -d -p 3000:3000 --env-file .env lexia-legal-assistant:latest
   ```
   Le serveur Express intégré compilera le cas échéant et servira à la fois l'API REST/SSE et l'interface React en production sur le port `3000`.

---

## 10. Dépendances entre Modules

- **`server.ts`** monte les routes API (`/api/*`) définies dans `server/routes/phase2Routes.ts` ainsi que les services d'IA (`server/geminiService.ts`).
- Le client frontend (`src/services/lexiaApi.ts`) communique avec ces routes via des requêtes HTTP signées et des flux Server-Sent Events (SSE) pour le streaming en temps réel.
- Le store global (`src/store/useLexiaStore.ts`) synchronise l'état utilisateur, les cabinets, les dossiers et le profil professionnel avec le backend PostgreSQL et le stockage local de secours (`localStorage`).
