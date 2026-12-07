/**
 * @file Select.jsx
 * @description Drop-in replacement for the native <select>, themed for the app. Native option menus are drawn by
 * the OS (blue Windows highlight, no dark mode), so this renders its own listbox while keeping the native API:
 *   <Select value={v} onChange={(e) => set(e.target.value)} className="w-48"><option value="a">A</option></Select>
 * - Children are plain <option>s (static, mapped or conditional). `hidden` options act as placeholders.
 * - A visually hidden native <select> stays in the DOM, so name/required/form submit and react-hook-form
 *   `register()` (ref + onChange) keep working; onChange receives { target: thatSelect }.
 * - The menu renders in a portal with fixed positioning, so modals and overflow-hidden cards don't clip it;
 *   it opens upward when there's no room below.
 * - Keyboard: arrows, Home/End, Enter/Space, Escape, Tab, type-ahead. Click outside closes.
 * className: only layout/size tokens (width, margins, height, padding, text size, radius, grid/flex) are kept;
 * colours come from the theme so every dropdown looks the same.
 */

import React, { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

const cn = (...c) => c.filter(Boolean).join(' ');

const textOf = (node) => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf(node.props.children);
  return '';
};

/** Flatten <option> children (arrays from .map, fragments, conditionals) into plain data */
const readOptions = (children, out = []) => {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) return readOptions(child.props.children, out);
    if (child.type === 'optgroup') return readOptions(child.props.children, out);
    if (child.type !== 'option') return;
    const label = textOf(child.props.children);
    out.push({
      value: child.props.value !== undefined ? String(child.props.value) : label,
      label,
      disabled: Boolean(child.props.disabled),
      hidden: Boolean(child.props.hidden)
    });
  });
  return out;
};

