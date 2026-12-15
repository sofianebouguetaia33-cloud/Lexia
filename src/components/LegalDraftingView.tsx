import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileDown,
  FilePenLine,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Mail,
  Pencil,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { FRENCH_LEGAL_DOMAINS } from '../data/legalDomains';
import { generateLegalDraft, LexiaApiError } from '../services/lexiaApi';
import type {
  CabinetWorkspace,
  DraftDocumentType,
  LegalCase,
  LegalDraftResult,
  LetterMetadata,
  ProfessionalIdentityBundle,
  ProfessionalIdentityUpdatePayload,
  ProfessionalLetterHeader,
  TechnicalLevel,
  UserProfile,
} from '../types/lexia';
import {
  downloadLetterPdf,
  formatLawyerDisplayName,
  getLetterPdfBlob,
} from '../utils/frenchLegalPdf';
import { MarkdownText } from './MarkdownText';
import { LegalAlertBox } from './ui/LegalBlocks';
import { LiveProcessingStatus, PerformanceLine } from './ui/PerformanceLine';
import { useToast } from './ui/ToastProvider';

interface LegalDraftingViewProps {
  cases: LegalCase[];
  initialCaseId?: string;
  initialDocType?: DraftDocumentType;
  activeCabinet?: CabinetWorkspace;
  userProfile?: UserProfile;
  canEditCabinet?: boolean;
  onSaveProfessionalIdentity?: (
    payload: ProfessionalIdentityUpdatePayload
  ) => Promise<ProfessionalIdentityBundle>;
  onOpenSettings?: () => void;
  onDraftGenerated?: (caseId: string, title: string) => void;
  onSaveLetterToCase?: (caseId: string, file: File, extractedText?: string) => Promise<void>;
}

const LETTER_DOC_TYPES: Array<{ value: DraftDocumentType; label: string; hint: string }> = [
  {
    value: 'courrier_ouverture_dossier',
    label: "Courrier d'ouverture de dossier client",
    hint: "Lettre d'accueil client : confirmation d'intervention, convention/honoraires à compléter et feuilles de route.",
  },
  {
    value: 'courrier_confirmation_prise_en_charge',
    label: 'Confirmation de prise en charge',
    hint: 'Confirmation formelle de mandat, représentation et premières diligences engagées.',
  },
  {
    value: 'courrier_demande_pieces',
    label: 'Demande de pièces justificatives',
    hint: 'Liste précise et hiérarchisée des pièces attendues du client pour constituer le dossier.',
  },
  {
    value: 'courrier_accuse_reception',
    label: 'Accusé de réception',
    hint: 'Accusé de réception officiel de pièces, correspondances ou notifications.',
  },
  {
    value: 'courrier_suivi_procedure',
    label: 'Courrier de suivi de procédure',
    hint: 'Point d’étape clair sur l’avancement de l’instance, audiences et prochaines échéances.',
  },
  {
    value: 'courrier_reponse_client',
    label: 'Réponse à un client',
    hint: 'Réponse pédagogique et juridiquement sécurisée aux questions posées par le client.',
  },
  {
    value: 'courrier_mise_en_demeure',
    label: 'Mise en demeure',
    hint: 'Lettre formelle (LRAR) valant interpellation et mise en demeure avant action judiciaire.',
  },
  {
    value: 'courrier_confrere',
    label: 'Courrier adressé à un confrère',
    hint: 'Correspondance confraternelle (officielle ou sous réserve de confidentialité) au Barreau.',
  },
  {
    value: 'courrier_administration',
    label: 'Courrier adressé à une administration',
    hint: 'Saisine, demande de communication, recours gracieux ou observations administratives.',
  },
  {
    value: 'courrier_transmission_documents',
    label: 'Courrier de transmission de documents',
    hint: 'Bordereau ou lettre d’accompagnement lors de l’envoi d’actes, pièces ou copies.',
  },
  {
    value: 'courrier_cloture_dossier',
    label: 'Courrier de clôture de dossier',
    hint: 'Fin de mission, restitution des pièces originales, solde et conservation des archives.',
  },
  {
    value: 'courrier_personnalise',
    label: 'Courrier entièrement personnalisé',
    hint: 'Correspondance sur mesure rédigée selon vos instructions libres.',
  },
];

const GENERAL_ACT_DOC_TYPES: Array<{ value: DraftDocumentType; label: string; hint: string }> = [
  {
    value: 'conclusions_acte',
    label: 'Projet de conclusions / Acte',
    hint: 'Assignation, conclusions récapitulatives, requête ou mémoire.',
  },
  {
    value: 'consultation_note',
    label: 'Note juridique / Consultation',
    hint: 'Note d’analyse et consultation préparatoire structurée pour le client ou le cabinet.',
  },
  {
    value: 'synthese_dossier',
    label: 'Synthèse de dossier',
    hint: 'Note exécutive de reprise de dossier, enjeux, chronologie et prochaines étapes.',
  },
  {
    value: 'compte_rendu_entretien',
    label: 'Compte rendu juridique',
    hint: 'Synthèse d’audience, de rendez-vous client ou de réunion d’expertise.',
  },
  {
    value: 'projet_contrat_clause',
    label: 'Projet de contrat ou clause',
    hint: 'Protocole transactionnel, avenant, clause spécifique ou convention.',
  },
  {
    value: 'courrier_professionnel',
    label: 'Courrier professionnel (générique)',
    hint: 'Lettre officielle à un client, un confrère, un tiers ou un partenaire.',
  },
  {
    value: 'courrier_reponse',
    label: 'Courrier de réponse (générique)',
    hint: 'Réponse structurée à une réclamation, mise en demeure ou correspondance adverse.',
  },
  {
    value: 'courrier_administratif',
    label: 'Courrier administratif / Recours',
    hint: 'Recours gracieux/hiérarchique, demande préalable ou observation à l’administration.',
  },
];

const ALL_DOC_TYPES = [...LETTER_DOC_TYPES, ...GENERAL_ACT_DOC_TYPES];

const TECHNICAL_LEVELS: Array<{ value: TechnicalLevel; label: string }> = [
  { value: 'client_pedagogique', label: 'Accessible / Client' },
  { value: 'professionnel_cabinet', label: 'Professionnel / Cabinet' },
  { value: 'juridictionnel_technique', label: 'Contentieux / Juridictionnel' },
];

const TRANSMISSION_MODES = [
  'Lettre simple',
  'Lettre recommandée avec AR',
  'Courriel officiel / RPVA',
  'Courrier confidentiel entre avocats',
  'Remise en main propre',
];

function extractCaseClientName(legalCase: LegalCase | null): string {
  if (!legalCase) return '';
  for (const doc of legalCase.documents) {
    const match = doc.extractedText.match(/Cliente?\s*:\s*([^\n|]+)/i);
    if (match?.[1]) {
      const val = match[1].trim();
      if (val && !val.includes('[À COMPLÉTER')) return val;
    }
  }
  return '';
}

function extractCaseClientAddress(legalCase: LegalCase | null): string {
  if (!legalCase) return '';
  for (const doc of legalCase.documents) {
    const match = doc.extractedText.match(/Adresse\s+(?:de\s+la\s+)?cliente?\s*:\s*([^\n|]+)/i);
    if (match?.[1]) {
      const val = match[1].trim();
      if (val && !val.includes('[À COMPLÉTER')) return val;
    }
  }
  return '';
}

