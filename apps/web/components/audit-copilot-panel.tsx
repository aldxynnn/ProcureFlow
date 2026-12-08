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
            {
              role: 'assistant' as const,
              content: response.answer.slice(0, 1200),
            },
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

  const activeEngine =
    response?.engine || defaultEngine || 'deterministic-engine';

  return (
    <section
      className="pf-panel overflow-hidden print:hidden"
      aria-label="Ask Audit Copilot"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#EEF2F6] bg-[#F8FAFC] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0F172A]">
            <MessageSquareIcon size={14} className="text-[#2563EB]" />
            <span>Ask Audit Copilot</span>
          </div>
          <p className="mt-0.5 text-[11.5px] text-[#64748B]">
            Grounded strictly in {invoiceNumber}, linked PO/GRN, and vendor
            history.
          </p>
        </div>
        <span
          className="pf-mono shrink-0 rounded-[5px] border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#475569]"
          title="Active AI engine"
        >
          {activeEngine}
        </span>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap gap-1.5">
          {STARTER_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={askMutation.isPending}
              onClick={() => submitPrompt(chip)}
              className="rounded-[7px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[#334155] transition-colors hover:border-[#93C5FD] hover:bg-[#F5F9FF] hover:text-[#1D4ED8] disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        <form onSubmit={onFormSubmit} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            maxLength={1000}
            className="pf-input min-w-0 flex-1 text-[12.5px]"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about variance, SoD, vendor history…"
            aria-label="Ask Audit Copilot question"
            disabled={askMutation.isPending}
          />
          <button
            type="submit"
            disabled={askMutation.isPending || question.trim().length < 2}
            className="pf-btn pf-btn-primary shrink-0"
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
          <div className="mt-3 space-y-2 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="pf-skeleton h-3 w-3/4 rounded" />
            <div className="pf-skeleton h-3 w-full rounded" />
            <div className="pf-skeleton h-3 w-5/6 rounded" />
          </div>
        ) : null}

        {response && !askMutation.isPending ? (
          <div className="mt-3 rounded-[9px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
              <span className="truncate text-[11.5px] font-semibold text-[#0F172A]">
                {lastQuestion}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="pf-btn pf-btn-sm shrink-0"
              >
                {copied ? (
                  <>
                    <CheckIcon size={11} className="text-[#2563EB]" />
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

            <pre className="mt-2.5 max-h-[260px] overflow-y-auto whitespace-pre-wrap font-sans text-[12px] leading-[1.55] text-[#334155]">
              {response.answer}
            </pre>

            {response.keyFacts?.length ? (
              <ul className="mt-2.5 space-y-1 border-t border-[#E2E8F0] pt-2.5 text-[11.5px] text-[#475569]">
                {response.keyFacts.map((fact, idx) => (
                  <li key={idx} className="pf-num flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {response.citations?.length ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-[#E2E8F0] pt-2.5">
                {response.citations.slice(0, 6).map((cite, idx) => (
                  <span
                    key={`${cite}-${idx}`}
                    className="pf-mono rounded-[5px] border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#475569]"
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
