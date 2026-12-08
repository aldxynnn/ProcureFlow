'use client';

import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, type AuditCopilotResponse } from '../lib/api';
import {
  CheckIcon,
  CopyIcon,
  MessageSquareIcon,
  SendIcon,
} from './icons';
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
  const [question, setQuestion] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [response, setResponse] = useState<AuditCopilotResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const askMutation = useMutation({
    mutationFn: (prompt: string) => {
      const history = response
        ? [
            { role: 'user' as const, content: lastQuestion },
            { role: 'assistant' as const, content: response.answer.slice(0, 1200) },
          ]
        : [];
      return api.askAuditCopilot(invoiceId, { question: prompt, history });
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
      onCopied?.('Copilot response copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopied?.('Select the response text below to copy.');
    }
  }

  const activeEngine = response?.engine || defaultEngine || 'deterministic-engine';

  return (
    <section
      className="pf-panel p-5 print:hidden"
      aria-label="Ask Audit Copilot"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-900">
            <MessageSquareIcon size={14} className="text-[#0b3b4e]" />
            <span>Ask Audit Copilot</span>
          </div>
          <p className="mt-0.5 text-[10.5px] text-slate-500">
            Grounded strictly in {invoiceNumber}, linked PO/GRN, and vendor history.
          </p>
        </div>
        <span
          className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600"
          title="Active AI engine"
        >
          {activeEngine}
        </span>
      </div>

      {/* 3 One-Click Starter Chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {STARTER_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={askMutation.isPending}
            onClick={() => submitPrompt(chip)}
            className="rounded-[7px] border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-[10.5px] font-medium text-slate-700 transition-colors hover:border-[#0b3b4e]/40 hover:bg-[#edf5f7] hover:text-[#0b3b4e] disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={onFormSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          maxLength={1000}
          className="pf-input min-w-0 flex-1 !py-2 text-[11.5px]"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about variance, SoD, vendor history…"
          aria-label="Ask Audit Copilot question"
          disabled={askMutation.isPending}
        />
        <button
          type="submit"
          disabled={askMutation.isPending || question.trim().length < 2}
          className="pf-btn pf-btn-primary shrink-0 !px-3 !py-2"
          aria-label="Send question to Audit Copilot"
        >
          <SendIcon size={13} />
          <span>{askMutation.isPending ? 'Thinking…' : 'Ask'}</span>
        </button>
      </form>

      {askMutation.error ? (
        <div className="mt-3">
          <ErrorNotice message={(askMutation.error as Error).message} />
        </div>
      ) : null}

      {askMutation.isPending ? (
        <div className="mt-3 space-y-2 rounded-[9px] border border-slate-200 bg-slate-50/70 p-3">
          <div className="pf-skeleton h-3 w-3/4 rounded" />
          <div className="pf-skeleton h-3 w-full rounded" />
          <div className="pf-skeleton h-3 w-5/6 rounded" />
        </div>
      ) : null}

      {response && !askMutation.isPending ? (
        <div className="mt-3 rounded-[9px] border border-slate-200 bg-slate-50/60 p-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
            <span className="truncate text-[10px] font-bold uppercase tracking-[0.06em] text-[#0b3b4e]">
              {lastQuestion}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-slate-300"
            >
              {copied ? (
                <>
                  <CheckIcon size={11} className="text-emerald-700" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <CopyIcon size={11} />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <pre className="mt-2.5 max-h-[260px] overflow-y-auto whitespace-pre-wrap font-sans text-[11px] leading-[1.58] text-slate-700">
            {response.answer}
          </pre>

          {response.keyFacts?.length ? (
            <ul className="mt-2.5 space-y-1 border-t border-slate-200/70 pt-2 text-[10.5px] text-slate-600">
              {response.keyFacts.map((fact, idx) => (
                <li key={idx} className="pf-num flex items-start gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0b3b4e]" />
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {response.citations?.length ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-slate-200/70 pt-2">
              {response.citations.slice(0, 6).map((cite, idx) => (
                <span
                  key={`${cite}-${idx}`}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-600"
                >
                  {cite}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
