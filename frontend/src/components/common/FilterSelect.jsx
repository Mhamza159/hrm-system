/**
 * @file FilterSelect.jsx
 * @description Filter-bar dropdown that takes an options array instead of <option> children.
 * Thin wrapper over the app-wide themed Select. options: [{ value, label }]
 */

import React from 'react';
import { Select } from './Select.jsx';

export function FilterSelect({ value, onChange, options = [], icon, label, className }) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      icon={icon}
      aria-label={label}
      className={`w-full rounded-xl text-xs ${className || ''}`}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export default FilterSelect;
