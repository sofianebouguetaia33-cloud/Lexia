import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

function loadFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      return parsed.projectId;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const projectId = loadFirebaseProjectId();

let adminAuthInstance: Auth | null = null;
if (projectId || getApps().length > 0) {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId,
      });
  adminAuthInstance = getAuth(adminApp);
}

export const adminAuth = {
  async verifyIdToken(idToken: string) {
    if (!adminAuthInstance) {
      throw new Error('Firebase Admin Auth non configuré (firebase-applet-config.json ou FIREBASE_PROJECT_ID manquant).');
    }
    return adminAuthInstance.verifyIdToken(idToken);
  },
};
