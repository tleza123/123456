import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { navProgress, uiMotion } from '../../lib/runtime';

export const NavProgressBar: React.FC = () => {
  const location = useLocation();
  const [active, setActive] = useState(false);
  const isFirstMount = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    navProgress.stop();
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    if (uiMotion.reduced()) {
      setActive(false);
      return;
    }
    setActive(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setActive(false);
      timerRef.current = null;
    }, 220);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [location.pathname, location.search]);

  return (
    <div
      id="nav-progress-bar"
      className={`ui-nav-progress${active ? ' is-active' : ''}`}
      aria-hidden="true"
    >
      <div className="ui-nav-progress-bar" />
    </div>
  );
};
