import React from 'react';

interface MarkdownTextProps {
  content: string;
  className?: string;
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold text-[#F8FAFC]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={keyIdx++}
          className="rounded border border-[#243149] bg-[#0D1220] px-1.5 py-0.5 font-mono text-[0.88em] text-blue-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({ content, className = '' }) => {
  const lines = (content || '').split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let keyCounter = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={keyCounter++} className="my-2 list-disc space-y-1.5 pl-5 text-[#CBD5E1]">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    if (trimmed.startsWith('### ')) {
      flushList();
      elements.push(
        <h4
          key={keyCounter++}
          className="mt-4 mb-1.5 font-display text-sm font-semibold text-blue-300"
        >
          {renderInline(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      flushList();
      elements.push(
        <h3
          key={keyCounter++}
          className="mt-5 mb-2 font-display text-[15px] font-semibold text-[#F8FAFC]"
        >
          {renderInline(trimmed.slice(3))}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      flushList();
      elements.push(
        <h2
          key={keyCounter++}
          className="mt-5 mb-2 font-display text-base font-semibold text-[#F8FAFC]"
        >
          {renderInline(trimmed.slice(2))}
        </h2>
      );
    } else if (trimmed.startsWith('> ')) {
      flushList();
      elements.push(
        <blockquote
          key={keyCounter++}
          className="my-2.5 rounded-xl border border-[#243149] bg-[#0D1220] px-4 py-2.5 text-[13px] leading-relaxed text-[#CBD5E1]"
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
    } else if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
    } else if (/^\d+\.\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^\d+\.\s+/, ''));
    } else {
      flushList();
      elements.push(
        <p key={keyCounter++} className="my-2 leading-relaxed text-[#E2E8F0]">
          {renderInline(trimmed)}
        </p>
      );
    }
  }

  flushList();

  return <div className={`text-[14px] ${className}`}>{elements}</div>;
};
