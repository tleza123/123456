import { useEffect } from 'react';

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const clean = String(title || '').trim();
    document.title = clean ? `${clean} — DIGITAL ENTREPRENEUR` : 'DIGITAL ENTREPRENEUR';
  }, [title]);
}
