import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Image as ImageIcon,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import { FRENCH_LEGAL_DOMAINS } from '../data/legalDomains';
import { initializeCabinetSession } from '../services/lexiaApi';
import type {
  AuthSessionInfo,
  CabinetWorkspace,
  LegalCase,
  LexiaRole,
  ProfessionalIdentityBundle,
  ProfessionalIdentityUpdatePayload,
  UserProfile,
} from '../types/lexia';
import { formatLawyerDisplayName } from '../utils/frenchLegalPdf';
import { ArchitectureView } from './ArchitectureView';
import { useToast } from './ui/ToastProvider';

interface SettingsAndAccountViewProps {
  initialTab: 'settings' | 'account';
  userProfile: UserProfile;
  authSession: AuthSessionInfo | null;
  canEditCabinet?: boolean;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onSaveProfessionalIdentity?: (
    payload: ProfessionalIdentityUpdatePayload
  ) => Promise<ProfessionalIdentityBundle>;
  onDeleteCabinetLogo?: () => Promise<ProfessionalIdentityBundle>;
  onRefreshProfessionalIdentity?: () => Promise<ProfessionalIdentityBundle | null>;
  cabinets: CabinetWorkspace[];
  activeCabinet: CabinetWorkspace;
  cases: LegalCase[];
  onSwitchCabinet: (cabinetId: string) => void;
  onCreateCabinet: (name: string, barreau: string) => void;
  onPurgeActiveCabinet: () => void;
}

const ROLE_OPTIONS: Array<{ value: LexiaRole; label: string }> = [
  { value: 'associe', label: 'Associé(e) — Accès complet & gestion identité cabinet' },
  { value: 'collaborateur', label: 'Avocat collaborateur — Analyse, stratégie, recherche & rédaction' },
  { value: 'juriste', label: 'Juriste — Analyse, recherche & rédaction' },
  { value: 'assistant', label: 'Assistant(e) — Import pièces & suivi délais (sans rédaction ni audit)' },
];

const LEGAL_FORMS = ['', 'SELARL', 'SELAS', 'SCP', 'AARPI', 'SAS', 'Avocat individuel (EI)'];

