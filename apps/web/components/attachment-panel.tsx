'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { EmptyNotice, ErrorNotice } from './notice';
import { ArrowUpRightIcon, FileTextIcon, UploadIcon } from './icons';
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
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['attachments', entityType, entityId],
    queryFn: () => api.attachments(entityType, entityId),
  });
  const upload = useMutation({
    mutationFn: (file: File) => api.uploadAttachment(entityType, entityId, file),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['attachments', entityType, entityId] }),
  });
  const rows = query.data ?? [];

  return (
    <section className="pf-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEFEA] px-4 py-3.5">
        <div className="min-w-0">
          <div className="pf-card-title">Documents</div>
          <div className="pf-card-subtitle">
            Supporting PDF, image, or text records linked to this transaction.
          </div>
        </div>
        {canUpload ? (
          <label className="pf-btn cursor-pointer">
            <UploadIcon size={13} />
            <span>{upload.isPending ? 'Uploading…' : 'Attach file'}</span>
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
        <div className="p-4 text-[12.5px] text-[#6E737A]">
          Loading documents…
        </div>
      ) : query.error ? (
        <div className="p-4">
          <ErrorNotice message={query.error.message} />
        </div>
      ) : !rows.length ? (
        <div className="p-4">
          <EmptyNotice>No supporting documents attached.</EmptyNotice>
        </div>
      ) : (
        <div className="divide-y divide-[#EFEFEA]">
          {rows.map((a: any) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#FAF9F7]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[#E4E4E0] bg-[#FAF9F7] text-[#4A4F55]">
                  <FileTextIcon size={14} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-[#111315]">
                    {a.originalName}
                  </div>
                  <div className="pf-mono mt-0.5 truncate text-[11px] text-[#6E737A]">
                    {Math.max(1, Math.round(Number(a.sizeBytes) / 1024))} KB ·{' '}
                    {formatDateTime(a.createdAt)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="pf-btn shrink-0"
                onClick={() => api.downloadAttachment(a.id)}
              >
                <span>Open</span>
                <ArrowUpRightIcon size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