function isPlaceholder(val?: string): boolean {
  return !val || !val.trim() || val.includes('[À COMPLÉTER');
}

function highlightPlaceholders(text: string): React.ReactNode {
  const parts = text.split(/(\[À COMPLÉTER[^\]]*\])/g);
  return parts.map((part, idx) =>
    part.startsWith('[À COMPLÉTER') ? (
      <span
        key={idx}
        className="rounded bg-amber-200/80 px-1 py-0.5 font-mono text-[11px] font-semibold text-amber-950"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const LegalDraftingView: React.FC<LegalDraftingViewProps> = ({
  cases,
  initialCaseId = '',
  initialDocType = 'courrier_ouverture_dossier',
  activeCabinet,
  userProfile,
  canEditCabinet = true,
  onSaveProfessionalIdentity,
  onOpenSettings,
  onDraftGenerated,
  onSaveLetterToCase,
}) => {
  const { notify } = useToast();
  const [documentType, setDocumentType] = useState<DraftDocumentType>(initialDocType);
  const [technicalLevel, setTechnicalLevel] = useState<TechnicalLevel>('professionnel_cabinet');
  const [selectedCaseId, setSelectedCaseId] = useState<string>(initialCaseId);
  const [selectedDomain, setSelectedDomain] = useState<string>('auto');
  const [instructions, setInstructions] = useState('');

  const isLetterType = documentType.startsWith('courrier_');

  // Métadonnées du courrier préremplies depuis le profil professionnel persistant & le dossier
  const [showLetterSettings, setShowLetterSettings] = useState<boolean>(false);
  const [isSavingProfileInline, setIsSavingProfileInline] = useState<boolean>(false);
  const [letterMeta, setLetterMeta] = useState<LetterMetadata>(() => ({
    cabinetName: activeCabinet?.name || '',
    cabinetLegalForm: activeCabinet?.legalForm || '',
    cabinetBarreau: activeCabinet?.barreau || userProfile?.barreau || '',
    cabinetAddress: activeCabinet?.address || '',
    cabinetPostalCode: activeCabinet?.postalCode || '',
    cabinetCity: activeCabinet?.city || '',
    cabinetPhone: activeCabinet?.phone || '',
    cabinetEmail: activeCabinet?.email || '',
    cabinetWebsite: activeCabinet?.website || '',
    cabinetSiren: activeCabinet?.siren || '',
    cabinetToque: activeCabinet?.toque || '',
    cabinetAdditionalMentions: activeCabinet?.additionalMentions || '',
    logoDataUrl: activeCabinet?.logoDataUrl || '',
    lawyerName: userProfile?.fullName || '',
    lawyerTitle: userProfile?.professionalTitle || 'Maître',
    lawyerBarreau: userProfile?.barreau || activeCabinet?.barreau || '',
    lawyerPhone: userProfile?.phone || '',
    lawyerEmail: userProfile?.professionalEmail || '',
    lawyerAddress: userProfile?.address || '',
    lawyerToque: userProfile?.toque || '',
    clientName: '',
    caseReference: '',
    recipientName: '',
    recipientQuality: '',
    recipientAddress: '',
    letterCity: activeCabinet?.city || '',
    letterDate: new Date().toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    letterSubject: '',
    transmissionMode: 'Lettre simple',
  }));

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingToCase, setIsSavingToCase] = useState(false);
  const [progressStatus, setProgressStatus] = useState<{ label: string; elapsedMs?: number } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<LegalDraftResult | null>(null);

  // États d'édition fidèle post-génération
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [editedTitle, setEditedTitle] = useState('');
  const [editedContent, setEditedContent] = useState('');
  const [editedHeader, setEditedHeader] = useState<ProfessionalLetterHeader | null>(null);
  const [enclosuresText, setEnclosuresText] = useState('');
  const [copied, setCopied] = useState(false);

  const isSubmittingRef = useRef(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const selectedCase = cases.find((c) => c.id === selectedCaseId) || null;

  // Resynchroniser les coordonnées du cabinet & de l'avocat dès qu'elles changent en base ou changement de cabinet
  useEffect(() => {
    setLetterMeta((prev) => ({
      ...prev,
      cabinetName: activeCabinet?.name || '',
      cabinetLegalForm: activeCabinet?.legalForm || '',
      cabinetBarreau: activeCabinet?.barreau || userProfile?.barreau || '',
      cabinetAddress: activeCabinet?.address || '',
      cabinetPostalCode: activeCabinet?.postalCode || '',
      cabinetCity: activeCabinet?.city || '',
      cabinetPhone: activeCabinet?.phone || '',
      cabinetEmail: activeCabinet?.email || '',
      cabinetWebsite: activeCabinet?.website || '',
      cabinetSiren: activeCabinet?.siren || '',
      cabinetToque: activeCabinet?.toque || '',
      cabinetAdditionalMentions: activeCabinet?.additionalMentions || '',
      logoDataUrl: activeCabinet?.logoDataUrl || '',
      lawyerName: userProfile?.fullName || '',
      lawyerTitle: userProfile?.professionalTitle || 'Maître',
      lawyerBarreau: userProfile?.barreau || activeCabinet?.barreau || '',
      lawyerPhone: userProfile?.phone || '',
      lawyerEmail: userProfile?.professionalEmail || '',
      lawyerAddress: userProfile?.address || '',
      lawyerToque: userProfile?.toque || '',
      letterCity: activeCabinet?.city || prev.letterCity || '',
    }));
  }, [activeCabinet, userProfile]);

  // Synchroniser les données du dossier sélectionné (sans rien inventer)
  useEffect(() => {
    if (!selectedCase) return;
    const detectedClient = extractCaseClientName(selectedCase);
    const detectedAddress = extractCaseClientAddress(selectedCase);
    setLetterMeta((prev) => ({
      ...prev,
      caseReference: selectedCase.reference,
      clientName: detectedClient || prev.clientName || '',
      recipientName:
        documentType === 'courrier_ouverture_dossier' && detectedClient && !prev.recipientName
          ? detectedClient
          : prev.recipientName,
      recipientAddress: detectedAddress || prev.recipientAddress || '',
    }));
  }, [selectedCase?.id, documentType]);

  const missingProfileFields: string[] = [];
  if (isPlaceholder(letterMeta.cabinetName)) missingProfileFields.push('Nom du cabinet');
  if (isPlaceholder(letterMeta.cabinetAddress)) missingProfileFields.push('Adresse du cabinet');
  if (isPlaceholder(letterMeta.cabinetPostalCode) || isPlaceholder(letterMeta.cabinetCity)) {
    missingProfileFields.push('Code postal / Ville');
  }
  if (isPlaceholder(letterMeta.cabinetPhone) && isPlaceholder(letterMeta.cabinetEmail)) {
    missingProfileFields.push('Téléphone ou e-mail du cabinet');
  }
  if (isPlaceholder(letterMeta.lawyerName)) missingProfileFields.push('Nom de l’avocat');

  const handleSaveMetaToProfile = async (source: 'meta' | 'header') => {
    if (!onSaveProfessionalIdentity || isSavingProfileInline) return;
    setIsSavingProfileInline(true);
    try {
      const srcHeader = source === 'header' && editedHeader ? editedHeader : null;
      const lawyerPayload = {
        fullName: (srcHeader?.lawyerName || letterMeta.lawyerName || '').trim() || undefined,
        professionalTitle:
          (srcHeader?.lawyerTitle || letterMeta.lawyerTitle || '').trim() || 'Maître',
        barreau: (srcHeader?.lawyerBarreau || letterMeta.lawyerBarreau || '').trim() || undefined,
        professionalEmail: (srcHeader?.lawyerEmail || letterMeta.lawyerEmail || '').trim() || null,
        phone: (srcHeader?.lawyerPhone || letterMeta.lawyerPhone || '').trim() || null,
        address: (srcHeader?.lawyerAddress || letterMeta.lawyerAddress || '').trim() || null,
        toque: (srcHeader?.lawyerToque || letterMeta.lawyerToque || '').trim() || null,
      };
      const cabinetPayload = canEditCabinet
        ? {
            name: (srcHeader?.cabinetName || letterMeta.cabinetName || '').trim() || undefined,
            legalForm:
              (srcHeader?.cabinetLegalForm || letterMeta.cabinetLegalForm || '').trim() || null,
            barreau:
              (srcHeader?.cabinetBarreau || letterMeta.cabinetBarreau || '').trim() || undefined,
            address: (srcHeader?.cabinetAddress || letterMeta.cabinetAddress || '').trim() || null,
            postalCode:
              (srcHeader?.cabinetPostalCode || letterMeta.cabinetPostalCode || '').trim() || null,
            city: (srcHeader?.cabinetCity || letterMeta.cabinetCity || '').trim() || null,
            phone: (srcHeader?.cabinetPhone || letterMeta.cabinetPhone || '').trim() || null,
            email: (srcHeader?.cabinetEmail || letterMeta.cabinetEmail || '').trim() || null,
            website: (srcHeader?.cabinetWebsite || letterMeta.cabinetWebsite || '').trim() || null,
            siren: (srcHeader?.cabinetSiren || letterMeta.cabinetSiren || '').trim() || null,
            toque: (srcHeader?.cabinetToque || letterMeta.cabinetToque || '').trim() || null,
            logoDataUrl: (srcHeader?.logoDataUrl || letterMeta.logoDataUrl || '').trim() || null,
            additionalMentions:
              (srcHeader?.cabinetAdditionalMentions || letterMeta.cabinetAdditionalMentions || '').trim() ||
              null,
          }
        : undefined;

      await onSaveProfessionalIdentity({
        lawyerProfile: lawyerPayload,
        cabinetIdentity: cabinetPayload,
      });
      notify(
        canEditCabinet
          ? 'Coordonnées enregistrées dans votre profil permanent et celui du cabinet.'
          : 'Vos coordonnées personnelles d’avocat ont été enregistrées (profil cabinet réservé aux associés).',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Impossible d'enregistrer dans le profil permanent.",
        'error'
      );
    } finally {
      setIsSavingProfileInline(false);
    }
  };

  const activeTitle = draft ? editedTitle || draft.title : '';
  const activeContent = draft ? editedContent || draft.draftContent : '';

  const buildEffectiveHeader = (): ProfessionalLetterHeader => {
    const base = editedHeader || draft?.letterHeader;
    const enclosures = enclosuresText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const rawLawyerName = base?.lawyerName || letterMeta.lawyerName || '';
    const lawyerTitle = base?.lawyerTitle || letterMeta.lawyerTitle || 'Maître';

    return {
      cabinetName:
        base?.cabinetName || letterMeta.cabinetName || '[À COMPLÉTER : Nom du cabinet]',
      cabinetLegalForm: base?.cabinetLegalForm ?? letterMeta.cabinetLegalForm,
      cabinetBarreau:
        base?.cabinetBarreau || letterMeta.cabinetBarreau || '[À COMPLÉTER : Barreau]',
      cabinetAddress: base?.cabinetAddress ?? letterMeta.cabinetAddress,
      cabinetPostalCode: base?.cabinetPostalCode ?? letterMeta.cabinetPostalCode,
      cabinetCity: base?.cabinetCity ?? letterMeta.cabinetCity,
      cabinetPhone: base?.cabinetPhone ?? letterMeta.cabinetPhone,
      cabinetEmail: base?.cabinetEmail ?? letterMeta.cabinetEmail,
      cabinetWebsite: base?.cabinetWebsite ?? letterMeta.cabinetWebsite,
      cabinetSiren: base?.cabinetSiren ?? letterMeta.cabinetSiren,
      cabinetToque: base?.cabinetToque ?? letterMeta.cabinetToque,
      cabinetAdditionalMentions:
        base?.cabinetAdditionalMentions ?? letterMeta.cabinetAdditionalMentions,
      logoDataUrl: base?.logoDataUrl ?? letterMeta.logoDataUrl,
      lawyerName: rawLawyerName
        ? formatLawyerDisplayName(lawyerTitle, rawLawyerName)
        : '[À COMPLÉTER : Nom de l’avocat]',
      lawyerTitle,
      lawyerBarreau:
        base?.lawyerBarreau || letterMeta.lawyerBarreau || '[À COMPLÉTER : Barreau]',
      lawyerPhone: base?.lawyerPhone ?? letterMeta.lawyerPhone,
      lawyerEmail: base?.lawyerEmail ?? letterMeta.lawyerEmail,
      lawyerAddress: base?.lawyerAddress ?? letterMeta.lawyerAddress,
      lawyerToque: base?.lawyerToque ?? letterMeta.lawyerToque,
      clientName: base?.clientName || letterMeta.clientName || '[À COMPLÉTER : Nom du client]',
      caseReference:
        base?.caseReference ||
        letterMeta.caseReference ||
        selectedCase?.reference ||
        '[À COMPLÉTER : Réf. dossier]',
      caseTitle: base?.caseTitle || selectedCase?.title,
      recipientName:
        base?.recipientName || letterMeta.recipientName || '[À COMPLÉTER : Destinataire]',
      recipientQuality: base?.recipientQuality ?? letterMeta.recipientQuality,
      recipientAddress:
        base?.recipientAddress ||
        letterMeta.recipientAddress ||
        '[À COMPLÉTER : Adresse du destinataire]',
      letterDate:
        base?.letterDate ||
        letterMeta.letterDate ||
        new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
      letterCity:
        base?.letterCity ||
        letterMeta.letterCity ||
        letterMeta.cabinetCity ||
        '[À COMPLÉTER : Ville]',
      letterSubject: base?.letterSubject || letterMeta.letterSubject || activeTitle,
      ourReference:
        base?.ourReference ||
        letterMeta.caseReference ||
        selectedCase?.reference ||
        '[À COMPLÉTER : Référence]',
      yourReference: base?.yourReference,
      transmissionMode: base?.transmissionMode || letterMeta.transmissionMode || 'Lettre simple',
      politeFormula: base?.politeFormula,
      enclosures,
    };
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/png') && !file.type.startsWith('image/jpeg')) {
      notify('Format accepté pour le logo : PNG ou JPEG.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setLetterMeta((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      if (editedHeader) {
        setEditedHeader((prev) => (prev ? { ...prev, logoDataUrl: dataUrl } : prev));
      }
      notify('Logo du cabinet importé pour l’en-tête et le PDF.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmittingRef.current || isGenerating || (!instructions.trim() && !selectedCase)) {
      return;
    }
    isSubmittingRef.current = true;
    setError(null);
    setIsGenerating(true);
    setProgressStatus({ label: 'Préparation du projet rédactionnel...' });

    try {
      const result = await generateLegalDraft(
        {
          documentType,
          technicalLevel,
          selectedDomain: selectedDomain === 'auto' ? selectedCase?.domain : selectedDomain,
          instructions: instructions.trim(),
          legalCase: selectedCase,
          letterMetadata: isLetterType ? letterMeta : undefined,
        },
        {
          onProgress: (evt) => setProgressStatus({ label: evt.label, elapsedMs: evt.elapsedMs }),
        }
      );

      setDraft(result);
      setEditedTitle(result.title);
      setEditedContent(result.draftContent);

      if (isLetterType) {
        const mergedHeader: ProfessionalLetterHeader = {
          cabinetName:
            letterMeta.cabinetName ||
            result.letterHeader?.cabinetName ||
            '[À COMPLÉTER : Nom du cabinet]',
          cabinetLegalForm: letterMeta.cabinetLegalForm || result.letterHeader?.cabinetLegalForm || '',
          cabinetBarreau:
            letterMeta.cabinetBarreau ||
            result.letterHeader?.cabinetBarreau ||
            '[À COMPLÉTER : Barreau]',
          cabinetAddress: letterMeta.cabinetAddress || result.letterHeader?.cabinetAddress || '',
          cabinetPostalCode:
            letterMeta.cabinetPostalCode || result.letterHeader?.cabinetPostalCode || '',
          cabinetCity: letterMeta.cabinetCity || result.letterHeader?.cabinetCity || '',
          cabinetPhone: letterMeta.cabinetPhone || result.letterHeader?.cabinetPhone || '',
          cabinetEmail: letterMeta.cabinetEmail || result.letterHeader?.cabinetEmail || '',
          cabinetWebsite: letterMeta.cabinetWebsite || result.letterHeader?.cabinetWebsite || '',
          cabinetSiren: letterMeta.cabinetSiren || result.letterHeader?.cabinetSiren || '',
          cabinetToque: letterMeta.cabinetToque || result.letterHeader?.cabinetToque || '',
          cabinetAdditionalMentions:
            letterMeta.cabinetAdditionalMentions ||
            result.letterHeader?.cabinetAdditionalMentions ||
            '',
          logoDataUrl: letterMeta.logoDataUrl || '',
          lawyerName: letterMeta.lawyerName
            ? formatLawyerDisplayName(letterMeta.lawyerTitle, letterMeta.lawyerName)
            : result.letterHeader?.lawyerName || '[À COMPLÉTER : Nom de l’avocat]',
          lawyerTitle: letterMeta.lawyerTitle || result.letterHeader?.lawyerTitle || 'Maître',
          lawyerBarreau:
            letterMeta.lawyerBarreau ||
            result.letterHeader?.lawyerBarreau ||
            letterMeta.cabinetBarreau ||
            '[À COMPLÉTER : Barreau]',
          lawyerPhone: letterMeta.lawyerPhone || '',
          lawyerEmail: letterMeta.lawyerEmail || '',
          lawyerAddress: letterMeta.lawyerAddress || '',
          lawyerToque: letterMeta.lawyerToque || '',
          clientName:
            letterMeta.clientName ||
            result.letterHeader?.clientName ||
            '[À COMPLÉTER : Nom du client]',
          caseReference:
            letterMeta.caseReference ||
            selectedCase?.reference ||
            result.letterHeader?.caseReference ||
            '[À COMPLÉTER : Réf. dossier]',
          caseTitle: result.letterHeader?.caseTitle || selectedCase?.title,
          recipientName:
            letterMeta.recipientName ||
            result.letterHeader?.recipientName ||
            '[À COMPLÉTER : Destinataire]',
          recipientQuality:
            letterMeta.recipientQuality || result.letterHeader?.recipientQuality || '',
          recipientAddress:
            letterMeta.recipientAddress ||
            result.letterHeader?.recipientAddress ||
            '[À COMPLÉTER : Adresse du destinataire]',
          letterDate:
            letterMeta.letterDate ||
            result.letterHeader?.letterDate ||
            new Date().toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
          letterCity:
            letterMeta.letterCity ||
            letterMeta.cabinetCity ||
            result.letterHeader?.letterCity ||
            '[À COMPLÉTER : Ville]',
          letterSubject:
            letterMeta.letterSubject || result.letterHeader?.letterSubject || result.title,
          ourReference:
            result.letterHeader?.ourReference ||
            letterMeta.caseReference ||
            selectedCase?.reference ||
            '',
          yourReference: result.letterHeader?.yourReference || '',
          transmissionMode:
            letterMeta.transmissionMode ||
            result.letterHeader?.transmissionMode ||
            'Lettre simple',
          politeFormula: result.letterHeader?.politeFormula,
          enclosures: result.letterHeader?.enclosures || [],
        };
        setEditedHeader(mergedHeader);
        setEnclosuresText((mergedHeader.enclosures || []).join('\n'));
      } else {
        setEditedHeader(null);
        setEnclosuresText('');
      }

      setViewMode('preview');
      if (selectedCase && onDraftGenerated) {
        onDraftGenerated(selectedCase.id, result.title);
      }
      notify('Projet généré. Vérifiez les mentions avant export PDF.', 'success');
    } catch (err) {
      if (err instanceof LexiaApiError && err.status === 429) {
        setError(
          err.code === 'GEMINI_QUOTA_EXCEEDED'
            ? 'Quota temporaire Google Gemini atteint. Patientez quelques secondes avant de relancer.'
            : err.message
        );
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors de la rédaction.');
      }
    } finally {
      setIsGenerating(false);
      setProgressStatus(null);
      setTimeout(() => {
        isSubmittingRef.current = false;
      }, 300);
    }
  };

  const handleCopy = async () => {
    if (!draft) return;
    await navigator.clipboard.writeText(`${activeTitle}\n\n${activeContent}`);
    setCopied(true);
    notify('Projet copié dans le presse-papiers.', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadText = (format: 'md' | 'txt') => {
    if (!draft) return;
    const text =
      format === 'md'
        ? `# ${activeTitle}\n\n${activeContent}\n\n---\n\n> ${draft.limitations}`
        : `${activeTitle}\n\n${activeContent}\n\n---\n${draft.limitations}`;
    const blob = new Blob([text], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LEXIA_Projet_${draft.documentType}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    if (!draft) return;
    const header = buildEffectiveHeader();
    const safeRef = (header.caseReference || 'Courrier').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadLetterPdf({
      header,
      bodyText: activeContent,
      filename: `LEXIA_${draft.documentType}_${safeRef}.pdf`,
    });
    notify('Document PDF A4 généré et téléchargé.', 'success');
  };

  const handleSavePdfToCase = async () => {
    if (!draft || !selectedCase || !onSaveLetterToCase || isSavingToCase) return;
    setIsSavingToCase(true);
    try {
      const header = buildEffectiveHeader();
      const blob = getLetterPdfBlob({
        header,
        bodyText: activeContent,
      });
      const safeRef = (header.caseReference || 'Courrier').replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Courrier_${draft.documentType}_${safeRef}_${new Date().toISOString().slice(0, 10)}.pdf`;
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const cleanSummaryText = `${header.letterSubject || activeTitle}\n\nDestinataire : ${header.recipientName}\nRéf. : ${header.caseReference}\n\n${activeContent}`;
      await onSaveLetterToCase(selectedCase.id, pdfFile, cleanSummaryText);
      notify(`Courrier PDF enregistré dans les pièces du dossier ${selectedCase.reference}.`, 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Impossible d'enregistrer le PDF dans le dossier.",
        'error'
      );
    } finally {
      setIsSavingToCase(false);
    }
  };

  const previewHeader = draft ? buildEffectiveHeader() : null;
  const draftIsLetter = draft?.documentType.startsWith('courrier_') ?? false;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#243149] pb-6">
        <p className="text-xs font-medium text-blue-400">
          Courriers officiels en PDF A4, mises en demeure, actes, synthèses & recours
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
          Espace de rédaction juridique & courriers
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#94A3B8]">
          Sélectionnez un modèle de courrier d’avocat ou d’acte, personnalisez les mentions du
          cabinet et du destinataire, relisez la prévisualisation A4 fidèle puis exportez en PDF ou
          archivez directement dans le dossier.
        </p>
      </div>

      {/* Formulaire de rédaction */}
      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="space-y-5 rounded-2xl border border-[#243149] bg-[#121A2B] p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="draft-type" className="block text-xs font-medium text-[#CBD5E1]">
              Type de document ({ALL_DOC_TYPES.length} formats)
            </label>
            <select
              id="draft-type"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as DraftDocumentType)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            >
              <optgroup label="Courriers professionnels d'avocat (Export PDF A4)">
                {LETTER_DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Actes, notes & contrats juridiques">
                {GENERAL_ACT_DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label htmlFor="draft-level" className="block text-xs font-medium text-[#CBD5E1]">
              Niveau de technicité
            </label>
            <select
              id="draft-level"
              value={technicalLevel}
              onChange={(e) => setTechnicalLevel(e.target.value as TechnicalLevel)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            >
              {TECHNICAL_LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="draft-domain" className="block text-xs font-medium text-[#CBD5E1]">
              Domaine juridique
            </label>
            <select
              id="draft-domain"
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            >
              <option value="auto">Détection automatique / Dossier</option>
              {FRENCH_LEGAL_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="draft-case" className="block text-xs font-medium text-[#CBD5E1]">
              Dossier de référence (optionnel)
            </label>
            <select
              id="draft-case"
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            >
              <option value="">Rédaction libre (sans dossier)</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.reference} — {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Panneau de personnalisation rapide pour les courriers professionnels */}
        {isLetterType && (
          <div className="rounded-xl border border-[#243149] bg-[#0D1220]/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#E2E8F0]">
                <Mail className="h-4 w-4 text-blue-400 shrink-0" />
                <span className="font-semibold">
                  En-tête professionnel & destinataire du courrier
                </span>
                <span className="text-[11px] text-[#94A3B8]">
                  (prérempli depuis votre profil cabinet & avocat ; jamais inventé si absent)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-blue-500/50 hover:text-white whitespace-nowrap"
                  >
                    <span>Gérer le profil permanent</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLetterSettings((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1 text-[11px] font-medium text-blue-300 hover:border-blue-500/50 whitespace-nowrap"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{showLetterSettings ? 'Masquer les champs' : 'Compléter / ajuster'}</span>
                </button>
              </div>
            </div>

            {missingProfileFields.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
                  <span>
                    <strong className="font-semibold">Coordonnées profil incomplètes :</strong>{' '}
                    {missingProfileFields.join(', ')}. Les champs manquants seront signalés{' '}
                    <span className="font-mono">[À COMPLÉTER]</span> sans jamais bloquer ni inventer.
                  </span>
                </div>
                {!showLetterSettings && (
                  <button
                    type="button"
                    onClick={() => setShowLetterSettings(true)}
                    className="font-semibold text-amber-100 underline hover:text-white whitespace-nowrap"
                  >
                    Compléter ici
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-emerald-300/90">
                Identité chargée automatiquement :{' '}
                <span className="font-medium text-emerald-200">
                  {letterMeta.cabinetName}
                  {letterMeta.cabinetLegalForm ? ` (${letterMeta.cabinetLegalForm})` : ''}
                </span>{' '}
                · {formatLawyerDisplayName(letterMeta.lawyerTitle, letterMeta.lawyerName)}
              </p>
            )}

            {showLetterSettings && (
              <div className="space-y-4 border-t border-[#243149] pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Nom du cabinet</label>
                    <input
                      type="text"
                      value={letterMeta.cabinetName || ''}
                      onChange={(e) => setLetterMeta((p) => ({ ...p, cabinetName: e.target.value }))}
                      placeholder="Cabinet..."
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Forme juridique</label>
                    <input
                      type="text"
                      value={letterMeta.cabinetLegalForm || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, cabinetLegalForm: e.target.value }))
                      }
                      placeholder="SELARL, SELAS, SCP..."
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Barreau d’inscription</label>
                    <input
                      type="text"
                      value={letterMeta.cabinetBarreau || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({
                          ...p,
                          cabinetBarreau: e.target.value,
                          lawyerBarreau: e.target.value,
                        }))
                      }
                      placeholder="Barreau de ..."
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Adresse du cabinet</label>
                    <input
                      type="text"
                      value={letterMeta.cabinetAddress || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, cabinetAddress: e.target.value }))
                      }
                      placeholder="[À COMPLÉTER : Adresse du cabinet]"
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Code postal & Ville</label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        value={letterMeta.cabinetPostalCode || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, cabinetPostalCode: e.target.value }))
                        }
                        placeholder="CP"
                        className="w-1/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={letterMeta.cabinetCity || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({
                            ...p,
                            cabinetCity: e.target.value,
                            letterCity: p.letterCity || e.target.value,
                          }))
                        }
                        placeholder="Ville"
                        className="w-2/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">
                      Téléphone / E-mail cabinet
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        value={letterMeta.cabinetPhone || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, cabinetPhone: e.target.value }))
                        }
                        placeholder="Tél."
                        className="w-1/2 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                      <input
                        type="email"
                        value={letterMeta.cabinetEmail || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, cabinetEmail: e.target.value }))
                        }
                        placeholder="E-mail"
                        className="w-1/2 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Toque & SIREN</label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        value={letterMeta.cabinetToque || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, cabinetToque: e.target.value }))
                        }
                        placeholder="Toque"
                        className="w-1/2 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={letterMeta.cabinetSiren || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, cabinetSiren: e.target.value }))
                        }
                        placeholder="SIREN"
                        className="w-1/2 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">
                      Avocat signataire & Titre
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        value={letterMeta.lawyerTitle || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, lawyerTitle: e.target.value }))
                        }
                        placeholder="Maître"
                        className="w-1/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={letterMeta.lawyerName || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, lawyerName: e.target.value }))
                        }
                        placeholder="Nom et prénom"
                        className="w-2/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">
                      Logo du cabinet (PNG/JPEG)
                    </label>
                    <div className="mt-1 flex items-center gap-2">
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
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-blue-500/50"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-blue-400" />
                        <span>{letterMeta.logoDataUrl ? 'Changer le logo' : 'Importer logo'}</span>
                      </button>
                      {letterMeta.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLetterMeta((p) => ({ ...p, logoDataUrl: '' }))}
                          className="rounded-lg p-1 text-[#94A3B8] hover:text-rose-400"
                          title="Retirer le logo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Client concerné</label>
                    <input
                      type="text"
                      value={letterMeta.clientName || ''}
                      onChange={(e) => setLetterMeta((p) => ({ ...p, clientName: e.target.value }))}
                      placeholder="Ex. Mme Sophie Bernard épouse Huguet"
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Nom du destinataire</label>
                    <input
                      type="text"
                      value={letterMeta.recipientName || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, recipientName: e.target.value }))
                      }
                      placeholder="Ex. Madame Sophie Huguet / Me Dupont..."
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">
                      Adresse du destinataire
                    </label>
                    <input
                      type="text"
                      value={letterMeta.recipientAddress || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, recipientAddress: e.target.value }))
                      }
                      placeholder="[À COMPLÉTER : Adresse postale]"
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Référence dossier</label>
                    <input
                      type="text"
                      value={letterMeta.caseReference || ''}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, caseReference: e.target.value }))
                      }
                      placeholder="Ex. DOS-2026-HUGUET"
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Ville & Date</label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="text"
                        value={letterMeta.letterCity || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, letterCity: e.target.value }))
                        }
                        placeholder="Ville"
                        className="w-1/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={letterMeta.letterDate || ''}
                        onChange={(e) =>
                          setLetterMeta((p) => ({ ...p, letterDate: e.target.value }))
                        }
                        placeholder="Date"
                        className="w-2/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8]">Mode d’envoi</label>
                    <select
                      value={letterMeta.transmissionMode || 'Lettre simple'}
                      onChange={(e) =>
                        setLetterMeta((p) => ({ ...p, transmissionMode: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                    >
                      {TRANSMISSION_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {onSaveProfessionalIdentity && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#243149]/80 pt-3">
                    <span className="text-[11px] text-[#94A3B8]">
                      {canEditCabinet
                        ? 'Enregistrez ces coordonnées en base pour ne plus les saisir sur vos prochains courriers.'
                        : 'Enregistrez vos coordonnées personnelles d’avocat (l’identité partagée du cabinet est gérée par un associé).'}
                    </span>
                    <button
                      type="button"
                      disabled={isSavingProfileInline}
                      onClick={() => void handleSaveMetaToProfile('meta')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-[11px] font-medium text-blue-200 hover:bg-blue-600/30 disabled:opacity-50 whitespace-nowrap"
                    >
                      {isSavingProfileInline ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      <span>Enregistrer dans le profil permanent</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="draft-instructions" className="block text-sm font-medium text-[#F1F5F9]">
            Instructions de rédaction et objectifs
          </label>
          <textarea
            id="draft-instructions"
            rows={4}
            value={instructions}
            disabled={isGenerating}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={
              isLetterType
                ? "Ex. Rédige un courrier d'ouverture de dossier de divorce à destination de notre cliente (Mme Sophie Bernard épouse Huguet) récapitulant la prise en charge du dossier contre M. Alexandre Huguet, les mesures provisoires envisagées et la liste des pièces justificatives à nous transmettre..."
                : 'Précisez les objectifs de l’acte, les demandes à formuler, le destinataire, les clauses souhaitées ou les points à mettre en valeur...'
            }
            className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none disabled:opacity-60"
          />
        </div>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-40"
            >
              <RotateCw className="h-3 w-3" />
              <span>Réessayer</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#94A3B8]">
            {ALL_DOC_TYPES.find((d) => d.value === documentType)?.hint}
          </p>
          <button
            type="submit"
            disabled={isGenerating || (!instructions.trim() && !selectedCase)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-all hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{isGenerating ? 'Rédaction en cours...' : 'Générer le projet'}</span>
          </button>
        </div>
      </form>

      {isGenerating && progressStatus?.label && (
        <LiveProcessingStatus label={progressStatus.label} elapsedMs={progressStatus.elapsedMs} />
      )}

      {/* Résultat du projet généré + Éditeur + Prévisualisation fidèle + Export PDF */}
      {draft && (
        <div className="space-y-6">
          <LegalAlertBox
            variant="info"
            title="Validation humaine obligatoire avant export ou transmission"
          >
            Aucun courrier n’est transmis automatiquement. Relisez attentivement le document,
            complétez les balises <span className="font-mono text-blue-200">[À COMPLÉTER]</span> et
            validez les références avant de télécharger le PDF final.
          </LegalAlertBox>

          {/* Barre d'actions & bascule Aperçu / Édition / PDF */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="text-xs text-[#94A3B8]">
              <div>
                <span className="font-semibold text-[#F8FAFC]">
                  {draftIsLetter ? 'Courrier professionnel prêt à relire' : 'Projet préparatoire'}
                </span>
                {draft.detectedDomains.length > 0 && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span>{draft.detectedDomains.join(', ')}</span>
                  </>
                )}
              </div>
              <PerformanceLine metrics={draft.metrics} className="mt-1" />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'preview' ? 'edit' : 'preview'))}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'edit'
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-[#243149] bg-[#0D1220] text-[#E2E8F0] hover:border-blue-500/50'
                }`}
              >
                {viewMode === 'edit' ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Prévisualisation A4</span>
                  </>
                ) : (
                  <>
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Modifier le contenu</span>
                  </>
                )}
              </button>

              {draftIsLetter && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md transition-colors hover:bg-emerald-500 whitespace-nowrap"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Télécharger en PDF</span>
                </button>
              )}

              {draftIsLetter && selectedCase && onSaveLetterToCase && (
                <button
                  type="button"
                  disabled={isSavingToCase}
                  onClick={() => void handleSavePdfToCase()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-600/30 disabled:opacity-50 whitespace-nowrap"
                >
                  {isSavingToCase ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderPlus className="h-3.5 w-3.5" />
                  )}
                  <span>Conserver dans le dossier</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Copié' : 'Copier'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadText('md')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.md</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadText('txt')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.txt</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Corps du projet : Prévisualisation A4 fidèle ou Éditeur complet */}
            <article className="lg:col-span-8">
              {viewMode === 'edit' ? (
                <div className="space-y-5 rounded-2xl border border-[#243149] bg-[#121A2B] p-6 sm:p-8">
                  <div className="flex items-center gap-2 border-b border-[#243149] pb-4">
                    <FilePenLine className="h-4 w-4 text-blue-400 shrink-0" />
                    <input
                      type="text"
                      value={activeTitle}
                      onChange={(e) => {
                        setEditedTitle(e.target.value);
                        if (editedHeader) {
                          setEditedHeader({ ...editedHeader, letterSubject: e.target.value });
                        }
                      }}
                      aria-label="Objet ou titre du document"
                      className="w-full rounded-lg border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-base font-semibold text-[#F8FAFC] focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>

                  {draftIsLetter && editedHeader && (
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#243149] bg-[#0D1220] p-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">
                          Cabinet (Expéditeur)
                        </label>
                        <input
                          type="text"
                          value={editedHeader.cabinetName}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, cabinetName: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">Avocat signataire</label>
                        <input
                          type="text"
                          value={editedHeader.lawyerName}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, lawyerName: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">
                          Adresse du cabinet
                        </label>
                        <input
                          type="text"
                          value={editedHeader.cabinetAddress || ''}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, cabinetAddress: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">
                          Référence dossier / Client
                        </label>
                        <input
                          type="text"
                          value={editedHeader.caseReference}
                          onChange={(e) =>
                            setEditedHeader({
                              ...editedHeader,
                              caseReference: e.target.value,
                              ourReference: e.target.value,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">Destinataire</label>
                        <input
                          type="text"
                          value={editedHeader.recipientName}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, recipientName: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">
                          Adresse du destinataire
                        </label>
                        <input
                          type="text"
                          value={editedHeader.recipientAddress}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, recipientAddress: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">Ville & Date</label>
                        <div className="mt-1 flex gap-2">
                          <input
                            type="text"
                            value={editedHeader.letterCity}
                            onChange={(e) =>
                              setEditedHeader({ ...editedHeader, letterCity: e.target.value })
                            }
                            className="w-1/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                          />
                          <input
                            type="text"
                            value={editedHeader.letterDate}
                            onChange={(e) =>
                              setEditedHeader({ ...editedHeader, letterDate: e.target.value })
                            }
                            className="w-2/3 rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8]">
                          Objet du courrier
                        </label>
                        <input
                          type="text"
                          value={editedHeader.letterSubject}
                          onChange={(e) =>
                            setEditedHeader({ ...editedHeader, letterSubject: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-[#94A3B8]">
                          Pièces jointes (une par ligne)
                        </label>
                        <textarea
                          rows={2}
                          value={enclosuresText}
                          onChange={(e) => setEnclosuresText(e.target.value)}
                          placeholder="Ex. Convention d'honoraires&#10;Liste des pièces à réunir"
                          className="mt-1 w-full rounded-lg border border-[#243149] bg-[#121A2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                        />
                      </div>
                      {onSaveProfessionalIdentity && (
                        <div className="sm:col-span-2 flex justify-end pt-1">
                          <button
                            type="button"
                            disabled={isSavingProfileInline}
                            onClick={() => void handleSaveMetaToProfile('header')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-[11px] font-medium text-blue-200 hover:bg-blue-600/30 disabled:opacity-50 whitespace-nowrap"
                          >
                            {isSavingProfileInline ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Save className="h-3.5 w-3.5" />
                            )}
                            <span>Mettre à jour le profil permanent avec ces coordonnées</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <textarea
                    value={activeContent}
                    onChange={(e) => setEditedContent(e.target.value)}
                    rows={20}
                    aria-label="Contenu modifiable du projet juridique"
                    className="w-full rounded-xl border border-[#243149] bg-[#0D1220] p-4 font-mono text-xs leading-relaxed text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  />

                  <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-4 text-xs text-[#CBD5E1]">
                    <span className="font-semibold text-[#F8FAFC]">Limites du projet : </span>
                    {draft.limitations}
                  </div>
                </div>
              ) : draftIsLetter && previewHeader ? (
                /* PRÉVISUALISATION FIDÈLE DU COURRIER AU FORMAT FEUILLE A4 */
                <div className="rounded-2xl border border-[#243149] bg-[#0D1220] p-4 sm:p-6">
                  <div className="mx-auto max-w-[794px] rounded-md bg-white px-8 py-10 text-slate-800 shadow-[0_18px_50px_rgba(0,0,0,0.55)] sm:px-14 sm:py-12">
                    {/* En-tête A4 : Cabinet à gauche / Date & Destinataire à droite */}
                    <div className="flex flex-col justify-between gap-6 sm:flex-row">
                      <div className="max-w-[330px] space-y-1">
                        {previewHeader.logoDataUrl && (
                          <img
                            src={previewHeader.logoDataUrl}
                            alt="Logo du cabinet"
                            className="mb-2 h-12 w-auto object-contain"
                          />
                        )}
                        <p className="text-sm font-bold uppercase tracking-wide text-slate-900">
                          {highlightPlaceholders(
                            previewHeader.cabinetLegalForm
                              ? `${previewHeader.cabinetName} — ${previewHeader.cabinetLegalForm}`
                              : previewHeader.cabinetName
                          )}
                        </p>
                        <p className="text-xs font-medium text-amber-700">
                          {highlightPlaceholders(previewHeader.cabinetBarreau)}
                        </p>
                        {previewHeader.cabinetAddress && (
                          <p className="text-[11px] text-slate-500">
                            {highlightPlaceholders(previewHeader.cabinetAddress)}
                          </p>
                        )}
                        {(previewHeader.cabinetPostalCode || previewHeader.cabinetCity) && (
                          <p className="text-[11px] text-slate-500">
                            {[previewHeader.cabinetPostalCode, previewHeader.cabinetCity]
                              .filter(Boolean)
                              .join(' ')}
                          </p>
                        )}
                        {(previewHeader.cabinetPhone || previewHeader.cabinetEmail) && (
                          <p className="text-[11px] text-slate-500">
                            {[
                              previewHeader.cabinetPhone
                                ? `Tél. : ${previewHeader.cabinetPhone}`
                                : null,
                              previewHeader.cabinetEmail,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        {previewHeader.cabinetWebsite && (
                          <p className="text-[11px] text-slate-500">
                            {previewHeader.cabinetWebsite}
                          </p>
                        )}
                        {(previewHeader.cabinetToque || previewHeader.cabinetSiren) && (
                          <p className="text-[11px] text-slate-500">
                            {[
                              previewHeader.cabinetToque
                                ? `Toque : ${previewHeader.cabinetToque}`
                                : null,
                              previewHeader.cabinetSiren
                                ? `SIREN : ${previewHeader.cabinetSiren}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        <div className="pt-2">
                          <div className="h-0.5 w-12 bg-amber-600/80" />
                        </div>
                      </div>

                      <div className="w-full sm:w-[270px] space-y-3">
                        <p className="text-xs text-slate-700">
                          {highlightPlaceholders(previewHeader.letterCity)}, le{' '}
                          {highlightPlaceholders(previewHeader.letterDate)}
                        </p>
                        <div className="rounded border border-slate-200 bg-slate-50/80 p-3 text-xs">
                          <p className="font-bold text-slate-900">
                            {highlightPlaceholders(previewHeader.recipientName)}
                          </p>
                          {previewHeader.recipientQuality && (
                            <p className="italic text-slate-500 text-[11px]">
                              {highlightPlaceholders(previewHeader.recipientQuality)}
                            </p>
                          )}
                          <p className="mt-1 whitespace-pre-line text-slate-700">
                            {highlightPlaceholders(previewHeader.recipientAddress)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Références */}
                    <div className="mt-6 space-y-0.5 text-[11px] text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-500">NOS RÉF. : </span>
                        {highlightPlaceholders(
                          previewHeader.ourReference || previewHeader.caseReference
                        )}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-500">DOSSIER : </span>
                        {highlightPlaceholders(previewHeader.clientName)}
                      </p>
                      {previewHeader.yourReference && (
                        <p>
                          <span className="font-semibold text-slate-500">VOS RÉF. : </span>
                          {highlightPlaceholders(previewHeader.yourReference)}
                        </p>
                      )}
                      {previewHeader.transmissionMode && (
                        <p className="pt-1 font-bold uppercase tracking-wider text-slate-900">
                          {previewHeader.transmissionMode}
                        </p>
                      )}
                    </div>

                    {/* Objet */}
                    <div className="mt-5 text-xs font-bold text-slate-900">
                      <span>OBJET : </span>
                      <span>{highlightPlaceholders(previewHeader.letterSubject)}</span>
                    </div>

                    {/* Corps du courrier */}
                    <div className="mt-6 space-y-3.5 text-[13px] leading-[1.65] text-slate-800">
                      {activeContent.split(/\n\s*\n/).map((para, idx) => {
                        const clean = para.trim().replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '');
                        if (!clean) return null;
                        return (
                          <p key={idx} className="whitespace-pre-line">
                            {highlightPlaceholders(clean)}
                          </p>
                        );
                      })}
                    </div>

                    {/* Signature */}
                    <div className="mt-8 flex justify-end">
                      <div className="w-[250px] text-xs space-y-0.5">
                        {previewHeader.politeFormula &&
                          !/salutations|sentiments d[eé]vou[eé]s|bien cordialement/i.test(
                            activeContent.slice(-240)
                          ) && (
                            <p className="mb-3 text-slate-700">{previewHeader.politeFormula}</p>
                          )}
                        <p className="font-bold text-slate-900">
                          {highlightPlaceholders(previewHeader.lawyerName)}
                        </p>
                        <p className="text-slate-600">
                          {previewHeader.lawyerTitle &&
                          !/^(ma[îi]tre|me\.?)$/i.test(previewHeader.lawyerTitle.trim())
                            ? previewHeader.lawyerTitle
                            : 'Avocat à la Cour'}
                        </p>
                        <p className="text-slate-500 text-[11px]">
                          {highlightPlaceholders(previewHeader.lawyerBarreau)}
                        </p>
                        {(previewHeader.lawyerPhone ||
                          previewHeader.lawyerEmail ||
                          previewHeader.lawyerToque) && (
                          <p className="pt-0.5 text-[10px] text-slate-500">
                            {[
                              previewHeader.lawyerPhone &&
                              previewHeader.lawyerPhone !== previewHeader.cabinetPhone
                                ? `Tél. : ${previewHeader.lawyerPhone}`
                                : null,
                              previewHeader.lawyerEmail &&
                              previewHeader.lawyerEmail !== previewHeader.cabinetEmail
                                ? previewHeader.lawyerEmail
                                : null,
                              previewHeader.lawyerToque &&
                              previewHeader.lawyerToque !== previewHeader.cabinetToque
                                ? `Toque : ${previewHeader.lawyerToque}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Pièces jointes */}
                    {previewHeader.enclosures && previewHeader.enclosures.length > 0 && (
                      <div className="mt-6 text-[11px] text-slate-600">
                        <span className="font-semibold">P.J. : </span>
                        {previewHeader.enclosures.join(' ; ')}
                      </div>
                    )}

                    {/* Pied de page déontologique A4 */}
                    <div className="mt-10 border-t border-slate-200 pt-2.5 text-[10px] text-slate-400">
                      {(previewHeader.cabinetSiren || previewHeader.cabinetAdditionalMentions) && (
                        <p className="mb-1 text-[9.5px] text-slate-500">
                          {[
                            previewHeader.cabinetName,
                            previewHeader.cabinetLegalForm,
                            previewHeader.cabinetSiren ? `SIREN ${previewHeader.cabinetSiren}` : null,
                            previewHeader.cabinetAdditionalMentions,
                          ]
                            .filter(Boolean)
                            .join(' — ')}
                        </p>
                      )}
                      <div className="flex items-center justify-between italic">
                        <span>
                          Correspondance couverte par le secret professionnel de l’avocat (art. 66-5
                          loi du 31 déc. 1971)
                        </span>
                        <span className="not-italic">Aperçu A4 · Pagination PDF auto</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Rendu classique pour les actes / notes non courriers */
                <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 sm:p-8">
                  <div className="flex items-center gap-2 border-b border-[#243149] pb-4">
                    <FilePenLine className="h-4 w-4 text-blue-400 shrink-0" />
                    <h2 className="text-lg font-semibold text-[#F8FAFC]">{activeTitle}</h2>
                  </div>
                  <div className="mt-5">
                    <MarkdownText content={activeContent} />
                  </div>
                  <div className="mt-6 rounded-xl border border-[#243149] bg-[#0D1220] p-4 text-xs text-[#CBD5E1]">
                    <span className="font-semibold text-[#F8FAFC]">Limites du projet : </span>
                    {draft.limitations}
                  </div>
                </div>
              )}
            </article>

            {/* Panneau latéral de contrôle qualité */}
            <aside className="space-y-5 lg:col-span-4">
              {draftIsLetter && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                  <div className="flex items-center gap-2 text-emerald-300">
                    <FileCheck2 className="h-4 w-4 shrink-0" />
                    <h3 className="text-sm font-semibold">Contrôle avant export PDF</h3>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-emerald-100/90">
                    <li>
                      • Cabinet :{' '}
                      <span className="font-medium">
                        {isPlaceholder(previewHeader?.cabinetName)
                          ? 'À compléter'
                          : previewHeader?.cabinetName}
                      </span>
                    </li>
                    <li>
                      • Destinataire :{' '}
                      <span className="font-medium">
                        {isPlaceholder(previewHeader?.recipientName)
                          ? 'À compléter'
                          : previewHeader?.recipientName}
                      </span>
                    </li>
                    <li>
                      • Adresse destinataire :{' '}
                      <span className="font-medium">
                        {isPlaceholder(previewHeader?.recipientAddress)
                          ? 'À compléter'
                          : 'Renseignée'}
                      </span>
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <FileDown className="h-4 w-4" />
                    <span>Télécharger en PDF (A4)</span>
                  </button>
                </div>
              )}

              <LegalAlertBox
                variant="warning"
                title={`Champs à compléter (${draft.placeholdersToComplete.length})`}
              >
                {draft.placeholdersToComplete.length === 0 ? (
                  <p>Relisez les mentions entre crochets éventuelles avant export.</p>
                ) : (
                  <ul className="mt-1 list-disc space-y-1.5 pl-4">
                    {draft.placeholdersToComplete.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                )}
              </LegalAlertBox>

              <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5">
                <div className="flex items-center gap-2">
                  <CheckSquare className="h-4 w-4 text-blue-400" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Vérifications juridiques préalables
                  </h3>
                </div>
                <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#CBD5E1]">
                  {draft.verificationChecklist.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
};
