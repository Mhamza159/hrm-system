import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function extractArray(res) {
  if (Array.isArray(res)) return res;
  const data = res?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.docs)) return data.docs;
  if (Array.isArray(data?.employees)) return data.employees;
  if (Array.isArray(res?.items)) return res.items;
  if (Array.isArray(res?.docs)) return res.docs;
  if (Array.isArray(res?.employees)) return res.employees;
  return [];
}
