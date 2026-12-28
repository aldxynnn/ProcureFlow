'use client';
import { useLanguage } from './language';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { EmptyNotice, ErrorNotice } from './notice';
import { DownloadIcon, FileTextIcon, UploadIcon } from './icons';
import { formatDateTime } from '../lib/format';

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.txt';

export function AttachmentPanel({
  entityType,
  entityId,
  canUpload = true,
}: {
  entityType: string;
  entityId: string;
  canUpload?: boolean;
}) {
  const { tr, lang } = useLanguage();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['attachments', entityType, entityId],
    queryFn: () => api.attachments(entityType, entityId),
  });
  const upload = useMutation({
    mutationFn: (file: File) =>
      api.uploadAttachment(entityType, entityId, file),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['attachments', entityType, entityId] }),
  });
  const rows = query.data ?? [];

  return (
    <section className="pf-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3.5">
        <div className="min-w-0">
          <div className="pf-card-title">{tr('Documents')}</div>
          <div className="pf-card-subtitle">
            {tr(
              'Supporting PDF, image, or text records linked to this transaction.',
            )}
          </div>
        </div>
        {canUpload ? (
          <label className="pf-btn cursor-pointer">
            <UploadIcon size={14} />
            <span>
              {upload.isPending ? tr('Uploading…') : tr('Attach file')}
            </span>
            <input
              className="sr-only"
              type="file"
              accept={ACCEPT}
              disabled={upload.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = '';
                if (file) upload.mutate(file);
              }}
            />
          </label>
        ) : null}
      </div>

      {upload.error ? (
        <div className="p-4">
          <ErrorNotice message={upload.error.message} />
        </div>
      ) : null}

      {query.isLoading ? (
        <div className="p-4 text-sm text-ink-tertiary">
          {tr('Loading documents…')}
        </div>
      ) : query.error ? (
        <div className="p-4">
          <ErrorNotice message={query.error.message} />
        </div>
      ) : !rows.length ? (
        <div className="p-4">
          <EmptyNotice>{tr('No supporting documents attached.')}</EmptyNotice>
        </div>
      ) : (
        <div className="divide-y divide-line-subtle">
          {rows.map((a: any) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-subtle"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-subtle text-ink-secondary">
                  <FileTextIcon size={15} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink">
                    {a.originalName}
                  </div>
                  <div className="pf-mono mt-0.5 truncate text-xs text-ink-tertiary">
                    {Math.max(1, Math.round(Number(a.sizeBytes) / 1024))} KB ·{' '}
                    {formatDateTime(a.createdAt, lang)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="pf-btn pf-btn-sm shrink-0"
                onClick={() => api.downloadAttachment(a.id)}
              >
                <DownloadIcon size={13} />
                <span>{tr('Open')}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
