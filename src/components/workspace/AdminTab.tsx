import React, { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardList,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { extractAdminDeadlines } from '../../services/lexiaApi';
import type {
  CaseAdminTask,
  CaseDeadline,
  DocumentCategory,
  LegalCase,
  LexiaRole,
} from '../../types/lexia';
import { useToast } from '../ui/ToastProvider';

interface AdminTabProps {
  legalCase: LegalCase;
  onAddDeadline: (dl: Omit<CaseDeadline, 'id' | 'done'>) => void;
  onMergeExtractedDeadlines: (
    extracted: Array<Omit<CaseDeadline, 'id' | 'done'>>,
    classifications: Array<{ docId: string; category: DocumentCategory }>
  ) => void;
  onToggleDeadline: (dlId: string) => void;
  onRemoveDeadline: (dlId: string) => void;
  onAddAdminTask: (task: Omit<CaseAdminTask, 'id' | 'done' | 'createdAt'>) => void;
  onToggleAdminTask: (taskId: string) => void;
  onRemoveAdminTask: (taskId: string) => void;
  onUpdateDocumentCategory: (docId: string, category: DocumentCategory) => void;
}

const DOC_CATEGORIES: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'contrat', label: 'Contrat / Acte' },
  { value: 'correspondance', label: 'Correspondance' },
  { value: 'preuve', label: 'Pièce probante' },
  { value: 'procédure', label: 'Procédure' },
  { value: 'facture_finance', label: 'Facture / Finance' },
  { value: 'administratif', label: 'Administratif' },
  { value: 'autre', label: 'Autre' },
];

