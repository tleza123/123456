import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { runtime } from '../lib/runtime';

export interface LightboxContextValue {
  isOpen: boolean;
  imageUrl: string;
  title: string;
  openLightbox: (url: string, title?: string) => void;
  closeLightbox: () => void;
}

const LightboxContext = createContext<LightboxContextValue | null>(null);

export const LightboxProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [title, setTitle] = useState('');

  const openLightbox = useCallback((url: string, caption?: string) => {
    const safe = runtime.safeUrl(url, true);
    if (!safe) return;
    setImageUrl(safe);
    setTitle(runtime.stripEmojis(caption || '').trim() || 'ภาพขยาย');
    setIsOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo<LightboxContextValue>(
    () => ({ isOpen, imageUrl, title, openLightbox, closeLightbox }),
    [isOpen, imageUrl, title, openLightbox, closeLightbox]
  );

  return <LightboxContext.Provider value={value}>{children}</LightboxContext.Provider>;
};

export function useLightbox(): LightboxContextValue {
  const ctx = useContext(LightboxContext);
  if (!ctx) throw new Error('useLightbox must be used inside LightboxProvider');
  return ctx;
}
