import React, { useEffect, useState } from 'react';
import { useLightbox } from '../../contexts/LightboxContext';
import { runtime } from '../../lib/runtime';

export interface SafeImageProps {
  src?: string | null;
  alt: string;
  width?: number;
  height?: number;
  lightbox?: boolean;
  lightboxTitle?: string;
  fallback?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  srcSet?: string;
  sizes?: string;
  id?: string;
}

function sanitizeSrcSet(raw?: string): string | undefined {
  if (!raw) return undefined;
  const parts = raw
    .split(',')
    .map(entry => {
      const trimmed = entry.trim();
      if (!trimmed) return '';
      const tokens = trimmed.split(/\s+/);
      const url = runtime.safeUrl(tokens[0], true);
      if (!url) return '';
      return tokens.length > 1 ? `${url} ${tokens.slice(1).join(' ')}` : url;
    })
    .filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  width,
  height,
  lightbox = false,
  lightboxTitle,
  fallback = null,
  className = '',
  style,
  loading = 'lazy',
  decoding = 'async',
  srcSet,
  sizes,
  id
}) => {
  const { openLightbox } = useLightbox();
  const safeSrc = runtime.safeUrl(src, true);
  const safeSrcSet = sanitizeSrcSet(srcSet);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return <>{fallback}</>;
  }

  const handleOpen = (e: React.SyntheticEvent) => {
    if (!lightbox) return;
    e.stopPropagation();
    openLightbox(safeSrc, lightboxTitle || alt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLImageElement>) => {
    if (!lightbox) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      openLightbox(safeSrc, lightboxTitle || alt);
    }
  };

  const naturalStyle: React.CSSProperties = {
    height: 'auto',
    maxWidth: '100%',
    objectFit: 'contain',
    cursor: lightbox ? 'zoom-in' : undefined,
    ...style
  };

  return (
    <img
      id={id}
      src={safeSrc}
      srcSet={safeSrcSet}
      sizes={sizes}
      alt={alt}
      width={width && width > 0 ? Math.round(width) : undefined}
      height={height && height > 0 ? Math.round(height) : undefined}
      loading={loading}
      decoding={decoding}
      className={className || undefined}
      style={naturalStyle}
      role={lightbox ? 'button' : undefined}
      tabIndex={lightbox ? 0 : undefined}
      onClick={lightbox ? handleOpen : undefined}
      onKeyDown={lightbox ? handleKeyDown : undefined}
      onError={() => setFailed(true)}
    />
  );
};
