/**
 * @file ClientModal.jsx
 * @description Modal for registering and editing corporate clients sponsoring projects.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.1)
 */

import React, { useState, useEffect } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { useCreateClientMutation, useUpdateClientMutation } from '../projectsApi.js';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const EMPTY = { name: '', companyName: '', email: '', phone: '', address: '', currency: 'PKR' };

export const ClientModal = ({ isOpen, onClose, client = null }) => {
  const [createClient, { isLoading: isCreating }] = useCreateClientMutation();
  const [updateClient, { isLoading: isUpdating }] = useUpdateClientMutation();
  const isLoading = isCreating || isUpdating;

  const [formData, setFormData] = useState(EMPTY);

  useEffect(() => {
    setFormData(
      client
        ? {
            name: client.name || '',
            companyName: client.companyName || '',
            email: client.email || '',
            phone: client.phone || '',
            address: client.address || '',
            currency: client.currency || 'PKR'
          }
        : EMPTY
    );
  }, [client, isOpen]);

  const set = (key) => (e) => setFormData({ ...formData, [key]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.companyName.trim() || !formData.email.trim()) {
      toast.error('Contact name, company name, and email are required');
      return;
    }

    try {
      if (client) {
        await updateClient({ id: client._id, ...formData }).unwrap();
        toast.success(`Client "${formData.companyName}" updated successfully`);
      } else {
        await createClient(formData).unwrap();
        toast.success(`Client "${formData.companyName}" registered successfully`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save client profile');
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Building2}
      title={client ? 'Edit client' : 'New client'}
      subtitle={client ? 'Update contact details and billing currency.' : 'Add a client you can attach to projects.'}
     
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>
            Cancel
          </button>
          <button type="submit" form="client-form" disabled={isLoading} className={btn.primary}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {client ? 'Save changes' : 'Create client'}
          </button>
        </>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Company name" htmlFor="client-company">
          <input id="client-company" type="text" required placeholder="e.g. Acme Corporation" value={formData.companyName} onChange={set('companyName')} className={inputCls} />
        </Field>
        <Field label="Primary contact" htmlFor="client-name">
          <input id="client-name" type="text" required placeholder="e.g. Jane Doe" value={formData.name} onChange={set('name')} className={inputCls} />
        </Field>
        <Field label="Email" htmlFor="client-email">
          <input id="client-email" type="email" required placeholder="client@acme.com" value={formData.email} onChange={set('email')} className={inputCls} />
        </Field>
        <Field label="Phone" htmlFor="client-phone" optional>
          <input id="client-phone" type="text" placeholder="+92 300 1234567" value={formData.phone} onChange={set('phone')} className={inputCls} />
        </Field>
        <Field label="Billing currency" htmlFor="client-currency">
          <Select id="client-currency" value={formData.currency} onChange={set('currency')} className={inputCls}>
            <option value="PKR">PKR - Pakistani Rupee</option>
            <option value="USD">USD - US Dollar</option>
            <option value="EUR">EUR - Euro</option>
            <option value="GBP">GBP - British Pound</option>
            <option value="AED">AED - UAE Dirham</option>
          </Select>
        </Field>
        <Field label="Billing address" htmlFor="client-address" optional>
          <input id="client-address" type="text" placeholder="Street, City, Country" value={formData.address} onChange={set('address')} className={inputCls} />
        </Field>
      </form>
    </Dialog>
  );
};
