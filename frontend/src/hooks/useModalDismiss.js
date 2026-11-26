import { useEffect } from 'react';

/**
 * Dismisses a modal when the user presses Escape while it is open.
 */
export const useModalDismiss = (isOpen, onClose) => {
  useEffect(() => {
    if (!isOpen || typeof onClose !== 'function') return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);
};
