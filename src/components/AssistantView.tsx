import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  Copy,
  FilePenLine,
  FileSearch,
  FileText,
  FolderOpen,
  Loader2,
  Paperclip,
  RotateCw,
  Scale,
  Search,
  Square,
  StepForward,
  X,
} from 'lucide-react';
import { FRENCH_LEGAL_DOMAINS } from '../data/legalDomains';
import {
  detectFileDocumentType,
  extractDocumentText,
  LexiaApiError,
  streamAssistantChat,
} from '../services/lexiaApi';
import type {
  ChatAttachment,
  ChatMessage,
  ConversationThread,
  LegalCase,
} from '../types/lexia';
import { MarkdownText } from './MarkdownText';
import type { NavSection } from './Sidebar';
import { LegalReferenceCard } from './ui/LegalBlocks';
import { LexiaEmblem } from './ui/LexiaEmblem';
import { PerformanceLine } from './ui/PerformanceLine';
import { useToast } from './ui/ToastProvider';

interface AssistantViewProps {
  cases: LegalCase[];
  activeConversation: ConversationThread | null;
  onCreateConversation: (input?: {
    title?: string;
    mode?: ConversationThread['mode'];
    linkedCaseId?: string;
    legalDomain?: string;
  }) => ConversationThread;
  onUpdateConversationContext: (
    convId: string,
    patch: Partial<Pick<ConversationThread, 'mode' | 'linkedCaseId' | 'legalDomain' | 'title'>>
  ) => void;
  onAppendConversationMessages: (
    convId: string,
    newMessages: ChatMessage[],
    autoTitle?: string
  ) => void;
  onNewConversation: () => void;
  onOpenCaseWorkspace: (caseId: string) => void;
  onNavigateSection: (section: NavSection) => void;
}

