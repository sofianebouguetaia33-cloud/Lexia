import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowUp, Loader2, RotateCcw, RotateCw, Sparkles, Square, Trash2 } from 'lucide-react';
import { LexiaApiError, streamCaseChat } from '../../services/lexiaApi';
import type { ChatMessage, LegalCase } from '../../types/lexia';
import { MarkdownText } from '../MarkdownText';
import { LegalReferenceCard } from '../ui/LegalBlocks';
import { PerformanceLine } from '../ui/PerformanceLine';

interface ChatTabProps {
  legalCase: LegalCase;
  onAppendMessages: (msgs: ChatMessage[]) => void;
  onClearHistory: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Quels faits sont matériellement établis et quelles allégations restent à prouver ?',
  'Existe-t-il des contradictions ou zones d’ombre entre les pièces du dossier ?',
  'Quelles pièces complémentaires demander en priorité au client ou à la partie adverse ?',
];

export const ChatTab: React.FC<ChatTabProps> = ({
  legalCase,
  onAppendMessages,
  onClearHistory,
}) => {
  const [question, setQuestion] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [statusLabel, setStatusLabel] = useState('Préparation du dossier...');
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<{ canRetry: boolean; retryAfter?: number } | null>(null);

  const isSubmittingRef = useRef(false);
  const failedPromptRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [legalCase.chatHistory.length, streamingContent]);

  const handleSend = async (rawText: string) => {
    // Verrouillage synchrone immédiat pour empêcher les doubles appuis rapides / doubles événements mobiles
    if (isSubmittingRef.current || isStreaming) return;
    const trimmed = rawText.trim();
    if (!trimmed) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);
    setErrorDetails(null);
    failedPromptRef.current = trimmed;

    const userMsg: ChatMessage = {
      id: `case-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const priorHistory = [...legalCase.chatHistory];
    onAppendMessages([userMsg]);
    setQuestion('');
    setIsStreaming(true);
    setStreamingContent('');
    setStatusLabel('Sélection RAG des pièces...');

    const controller = new AbortController();
    abortRef.current = controller;

    let acc = '';
    try {
      const res = await streamCaseChat({
        legalCase,
        message: trimmed,
        history: priorHistory,
        signal: controller.signal,
        onStatus: (evt) => {
          if (evt.label) setStatusLabel(evt.label);
        },
        onChunk: (delta) => {
          acc += delta;
          setStreamingContent(acc);
        },
      });
      failedPromptRef.current = null;
      if (acc.trim()) {
        const assistantMsg: ChatMessage = {
          id: `case-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: acc.trim(),
          createdAt: new Date().toISOString(),
          sources: res.sources,
          metrics: res.metrics,
        };
        onAppendMessages([assistantMsg]);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        let msg = "Erreur lors de l'échange avec l'assistant dossier.";
        let retrySec: number | undefined;

        if (err instanceof LexiaApiError) {
          retrySec = err.retryAfter;
          if (err.code === 'RATE_LIMIT_GLOBAL' || err.code === 'RATE_LIMIT_AUTH') {
            msg = `Limite de débit réseau interne atteinte (${retrySec ? `patientez ${retrySec} s` : 'patientez quelques instants'}). Votre message a été conservé.`;
          } else if (err.code === 'RATE_LIMIT_CABINET') {
            msg = `Trop de requêtes simultanées pour votre cabinet. Patientez quelques secondes avant de relancer.`;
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
            msg = 'Connexion au serveur LEXIA interrompue. Vérifiez votre réseau et réessayez.';
          } else {
            msg = err.message;
          }
        }

        setError(msg);
        setErrorDetails({ canRetry: true, retryAfter: retrySec });
        if (failedPromptRef.current) {
          setQuestion(failedPromptRef.current);
        }
      }
    } finally {
      setIsStreaming(false);
      setStreamingContent('');
      abortRef.current = null;
      setTimeout(() => {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }, 300);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#243149] bg-[#121A2B] px-5 py-3.5">
        <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
          <Sparkles className="h-4 w-4 text-blue-400" />
          <span>
            Assistant dédié au dossier <strong className="text-[#F8FAFC]">{legalCase.reference}</strong> (
            {legalCase.documents.length} pièce(s) · RAG actif)
          </span>
        </div>

        {legalCase.chatHistory.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:border-rose-500/40 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Effacer l’historique</span>
          </button>
        )}
      </div>

      {/* Zone messages */}
      <div className="space-y-4 rounded-2xl border border-[#243149] bg-[#0D1220] p-5 min-h-[340px]">
        {legalCase.chatHistory.length === 0 && !isStreaming ? (
          <div className="py-8 text-center space-y-4">
            <p className="text-sm font-semibold text-[#F8FAFC]">
              Interrogez LEXIA sur ce dossier
            </p>
            <p className="text-xs text-[#94A3B8]">
              Réponse en streaming ciblée sur les passages pertinents (RAG) avec séparation faits
              établis vs déclarations.
            </p>
            <div className="mx-auto grid max-w-2xl grid-cols-1 gap-2 pt-2">
              {SUGGESTED_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isSubmitting || isStreaming}
                  onClick={() => {
                    if (!isSubmittingRef.current && !isStreaming) {
                      void handleSend(q);
                    }
                  }}
                  className="rounded-xl border border-[#243149] bg-[#121A2B] px-4 py-2.5 text-left text-xs text-[#CBD5E1] transition-colors hover:border-blue-500/50 hover:text-white disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {legalCase.chatHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-2xl rounded-2xl border border-[#2C426B] bg-[#172540] px-4 py-3 text-xs leading-relaxed text-[#F8FAFC]">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-3xl rounded-2xl border border-[#243149] bg-[#121A2B] p-4 space-y-3">
                    <MarkdownText content={msg.content} />
                    <PerformanceLine metrics={msg.metrics} />
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 border-t border-[#243149] pt-3 sm:grid-cols-2">
                        {msg.sources.map((src, i) => (
                          <LegalReferenceCard
                            key={i}
                            title={src.title}
                            category={src.category}
                            note={src.note}
                            url={src.url}
                            kind={src.kind}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {isStreaming && (
          <div className="w-full max-w-3xl rounded-2xl border border-blue-500/30 bg-[#121A2B] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#243149] pb-2">
              <span className="text-[11px] font-semibold text-[#F8FAFC]">LEXIA</span>
              <span className="text-[11px] text-blue-400">{statusLabel}</span>
            </div>
            {streamingContent ? (
              <MarkdownText content={streamingContent} />
            ) : (
              <div className="flex items-center gap-2 py-1">
                <span className="lexia-dot-1 h-2 w-2 rounded-full bg-blue-400" />
                <span className="lexia-dot-2 h-2 w-2 rounded-full bg-blue-400" />
                <span className="lexia-dot-3 h-2 w-2 rounded-full bg-violet-400" />
                <span className="ml-1 text-xs text-[#94A3B8]">{statusLabel}</span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-start gap-2 max-w-xl">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <div className="space-y-0.5">
                <span className="leading-relaxed">{error}</span>
                {errorDetails?.retryAfter && (
                  <p className="text-[11px] text-rose-300/80">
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
                    const retryText = failedPromptRef.current;
                    if (retryText && !isSubmittingRef.current && !isStreaming) {
                      void handleSend(retryText);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/30 disabled:opacity-40"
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
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-300 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Fermer</span>
              </button>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Saisie protégée contre les doubles soumissions */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isSubmittingRef.current && !isStreaming) {
            void handleSend(question);
          }
        }}
        className="flex items-end gap-2 rounded-2xl border border-[#243149] bg-[#121A2B] p-3 focus-within:border-blue-500/60"
      >
        <textarea
          rows={2}
          value={question}
          disabled={isSubmitting || isStreaming}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.stopPropagation();
              if (!isSubmittingRef.current && !isStreaming) {
                void handleSend(question);
              }
            }
          }}
          placeholder={
            isStreaming || isSubmitting
              ? 'LEXIA analyse le dossier...'
              : 'Posez une question ciblée sur les pièces de ce dossier...'
          }
          className="flex-1 resize-none bg-transparent px-2 py-1 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none disabled:opacity-60"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-500 transition-colors"
            aria-label="Arrêter la génération"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!question.trim() || isSubmitting}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:bg-[#1D283E] disabled:text-[#64748B] transition-colors"
            aria-label="Envoyer la question"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-200" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        )}
      </form>
    </div>
  );
};
