import {type ReactNode, useId, useState} from 'react';
import CodeBlock from '@theme/CodeBlock';

interface SourceCodeCardProps {
  title: string;
  language: string;
  children: string;
  description?: string;
  filename?: string;
  defaultOpen?: boolean;
}

export default function SourceCodeCard({
  title,
  language,
  children,
  description,
  filename,
  defaultOpen = false,
}: SourceCodeCardProps): ReactNode {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const lineCount = children.trim().split('\n').length;

  return (
    <div className="source-code-card">
      {/* Card header */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={contentId}
        className="source-code-card-header"
      >
        <div className="source-code-card-title-group">
          {/* File icon */}
          <div className="source-code-card-icon" aria-hidden="true">
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5" />
            </svg>
          </div>
          <div className="source-code-card-copy">
            <div className="source-code-card-title">{title}</div>
            {description && (
              <div className="source-code-card-description">{description}</div>
            )}
          </div>
        </div>

        <div className="source-code-card-meta">
          {/* Meta badges */}
          {filename && (
            <span className="source-code-card-badge source-code-card-badge--mono">
              {filename}
            </span>
          )}
          <span className="source-code-card-badge">
            {lineCount} lines
          </span>

          {/* Chevron */}
          <svg
            className="source-code-card-chevron"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Collapsible code block */}
      <div id={contentId} className="source-code-card-body" hidden={!open}>
        {open && (
          <CodeBlock language={language} showLineNumbers title={filename}>
            {children.trim()}
          </CodeBlock>
        )}
      </div>
    </div>
  );
}