// Layout / size tokens that may carry over from the old native className (with any variant prefix)
const KEEP = /^(?:[a-z0-9-]+:)*-?(?:w-|min-w-|max-w-|h-|min-h-|flex-|flex$|grow|shrink|basis-|col-span|col-start|row-span|self-|order-|m[trblxy]?-|p[trblxy]?-|text-(?:xs|sm|base|lg|\[\d)|rounded|hidden$|block$|inline-block$|font-(?:medium|semibold|bold))/;
const splitClass = (cls = '') => {
  const keep = String(cls).split(/\s+/).filter((t) => t && KEEP.test(t));
  const outer = keep.filter((t) => /^(?:[a-z0-9-]+:)*-?(?:w-|min-w-|max-w-|flex-|flex$|grow|shrink|basis-|col-span|col-start|row-span|self-|order-|m[trblxy]?-|hidden$|block$|inline-block$)/.test(t));
  const inner = keep.filter((t) => !outer.includes(t));
  return { outer: outer.join(' '), inner: inner.join(' ') };
};

const MENU_GAP = 6;
const MENU_MAX = 272;

export const Select = forwardRef(function Select(
  { value, defaultValue, onChange, onBlur, children, className, disabled, name, id, required, placeholder, icon: Icon, 'aria-label': ariaLabel, title, autoFocus, ...rest },
  ref
) {
  const options = readOptions(children);
  const controlled = value !== undefined;
  const [inner, setInner] = useState(() => (defaultValue !== undefined ? String(defaultValue) : options.find((o) => !o.disabled)?.value ?? ''));
  const current = controlled ? (value == null ? '' : String(value)) : inner;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const native = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const uid = useId();
  const listId = `${uid}-list`;

  const visible = options.filter((o) => !o.hidden);
  const selected = options.find((o) => o.value === current);
  const selectedVisibleIndex = visible.findIndex((o) => o.value === current);

  // react-hook-form (and similar) set the native element's value directly on reset; mirror that in uncontrolled mode
  const setNativeRef = useCallback(
    (el) => {
      native.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
      if (el && !controlled && !el.__themedSelect) {
        const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
        Object.defineProperty(el, 'value', {
          configurable: true,
          get() { return proto.get.call(el); },
          set(v) { proto.set.call(el, v); setInner(String(v ?? '')); }
        });
        el.__themedSelect = true;
      }
    },
    [ref, controlled]
  );

  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - MENU_GAP - 8;
    const above = r.top - MENU_GAP - 8;
    const up = below < Math.min(MENU_MAX, 180) && above > below;
    const maxHeight = Math.max(120, Math.min(MENU_MAX, up ? above : below));
    setPos({ left: r.left, width: Math.max(r.width, 160), top: up ? undefined : r.bottom + MENU_GAP, bottom: up ? window.innerHeight - r.top + MENU_GAP : undefined, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    const onMove = (e) => {
      if (menu.current?.contains(e.target)) return; // scrolling the list itself
      place();
    };
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (trigger.current?.contains(e.target) || menu.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    if (open) menu.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const openMenu = () => {
    if (disabled) return;
    setActive(Math.max(0, selectedVisibleIndex));
    setOpen(true);
  };

  const choose = (opt) => {
    setOpen(false);
    trigger.current?.focus();
    if (!opt || opt.disabled || opt.value === current) return;
    const el = native.current;
    if (el) {
      const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      proto.set.call(el, opt.value);
    }
    if (!controlled) setInner(opt.value);
    onChange?.({ target: el || { value: opt.value, name }, currentTarget: el, type: 'change', preventDefault() {}, stopPropagation() {} });
  };

  const step = (from, dir) => {
    for (let i = from + dir; i >= 0 && i < visible.length; i += dir) if (!visible[i].disabled) return i;
    return from;
  };

  const onKeyDown = (e) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': setActive((i) => step(i, 1)); break;
      case 'ArrowUp': setActive((i) => step(i, -1)); break;
      case 'Home': setActive(step(-1, 1)); break;
      case 'End': setActive(step(visible.length, -1)); break;
      case 'Enter':
      case ' ': choose(visible[active]); break;
      case 'Escape':
        e.stopPropagation(); // don't also close the surrounding modal
        setOpen(false);
        break;
      case 'Tab': setOpen(false); return;
      default: {
        if (e.key.length !== 1) return;
        const now = Date.now();
        typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
        const hit = visible.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.text));
        if (hit >= 0) setActive(hit);
        return;
      }
    }
    e.preventDefault();
  };

  const { outer, inner: innerCls } = splitClass(className);
  const hasHeight = /(?:^|\s)(?:[a-z0-9-]+:)*h-/.test(innerCls);
  const hasPadX = /(?:^|\s)(?:[a-z0-9-]+:)*p[xl]?-/.test(innerCls);
  const hasText = /(?:^|\s)(?:[a-z0-9-]+:)*text-/.test(innerCls);
  const hasRadius = /(?:^|\s)(?:[a-z0-9-]+:)*rounded/.test(innerCls);
  const listText = /(?:^|\s)text-xs\b/.test(innerCls) ? 'text-xs' : 'text-sm';
  // Native selects size to their content unless given a width; keep that so rows don't stretch
  const sized = /(?:^|\s)(?:[a-z0-9-]+:)?(?:w-|flex-1|grow|hidden$|block$|inline-block$|col-span)/.test(outer);
  const isPlaceholder = !selected || selected.hidden || (selected.value === '' && !!placeholder);
  const shown = selected ? selected.label : placeholder || '';

  return (
    <div className={cn('min-w-0', outer, !sized && 'inline-block')}>
      <button
        {...rest}
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-activedescendant={open && visible[active] ? `${uid}-opt-${active}` : undefined}
        title={title}
        autoFocus={autoFocus}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className={cn(
          'flex w-full items-center gap-2 border bg-white text-left text-slate-800 transition-colors cursor-pointer dark:bg-[#0A110D] dark:text-slate-100',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/30',
          'disabled:cursor-not-allowed disabled:opacity-60',
          hasHeight ? '' : 'min-h-[2.25rem] py-2',
          hasPadX ? '' : 'pl-3 pr-2.5',
          hasText ? '' : 'text-sm',
          hasRadius ? '' : 'rounded-lg',
          open ? 'border-[#00C471] ring-2 ring-[#00C471]/20' : 'border-slate-200 hover:border-slate-300 dark:border-[#1A3125] dark:hover:border-[#24452F]',
          innerCls
        )}
      >
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />}
        <span className={cn('min-w-0 flex-1 truncate', isPlaceholder && 'text-slate-400 dark:text-slate-500')}>{shown || ' '}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {/* After the button: a wrapping <label> activates its first labelable child, which must be the button */}
      <select
        ref={setNativeRef}
        name={name}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        {...(controlled ? { value: current, onChange: () => {} } : { defaultValue: defaultValue !== undefined ? String(defaultValue) : undefined })}
        className="sr-only"
      >
        {options.map((o, i) => (
          <option key={`${o.value}-${i}`} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>

      {open &&
        pos &&
        createPortal(
          <ul
            ref={menu}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
            className="z-[300] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-[0_10px_30px_rgba(15,23,42,0.12)] animate-in fade-in zoom-in-95 duration-100 dark:border-[#1A3125] dark:bg-[#111D17] dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
          >
            {visible.length === 0 && <li className="px-2.5 py-2 text-xs text-slate-400">No options</li>}
            {visible.map((o, i) => {
              const isSel = o.value === current;
              return (
                <li
                  key={`${o.value}-${i}`}
                  id={`${uid}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={o.disabled || undefined}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors',
                    listText,
                    o.disabled ? 'cursor-not-allowed text-slate-300 dark:text-slate-600' : 'cursor-pointer',
                    !o.disabled && i === active && 'bg-slate-100 dark:bg-[#13221B]',
                    !o.disabled && (isSel ? 'font-semibold text-[#049856] dark:text-[#00C471]' : 'text-slate-700 dark:text-slate-200')
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {isSel && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </div>
  );
});

export default Select;
