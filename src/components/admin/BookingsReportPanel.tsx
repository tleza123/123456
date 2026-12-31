import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  Menu,
  Percent,
  RefreshCw,
  ShoppingBag,
  Wallet
} from 'lucide-react';
import {
  buildTSV,
  copyTextWithFallback,
  exportArrayToCSV,
  runtime
} from '../../lib/runtime';
import {
  buildBookingExportRows,
  createEmptySizeBreakdownStats,
  fetchAdminBookings
} from '../../services/bookingService';
import { getDb } from '../../services/firebase';
import type { AdminBookingItem, SizeBreakdownStats, SlipEntry } from '../../types/booking';
import type { AdminAuthState } from '../../types/config';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { Pager } from '../ui/Pager';
import { SkeletonList } from '../ui/Skeleton';

export interface BookingsExportState {
  complete: boolean;
  headers: string[];
  rows: (string | number)[][];
}

export interface BookingsReportPanelProps {
  active: boolean;
  adminAuth: AdminAuthState;
  studentsMap: Record<string, string>;
  refreshSignal?: number;
  onOpenImageModal: (url: string, title: string) => void;
  onOpenSlipModal: (title: string, slips: SlipEntry[], fallbackTransferDateTime: string) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
  onExportStateChange: (state: BookingsExportState) => void;
}

const PAGE_SIZE = 50;

