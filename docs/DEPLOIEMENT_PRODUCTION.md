# Guide de Déploiement en Production - LEXIA

Ce document décrit les prérequis et les étapes pour déployer LEXIA dans une infrastructure professionnelle sécurisée (Cloud souverain, Google Cloud SQL, Docker / Kubernetes).

## 1. Prérequis Infrastructure
- **Base de données** : PostgreSQL 16 (recommandé : Google Cloud SQL en région `europe-west2` ou équivalent HDS/SecNumCloud).
- **Stockage de documents** : Compatible S3 (AWS S3, Google Cloud Storage avec interopérabilité S3) ou dossier chiffré AES-256-GCM.
- **Reverse Proxy** : Nginx ou Traefik avec TLS 1.3 obligatoire.

## 2. Variables d'Environnement (`.env`)
```env
NODE_ENV=production
PORT=3000
SQL_HOST=your-cloud-sql-host
SQL_PORT=5432
SQL_USER=lexia_admin
SQL_PASSWORD=your_secure_password
SQL_DB_NAME=lexia_prod
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_long_random_jwt_secret
```

## 3. Déploiement avec Docker Compose
1. Cloner le dépôt sur le serveur cible.
2. Configurer le fichier `.env` avec les secrets de production.
3. Lancer les conteneurs :
   ```bash
   docker compose up -d --build
   ```
4. Vérifier l'état des services :
   ```bash
   docker compose ps
   ```

## 4. Sauvegardes & Maintenance
- Exécuter quotidiennement le script de sauvegarde chiffrée :
  ```bash
  /scripts/backup-db.sh
  ```
- Restaurer en cas de besoin :
  ```bash
  /scripts/restore-db.sh /var/backups/lexia/lexia_db_YYYYMMDD_HHMMSS.sql.gz
  ```