const WELCOME_CARDS: Array<{
  id: string;
  title: string;
  description: string;
  prompt: string;
  mode: ConversationThread['mode'];
  targetSection?: NavSection;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'research',
    title: 'Recherche juridique',
    description: 'Textes applicables, distinction temporelle et requêtes officielles vérifiables.',
    prompt:
      'Quelles sont les conditions de validité et de renonciation à une clause de non-concurrence en droit du travail français ?',
    mode: 'research',
    Icon: Search,
  },
  {
    id: 'analysis',
    title: 'Analyse de dossier',
    description: 'Faits établis vs déclarations, chronologie sourcée et détection des contradictions.',
    prompt:
      'Analyse les pièces jointes ou le dossier sélectionné en distinguant strictement les faits établis des déclarations des parties et des points manquants.',
    mode: 'case',
    Icon: FileSearch,
  },
  {
    id: 'drafting',
    title: 'Rédaction juridique',
    description: 'Projets de courriers, mises en demeure, clauses ou conclusions avec balises.',
    prompt:
      'Rédige un projet structuré de mise en demeure en signalant par des balises [À COMPLÉTER] toute donnée factuelle manquante.',
    mode: 'drafting',
    Icon: FilePenLine,
  },
  {
    id: 'strategy',
    title: 'Stratégie juridique',
    description: 'Évaluation des risques, axes procéduraux et vérification de la charge de la preuve.',
    prompt:
      'Quels sont les principaux risques probatoires, les moyens de défense envisageables et les vérifications prioritaires sur ce litige ?',
    mode: 'general',
    Icon: Scale,
  },
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  cases,
  activeConversation,
  onCreateConversation,
  onUpdateConversationContext,
  onAppendConversationMessages,
  onOpenCaseWorkspace,
  onNavigateSection,
}) => {
  const { notify } = useToast();
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ConversationThread['mode']>(
    activeConversation?.mode || 'general'
  );
  const [linkedCaseId, setLinkedCaseId] = useState<string>(
    activeConversation?.linkedCaseId || ''
  );
  const [legalDomain, setLegalDomain] = useState<string>(
    activeConversation?.legalDomain || 'Automatique'
  );
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [extractingFiles, setExtractingFiles] = useState<string[]>([]);
  const extractingFile = extractingFiles.length > 0;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string>('Préparation...');
  const [streamingContent, setStreamingContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<{ canRetry: boolean; retryAfter?: number } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);

  const isSubmittingRef = useRef(false);
  const failedPromptRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMode(activeConversation?.mode || 'general');
    setLinkedCaseId(activeConversation?.linkedCaseId || '');
    setLegalDomain(activeConversation?.legalDomain || 'Automatique');
    setError(null);
    setErrorDetails(null);
  }, [activeConversation?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, streamingContent]);

  const linkedCase = cases.find((c) => c.id === linkedCaseId) || null;
  const messages = activeConversation?.messages || [];
  const isWelcome = messages.length === 0 && !isStreaming;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setExtractingFiles(files.map((f) => f.name));
    setError(null);

    try {
      let okCount = 0;
      await Promise.all(
        files.map(async (file) => {
          try {
            const docType = detectFileDocumentType(file.name);
            if (!docType || docType === 'manuel') {
              throw new Error(
                `Format non supporté pour « ${file.name} » (PDF, DOCX, TXT, PNG, JPG, WEBP).`
              );
            }
            const res = await extractDocumentText(file);
            const attachment: ChatAttachment = {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              type: docType,
              sizeBytes: file.size,
              extractedText: res.text,
              injectionWarnings: res.injectionWarnings,
            };
            okCount += 1;
            setPendingAttachments((prev) => [...prev, attachment]);
          } finally {
            setExtractingFiles((prev) => prev.filter((name) => name !== file.name));
          }
        })
      );
      if (okCount > 0) {
        notify(`${okCount} document(s) prêt(s) pour l'analyse.`, 'success');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de l'extraction du document."
      );
    } finally {
      setExtractingFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const runPrompt = async (
    rawPrompt: string,
    options?: {
      overrideMode?: ConversationThread['mode'];
      skipUserMessage?: boolean;
      historyOverride?: ChatMessage[];
    }
  ) => {
    const trimmed = rawPrompt.trim();
    if (isSubmittingRef.current || isStreaming || !trimmed) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    failedPromptRef.current = trimmed;

    const effectiveMode = options?.overrideMode || mode;
    let conv = activeConversation;
    if (!conv) {
      conv = onCreateConversation({
        mode: effectiveMode,
        linkedCaseId: linkedCaseId || undefined,
        legalDomain,
      });
    } else {
      onUpdateConversationContext(conv.id, {
        mode: effectiveMode,
        linkedCaseId: linkedCaseId || undefined,
        legalDomain,
      });
    }

    const attachmentsToSend = [...pendingAttachments];
    const userMsg: ChatMessage | null = options?.skipUserMessage
      ? null
      : {
          id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'user',
          content: trimmed,
          createdAt: new Date().toISOString(),
          attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
        };

    const baseHistory = options?.historyOverride || conv.messages;
    if (userMsg) {
      onAppendConversationMessages(conv.id, [userMsg]);
      setInput('');
      setPendingAttachments([]);
    }

    setError(null);
    setErrorDetails(null);
    setIsStreaming(true);
    setStreamingStatus('Préparation du contexte juridique...');
    setStreamingContent('');

    const controller = new AbortController();
    abortRef.current = controller;

    let acc = '';
    try {
      const { sources, suggestedTitle, metrics } = await streamAssistantChat({
        message: trimmed,
        history: baseHistory,
        mode: effectiveMode,
        linkedCase,
        attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
        legalDomain,
        signal: controller.signal,
        onStatus: (evt) => {
          if (evt.label) setStreamingStatus(evt.label);
        },
        onChunk: (chunk) => {
          acc += chunk;
          setStreamingContent(acc);
        },
      });

      failedPromptRef.current = null;

      if (acc.trim()) {
        const assistantMsg: ChatMessage = {
          id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: acc,
          createdAt: new Date().toISOString(),
          sources,
          metrics,
        };
        onAppendConversationMessages(conv.id, [assistantMsg], suggestedTitle);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        let msg = "Erreur de l'assistant IA.";
        let retrySec: number | undefined;

        if (err instanceof LexiaApiError) {
          retrySec = err.retryAfter;
          if (err.code === 'RATE_LIMIT_GLOBAL' || err.code === 'RATE_LIMIT_AUTH') {
            msg = `Limite de débit réseau atteinte (${retrySec ? `patientez ${retrySec} s` : 'patientez quelques instants'}). Votre demande a été conservée.`;
          } else if (err.code === 'RATE_LIMIT_CABINET') {
            msg = `Trop de requêtes simultanées pour votre cabinet. Veuillez patienter avant de relancer.`;
          } else if (err.code === 'DAILY_QUOTA_EXCEEDED') {
            msg = err.message;
          } else if (
            err.code === 'GEMINI_QUOTA_EXCEEDED' ||
            err.status === 429 ||
            err.message.includes('Quota')
          ) {
            msg = `Quota temporaire du fournisseur IA (Google Gemini) atteint. Patientez quelques secondes avant de réessayer.`;
          } else {
            msg = err.message;
          }
        } else if (err instanceof Error) {
          if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
            msg = 'Connexion réseau interrompue avec le serveur LEXIA.';
          } else {
            msg = err.message;
          }
        }

        setError(msg);
        setErrorDetails({ canRetry: true, retryAfter: retrySec });
        if (failedPromptRef.current && !options?.skipUserMessage) {
          setInput(failedPromptRef.current);
        }
      }
    } finally {
      setIsStreaming(false);
      setStreamingStatus('Préparation...');
      setStreamingContent('');
      abortRef.current = null;
      setTimeout(() => {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }, 300);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    await navigator.clipboard.writeText(msg.content);
    setCopiedMsgId(msg.id);
    notify('Réponse copiée dans le presse-papiers.', 'success');
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const handleRegenerate = (assistantIdx: number) => {
    const priorMessages = messages.slice(0, assistantIdx);
    const lastUser = [...priorMessages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    void runPrompt(lastUser.content, {
      skipUserMessage: true,
      historyOverride: priorMessages.slice(0, -1),
    });
  };

  const handleContinue = () => {
    void runPrompt(
      'Poursuis et approfondis précisément la réponse précédente sans répéter ce qui a déjà été exposé.',
      { skipUserMessage: false }
    );
  };

  const renderComposer = (centered: boolean) => (
    <div
      className={`w-full rounded-2xl border border-[#243149] bg-[#121A2B]/95 p-3 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors focus-within:border-blue-500/60 focus-within:shadow-[0_0_32px_rgba(37,99,235,0.14)] ${
        centered ? 'max-w-3xl' : 'max-w-4xl mx-auto'
      }`}
    >
      {/* Pièces jointes en attente & extractions parallèles en cours */}
      {(pendingAttachments.length > 0 || extractingFiles.length > 0) && (
        <div className="mb-2.5 flex flex-wrap gap-2 px-1">
          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex items-center gap-2 rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs text-[#E2E8F0]"
            >
              <FileText className="h-3.5 w-3.5 text-blue-400" />
              <button
                type="button"
                onClick={() => setPreviewAttachment(att)}
                className="max-w-[180px] truncate hover:text-blue-300 hover:underline"
              >
                {att.name}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingAttachments((prev) => prev.filter((p) => p.id !== att.id))
                }
                className="rounded p-0.5 text-[#94A3B8] hover:text-rose-400"
                aria-label="Retirer le document"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {extractingFiles.map((fileName) => (
            <div
              key={`ext-${fileName}`}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-500/35 bg-[#0D1220] px-2.5 py-1.5 text-xs text-blue-300"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
              <span className="max-w-[180px] truncate">{fileName}</span>
            </div>
          ))}
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={centered ? 3 : 2}
        value={input}
        disabled={isSubmitting || isStreaming}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            if (!isSubmittingRef.current && !isStreaming) {
              void runPrompt(input);
            }
          }
        }}
        placeholder={
          isStreaming || isSubmitting
            ? 'LEXIA analyse votre demande juridique...'
            : 'Posez une question juridique, importez une pièce (PDF, DOCX, TXT, scan) ou liez un dossier...'
        }
        className="w-full resize-none bg-transparent px-2 py-1.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none disabled:opacity-60"
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#243149]/80 pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/png,image/jpeg,image/webp"
            multiple
            onChange={(e) => void handleFilePick(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={extractingFile || isSubmitting || isStreaming}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-blue-500/50 hover:text-white disabled:opacity-50"
          >
            {extractingFile ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
            ) : (
              <Paperclip className="h-3.5 w-3.5 text-blue-400" />
            )}
            <span>Ajouter un document</span>
          </button>

          <select
            aria-label="Associer un dossier"
            value={linkedCaseId}
            disabled={isSubmitting || isStreaming}
            onChange={(e) => {
              const nextId = e.target.value;
              setLinkedCaseId(nextId);
              if (activeConversation) {
                onUpdateConversationContext(activeConversation.id, {
                  linkedCaseId: nextId || undefined,
                });
              }
            }}
            className="max-w-[190px] rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs text-[#CBD5E1] focus:border-blue-500/50 focus:outline-none disabled:opacity-50"
          >
            <option value="">Consultation libre</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.reference} — {c.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Domaine juridique"
            value={legalDomain}
            disabled={isSubmitting || isStreaming}
            onChange={(e) => {
              const nextDom = e.target.value;
              setLegalDomain(nextDom);
              if (activeConversation) {
                onUpdateConversationContext(activeConversation.id, { legalDomain: nextDom });
              }
            }}
            className="hidden sm:block max-w-[175px] rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs text-[#CBD5E1] focus:border-blue-500/50 focus:outline-none disabled:opacity-50"
          >
            <option value="Automatique">Branche : Auto</option>
            {FRENCH_LEGAL_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {linkedCase && (
            <button
              type="button"
              onClick={() => onOpenCaseWorkspace(linkedCase.id)}
              className="hidden md:inline-flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-[11px] font-medium text-blue-400 hover:border-blue-500/50"
            >
              <FolderOpen className="h-3 w-3" />
              <span>Ouvrir le dossier</span>
            </button>
          )}

          {isStreaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-600 text-white transition-colors hover:bg-rose-500"
              title="Arrêter la génération"
              aria-label="Arrêter la génération"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              disabled={!input.trim() || isSubmitting}
              onClick={() => {
                if (!isSubmittingRef.current && !isStreaming) {
                  void runPrompt(input);
                }
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-[0_0_18px_rgba(37,99,235,0.35)] transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-[#1D283E] disabled:text-[#64748B] disabled:shadow-none"
              title="Envoyer"
              aria-label="Envoyer"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-200" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="lexia-ambient-glow relative flex flex-1 flex-col">
      {isWelcome ? (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
          <LexiaEmblem size="lg" />

          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.05 }}
            className="mt-6 text-center font-display text-2xl font-semibold tracking-tight text-[#F8FAFC] sm:text-3xl"
          >
            Votre intelligence juridique, augmentée.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.1 }}
            className="mt-2 max-w-xl text-center text-sm text-[#94A3B8]"
          >
            Assistant généraliste pour toutes les branches du droit français : analyse sourcée de
            pièces, contrôle critique, recherche et rédaction d’actes.
          </motion.p>

          <div className="mt-7 w-full flex justify-center">{renderComposer(true)}</div>

          {error && (
            <div className="mt-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <div className="flex items-start gap-2 max-w-xl">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <div>
                  <span className="leading-relaxed">{error}</span>
                  {errorDetails?.retryAfter && (
                    <p className="mt-0.5 text-[11px] text-rose-300/80">
                      Délai recommandé avant relance : {errorDetails.retryAfter} s.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {failedPromptRef.current && (
                  <button
                    type="button"
                    disabled={isSubmitting || isStreaming}
                    onClick={() => {
                      const text = failedPromptRef.current;
                      if (text && !isSubmittingRef.current && !isStreaming) {
                        void runPrompt(text);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-40"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Réessayer</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setErrorDetails(null);
                  }}
                  className="text-xs text-rose-300 hover:underline"
                >
                  Fermer
                </button>
              </div>
            </div>
          )}

          {/* 4 cartes interactives */}
          <div className="mt-6 grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
            {WELCOME_CARDS.map((card, idx) => {
              const Icon = card.Icon;
              return (
                <motion.button
                  key={card.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: 0.12 + idx * 0.04 }}
                  whileHover={{ y: -2 }}
                  onClick={() => {
                    if (card.id === 'research') {
                      onNavigateSection('research');
                      return;
                    }
                    if (card.id === 'analysis') {
                      onNavigateSection('analysis');
                      return;
                    }
                    if (card.id === 'drafting') {
                      onNavigateSection('drafting');
                      return;
                    }
                    setMode(card.mode);
                    setInput(card.prompt);
                    textareaRef.current?.focus();
                  }}
                  className="group flex items-start gap-3 rounded-2xl border border-[#243149] bg-[#121A2B]/90 p-4 text-left transition-colors hover:border-blue-500/50 hover:bg-[#172136]"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#243149] bg-[#0D1220] text-blue-400 group-hover:border-blue-500/40 group-hover:text-blue-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F8FAFC] group-hover:text-blue-300">
                      {card.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
                      {card.description}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Flux de conversation fluide */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-4xl space-y-5">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {isUser ? (
                      <div className="max-w-2xl rounded-2xl border border-[#2C426B] bg-[#172540] px-4 py-3 text-sm text-[#F8FAFC] shadow-md">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1.5">
                            {msg.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => setPreviewAttachment(att)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/30 bg-[#0D1220]/70 px-2 py-1 text-[11px] text-blue-200 hover:border-blue-400"
                              >
                                <FileText className="h-3 w-3" />
                                <span className="truncate max-w-[180px]">{att.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      </div>
                    ) : (
                      <div className="w-full max-w-3xl rounded-2xl border border-[#243149] bg-[#121A2B] p-5 shadow-lg">
                        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#243149] pb-2.5">
                          <div className="flex items-center gap-2">
                            <LexiaEmblem size="sm" />
                            <span className="font-display text-xs font-semibold text-[#F8FAFC]">
                              LEXIA
                            </span>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              {new Date(msg.createdAt).toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedMsgId === msg.id ? 'Copié' : 'Copier'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isStreaming}
                              onClick={() => handleRegenerate(idx)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#94A3B8] hover:bg-[#172136] hover:text-white disabled:opacity-40"
                            >
                              <RotateCw className="h-3 w-3" />
                              <span>Régénérer</span>
                            </button>
                            {idx === messages.length - 1 && (
                              <button
                                type="button"
                                disabled={isStreaming}
                                onClick={handleContinue}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-blue-400 hover:bg-[#172136] hover:text-blue-300 disabled:opacity-40"
                              >
                                <StepForward className="h-3 w-3" />
                                <span>Continuer</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <MarkdownText content={msg.content} />

                        {msg.metrics && <PerformanceLine metrics={msg.metrics} className="mt-3" />}

                        {msg.sources && msg.sources.length > 0 && (
                          <div className="mt-4 border-t border-[#243149] pt-3">
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                              Sources & Vérifications recommandées
                            </p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {msg.sources.map((src, sIdx) => (
                                <LegalReferenceCard
                                  key={sIdx}
                                  title={src.title}
                                  category={src.category}
                                  note={src.note}
                                  url={src.url}
                                  kind={src.kind}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}

              {/* Réponse en streaming ou indicateur de réflexion */}
              {isStreaming && (
                <div className="flex justify-start">
                  <div className="w-full max-w-3xl rounded-2xl border border-blue-500/30 bg-[#121A2B] p-5 shadow-lg">
                    <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#243149] pb-2.5">
                      <div className="flex items-center gap-2">
                        <LexiaEmblem size="sm" />
                        <span className="font-display text-xs font-semibold text-[#F8FAFC]">
                          LEXIA
                        </span>
                      </div>
                      <span className="text-[11px] text-blue-400">{streamingStatus}</span>
                    </div>
                    {streamingContent ? (
                      <MarkdownText content={streamingContent} />
                    ) : (
                      <div className="flex items-center gap-2 py-2" aria-label="LEXIA réfléchit">
                        <span className="lexia-dot-1 h-2 w-2 rounded-full bg-blue-400" />
                        <span className="lexia-dot-2 h-2 w-2 rounded-full bg-blue-400" />
                        <span className="lexia-dot-3 h-2 w-2 rounded-full bg-violet-400" />
                        <span className="ml-1 text-xs text-[#94A3B8]">{streamingStatus}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                  <div className="flex items-start gap-2 max-w-xl">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                    <div>
                      <span className="leading-relaxed">{error}</span>
                      {errorDetails?.retryAfter && (
                        <p className="mt-0.5 text-[11px] text-rose-300/80">
                          Délai recommandé avant relance : {errorDetails.retryAfter} s.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {failedPromptRef.current && (
                      <button
                        type="button"
                        disabled={isSubmitting || isStreaming}
                        onClick={() => {
                          const text = failedPromptRef.current;
                          if (text && !isSubmittingRef.current && !isStreaming) {
                            void runPrompt(text);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-40"
                      >
                        <RotateCw className="h-3 w-3" />
                        <span>Réessayer</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setErrorDetails(null);
                      }}
                      className="text-xs text-rose-300 hover:underline"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Barre de saisie fixe en bas */}
          <div className="sticky bottom-0 z-20 border-t border-[#243149]/80 bg-[#080B14]/85 px-4 py-3 backdrop-blur-md sm:px-8">
            {renderComposer(false)}
          </div>
        </>
      )}

      {/* Modal aperçu pièce jointe */}
      <AnimatePresence>
        {previewAttachment && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#080B14]/80 p-4 backdrop-blur-sm"
            onClick={() => setPreviewAttachment(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-[#243149] bg-[#121A2B] shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-[#243149] px-5 py-3.5">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-blue-400 shrink-0" />
                  <span className="truncate font-mono text-xs font-semibold text-[#F8FAFC]">
                    {previewAttachment.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                  aria-label="Fermer l'aperçu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <pre className="flex-1 overflow-y-auto whitespace-pre-wrap p-5 font-mono text-xs leading-relaxed text-[#CBD5E1]">
                {previewAttachment.extractedText}
              </pre>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
