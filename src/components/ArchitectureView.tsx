import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpenCheck,
  Building2,
  Cpu,
  Database,
  Download,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  clearMemoryAuthToken,
  fetchSecurityAuditLogs,
  fetchSystemStatus,
  loginCabinetSession,
  registerCabinetPassword,
} from '../services/lexiaApi';
import type {
  AuthSessionInfo,
  CabinetWorkspace,
  LegalCase,
  SecurityAuditLogEntry,
  SystemArchitectureStatus,
  UserProfile,
} from '../types/lexia';
import { useToast } from './ui/ToastProvider';

interface ArchitectureViewProps {
  cabinets: CabinetWorkspace[];
  activeCabinet: CabinetWorkspace;
  cases: LegalCase[];
  userProfile: UserProfile;
  authSession: AuthSessionInfo | null;
  onSwitchCabinet: (cabinetId: string) => void;
  onCreateCabinet: (name: string, barreau: string) => void;
  onPurgeActiveCabinet: () => void;
}

const LEGAL_RULES = [
  {
    title: 'Couverture complète du droit français sans cloisonnement artificiel',
    detail:
      'LEXIA traite l’ensemble des branches du droit français (civil, pénal, commercial, sociétés, travail, administratif, constitutionnel, fiscal, européen, international, procédures) et détecte automatiquement les dossiers multi-branches.',
  },
  {
    title: 'Aucune invention de texte, décision ou citation',
    detail:
      'Aucun numéro d’article de loi, numéro de pourvoi, date d’arrêt ou citation juridique ne peut être inventé. Lorsqu’une source n’a pas pu être vérifiée en base officielle, LEXIA le signale explicitement.',
  },
  {
    title: 'Distinction temporelle : droit des faits vs droit en vigueur',
    detail:
      'Chaque analyse et recherche distingue le droit applicable à la date des faits (versions historiques sur Légifrance) du droit actuellement en vigueur et des dispositions transitoires.',
  },
  {
    title: 'Contrôle critique systématique à 4 niveaux épistémiques',
    detail:
      'Faits établis, déclarations des parties, hypothèses et déductions sont séparés. L’absence de preuve n’est jamais confondue avec la preuve d’une absence, et aucune conclusion définitive n’est tirée d’un document incomplet.',
  },
  {
    title: 'L’avocat reste seul décisionnaire',
    detail:
      'LEXIA structure les pièces, arguments, risques et projets rédactionnels sans jamais se substituer à l’appréciation déontologique et stratégique de l’avocat.',
  },
];

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({
  cabinets,
  activeCabinet,
  cases,
  userProfile,
  authSession,
  onSwitchCabinet,
  onCreateCabinet,
  onPurgeActiveCabinet,
}) => {
  const { notify } = useToast();
  const [status, setStatus] = useState<SystemArchitectureStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [newCabName, setNewCabName] = useState('');
  const [newCabBarreau, setNewCabBarreau] = useState('');
  const [confirmPurge, setConfirmPurge] = useState(false);

  // Sécurité & Authentification Cabinet
  const [authEmail, setAuthEmail] = useState(userProfile.email);
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);

  // Audit logs serveur (associé uniquement)
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogEntry[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);

  const loadStatus = useCallback(() => {
    setLoading(true);
    fetchSystemStatus()
      .then((data) => setStatus(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const logs = await fetchSecurityAuditLogs();
      setAuditLogs(logs);
    } catch (err) {
      setAuditLogs([]);
      setAuditError(
        err instanceof Error ? err.message : 'Accès au journal d’audit refusé ou indisponible.'
      );
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    void loadAuditLogs();
  }, [activeCabinet.id, authSession?.role, authSession?.authenticated, loadStatus, loadAuditLogs]);

  const handleCreateCabinet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCabName.trim()) return;
    onCreateCabinet(newCabName.trim(), newCabBarreau.trim());
    setNewCabName('');
    setNewCabBarreau('');
  };

  const handleRegisterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authPassword.length < 8) {
      setAuthFeedback('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      await registerCabinetPassword({
        fullName: userProfile.fullName,
        email: authEmail.trim() || userProfile.email,
        role: userProfile.role || 'associe',
        password: authPassword,
      });
      setAuthPassword('');
      notify('Protection par mot de passe activée pour ce cabinet.', 'success');
      loadStatus();
      await loadAuditLogs();
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      await loginCabinetSession({
        email: authEmail.trim() || userProfile.email,
        password: authPassword,
      });
      setAuthPassword('');
      notify('Session cabinet authentifiée.', 'success');
      await loadAuditLogs();
    } catch (err) {
      setAuthFeedback(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleExportCabinetBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      cabinet: activeCabinet,
      casesCount: cases.length,
      cases,
      warning:
        'Export JSON local LEXIA. Conservez ce fichier sur un support chiffré conformément aux règles déontologiques du cabinet.',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LEXIA_Sauvegarde_${activeCabinet.id}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Sauvegarde JSON du cabinet exportée.', 'success');
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#243149] pb-6">
        <p className="text-xs font-medium text-blue-400">
          Fiabilité juridique, sécurité cabinet, fournisseur IA, RAG & connecteurs officiels
        </p>
        <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-[#F8FAFC]">
          Architecture, Sécurité & Confidentialité Cabinet
        </h2>
        <p className="mt-1.5 max-w-3xl text-sm text-[#94A3B8]">
          Contrôle d’accès RBAC, jetons signés en mémoire vive, cloisonnement inter-cabinets, suivi
          des coûts estimés et transparence totale sur les limites de cette version.
        </p>
      </div>

      {/* Isolation des cabinets, sauvegarde & RGPD */}
      <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
        <div className="flex flex-col gap-2 border-b border-[#243149] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-blue-400" />
            <div>
              <h3 className="text-base font-semibold text-[#F8FAFC]">
                Cloisonnement inter-cabinets, sauvegarde & conformité RGPD
              </h3>
              <p className="text-xs text-[#94A3B8]">
                Chaque cabinet dispose d’un espace isolé côté client et d’un contrôle strict par
                en-tête et jeton signé côté serveur.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCabinetBackup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white"
            >
              <Download className="h-3.5 w-3.5 text-blue-400" />
              <span>Exporter sauvegarde JSON</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#CBD5E1]">
              Espaces cabinets isolés ({cabinets.length})
            </p>
            <div className="space-y-2">
              {cabinets.map((cab) => {
                const isCurrent = cab.id === activeCabinet.id;
                return (
                  <div
                    key={cab.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                      isCurrent
                        ? 'border-blue-500/50 bg-[#172238]'
                        : 'border-[#243149] bg-[#0D1220]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-blue-400 shrink-0" />
                        <p className="truncate text-xs font-semibold text-[#F8FAFC]">{cab.name}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {cab.barreau} · Clé isolée <span className="font-mono">{cab.id}</span>
                      </p>
                    </div>
                    {isCurrent ? (
                      <span className="text-xs font-semibold text-emerald-400 shrink-0 tabular-nums">
                        Actif ({cases.length} dossier{cases.length > 1 ? 's' : ''})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSwitchCabinet(cab.id)}
                        className="rounded-xl border border-[#243149] bg-[#121A2B] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white whitespace-nowrap shrink-0"
                      >
                        Basculer
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {cases.length > 0 && (
              <div className="pt-2">
                {!confirmPurge ? (
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Purger les dossiers du cabinet actif (droit à l’effacement RGPD)</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs">
                    <span className="font-medium text-rose-200">
                      Confirmer la suppression irréversible des {cases.length} dossier(s) ?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onPurgeActiveCabinet();
                        setConfirmPurge(false);
                      }}
                      className="rounded-lg bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                    >
                      Confirmer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(false)}
                      className="rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1 text-[#CBD5E1]"
                    >
                      Annuler
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handleCreateCabinet}
            className="space-y-3 rounded-xl border border-[#243149] bg-[#0D1220] p-4"
          >
            <h4 className="text-xs font-semibold text-[#F8FAFC]">
              Créer un nouvel espace cabinet cloisonné
            </h4>
            <p className="text-xs text-[#94A3B8]">
              Permet de séparer hermétiquement les dossiers, pièces et conversations entre deux
              structures.
            </p>
            <div>
              <label htmlFor="cab-name" className="block text-xs font-medium text-[#CBD5E1]">
                Nom du cabinet
              </label>
              <input
                id="cab-name"
                type="text"
                value={newCabName}
                onChange={(e) => setNewCabName(e.target.value)}
                placeholder="Ex. Cabinet Valmont & Associés"
                className="mt-1 w-full rounded-xl border border-[#243149] bg-[#121A2B] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="cab-barreau" className="block text-xs font-medium text-[#CBD5E1]">
                Barreau / Raison sociale
              </label>
              <input
                id="cab-barreau"
                type="text"
                value={newCabBarreau}
                onChange={(e) => setNewCabBarreau(e.target.value)}
                placeholder="Ex. Barreau de Paris"
                className="mt-1 w-full rounded-xl border border-[#243149] bg-[#121A2B] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!newCabName.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Créer et basculer</span>
            </button>
          </form>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#243149] pt-4 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3">
            <p className="font-semibold text-[#F8FAFC]">Traitement éphémère & anti-injection</p>
            <p className="mt-1 text-[#94A3B8]">
              {status?.privacyAndIsolation.promptInjectionGuard ||
                'Les pièces importées sont encapsulées et analysées contre les tentatives de détournement de prompt.'}
            </p>
          </div>
          <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3">
            <p className="font-semibold text-[#F8FAFC]">Stockage navigateur (transparence)</p>
            <p className="mt-1 text-[#94A3B8]">
              {status?.privacyAndIsolation.storageHonestyNotice ||
                'Les dossiers sont stockés localement dans votre navigateur ; aucun chiffrement disque serveur ni hébergement HDS/SecNumCloud n’est actif dans cette version.'}
            </p>
          </div>
          <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3">
            <p className="font-semibold text-[#F8FAFC]">En-tête & Auth active</p>
            <p className="mt-1 font-mono text-blue-300">
              {status?.privacyAndIsolation.tenantIsolationHeader || 'X-Lexia-Cabinet-Id'} :{' '}
              {activeCabinet.id}
            </p>
            <p className="mt-1 text-[11px] text-[#94A3B8]">
              {status?.privacyAndIsolation.authEnforcement || 'Jeton HMAC-SHA256 en mémoire vive'}
            </p>
          </div>
        </div>
      </section>

      {/* Sécurité, Authentification Cabinet & Journal d'Audit */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#243149] pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-blue-400" />
              <h3 className="text-base font-semibold text-[#F8FAFC]">
                Session Cabinet & Protection Scrypt
              </h3>
            </div>
            {authSession && (
              <button
                type="button"
                onClick={() => {
                  clearMemoryAuthToken();
                  notify('Jeton de session révoqué en mémoire.', 'info');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#243149] bg-[#0D1220] px-2.5 py-1 text-[11px] text-[#CBD5E1] hover:border-rose-500/40 hover:text-rose-300"
              >
                <LogOut className="h-3 w-3" />
                <span>Déconnecter</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">État de session</span>
              <span className={authSession ? 'font-semibold text-emerald-400' : 'text-amber-400'}>
                {authSession ? 'Authentifiée (mémoire JS uniquement)' : 'Non authentifiée'}
              </span>
            </div>
            {authSession && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">Rôle actif (RBAC)</span>
                  <span className="font-mono text-blue-300">{authSession.role}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">Mode</span>
                  <span className="font-mono text-[#E2E8F0]">
                    {authSession.passwordProtectionEnabled
                      ? 'Mot de passe Scrypt + HMAC'
                      : 'Aperçu éphémère HMAC'}
                  </span>
                </div>
              </>
            )}
          </div>

          <form
            onSubmit={authSession?.passwordProtectionEnabled ? handleLogin : handleRegisterPassword}
            className="space-y-3"
          >
            <p className="text-xs text-[#94A3B8]">
              {authSession?.passwordProtectionEnabled
                ? 'Ce cabinet exige un mot de passe serveur (hachage Scrypt en mémoire serveur).'
                : 'Optionnel : verrouillez l’accès serveur de ce cabinet avec un mot de passe haché par Scrypt (au moins 8 caractères).'}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email professionnel"
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              />
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Mot de passe (min. 8 car.)"
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              />
            </div>
            {authFeedback && <p className="text-xs text-rose-300">{authFeedback}</p>}
            <button
              type="submit"
              disabled={authBusy || !authPassword}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
            >
              {authSession?.passwordProtectionEnabled
                ? 'Se connecter au cabinet'
                : 'Activer la protection par mot de passe'}
            </button>
          </form>
        </section>

        {/* Journal d'audit serveur */}
        <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#243149] pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-violet-400" />
              <h3 className="text-base font-semibold text-[#F8FAFC]">
                Journal d’audit sécurité serveur
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void loadAuditLogs()}
              disabled={auditLoading}
              className="inline-flex items-center gap-1 rounded-lg border border-[#243149] bg-[#0D1220] px-2.5 py-1 text-[11px] text-[#CBD5E1] hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${auditLoading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>

          <p className="text-xs text-[#94A3B8]">
            Journal nettoyé de toute donnée sensible (emails, clés et jetons masqués). Accès réservé
            au rôle <span className="font-mono text-blue-300">associe</span>.
          </p>

          {auditError ? (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
              {auditError}
            </div>
          ) : auditLogs.length === 0 ? (
            <p className="text-xs text-[#64748B]">Aucun événement enregistré pour ce cabinet.</p>
          ) : (
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {auditLogs.slice(0, 15).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#F8FAFC]">{entry.action}</span>
                    <span
                      className={
                        entry.outcome === 'denied'
                          ? 'text-rose-400'
                          : entry.outcome === 'warning'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }
                    >
                      {entry.outcome} · {entry.userRole}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#94A3B8]">{entry.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Règles juridiques essentielles */}
      <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
        <div className="flex items-center gap-2.5 border-b border-[#243149] pb-4">
          <ShieldCheck className="h-5 w-5 text-blue-400" />
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            Règles de fiabilité et de déontologie juridique
          </h3>
        </div>
        <div className="mt-4 divide-y divide-[#243149]/80">
          {LEGAL_RULES.map((rule, idx) => (
            <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
              <p className="text-sm font-semibold text-[#F8FAFC]">
                <span className="mr-2 font-mono text-xs text-blue-400 tabular-nums">
                  0{idx + 1}.
                </span>
                {rule.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{rule.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture évolutive : IA, Budget, RAG & Connecteurs officiels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
            <div className="flex items-center gap-2.5 border-b border-[#243149] pb-4">
              <Cpu className="h-5 w-5 text-blue-400" />
              <h3 className="text-base font-semibold text-[#F8FAFC]">
                Fournisseur IA, routage, cache & budget quotidien
              </h3>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">
              Abstraction <span className="font-mono text-blue-300">AIProvider</span> côté serveur
              (Gemini ou fournisseur compatible OpenAI), routage adaptatif et suivi des coûts
              estimés par cabinet.
            </p>
            <div className="mt-4 rounded-xl border border-[#243149] bg-[#0D1220] p-4">
              {loading ? (
                <p className="text-xs text-[#94A3B8]">Vérification serveur...</p>
              ) : status ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Fournisseur actif</span>
                    <span className="font-medium text-[#F8FAFC]">
                      {status.aiProvider.name} ({status.aiProvider.configured ? 'configuré' : 'clé manquante'})
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Fournisseurs supportés</span>
                    <span className="font-mono text-[11px] text-[#CBD5E1]">
                      {status.aiProvider.availableProviders.join(' · ')}
                    </span>
                  </div>
                  {status.modelRouter && (
                    <div className="space-y-1.5 border-t border-[#243149] pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">Palier rapide</span>
                        <span className="font-mono text-emerald-400">
                          {status.modelRouter.fast.model} ({status.modelRouter.fast.thinking})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">Palier équilibré / critique</span>
                        <span className="font-mono text-blue-300">
                          {status.modelRouter.balanced.model} ({status.modelRouter.balanced.thinking})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">Palier approfondi</span>
                        <span className="font-mono text-violet-300">
                          {status.modelRouter.deep.model} ({status.modelRouter.deep.thinking})
                        </span>
                      </div>
                    </div>
                  )}
                  {status.consumption && (
                    <div className="space-y-1.5 border-t border-[#243149] pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">Requêtes & jetons estimés (24 h)</span>
                        <span className="font-mono text-[#E2E8F0] tabular-nums">
                          {status.consumption.totalRequests} req. ·{' '}
                          {(
                            status.consumption.totalInputTokensEst +
                            status.consumption.totalOutputTokensEst
                          ).toLocaleString('fr-FR')}{' '}
                          jetons
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">Coût estimé / plafond quotidien</span>
                        <span className="font-mono text-emerald-400 tabular-nums">
                          {status.consumption.totalEstimatedCostEur.toFixed(4)} € /{' '}
                          {status.consumption.dailyQuotaEur.toFixed(2)} €
                        </span>
                      </div>
                    </div>
                  )}
                  {status.cacheMetrics && (
                    <div className="flex items-center justify-between gap-2 border-t border-[#243149] pt-2">
                      <span className="text-[#94A3B8]">Cache serveur SHA-256</span>
                      <span className="font-mono text-[#E2E8F0] tabular-nums">
                        {status.cacheMetrics.totalHits} succès · {status.cacheMetrics.totalMisses} calculs
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#94A3B8]">Informations serveur indisponibles.</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
            <div className="flex items-center gap-2.5 border-b border-[#243149] pb-4">
              <Layers className="h-5 w-5 text-violet-400" />
              <h3 className="text-base font-semibold text-[#F8FAFC]">
                Pipeline RAG actif & extraction multi-formats
              </h3>
            </div>
            {status?.ragArchitecture.activeMode && (
              <p className="mt-3 font-mono text-[11px] text-emerald-400">
                Mode actif : {status.ragArchitecture.activeMode}
              </p>
            )}
            <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
              {status?.ragArchitecture.description ||
                'Sélection dynamique des passages pertinents avant envoi au modèle, avec repères [Page N] et contrôle anti-injection.'}
            </p>
            {status?.ragArchitecture.supportedSources && (
              <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#CBD5E1]">
                {status.ragArchitecture.supportedSources.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
          <div className="flex items-center gap-2.5 border-b border-[#243149] pb-4">
            <Database className="h-5 w-5 text-blue-400" />
            <h3 className="text-base font-semibold text-[#F8FAFC]">
              Connecteurs bases juridiques officielles
            </h3>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">
            Architecture <span className="font-mono text-blue-300">LegalSourceConnector</span> prête
            pour raccordement par variables d’environnement. Aucune donnée officielle n’est simulée.
          </p>

          <div className="mt-4 space-y-3">
            {(status?.legalConnectors || []).map((conn) => (
              <div
                key={conn.id}
                className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F8FAFC]">{conn.name}</span>
                  <span
                    className={`text-xs font-medium ${
                      conn.status === 'connected' ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {conn.status === 'connected' ? 'Connecté' : 'Identifiants requis'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-medium text-blue-400">{conn.category}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{conn.description}</p>
                {conn.requiredEnvVars.length > 0 && (
                  <p className="mt-1.5 font-mono text-[10px] text-[#64748B]">
                    Variables requises : {conn.requiredEnvVars.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Limites actuelles */}
      <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
        <div className="flex items-center gap-2.5">
          <BookOpenCheck className="h-5 w-5 text-blue-400" />
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            Limites assumées et transparence opérationnelle
          </h3>
        </div>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-[#CBD5E1]">
          <li>
            Tant que les identifiants officiels (PISTE/Légifrance, Judilibre, etc.) ne sont pas
            renseignés côté serveur, aucune interrogation temps réel de ces bases n’a lieu : chaque
            référence doit être vérifiée sur les portails officiels via les liens fournis.
          </li>
          <li>
            La persistance des dossiers s’effectue dans le navigateur (localStorage) sans base de
            données serveur ni hébergement souverain HDS/SecNumCloud : ne déposez pas de pièces
            réelles confidentielles sans déploiement dédié conforme au secret professionnel.
          </li>
          <li>
            L’avocat demeure seul responsable de la qualification finale, du calcul des délais de
            procédure/prescription et de la validation de tout acte ou courrier généré.
          </li>
        </ul>
      </section>
    </div>
  );
};
