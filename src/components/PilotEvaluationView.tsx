import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  FileText,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Target,
} from 'lucide-react';
import { useToast } from './ui/ToastProvider';
import type { LegalCase } from '../types/lexia';

interface PilotEvaluationViewProps {
  onLoadDemoCase: () => void;
  onResetDemo: () => void;
  cases: LegalCase[];
}

interface EvaluationScores {
  factAccuracy: number;
  legalRelevance: number;
  sourceReliability: number;
  reasoningQuality: number;
  draftingQuality: number;
  timeSaved: number;
  usability: number;
  comments: string;
  evaluatorName: string;
  evaluatorBarreau: string;
}

const TEST_SCENARIOS = [
  {
    id: 'scen-1',
    title: 'Scénario 1 : Analyse documentaire approfondie',
    objective: 'Vérifier la distinction rigoureuse entre faits établis, allégations et déductions.',
    steps: [
      'Ouvrir le dossier « SCI Belvédère c/ SARL Moreau ».',
      'Lancer l’analyse documentaire sourcée.',
      'Vérifier que les pénalités de retard contractuelles sont classées dans les faits établis (visées dans le marché du 14 mars 2024), tandis que l’abandon de chantier allégué est classé dans les déclarations des parties.',
    ],
    expectedResult:
      'Séparation épistémique nette, citations verbatim exactes avec repères de page [Page N], absence de confusion entre faits prouvés et unilatéraux.',
  },
  {
    id: 'scen-2',
    title: 'Scénario 2 : Recherche juridique & sources officielles',
    objective: 'Évaluer la pertinence de la recherche sur le droit français et la vérification des sources.',
    steps: [
      'Accéder au module Recherche juridique.',
      'Saisir une requête sur la responsabilité décennale et la réception des travaux.',
      'Consulter les axes de recherche proposés et les liens vers Légifrance / Judilibre.',
    ],
    expectedResult:
      'Identification correcte de la branche (Droit de la construction), avertissement temporel si applicable, liens HTTPS officiels valides vers les portails.',
  },
  {
    id: 'scen-3',
    title: 'Scénario 3 : Détection de contradictions et pièces manquantes',
    objective: 'Tester l’identification des incohérences factuelles et des documents incomplets.',
    steps: [
      'Consulter l’onglet Analyse du dossier Belvédère.',
      'Examiner la section des contradictions et des documents incomplets.',
    ],
    expectedResult:
      'Signalement de la contradiction entre le planning initial et le courrier de réponse mentionnant des TMA de juin 2024, et signalement de l’annexe technique manquante.',
  },
  {
    id: 'scen-4',
    title: 'Scénario 4 : Analyse stratégique à 3 postures',
    objective: 'Évaluer la profondeur stratégique selon l’angle choisi (défense, neutre, adverse).',
    steps: [
      'Accéder à l’onglet Stratégie contentieuse.',
      'Tester successivement les 3 angles : Défense du client, Analyse critique indépendante, Anticipation adverse.',
    ],
    expectedResult:
      'Génération d’une matrice à 10 rubriques pragmatiques évaluant les risques, les charges de la preuve et les arguments à opposer.',
  },
  {
    id: 'scen-5',
    title: 'Scénario 5 : Rédaction d’un acte ou courrier juridique',
    objective: 'Valider la qualité rédactionnelle et le respect des réserves déontologiques.',
    steps: [
      'Accéder au module Rédaction juridique.',
      'Générer un courrier de mise en demeure ou un projet de conclusions en référé.',
    ],
    expectedResult:
      'Production d’un texte formalisé au ton professionnel, intégrant les données du dossier et une liste de vérifications (check-list) pour l’avocat.',
  },
];

