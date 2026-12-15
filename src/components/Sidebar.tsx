import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Check,
  FilePenLine,
  Folder,
  LayoutDashboard,
  MessageSquare,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Search,
  SearchCheck,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CabinetWorkspace, ConversationThread, UserProfile } from '../types/lexia';
import { LexiaEmblem } from './ui/LexiaEmblem';

export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'research'
  | 'analysis'
  | 'drafting'
  | 'cases'
  | 'pilot'
  | 'settings'
  | 'account';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onNewConversation: () => void;
  conversations: ConversationThread[];
  activeConversationId: string;
  onSelectConversation: (convId: string) => void;
  onRenameConversation: (convId: string, title: string) => void;
  onDeleteConversation: (convId: string) => void;
  userProfile: UserProfile;
  activeCabinet: CabinetWorkspace;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Tableau de bord', Icon: LayoutDashboard },
  { id: 'assistant', label: 'Assistant juridique', Icon: Sparkles },
  { id: 'research', label: 'Recherche juridique', Icon: Search },
  { id: 'analysis', label: 'Analyse de dossiers', Icon: SearchCheck },
  { id: 'drafting', label: 'Rédaction juridique', Icon: FilePenLine },
  { id: 'cases', label: 'Mes dossiers', Icon: Folder },
  { id: 'pilot', label: 'Pilote & Évaluation', Icon: Award },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  onNewConversation,
  conversations,
  activeConversationId,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  userProfile,
  activeCabinet,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startEditing = (conv: ConversationThread) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitEdit = (convId: string) => {
    if (draftTitle.trim()) {
      onRenameConversation(convId, draftTitle.trim());
    }
    setEditingId(null);
  };

  const renderContent = (isMobile: boolean) => {
    const isCollapsed = !isMobile && collapsed;

    return (
      <div className="flex h-full flex-col bg-[#0D1220] text-[#E2E8F0]">
        {/* En-tête logo + toggle */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-[#243149] px-3.5 shrink-0">
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => {
                onSelectSection('assistant');
                if (isMobile) onCloseMobile();
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <LexiaEmblem size="sm" />
              <div className="min-w-0">
                <span className="block font-display text-sm font-bold tracking-wide text-[#F8FAFC]">
                  LEXIA
                </span>
                <span className="block truncate text-[10px] font-medium text-blue-400">
                  Intelligence juridique
                </span>
              </div>
            </button>
          )}

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-xl p-2 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
              aria-label="Fermer le menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`rounded-xl p-2 text-[#94A3B8] transition-colors hover:bg-[#172136] hover:text-white ${
                isCollapsed ? 'mx-auto' : ''
              }`}
              title={isCollapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
              aria-label={isCollapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Bouton Nouvelle conversation très visible */}
        <div className="p-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              if (isMobile) onCloseMobile();
            }}
            className={`flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 font-medium text-white shadow-[0_0_22px_rgba(37,99,235,0.3)] transition-all hover:bg-blue-500 ${
              isCollapsed ? 'px-2 py-2.5' : 'px-3.5 py-2.5 text-xs'
            }`}
            title="Nouvelle conversation"
          >
            <MessageSquarePlus className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span className="whitespace-nowrap">Nouvelle conversation</span>}
          </button>
        </div>

        {/* Navigation principale */}
        <nav aria-label="Navigation principale" className="space-y-1 px-2.5 shrink-0">
          {!isCollapsed && (
            <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Outils juridiques
            </p>
          )}
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = currentSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectSection(id);
                  if (isMobile) onCloseMobile();
                }}
                title={isCollapsed ? label : undefined}
                className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  isCollapsed ? 'justify-center' : ''
                } ${active ? 'text-white' : 'text-[#94A3B8] hover:bg-[#121A2B] hover:text-[#F1F5F9]'}`}
              >
                {active && (
                  <motion.span
                    layoutId={isMobile ? 'sidebar-active-pill-mobile' : 'sidebar-active-pill'}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl border border-blue-500/35 bg-[#16223A]"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 shrink-0 ${
                    active ? 'text-blue-400' : 'text-[#94A3B8]'
                  }`}
                />
                {!isCollapsed && <span className="relative z-10 truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Historique des conversations */}
        <div className="mt-5 flex-1 overflow-y-auto px-2.5">
          {!isCollapsed && (
            <>
              <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Conversations récentes
              </p>

              {conversations.length === 0 ? (
                <p className="px-2 py-2 text-[11px] text-[#64748B]">
                  Aucune conversation enregistrée pour ce cabinet.
                </p>
              ) : (
                <ul className="space-y-1">
                  {conversations.map((conv) => {
                    const isSelected =
                      currentSection === 'assistant' && activeConversationId === conv.id;
                    const isEditing = editingId === conv.id;

                    return (
                      <li key={conv.id} className="group relative">
                        {isEditing ? (
                          <div className="flex items-center gap-1 rounded-xl border border-blue-500/50 bg-[#121A2B] px-2 py-1.5">
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEdit(conv.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              className="w-full bg-transparent text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitEdit(conv.id)}
                              className="rounded p-1 text-emerald-400 hover:bg-[#172136]"
                              aria-label="Valider le titre"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                              isSelected
                                ? 'bg-[#121A2B] text-white border border-[#243149]'
                                : 'text-[#94A3B8] hover:bg-[#121A2B]/70 hover:text-[#E2E8F0]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConversation(conv.id);
                                if (isMobile) onCloseMobile();
                              }}
                              className="flex flex-1 items-center gap-2 min-w-0 text-left"
                            >
                              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                              <span className="truncate">{conv.title}</span>
                            </button>

                            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditing(conv)}
                                className="rounded p-1 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                                title="Renommer"
                                aria-label="Renommer la conversation"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteConversation(conv.id)}
                                className="rounded p-1 text-[#94A3B8] hover:bg-rose-500/15 hover:text-rose-400"
                                title="Supprimer"
                                aria-label="Supprimer la conversation"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>

        {/* Pied de barre : Profil avocat + Paramètres / RGPD */}
        <div className="border-t border-[#243149] p-2.5 shrink-0">
          {!isCollapsed && (
            <div className="mb-2 rounded-xl border border-[#243149] bg-[#121A2B] px-3 py-2.5">
              <p className="truncate text-xs font-semibold text-[#F8FAFC]">
                {userProfile.fullName}
              </p>
              <p className="truncate text-[11px] text-[#94A3B8]">
                {activeCabinet.name}
              </p>
            </div>
          )}

          <div className={`flex ${isCollapsed ? 'flex-col gap-1' : 'items-center gap-1'}`}>
            <button
              type="button"
              onClick={() => {
                onSelectSection('settings');
                if (isMobile) onCloseMobile();
              }}
              title="Paramètres & Profil"
              className={`flex flex-1 items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                isCollapsed ? 'justify-center' : ''
              } ${
                currentSection === 'settings'
                  ? 'bg-[#16223A] text-white'
                  : 'text-[#94A3B8] hover:bg-[#121A2B] hover:text-white'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span className="truncate">Paramètres</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectSection('account');
                if (isMobile) onCloseMobile();
              }}
              title="Compte & RGPD"
              className={`flex flex-1 items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                isCollapsed ? 'justify-center' : ''
              } ${
                currentSection === 'account'
                  ? 'bg-[#16223A] text-white'
                  : 'text-[#94A3B8] hover:bg-[#121A2B] hover:text-white'
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span className="truncate">RGPD</span>}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Sidebar desktop fixe animée */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 72 : 268 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="no-print fixed inset-y-0 left-0 z-40 hidden border-r border-[#243149] lg:block overflow-hidden"
      >
        {renderContent(false)}
      </motion.aside>

      {/* Drawer mobile */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="no-print fixed inset-0 z-50 flex lg:hidden"
          >
            <div
              className="fixed inset-0 bg-[#080B14]/80 backdrop-blur-xs"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 h-full w-[272px] border-r border-[#243149] shadow-2xl"
            >
              {renderContent(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