const SIZE_CARDS_CONFIG = [
  { key: 'xs', label: 'XS', bg: '#f0fdf4', border: '#bbf7d0', color: '#166534', badgeBg: '#dcfce7' },
  { key: 's', label: 'S', bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af', badgeBg: '#dbeafe' },
  { key: 'm', label: 'M', bg: '#fdf4ff', border: '#f5d0fe', color: '#86198f', badgeBg: '#fae8ff' },
  { key: 'l', label: 'L', bg: '#fff7ed', border: '#fed7aa', color: '#9a3412', badgeBg: '#ffedd5' },
  { key: 'xl', label: 'XL', bg: '#fef2f2', border: '#fecaca', color: '#991b1b', badgeBg: '#fee2e2' },
  { key: 'xxl', label: '2XL', bg: '#faf5ff', border: '#e9d5ff', color: '#6b21a8', badgeBg: '#f3e8ff' },
  { key: 'other', label: 'อื่นๆ / พิเศษ', bg: '#f8fafc', border: '#cbd5e1', color: '#334155', badgeBg: '#e2e8f0' }
] as const;

export const BookingsReportPanel: React.FC<BookingsReportPanelProps> = ({
  active,
  adminAuth,
  studentsMap,
  refreshSignal = 0,
  onOpenImageModal,
  onOpenSlipModal,
  onToast,
  onExportStateChange
}) => {
  const [scope, setScope] = useState<'current' | 'combined'>('current');
  const [bookingsList, setBookingsList] = useState<AdminBookingItem[]>([]);
  const [stats, setStats] = useState<SizeBreakdownStats>(createEmptySizeBreakdownStats);
  const [bookingsComplete, setBookingsComplete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [failureBanner, setFailureBanner] = useState('');
  const [sizeView, setSizeView] = useState<'paid' | 'all' | 'pending'>('paid');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [page, setPage] = useState(1);

  const generationRef = useRef(0);
  const fingerprintRef = useRef('');
  const listenersRef = useRef<Array<() => void>>([]);
  const liveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tableBodyRef = useRef<HTMLTableSectionElement>(null);
  const prevRefreshSignalRef = useRef(refreshSignal);
  const adminAuthRef = useRef(adminAuth);
  adminAuthRef.current = adminAuth;

  const stopListeners = useCallback(() => {
    listenersRef.current.forEach(stop => {
      try {
        stop();
      } catch {
        // Ignore unsubscribe error
      }
    });
    listenersRef.current = [];
    if (liveTimerRef.current) {
      clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const built = buildBookingExportRows(bookingsList);
    onExportStateChange({
      complete: !loading && bookingsComplete,
      headers: built.headers,
      rows: built.rows
    });
  }, [bookingsComplete, bookingsList, loading, onExportStateChange]);

  const loadData = useCallback(
    async (
      targetScope: 'current' | 'combined',
      forceRefresh = false,
      liveSnapshots?: unknown[]
    ) => {
      if (!adminAuth.isAuthenticated) return;
      if (!liveSnapshots) stopListeners();

      const generation = ++generationRef.current;
      const adminId = adminAuth.adminId;
      const cacheKey = `admin:bookings:${adminId}:${targetScope}`;

      if (!liveSnapshots) {
        setLoading(true);
        setFailureBanner('');
        setStatusMessage('กำลังโหลดข้อมูลการจองและยอดสรุป');
      }

      type BookingsFetchResult = Awaited<ReturnType<typeof fetchAdminBookings>>;
      type BookingsFetchOutcome =
        | { result: BookingsFetchResult; error: null }
        | { result: null; error: unknown };

      const runFetch = async (): Promise<BookingsFetchOutcome> => {
        try {
          const result = await fetchAdminBookings({
            scope: targetScope,
            studentsMap,
            liveSnapshots
          });
          return { result, error: null };
        } catch (error) {
          return { result: null, error };
        }
      };

      try {
        const res = liveSnapshots
          ? await runFetch()
          : await runtime.request(cacheKey, runFetch, 30000, forceRefresh);

        if (!liveSnapshots && (!res || !res.result || !res.result.bookingsComplete || res.error)) {
          runtime.invalidate(cacheKey);
        }

        if (generation !== generationRef.current || adminId !== adminAuthRef.current.adminId) {
          return;
        }

        if (!res || res.error || !res.result) {
          fingerprintRef.current = '';
          setBookingsList([]);
          setStats(createEmptySizeBreakdownStats());
          setBookingsComplete(false);
          setStatusMessage('ยังยืนยันยอดสรุปไม่ได้');
          setFailureBanner('โหลดข้อมูลไม่ครบ กรุณาดึงข้อมูลล่าสุด');
          return;
        }

        const result = res.result;
        fingerprintRef.current = result.fingerprint;
        setBookingsList(result.list);
        setStats(result.stats);
        setBookingsComplete(result.bookingsComplete);

        if (!result.bookingsComplete) {
          const failMsg = result.failures
            .map(f =>
              runtime.isPermissionError(f.error)
                ? `ไม่มีสิทธิ์อ่าน${f.name === 'orders_shirts' ? 'ข้อมูลจากระบบเดิม' : 'การจองปัจจุบัน'}`
                : f.name === 'orders_shirts'
                  ? 'โหลดข้อมูลจากระบบเดิมไม่สำเร็จ'
                  : 'โหลดการจองปัจจุบันไม่สำเร็จ'
            )
            .join(' · ');
          setStatusMessage(
            `แสดงรายการที่อ่านได้ ${result.list.length} รายการ · ยังยืนยันยอดรวมไม่ได้ · ${failMsg}`
          );
          setFailureBanner('โหลดข้อมูลไม่ครบ ยังยืนยันยอดแยกไซส์ไม่ได้');
          return;
        }

        const missingPaid = result.list.some(b => b.paidAmount === null);
        setStatusMessage(
          `โหลดครบ ${result.list.length} รายการ · ${
            targetScope === 'current' ? 'เฉพาะการจองปัจจุบัน' : 'รวมการจองจากระบบเดิม'
          }${missingPaid ? ' · บางรายการไม่มีจำนวนเงินชำระที่บันทึกไว้' : ''}`
        );
        setFailureBanner('');

        if (
          !liveSnapshots &&
          active &&
          !document.hidden &&
          adminAuthRef.current.isAuthenticated &&
          listenersRef.current.length === 0
        ) {
          const db = await getDb();
          const queries = [db.collection('bookings')];
          if (targetScope === 'combined') queries.push(db.collection('orders_shirts'));
          if (!queries.every(q => typeof q.onSnapshot === 'function')) return;

          const snapshots: Array<any> = Array(queries.length).fill(null);
          queries.forEach((query, idx) => {
            const unsub = query.onSnapshot(
              (snapshot: any) => {
                if (
                  adminId !== adminAuthRef.current.adminId ||
                  !adminAuthRef.current.isAuthenticated ||
                  document.hidden ||
                  snapshot?.metadata?.fromCache
                ) {
                  return;
                }
                snapshots[idx] = snapshot;
                if (!snapshots.every(Boolean)) return;
                const nextFp = JSON.stringify(
                  snapshots.map(s => (s.docs || []).map((d: any) => [d.id, d.data ? d.data() : {}]))
                );
                if (nextFp === fingerprintRef.current) return;
                if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
                liveTimerRef.current = setTimeout(() => {
                  if (
                    !document.hidden &&
                    adminAuthRef.current.isAuthenticated &&
                    adminId === adminAuthRef.current.adminId
                  ) {
                    runtime.invalidate('admin:bookings:');
                    void loadData(targetScope, true, snapshots);
                  }
                }, 150);
              },
              () => {
                stopListeners();
                setStatusMessage('การอัปเดตสดหยุดลง กรุณาดึงข้อมูลล่าสุด');
              }
            );
            if (typeof unsub === 'function') listenersRef.current.push(unsub);
          });
        }
      } finally {
        if (generation === generationRef.current && !liveSnapshots) {
          setLoading(false);
        }
      }
    },
    [active, adminAuth.adminId, adminAuth.isAuthenticated, stopListeners, studentsMap]
  );

  useEffect(() => {
    if (!active || !adminAuth.isAuthenticated) {
      stopListeners();
      return;
    }
    void loadData(scope, false);
    return () => stopListeners();
  }, [active, adminAuth.isAuthenticated, scope, loadData, stopListeners]);

  useEffect(() => {
    if (refreshSignal > 0 && refreshSignal !== prevRefreshSignalRef.current) {
      prevRefreshSignalRef.current = refreshSignal;
      if (active && adminAuth.isAuthenticated) {
        void loadData(scope, true);
      }
      return;
    }
    prevRefreshSignalRef.current = refreshSignal;
  }, [refreshSignal, active, adminAuth.isAuthenticated, scope, loadData]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        stopListeners();
      } else if (active && adminAuth.isAuthenticated) {
        void loadData(scope, false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [active, adminAuth.isAuthenticated, scope, loadData, stopListeners]);

  const filtered = useMemo(() => {
    return bookingsList.filter(b => {
      const matchQuery =
        !debouncedSearch ||
        b.studentId.toLowerCase().includes(debouncedSearch) ||
        b.name.toLowerCase().includes(debouncedSearch);
      const matchStatus = statusFilter === 'all' || b.status === statusFilter;
      return matchQuery && matchStatus;
    });
  }, [bookingsList, debouncedSearch, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExportCSV = () => {
    if (loading || !bookingsComplete) {
      onToast('กรุณาโหลดข้อมูลให้ครบก่อนส่งออก', 'error');
      return;
    }
    if (bookingsList.length === 0) {
      onToast('ไม่มีข้อมูลการจองสำหรับส่งออก', 'error');
      return;
    }
    const { headers, rows } = buildBookingExportRows(bookingsList);
    exportArrayToCSV('DE06_Shirt_Bookings.csv', headers, rows);
    onToast('ดาวน์โหลด DE06_Shirt_Bookings.csv สำเร็จ', 'success');
  };

  const handleCopyBookings = async () => {
    if (loading || !bookingsComplete) {
      onToast('กรุณาโหลดข้อมูลให้ครบก่อนส่งออก', 'error');
      return;
    }
    if (bookingsList.length === 0) {
      onToast('ไม่มีข้อมูลการจองสำหรับคัดลอก', 'error');
      return;
    }
    const { headers, rows } = buildBookingExportRows(bookingsList);
    const ok = await copyTextWithFallback(buildTSV(headers, rows));
    onToast(
      ok ? 'คัดลอกข้อมูลแล้ว วางใน Google Sheets ได้ทันที' : 'คัดลอกล้มเหลว',
      ok ? 'success' : 'error'
    );
  };

  const handleCopySizeSummary = async () => {
    if (loading || !bookingsComplete) {
      onToast('กรุณาโหลดข้อมูลให้ครบก่อนคัดลอกสรุป', 'error');
      return;
    }
    const all = stats.all;
    const paid = stats.paid;
    const pending = stats.pending;
    if (all.totalShirts === 0) {
      onToast('ยังไม่มีข้อมูลการจองเสื้อ', 'error');
      return;
    }

    const dateStr = new Date().toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    let summaryText = `สรุปยอดสั่งจองเสื้อช็อป DE 06\n`;
    summaryText += scope === 'current' ? 'เฉพาะการจองปัจจุบัน\n' : 'รวมการจองจากระบบเดิม\n';
    summaryText += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    summaryText += `ยอดสั่งเสื้อรวมทั้งหมด: ${all.totalShirts.toLocaleString()} ตัว\n`;
    summaryText += `   • ชำระเงินแล้ว: ${paid.totalShirts.toLocaleString()} ตัว\n`;
    summaryText += `   • รอชำระเงิน: ${pending.totalShirts.toLocaleString()} ตัว\n\n`;
    summaryText += `จำนวนผู้สั่งซื้อ: ${all.orders} คน ชำระแล้ว ${paid.orders} คน / รอชำระ ${pending.orders} คน\n`;
    summaryText += `ยอดเงินที่ได้รับแล้ว: ${paid.totalIncome.toLocaleString()} บาท จากยอดรวม ${all.totalIncome.toLocaleString()} บาท\n\n`;
    summaryText += `สรุปจำนวนเสื้อแยกตามไซส์:\n`;
    summaryText += `• ไซส์ XS  : ${all.xs} ตัว ชำระแล้ว ${paid.xs} / รอ ${pending.xs}\n`;
    summaryText += `• ไซส์ S   : ${all.s} ตัว ชำระแล้ว ${paid.s} / รอ ${pending.s}\n`;
    summaryText += `• ไซส์ M   : ${all.m} ตัว ชำระแล้ว ${paid.m} / รอ ${pending.m}\n`;
    summaryText += `• ไซส์ L   : ${all.l} ตัว ชำระแล้ว ${paid.l} / รอ ${pending.l}\n`;
    summaryText += `• ไซส์ XL  : ${all.xl} ตัว ชำระแล้ว ${paid.xl} / รอ ${pending.xl}\n`;
    summaryText += `• ไซส์ 2XL : ${all.xxl} ตัว ชำระแล้ว ${paid.xxl} / รอ ${pending.xxl}\n`;
    if (all.other > 0) {
      const customList = Object.keys(all.customMap).join(', ') || 'ตามที่ระบุ';
      summaryText += `• ไซส์อื่นๆ : ${all.other} ตัว ${customList} ชำระแล้ว ${paid.other} / รอ ${pending.other}\n`;
    }
    summaryText += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    summaryText += `ข้อมูล ณ ${dateStr}`;

    const ok = await copyTextWithFallback(summaryText);
    onToast(ok ? 'คัดลอกสรุปยอดแยกไซส์สำเร็จ' : 'คัดลอกล้มเหลว', ok ? 'success' : 'error');
  };

  const totalShirts = stats.all.totalShirts;
  const paidShirts = stats.paid.totalShirts;
  const pendingShirts = stats.pending.totalShirts;
  const totalOrders = stats.all.orders;
  const paidOrders = stats.paid.orders;
  const pendingOrders = stats.pending.orders;
  const paidIncome = stats.all.paidAmount || 0;
  const totalExpectedIncome = stats.all.totalIncome;
  const payPercentage =
    totalExpectedIncome > 0
      ? Math.min(100, Math.round((paidIncome / totalExpectedIncome) * 100))
      : 0;

  const currentSizeStats = stats[sizeView] || stats.all;
  const viewLabels: Record<'all' | 'paid' | 'pending', string> = {
    all: 'ยอดสั่งทั้งหมด',
    paid: 'เฉพาะที่ชำระเงินแล้ว',
    pending: 'รอชำระเงิน'
  };
  const customEntries = Object.keys(currentSizeStats.customMap || {});

  return (
    <div id="responsesBookingsPanel" style={{ marginTop: '1.25rem' }}>
      <div className="box-title">
        <span>รายการจองเสื้อช็อปและสลิปชำระเงิน</span>
        <div className="responses-toolbar-actions">
          <Button
            type="button"
            variant="success"
            size="sm"
            icon={<Download size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={handleExportCSV}
          >
            ส่งออก CSV
          </Button>
          <ActionMenu
            triggerLabel="ตัวเลือก"
            ariaLabel="ตัวเลือกการจองเสื้อ"
            triggerIcon={<Menu size={16} strokeWidth={1.75} aria-hidden="true" />}
            items={[
              {
                id: 'copy-size',
                label: 'คัดลอกสรุปไซส์',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: () => void handleCopySizeSummary()
              },
              {
                id: 'copy-sheets',
                label: 'คัดลอกไป Google Sheets',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: () => void handleCopyBookings()
              },
              {
                id: 'refresh',
                label: 'ดึงข้อมูลล่าสุด',
                icon: <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: () => void loadData(scope, true)
              }
            ]}
          />
        </div>
      </div>

      <label htmlFor="bookingDataScope">ข้อมูลในรายงาน</label>
      <select
        id="bookingDataScope"
        value={scope}
        onChange={e => {
          const nextScope = e.target.value === 'combined' ? 'combined' : 'current';
          setScope(nextScope);
          setPage(1);
        }}
      >
        <option value="current">การจองปัจจุบัน</option>
        <option value="combined">รวมการจองจากระบบเดิม</option>
      </select>

      <div id="bookings-status" className="data-status" role="status">
        {statusMessage}
      </div>

      <div className="stats-summary-grid">
        <div className="stat-card-premium is-total">
          <div className="bento-kpi-head">
            <div className="stat-title">ยอดเสื้อชำระแล้ว</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <ShoppingBag size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="stat-value">
            <span id="stat_paid_shirts_val" style={{ color: 'var(--ui-text-accent)' }}>
              {bookingsComplete ? paidShirts.toLocaleString() : '—'}
            </span>{' '}
            <span className="checkin-summary-unit">ตัว</span>
          </div>
          <div className="stat-subtext" id="stat_shirts_subtext">
            จากยอดจองทั้งหมด{' '}
            <b id="stat_total_shirts">{bookingsComplete ? totalShirts.toLocaleString() : '—'}</b> ตัว •
            รอชำระ{' '}
            <b id="stat_pending_shirts_val" style={{ color: 'var(--ui-action-warning)' }}>
              {bookingsComplete ? pendingShirts.toLocaleString() : '—'}
            </b>{' '}
            ตัว
          </div>
        </div>

        <div className="stat-card-premium is-ontime">
          <div className="bento-kpi-head">
            <div className="stat-title">ผู้สั่งซื้อที่ชำระแล้ว</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Check size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="stat-value">
            <span id="stat_paid_orders_val" style={{ color: 'var(--ui-action-success)' }}>
              {bookingsComplete ? paidOrders.toLocaleString() : '—'}
            </span>{' '}
            <span className="checkin-summary-unit">คน</span>
          </div>
          <div className="stat-subtext" id="stat_orders_subtext">
            จากทั้งหมด{' '}
            <b id="stat_total_orders">{bookingsComplete ? totalOrders.toLocaleString() : '—'}</b> คน •
            รอชำระ{' '}
            <b id="stat_pending_count" style={{ color: 'var(--ui-action-warning)' }}>
              {bookingsComplete ? pendingOrders : '—'}
            </b>{' '}
            คน
          </div>
        </div>

        <div className="stat-card-premium is-ontime">
          <div className="bento-kpi-head">
            <div className="stat-title">ยอดชำระที่บันทึก</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Wallet size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div
            className="stat-value"
            id="stat_total_income"
            style={{ color: 'var(--ui-action-success)' }}
          >
            {bookingsComplete ? `${paidIncome.toLocaleString()} ฿` : '—'}
          </div>
          <div className="stat-subtext" id="stat_income_subtext">
            {bookingsComplete
              ? `จากยอดคำสั่งซื้อทั้งหมด ${totalExpectedIncome.toLocaleString()} ฿`
              : '—'}
          </div>
        </div>

        <div className="stat-card-premium is-total">
          <div className="bento-kpi-head">
            <div className="stat-title">ความคืบหน้าการชำระเงิน</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Percent size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div
            className="stat-value"
            id="stat_payment_percentage"
            style={{ color: 'var(--ui-text-accent)' }}
          >
            {bookingsComplete ? `${payPercentage}%` : '—'}
          </div>
          <div className="bento-kpi-bar">
            <div
              id="stat_payment_progress_fill"
              className="bento-kpi-fill"
              style={{
                width: '100%',
                transform: `scaleX(${bookingsComplete ? payPercentage / 100 : 0})`,
                transformOrigin: 'left'
              }}
            />
          </div>
        </div>
      </div>

      <div
        id="pendingAlertBanner"
        className="admin-alert-banner"
        style={{ display: bookingsComplete && pendingOrders > 0 ? 'flex' : 'none' }}
      >
        <div className="admin-alert-text">
          <AlertCircle size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>
            มีคำสั่งซื้อที่
            <b>
              รอชำระเงิน <span id="pendingBannerCount">{pendingOrders}</span> รายการ
            </b>
          </span>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('pending');
            setPage(1);
            tableBodyRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          ดูผู้รอชำระ
        </Button>
      </div>

      <div className="size-summary-box">
        <div className="size-summary-header">
          <div className="size-summary-title">
            <span>สรุปยอดสั่งเสื้อแยกตามไซส์</span>
            <span id="size_summary_badge" className="admin-badge is-blue is-pill">
              {bookingsComplete
                ? `${viewLabels[sizeView]}: รวม ${currentSizeStats.totalShirts.toLocaleString()} ตัว`
                : 'ยังยืนยันยอดไม่ได้'}
            </span>
          </div>
          <div className="size-filter-tabs">
            <button
              type="button"
              className={`size-filter-tab${sizeView === 'paid' ? ' active' : ''}`}
              id="btn-size-paid"
              onClick={() => setSizeView('paid')}
            >
              เฉพาะชำระแล้ว
            </button>
            <button
              type="button"
              className={`size-filter-tab${sizeView === 'all' ? ' active' : ''}`}
              id="btn-size-all"
              onClick={() => setSizeView('all')}
            >
              ยอดจองทั้งหมด
            </button>
            <button
              type="button"
              className={`size-filter-tab${sizeView === 'pending' ? ' active' : ''}`}
              id="btn-size-pending"
              onClick={() => setSizeView('pending')}
            >
              รอชำระเงิน
            </button>
          </div>
        </div>

        <div className="size-grid" id="sizeCardsGrid">
          {loading ? (
            <SkeletonList count={7} variant="sizes" />
          ) : !bookingsComplete ? (
            <p className="data-status">{failureBanner || 'โหลดข้อมูลไม่ครบ ยังยืนยันยอดแยกไซส์ไม่ได้'}</p>
          ) : (
            SIZE_CARDS_CONFIG.map(cfg => {
              const count = currentSizeStats[cfg.key] || 0;
              const paidCount = stats.paid[cfg.key] || 0;
              const pendingCount = stats.pending[cfg.key] || 0;
              const pct =
                currentSizeStats.totalShirts > 0
                  ? Math.round((count / currentSizeStats.totalShirts) * 100)
                  : 0;

              return (
                <div
                  key={cfg.key}
                  className="size-card"
                  style={{ background: cfg.bg, borderColor: cfg.border }}
                >
                  <div
                    className="size-badge"
                    style={{ background: cfg.badgeBg, color: cfg.color }}
                  >
                    {cfg.label}
                  </div>
                  <div className="size-count" style={{ color: cfg.color }}>
                    {count.toLocaleString()}{' '}
                    <span style={{ fontSize: '0.8125rem', fontWeight: 400 }}>ตัว</span>
                  </div>
                  <div className="size-detail">
                    {sizeView === 'all' ? (
                      <>
                        ชำระ <b style={{ color: '#15803d' }}>{paidCount}</b> • รอ{' '}
                        <b style={{ color: '#b45309' }}>{pendingCount}</b>
                      </>
                    ) : sizeView === 'paid' ? (
                      <>
                        คิดเป็น <b>{pct}%</b> ของที่ชำระ
                      </>
                    ) : (
                      <>
                        คิดเป็น <b>{pct}%</b> ของที่รอชำระ
                      </>
                    )}
                  </div>
                  <div
                    className="size-progress-bar"
                    style={{ background: 'rgba(0, 0, 0, 0.06)' }}
                  >
                    <div
                      className="size-progress-fill"
                      style={{ width: `${pct}%`, background: cfg.color }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div
          id="customSizesContainer"
          className="custom-sizes-details"
          style={{
            display: bookingsComplete && customEntries.length > 0 ? 'flex' : 'none'
          }}
        >
          {bookingsComplete && customEntries.length > 0 && (
            <>
              <b style={{ color: 'var(--main-blue)' }}>รายการไซส์พิเศษที่ระบุ:</b>
              {customEntries.map(item => (
                <span key={item} className="custom-size-pill">
                  {item}
                </span>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="field-row" style={{ marginBottom: '0.875rem' }}>
        <div style={{ flex: 2 }}>
          <input
            type="text"
            id="bookingSearchInput"
            placeholder="ค้นหารหัสนักศึกษาหรือชื่อ"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            style={{ marginBottom: 0 }}
          />
        </div>
        <div style={{ flex: 1 }}>
          <select
            id="bookingStatusFilter"
            value={statusFilter}
            onChange={e => {
              const v = e.target.value;
              setStatusFilter(v === 'paid' || v === 'pending' ? v : 'all');
              setPage(1);
            }}
            style={{ marginBottom: 0 }}
          >
            <option value="all">สถานะทั้งหมด</option>
            <option value="paid">ชำระแล้ว</option>
            <option value="pending">รอชำระเงิน</option>
          </select>
        </div>
      </div>

      <div className="data-table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>รหัส นศ.</th>
              <th>ชื่อ-สกุล</th>
              <th>รายการที่จอง</th>
              <th className="admin-cell-center">จำนวน</th>
              <th>ยอดเงิน</th>
              <th>สถานะ</th>
              <th>วัน-เวลาโอน</th>
              <th>หลักฐานสลิป</th>
            </tr>
          </thead>
          <tbody
            id="bookingsTableBody"
            ref={tableBodyRef}
            className="ui-busy-region"
            aria-busy={loading ? 'true' : 'false'}
            aria-live="polite"
          >
            {loading && bookingsList.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <SkeletonList count={3} />
                </td>
              </tr>
            ) : pageItems.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    textAlign: 'center',
                    color: 'var(--ui-text-secondary)',
                    padding: '1.875rem'
                  }}
                >
                  {failureBanner && bookingsList.length === 0
                    ? 'โหลดข้อมูลไม่ครบ กรุณาดึงข้อมูลล่าสุดอีกครั้ง'
                    : 'ไม่พบรายการที่ค้นหา'}
                </td>
              </tr>
            ) : (
              pageItems.map(b => {
                const isPaid = b.status === 'paid';
                const qty = b.sizes ? b.sizes.totalQty : 1;
                const hasMultiOrArray = b.slipUrls && b.slipUrls.length > 0;
                const slipsForModal: SlipEntry[] =
                  b.slips && b.slips.length > 0
                    ? b.slips
                    : (b.slipUrls || []).map(url => ({ imageUrl: url, fileUrl: url }));

                return (
                  <tr key={b.studentId}>
                    <td className="admin-cell-num">
                      <b>{b.studentId}</b>
                    </td>
                    <td>
                      <div className="admin-table-primary">{b.name}</div>
                      <div className="admin-table-sub">
                        {b.phone || ''} {b.email ? `• ${b.email}` : ''}
                      </div>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.75rem', fontWeight: 400 }}>{b.summary}</span>
                    </td>
                    <td className="admin-cell-center admin-cell-num">
                      <span className="admin-badge is-neutral is-pill">{qty} ตัว</span>
                    </td>
                    <td className="bookings-price-cell admin-cell-num">
                      <b>{b.totalPrice.toLocaleString()} ฿</b>
                    </td>
                    <td>
                      {isPaid ? (
                        <span className="admin-badge is-green">ชำระแล้ว</span>
                      ) : (
                        <span className="admin-badge is-amber">รอชำระ</span>
                      )}
                    </td>
                    <td className="admin-table-sub admin-cell-num">
                      {b.slips && b.slips.length > 1 ? (
                        b.slips.map((s, idx) => (
                          <div
                            key={idx}
                            style={{
                              fontSize: '0.75rem',
                              lineHeight: 1.6,
                              marginBottom: '0.125rem'
                            }}
                          >
                            <span style={{ color: 'var(--ui-text-body)' }}>
                              สลิป {idx + 1}:
                            </span>{' '}
                            {s.transferDateTime || b.transferDateTime || '-'}
                          </div>
                        ))
                      ) : (
                        b.transferDateTime
                      )}
                    </td>
                    <td>
                      {hasMultiOrArray ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon={<Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
                          onClick={() =>
                            onOpenSlipModal(
                              `สลิปของ: ${b.name}`,
                              slipsForModal,
                              b.transferDateTime || ''
                            )
                          }
                        >
                          {b.slipUrls.length > 1 ? `ดูสลิป ${b.slipUrls.length} ใบ` : 'ดูสลิป'}
                        </Button>
                      ) : b.slipUrl ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon={<Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
                          onClick={() => onOpenImageModal(b.slipUrl, `สลิปของ: ${b.name}`)}
                        >
                          ดูสลิป
                        </Button>
                      ) : (
                        <span className="admin-muted-text">ไม่มีสลิป</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div id="bookings-pager">
          <Pager
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            onPageChange={setPage}
          />
        </div>
      </div>
    </div>
  );
};
