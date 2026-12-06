/**
 * @file Markdown.jsx
 * @description Small, safe Markdown renderer for assistant replies. It builds React elements only
 * (no HTML strings), so model or user text can never inject markup. Covers what the backend sends:
 * paragraphs, headings, bold/italic/code, fenced code, lists, quotes, pipe tables and links.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { getApiBaseUrl } from '../../../lib/baseApi.js';
import { cn } from '../../../lib/utils.js';

const API_ORIGIN = getApiBaseUrl().replace(/\/api\/v1$/, '');
const linkCls = 'font-medium text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-800 dark:text-emerald-300 dark:decoration-emerald-500/40 dark:hover:text-emerald-200';

/** Renders a link only for http(s) URLs or app paths; anything else (javascript:, data:) stays plain text. */
export function SafeLink({ href = '', children, className = linkCls }) {
  if (/^https?:\/\//i.test(href)) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
  }
  if (href.startsWith('/') && !href.startsWith('//')) {
    if (href.startsWith('/uploads')) {
      return <a href={`${API_ORIGIN}${href}`} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
    }
    return <Link to={href} className={className}>{children}</Link>;
  }
  return <>{children}</>;
}

// Order matters: code first so its content is never parsed further
const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\[[^\]\n]+\]\([^)\s]+\))|(\*[^*\s][^*\n]*?\*)|((?<![\w])_[^_\s][^_\n]*?_(?![\w]))/g;

function inline(text, keyBase = 'i') {
  const out = [];
  let last = 0;
  let m;
  const re = new RegExp(INLINE.source, 'g');
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${m.index}`;
    if (m[1]) out.push(<code key={key} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-[#0A110D] dark:text-emerald-200">{tok.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key} className="font-semibold text-slate-900 dark:text-white">{inline(tok.slice(2, -2), key)}</strong>);
    else if (m[3]) {
      const [, label, href] = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      out.push(<SafeLink key={key} href={href}>{inline(label, key)}</SafeLink>);
    } else out.push(<em key={key}>{inline(tok.slice(1, -1), key)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const LIST = /^\s*([-*]|\d+[.)])\s+(.*)$/;
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const startsBlock = (l, next) => /^```/.test(l) || /^#{1,3}\s/.test(l) || /^\s*>/.test(l) || LIST.test(l) || (isTableRow(l) && next !== undefined && isTableSep(next));

/** Parses Markdown into blocks; exported for the self-check below. */
export function parseBlocks(src = '') {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) {
      const body = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i++; // closing fence (or end)
      blocks.push({ type: 'code', text: body.join('\n') });
      continue;
    }
    const h = l.match(/^(#{1,3})\s+(.*)$/);
    if (h) { blocks.push({ type: 'h', level: h[1].length, text: h[2] }); i++; continue; }
    if (isTableRow(l) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(l);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push({ type: 'table', head, rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push({ type: 'quote', text: body.join('\n') });
      continue;
    }
    if (LIST.test(l)) {
      const ordered = /^\s*\d/.test(l);
      const items = [];
      while (i < lines.length && LIST.test(lines[i]) && /^\s*\d/.test(lines[i]) === ordered) items.push(lines[i++].match(LIST)[2]);
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    const body = [];
    while (i < lines.length && lines[i].trim() && !(body.length && startsBlock(lines[i], lines[i + 1]))) body.push(lines[i++]);
    blocks.push({ type: 'p', lines: body });
  }
  return blocks;
}

function withBreaks(lines, key) {
  return lines.flatMap((ln, j) => (j ? [<br key={`${key}-br${j}`} />, ...inline(ln, `${key}-${j}`)] : inline(ln, `${key}-${j}`)));
}

export function Markdown({ children, className }) {
  const blocks = parseBlocks(children);
  return (
    <div className={cn('space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200 [overflow-wrap:anywhere]', className)}>
      {blocks.map((b, k) => {
        const key = `b${k}`;
        switch (b.type) {
          case 'code':
            return (
              <pre key={key} className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200">
                <code>{b.text}</code>
              </pre>
            );
          case 'h': {
            const Tag = `h${b.level + 2}`; // h3–h5: a reply never outranks the page title
            const size = { 1: 'text-base', 2: 'text-[15px]', 3: 'text-sm' }[b.level];
            return <Tag key={key} className={cn('font-semibold text-slate-900 dark:text-white', size)}>{inline(b.text, key)}</Tag>;
          }
          case 'table':
            return (
              <div key={key} className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#1A3125]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0A110D]">
                    <tr>{b.head.map((c, j) => <th key={j} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold text-slate-600 dark:text-slate-300">{inline(c, `${key}h${j}`)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, ri) => (
                      <tr key={ri} className="border-t border-slate-100 dark:border-[#1A3125]">
                        {b.head.map((_, j) => <td key={j} className="px-3 py-2 tabular-nums text-slate-700 dark:text-slate-200">{inline(r[j] ?? '', `${key}r${ri}c${j}`)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'quote':
            return (
              <blockquote key={key} className="border-l-2 border-emerald-400 pl-3 text-slate-600 dark:border-emerald-500/60 dark:text-slate-300">
                {withBreaks(b.text.split('\n'), key)}
              </blockquote>
            );
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul';
            return (
              <Tag key={key} className={cn('space-y-1 pl-5 marker:text-slate-400', b.ordered ? 'list-decimal' : 'list-disc')}>
                {b.items.map((it, j) => <li key={j}>{inline(it, `${key}-${j}`)}</li>)}
              </Tag>
            );
          }
          default:
            return <p key={key}>{withBreaks(b.lines, key)}</p>;
        }
      })}
    </div>
  );
}
