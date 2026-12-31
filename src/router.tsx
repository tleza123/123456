import React, { Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { useConfig } from './contexts/ConfigContext';
import {
  buildActivityPath,
  isCanonicalActivitySlug,
  normalizeActivitySlug
} from './lib/activityRoutes';
import { runtime } from './lib/runtime';
import { shortLink } from './lib/shortLink';
import ActivitiesPage from './pages/ActivitiesPage';
import ActivityDetailPage from './pages/ActivityDetailPage';
import HistoryPage from './pages/HistoryPage';
import HomePage from './pages/HomePage';

const AdminPage = React.lazy(() => import('./pages/AdminPage'));

const AdminFallback: React.FC = () => (
  <div className="dashboard-container admin-shell" aria-busy="true" aria-label="กำลังโหลดหน้าผู้ดูแลระบบ">
    <div className="data-skeleton" aria-hidden="true">
      <div className="skeleton-card">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
      <div className="skeleton-card">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    </div>
  </div>
);

export const RequireStudentSession: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { studentId } = useAuth();
  const location = useLocation();

  if (studentId) return children;

  const fullPath = `${location.pathname}${location.search || ''}${location.hash || ''}`;
  if (fullPath && fullPath !== '/' && !fullPath.startsWith('//')) {
    runtime.session.setItem('de06_pending_next', fullPath);
  }
  return <Navigate to={`/?next=${encodeURIComponent(fullPath)}`} replace />;
};

const LegacyIndexRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/${location.search || ''}${location.hash || ''}`} replace />;
};

const LegacyRedirectFallback: React.FC = () => (
  <div className="container" aria-busy="true" aria-label="กำลังโหลดข้อมูล">
    <div className="data-skeleton" aria-hidden="true">
      <div className="skeleton-card">
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    </div>
  </div>
);

const ActivityCategoryRoute: React.FC = () => {
  const { category } = useParams<{ category: string }>();
  const location = useLocation();
  const raw = String(category || '').trim();
  const normalized = normalizeActivitySlug(raw);

  if (normalized) {
    if (!isCanonicalActivitySlug(raw) || raw !== normalized) {
      return (
        <Navigate
          to={`/activity/${normalized}${location.search || ''}${location.hash || ''}`}
          replace
        />
      );
    }
    return <ActivitiesPage />;
  }

  return <ActivityDetailPage />;
};

const LegacyShopRedirect: React.FC = () => {
  const { loading, configFreshLoaded, allTasks, deShopActivityId } = useConfig();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (params.get('catalog') === '1') {
    return <Navigate to="/activity/shop" replace />;
  }
  if (loading && !configFreshLoaded && allTasks.length === 0) {
    return <LegacyRedirectFallback />;
  }
  return (
    <Navigate
      to={`/activity/shop/${encodeURIComponent(deShopActivityId)}${location.search || ''}${location.hash || ''}`}
      replace
    />
  );
};

const LegacyBookingRedirect: React.FC = () => {
  const { loading, configFreshLoaded, allTasks, deShopActivityId } = useConfig();
  const location = useLocation();
  if (loading && !configFreshLoaded && allTasks.length === 0) {
    return <LegacyRedirectFallback />;
  }
  return (
    <Navigate
      to={`/activity/shop/${encodeURIComponent(deShopActivityId)}${location.search || ''}${location.hash || ''}`}
      replace
    />
  );
};

const LegacyActivitiesListRedirect: React.FC = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const slug = normalizeActivitySlug(params.get('type'));
  if (slug) {
    return <Navigate to={`/activity/${slug}${location.hash || ''}`} replace />;
  }
  return <Navigate to={`/activity${location.search || ''}${location.hash || ''}`} replace />;
};

const LegacyActivitiesDetailRedirect: React.FC = () => {
  const { activityId } = useParams<{ activityId: string }>();
  const { loading, configFreshLoaded, allTasks, resolveActivity } = useConfig();
  const location = useLocation();
  const raw = String(activityId || '').trim();
  if (!raw) return <Navigate to="/activity" replace />;

  const matched = resolveActivity(raw);
  if (matched) {
    return (
      <Navigate
        to={`${buildActivityPath(matched)}${location.search || ''}${location.hash || ''}`}
        replace
      />
    );
  }
  if (loading && !configFreshLoaded && allTasks.length === 0) {
    return <LegacyRedirectFallback />;
  }
  return (
    <Navigate
      to={`/activity/item/${encodeURIComponent(raw)}${location.search || ''}${location.hash || ''}`}
      replace
    />
  );
};

const LegacyActivityHtmlRedirect: React.FC = () => {
  const { loading, configFreshLoaded, allTasks, resolveActivity } = useConfig();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const rawId = String(params.get('id') || params.get('activity') || params.get('form') || '').trim();
  const code = shortLink.normalize(params.get('a'));
  const targetRef = rawId && !/[\/\\\r\n]/.test(rawId) ? rawId : code;

  if (!targetRef) {
    return <Navigate to="/activity" replace />;
  }
  const matched = resolveActivity(targetRef);
  if (matched) {
    return <Navigate to={`${buildActivityPath(matched)}${location.hash || ''}`} replace />;
  }
  if (loading && !configFreshLoaded && allTasks.length === 0) {
    return <LegacyRedirectFallback />;
  }
  return <Navigate to={`/activity/item/${encodeURIComponent(targetRef)}${location.hash || ''}`} replace />;
};

const LegacyFormsRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/activity/form${location.search || ''}${location.hash || ''}`} replace />;
};

const LegacyHistoryRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/history${location.search || ''}${location.hash || ''}`} replace />;
};

const LegacyAdminRedirect: React.FC = () => {
  const location = useLocation();
  return <Navigate to={`/admin${location.search || ''}${location.hash || ''}`} replace />;
};

export const AppRoutes: React.FC = () => (
  <Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/index.html" element={<LegacyIndexRedirect />} />

    {/* Canonical 3-part Activity Routes: /activity -> /activity/:category -> /activity/:category/:activityId */}
    <Route
      path="/activity"
      element={
        <RequireStudentSession>
          <ActivitiesPage />
        </RequireStudentSession>
      }
    />
    <Route
      path="/activity/item/:activityId"
      element={
        <RequireStudentSession>
          <ActivityDetailPage />
        </RequireStudentSession>
      }
    />
    <Route
      path="/activity/:category"
      element={
        <RequireStudentSession>
          <ActivityCategoryRoute />
        </RequireStudentSession>
      }
    />
    <Route
      path="/activity/:category/:activityId"
      element={
        <RequireStudentSession>
          <ActivityDetailPage />
        </RequireStudentSession>
      }
    />

    <Route
      path="/history"
      element={
        <RequireStudentSession>
          <HistoryPage />
        </RequireStudentSession>
      }
    />

    <Route
      path="/admin"
      element={
        <Suspense fallback={<AdminFallback />}>
          <AdminPage />
        </Suspense>
      }
    />

    {/* Legacy URL Redirects & Consolidation */}
    <Route path="/activities" element={<LegacyActivitiesListRedirect />} />
    <Route path="/activities/" element={<LegacyActivitiesListRedirect />} />
    <Route
      path="/activities/:activityId"
      element={
        <RequireStudentSession>
          <LegacyActivitiesDetailRedirect />
        </RequireStudentSession>
      }
    />
    <Route path="/shop" element={<LegacyShopRedirect />} />
    <Route path="/shop/" element={<LegacyShopRedirect />} />
    <Route path="/shop.html" element={<LegacyShopRedirect />} />
    <Route path="/booking" element={<LegacyBookingRedirect />} />
    <Route path="/booking/" element={<LegacyBookingRedirect />} />
    <Route path="/booking.html" element={<LegacyBookingRedirect />} />
    <Route path="/activity.html" element={<LegacyActivityHtmlRedirect />} />
    <Route path="/forms" element={<LegacyFormsRedirect />} />
    <Route path="/forms/" element={<LegacyFormsRedirect />} />
    <Route path="/forms.html" element={<LegacyFormsRedirect />} />
    <Route path="/history.html" element={<LegacyHistoryRedirect />} />
    <Route path="/admin.html" element={<LegacyAdminRedirect />} />

    {/* Safe fallback */}
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