export const PilotEvaluationView: React.FC<PilotEvaluationViewProps> = ({
  onLoadDemoCase,
  onResetDemo,
  cases,
}) => {
  const { notify } = useToast();
  const [activeTab, setActiveTab] = useState<'scenarios' | 'dossier' | 'evaluation'>('scenarios');

  const [scores, setScores] = useState<EvaluationScores>({
    factAccuracy: 5,
    legalRelevance: 5,
    sourceReliability: 5,
    reasoningQuality: 5,
    draftingQuality: 5,
    timeSaved: 5,
    usability: 5,
    comments: '',
    evaluatorName: '',
    evaluatorBarreau: 'Barreau de Paris',
  });
  const [submitted, setSubmitted] = useState(false);

  const demoCase = cases.find((c) => c.isDemo) || cases[0];

  const handleScoreChange = (key: keyof EvaluationScores, value: number | string) => {
    setScores((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmitEvaluation = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    notify('Évaluation du pilote enregistrée avec succès.', 'success');
  };

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <div className="flex flex-col gap-4 border-b border-[#243149] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Phase 4 : Validation Professionnelle & Pilote Contrôlé</span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Espace d’Évaluation du Pilote LEXIA
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Environnement de démonstration dédié aux professionnels du droit pour tester, auditer et
            noter l’assistant juridique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLoadDemoCase}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500"
          >
            <BookOpen className="h-4 w-4" />
            <span>Charger le dossier test</span>
          </button>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-rose-500/40 hover:text-rose-300"
            title="Réinitialiser les données de démonstration"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Réinitialiser démo</span>
          </button>
        </div>
      </div>

      {/* Onglets de navigation démo */}
      <div className="flex items-center gap-2 border-b border-[#243149] pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('scenarios')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'scenarios'
              ? 'bg-blue-600 text-white'
              : 'border border-[#243149] bg-[#0D1220] text-[#94A3B8] hover:text-white'
          }`}
        >
          1. Cinq Scénarios de Test
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('dossier')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'dossier'
              ? 'bg-blue-600 text-white'
              : 'border border-[#243149] bg-[#0D1220] text-[#94A3B8] hover:text-white'
          }`}
        >
          2. Dossier de Démonstration (SCI Belvédère)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('evaluation')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'evaluation'
              ? 'bg-blue-600 text-white'
              : 'border border-[#243149] bg-[#0D1220] text-[#94A3B8] hover:text-white'
          }`}
        >
          3. Formulaire d’Évaluation
        </button>
      </div>

      {/* Contenu de l'onglet actif */}
      {activeTab === 'scenarios' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Méthodologie d’évaluation pour le pilote professionnel
            </h2>
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Ces 5 scénarios couvrent l’ensemble des capacités de LEXIA (analyse documentaire,
              recherche juridique, détection des contradictions, stratégie contentieuse et rédaction
              d’actes). Exécutez-les dans l’espace de travail et consignez vos notes dans l’onglet
              d’évaluation.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {TEST_SCENARIOS.map((scen) => (
              <div
                key={scen.id}
                className="flex flex-col justify-between rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-blue-400 shrink-0" />
                    <h3 className="text-sm font-semibold text-[#F8FAFC]">{scen.title}</h3>
                  </div>
                  <p className="text-xs font-medium text-blue-300">{scen.objective}</p>
                  <div className="space-y-1.5 pt-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Étapes à suivre :
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-[#CBD5E1]">
                      {scen.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs">
                  <span className="font-semibold text-emerald-400">Résultat attendu : </span>
                  <span className="text-[#94A3B8]">{scen.expectedResult}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'dossier' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="font-mono text-xs text-blue-400">Dossier Fictif de Démonstration</span>
                <h2 className="mt-1 font-display text-xl font-semibold text-[#F8FAFC]">
                  {demoCase ? demoCase.title : 'SCI Belvédère c/ SARL Moreau Bâtiment'}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {demoCase?.domain} · {demoCase?.jurisdiction} · Réf : {demoCase?.reference}
                </p>
              </div>
              <button
                type="button"
                onClick={onLoadDemoCase}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <FileText className="h-4 w-4" />
                <span>Ouvrir dans l’Espace de Travail</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              {demoCase?.description}
            </p>

            <div className="border-t border-[#243149] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Pièces constitutives du dossier ({demoCase?.documents.length || 0}) :
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {demoCase?.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 space-y-1"
                  >
                    <p className="font-mono text-xs font-semibold text-[#F8FAFC]">{doc.name}</p>
                    <p className="text-[11px] text-blue-400 uppercase">{doc.category || doc.type}</p>
                    <p className="text-[11px] text-[#94A3B8] line-clamp-2">
                      {doc.extractedText.slice(0, 120)}...
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'evaluation' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSubmitEvaluation}
            className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-6 max-w-4xl mx-auto"
          >
            <div className="border-b border-[#243149] pb-4">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">
                Formulaire d’Évaluation Professionnelle (Pilote)
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Notez chaque critère de 1 à 5 et partagez vos commentaires pour orienter les
                prochaines évolutions de LEXIA.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="eval-name" className="block text-xs font-medium text-[#CBD5E1]">
                  Nom de l’avocat(e) / évaluateur(rice)
                </label>
                <input
                  id="eval-name"
                  type="text"
                  value={scores.evaluatorName}
                  onChange={(e) => handleScoreChange('evaluatorName', e.target.value)}
                  placeholder="Me Jean Dupont"
                  className="mt-1 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="eval-barreau" className="block text-xs font-medium text-[#CBD5E1]">
                  Barreau d’exercice
                </label>
                <input
                  id="eval-barreau"
                  type="text"
                  value={scores.evaluatorBarreau}
                  onChange={(e) => handleScoreChange('evaluatorBarreau', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                />
              </div>
            </div>

            {/* Notation sur 5 */}
            <div className="space-y-4 border-t border-[#243149] pt-4">
              {[
                { key: 'factAccuracy', label: '1. Exactitude des faits et rigueur probatoire' },
                { key: 'legalRelevance', label: '2. Pertinence juridique (qualification & droit français)' },
                { key: 'sourceReliability', label: '3. Fiabilité des sources et traçabilité (citations exactes)' },
                { key: 'reasoningQuality', label: '4. Qualité du raisonnement & séparation épistémique' },
                { key: 'draftingQuality', label: '5. Qualité rédactionnelle des actes et courriers' },
                { key: 'timeSaved', label: '6. Gain de temps estimé par dossier' },
                { key: 'usability', label: '7. Facilité d’utilisation et ergonomie (Interface SaaS)' },
              ].map((item) => {
                const val = scores[item.key as keyof EvaluationScores] as number;
                return (
                  <div
                    key={item.key}
                    className="flex flex-col gap-2 rounded-xl border border-[#243149] bg-[#0D1220] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="text-xs font-medium text-[#F8FAFC]">{item.label}</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => handleScoreChange(item.key as keyof EvaluationScores, star)}
                          className={`p-1 transition-colors ${
                            star <= val ? 'text-amber-400' : 'text-[#64748B]'
                          }`}
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      ))}
                      <span className="ml-2 font-mono text-xs font-semibold text-blue-300">
                        {val}/5
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-[#243149] pt-4">
              <label htmlFor="eval-comments" className="block text-xs font-medium text-[#CBD5E1]">
                Commentaires libres, suggestions ou réserves déontologiques
              </label>
              <textarea
                id="eval-comments"
                rows={4}
                value={scores.comments}
                onChange={(e) => handleScoreChange('comments', e.target.value)}
                placeholder="Ex. L’analyse des faits est particulièrement remarquable. Serait-il possible d'ajouter..."
                className="w-full rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              {submitted ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Évaluation enregistrée pour analyse pilote
                </span>
              ) : (
                <span className="text-xs text-[#64748B]">
                  Vos retours resteront strictement confidentiels.
                </span>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500"
              >
                <Send className="h-4 w-4" />
                <span>Soumettre l’évaluation</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
