import React from 'react';
import { motion } from 'motion/react';

interface LexiaEmblemProps {
  size?: 'sm' | 'lg';
}

export const LexiaEmblem: React.FC<LexiaEmblemProps> = ({ size = 'lg' }) => {
  if (size === 'sm') {
    return (
      <div className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-blue-500/35 bg-[#121A2B] shadow-[0_0_16px_rgba(59,130,246,0.18)]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-blue-400" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3v18M6 7h12M6 7l-2.5 5.5a2.5 2.5 0 0 0 5 0L6 7Zm12 0-2.5 5.5a2.5 2.5 0 0 0 5 0L18 7ZM8 21h8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center">
      <motion.div
        animate={{ scale: [1, 1.07, 1], opacity: [0.45, 0.72, 0.45] }}
        transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute h-24 w-24 rounded-full bg-gradient-to-tr from-blue-500/25 via-indigo-500/15 to-violet-500/25 blur-xl"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#2C3C5B] bg-[#121A2B]/90 shadow-[0_0_32px_rgba(59,130,246,0.2)] backdrop-blur-md"
      >
        <svg viewBox="0 0 32 32" className="h-8 w-8" fill="none">
          <defs>
            <linearGradient id="lexiaEmblemStroke" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#A78BFA" />
            </linearGradient>
          </defs>
          <path
            d="M16 4.5v23M7.5 9.5h17M7.5 9.5 4.5 17a3 3 0 0 0 6 0l-3-7.5Zm17 0L21.5 17a3 3 0 0 0 6 0l-3-7.5ZM10.5 27.5h11"
            stroke="url(#lexiaEmblemStroke)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </motion.div>
    </div>
  );
};