export const AdminTab: React.FC<AdminTabProps> = ({
  legalCase,
  onAddDeadline,
  onMergeExtractedDeadlines,
  onToggleDeadline,
  onRemoveDeadline,
  onAddAdminTask,
  onToggleAdminTask,
  onRemoveAdminTask,
  onUpdateDocumentCategory,
}) => {
  const { notify } = useToast();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [category, setCategory] = useState<CaseDeadline['category']>('procédure');
  const [notes, setNotes] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskRole, setTaskRole] = useState<LexiaRole>('collaborateur');
  const [taskPriority, setTaskPriority] = useState<CaseAdminTask['priority']>('haute');
  const [pendingConfirmTask, setPendingConfirmTask] = useState<CaseAdminTask | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tasks = legalCase.adminTasks || [];

  const handleExtract = async () => {
    setError(null);
    setIsExtracting(true);
    try {
      const res = await extractAdminDeadlines(legalCase);
      onMergeExtractedDeadlines(res.deadlines, res.classifications);
      notify(
        `${res.deadlines.length} échéance(s) extraite(s) et pièces classées.`,
        'success'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de l'extraction des délais."
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate.trim()) return;
    onAddDeadline({
      title: title.trim(),
      dueDate: dueDate.trim(),
      category,
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setDueDate('');
    setNotes('');
    notify('Échéance ajoutée au calendrier du dossier.', 'success');
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    onAddAdminTask({
      title: taskTitle.trim(),
      assigneeRole: taskRole,
      priority: taskPriority,
      requiresHumanValidation: true,
    });
    setTaskTitle('');
    notify('Diligence ajoutée avec validation humaine requise.', 'success');
  };

  const handleTaskClick = (task: CaseAdminTask) => {
    if (!task.done && task.requiresHumanValidation) {
      setPendingConfirmTask(task);
      return;
    }
    onToggleAdminTask(task.id);
  };

  return (
    <div className="space-y-6">
      {/* Extraction automatique */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Délais procéduraux, diligences & classement des pièces
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Détectez automatiquement les échéances mentionnées dans les pièces, suivez les tâches
            administratives et classez la cote du dossier.
          </p>
        </div>

        <button
          type="button"
          disabled={isExtracting || legalCase.documents.length === 0}
          onClick={() => void handleExtract()}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {isExtracting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>Extraire délais & classer</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Confirmation explicite avant validation d'une diligence à conséquence externe */}
      {pendingConfirmTask && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold">Confirmation explicite requise</p>
                <p className="mt-0.5 text-amber-200/90">
                  Confirmez-vous avoir vérifié et validé la diligence : «{' '}
                  {pendingConfirmTask.title} » ?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirmTask(null)}
                className="rounded-lg border border-[#243149] bg-[#121A2B] px-3 py-1.5 text-[#CBD5E1]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleAdminTask(pendingConfirmTask.id);
                  setPendingConfirmTask(null);
                  notify('Diligence validée et marquée terminée.', 'success');
                }}
                className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500"
              >
                Confirmer l’exécution
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Liste des échéances */}
        <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-[#243149] pb-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-blue-400" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Échéancier du dossier ({legalCase.deadlines.length})
              </h3>
            </div>
          </div>

          {legalCase.deadlines.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">Aucune échéance enregistrée pour ce dossier.</p>
          ) : (
            <ul className="space-y-2.5">
              {legalCase.deadlines.map((dl) => (
                <li
                  key={dl.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onToggleDeadline(dl.id)}
                    className="flex flex-1 items-start gap-2.5 text-left"
                  >
                    {dl.done ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B]" />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`font-semibold ${
                          dl.done ? 'line-through text-[#64748B]' : 'text-[#F8FAFC]'
                        }`}
                      >
                        {dl.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8] tabular-nums">
                        <span className="font-mono text-blue-300">{dl.dueDate}</span>
                        {' · '}
                        <span>{dl.category}</span>
                        {dl.sourceDoc ? ` · ${dl.sourceDoc}` : ''}
                      </p>
                      {dl.notes && <p className="mt-1 text-[11px] text-[#94A3B8]">{dl.notes}</p>}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveDeadline(dl.id)}
                    className="rounded-lg p-1 text-[#64748B] hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label="Supprimer l'échéance"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Ajout manuel */}
          <form onSubmit={handleAddManual} className="space-y-3 border-t border-[#243149] pt-4">
            <p className="text-xs font-semibold text-[#E2E8F0]">Ajouter une échéance</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Intitulé (ex. Signification conclusions)"
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="flex-1 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CaseDeadline['category'])}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                >
                  <option value="procédure">Procédure</option>
                  <option value="prescription">Prescription</option>
                  <option value="audience">Audience</option>
                  <option value="contractuel">Contractuel</option>
                  <option value="administratif">Administratif</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note ou rappel (optionnel)"
                className="flex-1 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!title.trim() || !dueDate.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          </form>
        </section>

        {/* Tâches administratives + Classement des pièces */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
              <ClipboardList className="h-4 w-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Tâches & diligences ({tasks.length})
              </h3>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                Aucune diligence planifiée. Ajoutez une tâche (communication pièces, RPVA, courrier
                client…).
              </p>
            ) : (
              <ul className="space-y-2">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleTaskClick(task)}
                      className="flex flex-1 items-start gap-2 text-left"
                    >
                      {task.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B]" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`font-semibold ${
                            task.done ? 'line-through text-[#64748B]' : 'text-[#F8FAFC]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                          Rôle : {task.assigneeRole} · Priorité {task.priority}
                          {task.requiresHumanValidation ? ' · Validation requise' : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveAdminTask(task.id)}
                      className="rounded-lg p-1 text-[#64748B] hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label="Supprimer la tâche"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddTask} className="space-y-2.5 border-t border-[#243149] pt-3">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Ex. Communiquer bordereau de pièces adversaire"
                className="w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
              <div className="flex gap-2">
                <select
                  value={taskRole}
                  onChange={(e) => setTaskRole(e.target.value as LexiaRole)}
                  className="flex-1 rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                >
                  <option value="associe">Avocat associé</option>
                  <option value="collaborateur">Collaborateur</option>
                  <option value="juriste">Juriste</option>
                  <option value="assistant">Assistant juridique</option>
                </select>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as CaseAdminTask['priority'])}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                >
                  <option value="haute">Haute</option>
                  <option value="normale">Normale</option>
                  <option value="basse">Basse</option>
                </select>
                <button
                  type="submit"
                  disabled={!taskTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tâche</span>
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
            <h3 className="border-b border-[#243149] pb-3 text-sm font-semibold text-[#F8FAFC]">
              Classement des pièces ({legalCase.documents.length})
            </h3>
            {legalCase.documents.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">Aucune pièce importée.</p>
            ) : (
              <div className="space-y-2.5">
                {legalCase.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2.5 text-xs"
                  >
                    <span className="truncate font-mono text-[#E2E8F0]">{doc.name}</span>
                    <select
                      aria-label={`Catégorie pour ${doc.name}`}
                      value={doc.category || 'autre'}
                      onChange={(e) =>
                        onUpdateDocumentCategory(doc.id, e.target.value as DocumentCategory)
                      }
                      className="rounded-lg border border-[#243149] bg-[#121A2B] px-2 py-1 text-[11px] text-[#CBD5E1] focus:border-blue-500/60 focus:outline-none"
                    >
                      {DOC_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
