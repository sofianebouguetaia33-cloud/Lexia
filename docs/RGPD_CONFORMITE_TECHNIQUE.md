# Conformité RGPD & Sécurité Technique - LEXIA

LEXIA a été conçu dès l'origine pour répondre aux exigences déontologiques et réglementaires applicables aux avocats français et aux cabinets juridiques.

## 1. Principe de Minimisation & Chiffrement
- **Chiffrement au repos** : Les documents stockés dans le stockage objet (S3 ou stockage local chiffré) sont protégés par chiffrement AES-256-GCM.
- **Chiffrement en transit** : Toutes les communications reposent sur TLS 1.3 avec des suites cryptographiques modernes.

## 2. Droit à l'Effacement & Portabilité (Articles 17 & 20 RGPD)
- **Export complet** : Chaque cabinet peut exporter à tout moment l'intégralité de ses dossiers, pièces et analyses au format JSON structuré.
- **Purge intégrale** : La suppression d'un dossier ou la purge d'un cabinet efface de manière définitive les métadonnées et les fichiers associés de la base de données et du stockage objet.

## 3. Journaux d'Audit & Traçabilité (Art. 30 & 32 RGPD)
- Chaque action critique (authentification, accès aux dossiers, modification de rôle, échec d'authentification) est consignée dans un journal d'audit serveur immuable accessible exclusivement aux utilisateurs dotés du rôle `associe`.

## 4. Confidentialité des Données IA
- Les requêtes adressées au moteur Gemini n'entraînent aucun réentraînement des modèles de base conformément aux accords d'entreprise Google Cloud / Google GenAI.