export const SettingsAndAccountView: React.FC<SettingsAndAccountViewProps> = ({
  initialTab,
  userProfile,
  authSession,
  canEditCabinet = true,
  onUpdateProfile,
  onSaveProfessionalIdentity,
  onDeleteCabinetLogo,
  onRefreshProfessionalIdentity,
  cabinets,
  activeCabinet,
  cases,
  onSwitchCabinet,
  onCreateCabinet,
  onPurgeActiveCabinet,
}) => {
  const { notify } = useToast();
  const [tab, setTab] = useState<'settings' | 'account'>(initialTab);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Informations personnelles sur l'avocat
  const [fullName, setFullName] = useState(userProfile.fullName);
  const [professionalTitle, setProfessionalTitle] = useState(
    userProfile.professionalTitle || 'Maître'
  );
  const [lawyerBarreau, setLawyerBarreau] = useState(userProfile.barreau);
  const [professionalEmail, setProfessionalEmail] = useState(userProfile.professionalEmail || '');
  const [lawyerPhone, setLawyerPhone] = useState(userProfile.phone || '');
  const [lawyerAddress, setLawyerAddress] = useState(userProfile.address || '');
  const [lawyerToque, setLawyerToque] = useState(userProfile.toque || '');
  const [defaultDomain, setDefaultDomain] = useState(userProfile.defaultDomain);
  const [role, setRole] = useState<LexiaRole>(userProfile.role || 'associe');

  // Informations partagées sur le cabinet
  const [cabinetName, setCabinetName] = useState(activeCabinet.name || '');
  const [cabinetLegalForm, setCabinetLegalForm] = useState(activeCabinet.legalForm || '');
  const [cabinetBarreau, setCabinetBarreau] = useState(activeCabinet.barreau || '');
  const [cabinetAddress, setCabinetAddress] = useState(activeCabinet.address || '');
  const [cabinetPostalCode, setCabinetPostalCode] = useState(activeCabinet.postalCode || '');
  const [cabinetCity, setCabinetCity] = useState(activeCabinet.city || '');
  const [cabinetPhone, setCabinetPhone] = useState(activeCabinet.phone || '');
  const [cabinetEmail, setCabinetEmail] = useState(activeCabinet.email || '');
  const [cabinetWebsite, setCabinetWebsite] = useState(activeCabinet.website || '');
  const [cabinetSiren, setCabinetSiren] = useState(activeCabinet.siren || '');
  const [cabinetToque, setCabinetToque] = useState(activeCabinet.toque || '');
  const [cabinetAdditionalMentions, setCabinetAdditionalMentions] = useState(
    activeCabinet.additionalMentions || ''
  );
  const [cabinetLogoDataUrl, setCabinetLogoDataUrl] = useState(activeCabinet.logoDataUrl || '');

  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Resynchroniser dès que la base ou le cabinet actif change
  useEffect(() => {
    setFullName(userProfile.fullName || '');
    setProfessionalTitle(userProfile.professionalTitle || 'Maître');
    setLawyerBarreau(userProfile.barreau || '');
    setProfessionalEmail(userProfile.professionalEmail || '');
    setLawyerPhone(userProfile.phone || '');
    setLawyerAddress(userProfile.address || '');
    setLawyerToque(userProfile.toque || '');
    setDefaultDomain(userProfile.defaultDomain || 'Automatique');
    setRole(userProfile.role || 'associe');
  }, [userProfile]);

  useEffect(() => {
    setCabinetName(activeCabinet.name || '');
    setCabinetLegalForm(activeCabinet.legalForm || '');
    setCabinetBarreau(activeCabinet.barreau || '');
    setCabinetAddress(activeCabinet.address || '');
    setCabinetPostalCode(activeCabinet.postalCode || '');
    setCabinetCity(activeCabinet.city || '');
    setCabinetPhone(activeCabinet.phone || '');
    setCabinetEmail(activeCabinet.email || '');
    setCabinetWebsite(activeCabinet.website || '');
    setCabinetSiren(activeCabinet.siren || '');
    setCabinetToque(activeCabinet.toque || '');
    setCabinetAdditionalMentions(activeCabinet.additionalMentions || '');
    setCabinetLogoDataUrl(activeCabinet.logoDataUrl || '');
  }, [activeCabinet]);

  useEffect(() => {
    if (tab === 'settings' && onRefreshProfessionalIdentity) {
      void onRefreshProfessionalIdentity();
    }
  }, [tab, onRefreshProfessionalIdentity]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      notify('Format de logo accepté : PNG ou JPEG uniquement.', 'error');
      return;
    }
    if (file.size > 500 * 1024) {
      notify('Le logo dépasse 500 Ko. Veuillez utiliser une image plus légère.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setCabinetLogoDataUrl(dataUrl);
      notify('Logo chargé. Cliquez sur Enregistrer pour le sauvegarder au profil du cabinet.', 'info');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveLogo = async () => {
    setCabinetLogoDataUrl('');
    if (onDeleteCabinetLogo && activeCabinet.logoDataUrl) {
      try {
        await onDeleteCabinetLogo();
        notify('Logo du cabinet supprimé de la base de données.', 'success');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Erreur lors de la suppression du logo.',
          'error'
        );
      }
    }
  };

  const handleClearOptionalFields = () => {
    setProfessionalEmail('');
    setLawyerPhone('');
    setLawyerAddress('');
    setLawyerToque('');
    if (canEditCabinet) {
      setCabinetLegalForm('');
      setCabinetAddress('');
      setCabinetPostalCode('');
      setCabinetCity('');
      setCabinetPhone('');
      setCabinetEmail('');
      setCabinetWebsite('');
      setCabinetSiren('');
      setCabinetToque('');
      setCabinetAdditionalMentions('');
    }
    notify('Champs facultatifs vidés. Cliquez sur Enregistrer pour valider en base.', 'info');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const roleChanged = role !== userProfile.role;
    const nextFullName = fullName.trim() || userProfile.fullName;
    const nextLawyerBarreau = lawyerBarreau.trim() || userProfile.barreau || 'Barreau non précisé';

    onUpdateProfile({
      fullName: nextFullName,
      professionalTitle: professionalTitle.trim() || 'Maître',
      barreau: nextLawyerBarreau,
      professionalEmail: professionalEmail.trim() || undefined,
      phone: lawyerPhone.trim() || undefined,
      address: lawyerAddress.trim() || undefined,
      toque: lawyerToque.trim() || undefined,
      defaultDomain,
      role,
    });

    if (roleChanged) {
      await initializeCabinetSession(role);
    }

    if (onSaveProfessionalIdentity) {
      setIsSaving(true);
      try {
        await onSaveProfessionalIdentity({
          lawyerProfile: {
            fullName: nextFullName,
            professionalTitle: professionalTitle.trim() || 'Maître',
            barreau: nextLawyerBarreau,
            professionalEmail: professionalEmail.trim() || null,
            phone: lawyerPhone.trim() || null,
            address: lawyerAddress.trim() || null,
            toque: lawyerToque.trim() || null,
            defaultDomain,
          },
          ...(canEditCabinet
            ? {
                cabinetIdentity: {
                  name: cabinetName.trim() || activeCabinet.name,
                  legalForm: cabinetLegalForm.trim() || null,
                  barreau: cabinetBarreau.trim() || activeCabinet.barreau,
                  address: cabinetAddress.trim() || null,
                  postalCode: cabinetPostalCode.trim() || null,
                  city: cabinetCity.trim() || null,
                  phone: cabinetPhone.trim() || null,
                  email: cabinetEmail.trim() || null,
                  website: cabinetWebsite.trim() || null,
                  siren: cabinetSiren.trim() || null,
                  toque: cabinetToque.trim() || null,
                  logoDataUrl: cabinetLogoDataUrl.trim() || null,
                  additionalMentions: cabinetAdditionalMentions.trim() || null,
                },
              }
            : {}),
        });
        setSavedBanner(true);
        notify('Profil professionnel et identité du cabinet enregistrés en base.', 'success');
        setTimeout(() => setSavedBanner(false), 2600);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Impossible d'enregistrer le profil en base.",
          'error'
        );
      } finally {
        setIsSaving(false);
      }
    } else {
      setSavedBanner(true);
      notify('Préférences enregistrées.', 'success');
      setTimeout(() => setSavedBanner(false), 2200);
    }
  };

  const previewLawyerDisplay = formatLawyerDisplayName(professionalTitle, fullName);
  const previewPostalCity = [cabinetPostalCode.trim(), cabinetCity.trim()].filter(Boolean).join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#243149] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-400">
            Préférences, identité professionnelle & espace cabinet
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            {tab === 'settings'
              ? 'Informations professionnelles et identité du cabinet'
              : 'Gestion du compte, Sécurité & RGPD'}
          </h1>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] p-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'settings'
                ? 'bg-blue-600 text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Identité professionnelle</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'account'
                ? 'bg-blue-600 text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Cabinets, Sécurité & RGPD</span>
          </button>
        </div>
      </div>

      {tab === 'settings' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="space-y-6 rounded-2xl border border-[#243149] bg-[#121A2B] p-6 lg:col-span-8"
          >
            {/* SOUS-SECTION 1 : INFORMATIONS SUR L'AVOCAT */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <UserCircle2 className="h-4 w-4 text-blue-400" />
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">
                    Informations sur l’avocat
                  </h2>
                </div>
                <span className="text-[11px] text-[#94A3B8]">
                  Propres à votre compte utilisateur
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="prof-title" className="block text-xs font-medium text-[#CBD5E1]">
                    Titre professionnel
                  </label>
                  <input
                    id="prof-title"
                    type="text"
                    value={professionalTitle}
                    onChange={(e) => setProfessionalTitle(e.target.value)}
                    placeholder="Maître"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="prof-name" className="block text-xs font-medium text-[#CBD5E1]">
                    Nom et prénom
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Camille Delacroix"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="prof-barreau" className="block text-xs font-medium text-[#CBD5E1]">
                    Barreau d’inscription
                  </label>
                  <input
                    id="prof-barreau"
                    type="text"
                    value={lawyerBarreau}
                    onChange={(e) => setLawyerBarreau(e.target.value)}
                    placeholder="Barreau de Paris"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prof-email" className="block text-xs font-medium text-[#CBD5E1]">
                    Adresse e-mail professionnelle
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    value={professionalEmail}
                    onChange={(e) => setProfessionalEmail(e.target.value)}
                    placeholder="avocat@cabinet.fr"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-medium text-[#CBD5E1]">
                    Téléphone professionnel
                  </label>
                  <input
                    id="prof-phone"
                    type="text"
                    value={lawyerPhone}
                    onChange={(e) => setLawyerPhone(e.target.value)}
                    placeholder="01 42 00 00 00"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prof-toque" className="block text-xs font-medium text-[#CBD5E1]">
                    Numéro de toque (avocat)
                  </label>
                  <input
                    id="prof-toque"
                    type="text"
                    value={lawyerToque}
                    onChange={(e) => setLawyerToque(e.target.value)}
                    placeholder="Facultatif (ex. P 0420)"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prof-domain" className="block text-xs font-medium text-[#CBD5E1]">
                    Domaine par défaut
                  </label>
                  <select
                    id="prof-domain"
                    value={defaultDomain}
                    onChange={(e) => setDefaultDomain(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  >
                    <option value="Automatique">Automatique (multi-branches)</option>
                    {FRENCH_LEGAL_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="prof-address" className="block text-xs font-medium text-[#CBD5E1]">
                    Adresse professionnelle (si distincte du cabinet)
                  </label>
                  <input
                    id="prof-address"
                    type="text"
                    value={lawyerAddress}
                    onChange={(e) => setLawyerAddress(e.target.value)}
                    placeholder="Facultatif"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prof-role" className="block text-xs font-medium text-[#CBD5E1]">
                    Rôle dans le cabinet (RBAC)
                  </label>
                  <select
                    id="prof-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as LexiaRole)}
                    disabled={authSession?.authMode === 'password_protected'}
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* SOUS-SECTION 2 : INFORMATIONS SUR LE CABINET */}
            <section className="space-y-4 border-t border-[#243149] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-amber-400" />
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">
                    Informations sur le cabinet
                  </h2>
                </div>
                {canEditCabinet ? (
                  <span className="text-[11px] text-[#94A3B8]">
                    Partagées avec les membres du cabinet « {activeCabinet.name} »
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <Lock className="h-3 w-3" />
                    Lecture seule (modification réservée aux associés)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="cab-name" className="block text-xs font-medium text-[#CBD5E1]">
                    Nom du cabinet
                  </label>
                  <input
                    id="cab-name"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetName}
                    onChange={(e) => setCabinetName(e.target.value)}
                    placeholder="Cabinet Delacroix & Associés"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="cab-form" className="block text-xs font-medium text-[#CBD5E1]">
                    Forme juridique
                  </label>
                  <select
                    id="cab-form"
                    disabled={!canEditCabinet}
                    value={cabinetLegalForm}
                    onChange={(e) => setCabinetLegalForm(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  >
                    <option value="">Non précisée</option>
                    {LEGAL_FORMS.filter(Boolean).map((lf) => (
                      <option key={lf} value={lf}>
                        {lf}
                      </option>
                    ))}
                    {cabinetLegalForm && !LEGAL_FORMS.includes(cabinetLegalForm) && (
                      <option value={cabinetLegalForm}>{cabinetLegalForm}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cab-barreau" className="block text-xs font-medium text-[#CBD5E1]">
                    Barreau du cabinet
                  </label>
                  <input
                    id="cab-barreau"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetBarreau}
                    onChange={(e) => setCabinetBarreau(e.target.value)}
                    placeholder="Barreau de Paris"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="cab-address" className="block text-xs font-medium text-[#CBD5E1]">
                    Adresse complète
                  </label>
                  <input
                    id="cab-address"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetAddress}
                    onChange={(e) => setCabinetAddress(e.target.value)}
                    placeholder="12, rue de la Paix"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="cab-cp" className="block text-xs font-medium text-[#CBD5E1]">
                    Code postal
                  </label>
                  <input
                    id="cab-cp"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetPostalCode}
                    onChange={(e) => setCabinetPostalCode(e.target.value)}
                    placeholder="75002"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cab-city" className="block text-xs font-medium text-[#CBD5E1]">
                    Ville
                  </label>
                  <input
                    id="cab-city"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetCity}
                    onChange={(e) => setCabinetCity(e.target.value)}
                    placeholder="Paris"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="cab-phone" className="block text-xs font-medium text-[#CBD5E1]">
                    Téléphone du cabinet
                  </label>
                  <input
                    id="cab-phone"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetPhone}
                    onChange={(e) => setCabinetPhone(e.target.value)}
                    placeholder="01 42 68 50 00"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="cab-email" className="block text-xs font-medium text-[#CBD5E1]">
                    E-mail du cabinet
                  </label>
                  <input
                    id="cab-email"
                    type="email"
                    disabled={!canEditCabinet}
                    value={cabinetEmail}
                    onChange={(e) => setCabinetEmail(e.target.value)}
                    placeholder="contact@cabinet.fr"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="cab-website" className="block text-xs font-medium text-[#CBD5E1]">
                    Site internet
                  </label>
                  <input
                    id="cab-website"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetWebsite}
                    onChange={(e) => setCabinetWebsite(e.target.value)}
                    placeholder="https://www.cabinet.fr"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cab-siren" className="block text-xs font-medium text-[#CBD5E1]">
                    Numéro SIREN / SIRET
                  </label>
                  <input
                    id="cab-siren"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetSiren}
                    onChange={(e) => setCabinetSiren(e.target.value)}
                    placeholder="Facultatif (9 ou 14 chiffres)"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label htmlFor="cab-toque" className="block text-xs font-medium text-[#CBD5E1]">
                    Numéro de toque (cabinet)
                  </label>
                  <input
                    id="cab-toque"
                    type="text"
                    disabled={!canEditCabinet}
                    value={cabinetToque}
                    onChange={(e) => setCabinetToque(e.target.value)}
                    placeholder="Facultatif (ex. P 0420)"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cab-mentions" className="block text-xs font-medium text-[#CBD5E1]">
                  Mentions professionnelles facultatives
                </label>
                <textarea
                  id="cab-mentions"
                  rows={2}
                  disabled={!canEditCabinet}
                  value={cabinetAdditionalMentions}
                  onChange={(e) => setCabinetAdditionalMentions(e.target.value)}
                  placeholder="Ex. Membre d'une association agréée · TVA FR... · Médiateur de la consommation du CNB"
                  className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* LOGO DU CABINET */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#243149]/80 pt-4">
                <div className="flex items-center gap-3">
                  {cabinetLogoDataUrl ? (
                    <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border border-[#243149] bg-white p-1.5">
                      <img
                        src={cabinetLogoDataUrl}
                        alt="Logo du cabinet"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-[#243149] bg-[#0D1220] text-[#64748B]">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-medium text-[#F1F5F9]">Logo du cabinet</p>
                    <p className="text-[11px] text-[#94A3B8]">
                      PNG ou JPEG (max 500 Ko) · Intégré automatiquement dans vos courriers PDF
                    </p>
                  </div>
                </div>

                {canEditCabinet && (
                  <div className="flex items-center gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 whitespace-nowrap"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-blue-400" />
                      <span>{cabinetLogoDataUrl ? 'Remplacer le logo' : 'Importer un logo'}</span>
                    </button>
                    {cabinetLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveLogo()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* BARRE DE SAUVEGARDE BASE DE DONNÉES */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#243149] pt-4">
              {savedBanner ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                  <Check className="h-3.5 w-3.5" />
                  Profil professionnel enregistré en base PostgreSQL
                </span>
              ) : (
                <span className="text-xs text-[#94A3B8]">
                  Persistant en base PostgreSQL · Cloisonné par cabinet ({activeCabinet.id})
                </span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearOptionalFields}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-slate-500 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Effacer champs facultatifs</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{isSaving ? 'Enregistrement...' : 'Enregistrer'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* COLONNE DROITE : APERÇU EN-TÊTE COURRIER & ISOLATION CABINET */}
          <aside className="space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Aperçu sur vos courriers PDF
                </h2>
                <span className="text-[11px] font-mono text-blue-400">A4 Auto</span>
              </div>

              <div className="rounded-xl bg-white p-4 text-slate-800 shadow-inner space-y-2">
                {cabinetLogoDataUrl && (
                  <img
                    src={cabinetLogoDataUrl}
                    alt="Aperçu logo"
                    className="h-9 w-auto object-contain"
                  />
                )}
                <p className="text-xs font-bold uppercase tracking-wide text-slate-900">
                  {cabinetName || '[Nom du cabinet]'}
                  {cabinetLegalForm ? ` — ${cabinetLegalForm}` : ''}
                </p>
                <p className="text-[11px] font-medium text-amber-700">
                  {cabinetBarreau || '[Barreau]'}
                </p>
                {cabinetAddress && <p className="text-[10px] text-slate-500">{cabinetAddress}</p>}
                {previewPostalCity && (
                  <p className="text-[10px] text-slate-500">{previewPostalCity}</p>
                )}
                {(cabinetPhone || cabinetEmail) && (
                  <p className="text-[10px] text-slate-500">
                    {[cabinetPhone ? `Tél. : ${cabinetPhone}` : null, cabinetEmail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {cabinetWebsite && <p className="text-[10px] text-slate-500">{cabinetWebsite}</p>}
                {(cabinetToque || cabinetSiren) && (
                  <p className="text-[10px] text-slate-500">
                    {[
                      cabinetToque ? `Toque : ${cabinetToque}` : null,
                      cabinetSiren ? `SIREN : ${cabinetSiren}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}

                <div className="border-t border-slate-200 pt-2 text-right">
                  <p className="text-[11px] font-bold text-slate-900">{previewLawyerDisplay}</p>
                  <p className="text-[10px] text-slate-500">{lawyerBarreau || cabinetBarreau}</p>
                  {(lawyerPhone || professionalEmail || lawyerToque) && (
                    <p className="text-[9.5px] text-slate-400">
                      {[lawyerPhone, professionalEmail, lawyerToque ? `Toque ${lawyerToque}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                {cabinetAdditionalMentions && (
                  <p className="border-t border-slate-100 pt-1.5 text-[9px] text-slate-400">
                    {cabinetAdditionalMentions}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-5 text-xs leading-relaxed text-[#94A3B8]">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Cabinet actif & Cloisonnement
              </h2>
              <div className="border-t border-[#243149] pt-3 space-y-1">
                <p className="font-semibold text-[#F8FAFC]">{activeCabinet.name}</p>
                <p>{activeCabinet.barreau}</p>
                <p className="pt-1 font-mono text-[11px] text-blue-400 tabular-nums">
                  {cases.length} dossier(s) · Session {authSession ? authSession.role : 'en attente'}
                </p>
              </div>
              <p>
                Les coordonnées du cabinet sont partagées entre ses membres, tandis que vos
                coordonnées d’avocat restent liées à votre compte. Aucun autre cabinet n’a accès à
                ces informations.
              </p>
              <button
                type="button"
                onClick={() => setTab('account')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline"
              >
                Gérer les espaces cabinets, sécurité, audit & RGPD →
              </button>
            </div>
          </aside>
        </div>
      ) : (
        <ArchitectureView
          cabinets={cabinets}
          activeCabinet={activeCabinet}
          cases={cases}
          userProfile={userProfile}
          authSession={authSession}
          onSwitchCabinet={onSwitchCabinet}
          onCreateCabinet={onCreateCabinet}
          onPurgeActiveCabinet={onPurgeActiveCabinet}
        />
      )}
    </div>
  );
};

