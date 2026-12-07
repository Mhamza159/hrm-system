/**
 * @file PolicyDocsPage.jsx
 * @description Knowledge base: the files the assistant reads to answer policy questions.
 * HR uploads, previews, edits, switches documents on/off and removes them.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, ExternalLink, Eye, FileText, Layers, Pencil, Search, Trash2, Type, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import {
  useDeletePolicyDocMutation,
  useGetPolicyDocsQuery,
  useUpdatePolicyDocMutation
} from '../chatbotApi.js';
import { POLICY_CATEGORIES, PolicyUploadModal, fmtBytes } from '../components/PolicyUploadModal.jsx';
import { Dialog, Field, StaggerItem, StaggerList, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { KpiGrid, KpiTile } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { Select } from '../../../components/common/Select.jsx';

const LIMIT = 10;
const LOW_TEXT = 200;
const STATES = [
  { key: '', label: 'All' },
  { key: 'true', label: 'Active' },
  { key: 'false', label: 'Inactive' }
];
const TYPE_TONE = {
  pdf: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  docx: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  doc: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  txt: 'bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
};
const kChars = (n) => `${(Math.round(((Number(n) || 0) / 1000) * 10) / 10).toLocaleString()}k`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

function FileBadge({ type }) {
  const t = String(type || '').toLowerCase();
  return (
    <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-lg ${TYPE_TONE[t] || TYPE_TONE.txt}`}>
      <FileText className="h-4 w-4" aria-hidden="true" />
      <span className="absolute -bottom-1 rounded bg-white px-1 text-[9px] font-bold uppercase leading-tight shadow-sm dark:bg-[#0A110D]">{t || 'file'}</span>
    </span>
  );
}

function TextIndexed({ length }) {
  return (Number(length) || 0) < LOW_TEXT ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> No readable text
    </span>
  ) : (
    <span className="text-xs text-slate-500 dark:text-slate-400">Text indexed: {kChars(length)} chars</span>
  );
}

function Switch({ on, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:opacity-50 ${
        on ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-[#1A3125]'
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  );
}

function PreviewDialog({ doc, onClose }) {
  return (
    <Dialog
      open={Boolean(doc)}
      onClose={onClose}
      title={doc?.title || 'Document'}
      subtitle={doc && `${doc.category} · ${String(doc.fileType || '').toUpperCase()} · ${fmtBytes(doc.fileSize)} · uploaded ${fmtDate(doc.createdAt)}`}
      icon={Eye}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        doc?.fileUrl && (
          <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer" className={btn.primary}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open file
          </a>
        )
      }
    >
      {doc && (
        <div className="space-y-5">
          <section>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Description</h3>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{doc.description || 'No description.'}</p>
          </section>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">What the assistant reads (first 1,500 characters)</h3>
              <TextIndexed length={doc.textLength} />
            </div>
            {doc.extractedText ? (
              <pre className="mt-2 max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200">
                {doc.extractedText}
              </pre>
            ) : (
              <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                No text could be read from this file. It is probably scanned or image-only, so the assistant only knows its title and description.
              </p>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}

function EditDialog({ doc, onClose }) {
  const [form, setForm] = useState({ title: '', category: 'General', description: '' });
  const [update, { isLoading }] = useUpdatePolicyDocMutation();
  useEffect(() => {
    if (doc) setForm({ title: doc.title || '', category: doc.category || 'General', description: doc.description || '' });
  }, [doc]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const tooShort = form.title.trim().length < 2;

  const save = async (e) => {
    e.preventDefault();
    if (tooShort) return;
    try {
      await update({ id: doc._id, title: form.title.trim(), category: form.category, description: form.description.trim() }).unwrap();
      toast.success('Document updated.');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the changes.');
    }
  };

  return (
    <Dialog
      open={Boolean(doc)}
      onClose={onClose}
      busy={isLoading}
      title="Edit document"
      subtitle="The file stays the same; only these details change."
      icon={Pencil}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="policy-edit-form" className={btn.primary} disabled={isLoading || tooShort}>
            {isLoading ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <form id="policy-edit-form" onSubmit={save} className="max-w-2xl space-y-4">
        <Field label="Title" htmlFor="pe-title" error={tooShort ? 'Title needs at least 2 characters.' : null}>
          <input id="pe-title" className={inputCls} value={form.title} maxLength={200} onChange={set('title')} />
        </Field>
        <Field label="Category" htmlFor="pe-category">
          <Select id="pe-category" className={inputCls} value={form.category} onChange={set('category')}>
            {POLICY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Description" htmlFor="pe-desc" optional>
          <textarea id="pe-desc" rows={5} maxLength={1000} className={textareaCls} value={form.description} onChange={set('description')} />
        </Field>
      </form>
    </Dialog>
  );
}

export const PolicyDocsPage = () => {
  const { can } = usePermission();
  const canManage = can('chatbot.policy.manage');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [isActive, setIsActive] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: res, isLoading, isFetching, error, refetch } = useGetPolicyDocsQuery({
    page,
    limit: LIMIT,
    search: search || undefined,
    category: category || undefined,
    isActive: isActive || undefined
  });
  // shortcut: KPIs come from the first 100 docs (server page cap); add a stats endpoint if a library grows past that
  const { data: allRes } = useGetPolicyDocsQuery({ page: 1, limit: 100 });
  const [update, { isLoading: toggling }] = useUpdatePolicyDocMutation();
  const [remove, { isLoading: deleting }] = useDeletePolicyDocMutation();

  const stats = useMemo(() => {
    const all = allRes?.data?.items || [];
    return {
      total: allRes?.data?.total ?? 0,
      active: all.filter((d) => d.isActive).length,
      categories: new Set(all.map((d) => d.category)).size,
      chars: all.reduce((s, d) => s + (Number(d.textLength) || 0), 0)
    };
  }, [allRes]);

  const docs = res?.data?.items || [];
  const total = res?.data?.total || 0;
  const totalPages = res?.data?.totalPages || 1;
  const filtered = Boolean(search || category || isActive);

  const toggle = async (doc, on) => {
    try {
      await update({ id: doc._id, isActive: on }).unwrap();
      toast.success(on ? `“${doc.title}” is active. The assistant can use it.` : `“${doc.title}” is off. The assistant will ignore it.`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not change the status.');
    }
  };

  const confirmDelete = async () => {
    try {
      await remove(removing._id).unwrap();
      toast.success('Document removed.');
      setRemoving(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not remove the document.');
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="table" title="Loading knowledge base" />;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Knowledge base</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Files the assistant reads to answer policy questions. Published Company Policies are included automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {canManage && (
            <button type="button" className={btn.primary} onClick={() => setUploadOpen(true)}>
              <UploadCloud className="h-4 w-4" aria-hidden="true" /> Upload document
            </button>
          )}
        </div>
      </header>

      <KpiGrid cols="grid-cols-2 xl:grid-cols-4">
        <KpiTile icon={BookOpen} label="Documents" value={stats.total} hint="Everything uploaded, on or off." />
        <KpiTile icon={CheckCircle2} tone="blue" label="Active" value={stats.active} hint="Documents the assistant reads right now." />
        <KpiTile icon={Layers} tone="violet" label="Categories covered" value={stats.categories} format={(v) => `${Math.round(v)} of ${POLICY_CATEGORIES.length}`} hint="Topics with at least one document." />
        <KpiTile icon={Type} tone="amber" label="Text indexed" value={stats.chars} format={(v) => `${kChars(v)} chars`} hint="Readable text pulled out of the files." />
      </KpiGrid>

      <div className={`${cardCls} flex flex-col gap-3 p-3 md:flex-row md:items-center`}>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search documents"
            placeholder="Search by title or description"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className={`${inputCls} pl-9`}
          />
        </div>
        <Select
          aria-label="Category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className={`${inputCls} md:w-48`}
        >
          <option value="">All categories</option>
          {POLICY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <div className={tabBarCls} role="tablist" aria-label="Status">
          {STATES.map((s) => (
            <button
              key={s.label}
              type="button"
              role="tab"
              aria-selected={isActive === s.key}
              className={tabCls(isActive === s.key)}
              onClick={() => {
                setIsActive(s.key);
                setPage(1);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {error && !res ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />
      ) : docs.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="No documents match" description="Try another search, category or status." />
        ) : (
          <EmptyState
            icon={BookOpen}
            title="No documents yet"
            description="Upload your handbook, leave policy or attendance rules and the assistant will use them to answer questions."
            action={canManage ? { label: 'Upload document', icon: UploadCloud, onClick: () => setUploadOpen(true) } : null}
          />
        )
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <StaggerList className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {docs.map((doc) => (
              <StaggerItem key={doc._id} className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B] md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <FileBadge type={doc.fileType} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreview(doc)}
                        className="truncate text-left text-sm font-semibold text-slate-900 hover:text-[#049856] focus-visible:outline-none focus-visible:underline dark:text-white dark:hover:text-emerald-300"
                      >
                        {doc.title}
                      </button>
                      <Chip meta={{ label: doc.category, tone: 'emerald' }} />
                      {!doc.isActive && <Chip meta={{ label: 'Off', tone: 'slate' }} />}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>{fmtBytes(doc.fileSize)}</span>
                      <span>{doc.uploadedBy?.name || 'Unknown'}</span>
                      <span>{fmtDate(doc.createdAt)}</span>
                      <TextIndexed length={doc.textLength} />
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 self-end md:self-auto">
                  {canManage && (
                    <label className="mr-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Switch on={Boolean(doc.isActive)} disabled={toggling} onChange={(on) => toggle(doc, on)} label={`Assistant uses ${doc.title}`} />
                      <span className="hidden sm:inline">{doc.isActive ? 'Active' : 'Off'}</span>
                    </label>
                  )}
                  <button type="button" className={btn.ghost} onClick={() => setPreview(doc)} aria-label={`Preview ${doc.title}`}>
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {canManage && (
                    <>
                      <button type="button" className={btn.ghost} onClick={() => setEditing(doc)} aria-label={`Edit ${doc.title}`}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={`${btn.ghost} hover:text-rose-600 dark:hover:text-rose-400`}
                        onClick={() => setRemoving(doc)}
                        aria-label={`Delete ${doc.title}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </StaggerItem>
            ))}
          </StaggerList>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
              <span>
                {(page - 1) * LIMIT + 1}–{Math.min(page * LIMIT, total)} of {total}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <span>Page {page} of {totalPages}</span>
                <button type="button" className={btn.quiet} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      <PolicyUploadModal isOpen={uploadOpen} onClose={() => setUploadOpen(false)} />
      <PreviewDialog doc={preview} onClose={() => setPreview(null)} />
      <EditDialog doc={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Delete this document?"
        message="The assistant will stop using it straight away. This cannot be undone."
        confirmText="Delete"
        isDestructive
        isLoading={deleting}
        details={removing && <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{removing.title}</p>}
        onConfirm={confirmDelete}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
};

export default PolicyDocsPage;
