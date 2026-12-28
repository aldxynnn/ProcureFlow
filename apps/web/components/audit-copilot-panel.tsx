'use client';
import { useLanguage } from './language';

import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, type AuditCopilotResponse } from '../lib/api';
import { CheckIcon, CopyIcon, MessageSquareIcon, SendIcon } from './icons';
import { ErrorNotice } from './notice';

const STARTER_CHIPS = [
  'Explain root cause & financial impact',
  'Draft formal vendor dispute email',
  'Summarize vendor anomaly history',
] as const;

export function AuditCopilotPanel({
  invoiceId,
  invoiceNumber,
  defaultEngine,
  onCopied,
}: {
  invoiceId: string;
  invoiceNumber: string;
  defaultEngine: string;
  onCopied?: (msg: string) => void;
}) {
  const { tr, lang } = useLanguage();
  const [question, setQuestion] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [response, setResponse] = useState<AuditCopilotResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const askMutation = useMutation({
    mutationFn: (prompt: string) => {
      const history = response
        ? [
            { role: 'user' as const, content: lastQuestion },
            {
              role: 'assistant' as const,
              content: response.answer.slice(0, 1200),
            },
          ]
        : [];
      return api.askAuditCopilot(
        invoiceId,
        { question: prompt, history },
        lang,
      );
    },
    onSuccess: (data, prompt) => {
      setLastQuestion(prompt);
      setResponse(data);
      setQuestion('');
      setCopied(false);
    },
  });

  function submitPrompt(prompt: string) {
    const clean = prompt.trim();
    if (clean.length < 2 || askMutation.isPending) return;
    askMutation.mutate(clean);
  }

  function onFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitPrompt(question);
  }

  async function handleCopy() {
    if (!response?.answer) return;
    try {
      await navigator.clipboard.writeText(response.answer);
      setCopied(true);
      onCopied?.(tr('Copilot response copied to clipboard.'));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopied?.(tr('Select the response text below to copy.'));
    }
  }

  const activeEngine =
    response?.engine || defaultEngine || 'deterministic-engine';

  return (
    <section
      className="pf-panel overflow-hidden print:hidden"
      aria-label={tr('Ask Audit Copilot')}
    >
      <div className="flex items-start justify-between gap-2 border-b border-line-subtle bg-subtle px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-base font-semibold text-ink">
            <MessageSquareIcon size={15} className="text-accent" />
            <span>{tr('Ask Audit Copilot')}</span>
          </div>
          <p className="mt-0.5 text-xs text-ink-tertiary">
            {tr('Grounded strictly in')} {invoiceNumber}
            {tr(', linked PO/GRN, and vendor history.')}
          </p>
        </div>
        <span
          className="pf-mono shrink-0 rounded-sm border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ink-secondary"
          title={tr('Evaluation engine: {0}', activeEngine)}
        >
          {tr('Grounded')}
        </span>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap gap-1.5">
          {STARTER_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={askMutation.isPending}
              onClick={() => submitPrompt(tr(chip))}
              className="rounded-sm border border-line bg-subtle px-2.5 py-1.5 text-left text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50"
            >
              {tr(chip)}
            </button>
          ))}
        </div>

        <form onSubmit={onFormSubmit} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            maxLength={1000}
            className="pf-input min-w-0 flex-1 text-sm"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={tr(
              'Ask about variance, approval history, or vendor record…',
            )}
            aria-label={tr('Ask Audit Copilot question')}
            disabled={askMutation.isPending}
          />
          <button
            type="submit"
            disabled={askMutation.isPending || question.trim().length < 2}
            className="pf-btn shrink-0"
            aria-label={tr('Send question to Audit Copilot')}
          >
            <SendIcon size={14} />
            <span>{askMutation.isPending ? tr('Checking…') : tr('Ask')}</span>
          </button>
        </form>

        {askMutation.error ? (
          <div className="mt-3">
            <ErrorNotice message={(askMutation.error as Error).message} />
          </div>
        ) : null}

        {askMutation.isPending ? (
          <div className="mt-3 space-y-2 border-t border-line-subtle pt-3">
            <div className="pf-skeleton h-3 w-3/4" />
            <div className="pf-skeleton h-3 w-full" />
            <div className="pf-skeleton h-3 w-5/6" />
          </div>
        ) : null}

        {response && !askMutation.isPending ? (
          <div className="mt-3 border-t border-line-subtle pt-3">
            <div className="flex items-center justify-between gap-2 pb-2">
              <span className="truncate text-xs font-semibold text-ink">
                {tr(lastQuestion)}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="pf-btn pf-btn-sm shrink-0"
              >
                {copied ? (
                  <>
                    <CheckIcon size={12} className="text-accent" />
                    <span>{tr('Copied')}</span>
                  </>
                ) : (
                  <>
                    <CopyIcon size={12} />
                    <span>{tr('Copy')}</span>
                  </>
                )}
              </button>
            </div>

            <pre className="max-h-[260px] overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-secondary">
              {response.answer}
            </pre>

            {response.keyFacts?.length ? (
              <ul className="mt-3 space-y-1.5 border-t border-line-subtle pt-2.5 text-xs text-ink-secondary">
                {response.keyFacts.map((fact, idx) => (
                  <li key={idx} className="pf-num flex items-start gap-2">
                    <span className="pf-dot mt-1.5 bg-accent" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {response.citations?.length ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line-subtle pt-2.5">
                {response.citations.slice(0, 6).map((cite, idx) => (
                  <span
                    key={`${cite}-${idx}`}
                    className="pf-mono rounded-sm border border-line bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-secondary"
                  >
                    {cite}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
