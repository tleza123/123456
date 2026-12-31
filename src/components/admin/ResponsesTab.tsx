import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Menu, RefreshCw } from 'lucide-react';
import { geo } from '../../lib/geo';
import { formEngine } from '../../lib/formEngine';
import { registration } from '../../lib/registration';
import {
  buildTSV,
  copyTextWithFallback,
  exportArrayToCSV,
  runtime
} from '../../lib/runtime';
import {
  adminDeleteComment,
  loadStudentsRoster,
  recordAuditLog
} from '../../services/adminService';
import { allDocuments, getDb } from '../../services/firebase';
import { API_URL, sheets } from '../../services/sheetsService';
import type { Activity, PollVoteRecord } from '../../types/activity';
import type { SlipEntry } from '../../types/booking';
import type { AdminAuthState, AppConfig } from '../../types/config';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { SkeletonList } from '../ui/Skeleton';
import { BookingsReportPanel, type BookingsExportState } from './BookingsReportPanel';
import { CheckinResponsesView, type CheckinRecordWithDoc } from './CheckinResponsesView';
import { CommentResponsesView, type CommentItemWithDoc } from './CommentResponsesView';
import {
  extractFormSubmissionValue,
  FormResponsesView,
  type FormSubmissionItem
} from './FormResponsesView';
import { InquiriesPanel } from './InquiriesPanel';
import type { StudentRosterItem } from './ParticipationTracker';
import { PollResponsesView } from './PollResponsesView';
import {
  RegistrationResponsesView,
  type RegistrationRecordWithDoc
} from './RegistrationResponsesView';

export interface ResponsesTabProps {
  active: boolean;
  config: AppConfig;
  activities: Activity[];
  savedIds: Set<string>;
  adminAuth: AdminAuthState;
  selectedId: string;
  onSelectId: (id: string) => void;
  onUpdateConfigSheetTabs: (
    nextTabs: NonNullable<AppConfig['SHEET_TABS']>,
    persistedConfig?: AppConfig
  ) => void;
  onUpdateActivitySheetMeta: (
    actId: string,
    patch: Partial<Pick<Activity, 'sheetTabName' | 'sheetGid' | 'sheetUrl'>>,
    persistedActivityRaw?: Record<string, unknown>
  ) => void;
  onOpenImageModal: (url: string, title: string) => void;
  onOpenSlipModal: (title: string, slips: SlipEntry[], fallbackTransferDateTime: string) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

type LoadedActivityPayload =
  | {
      kind: 'poll';
      votes: PollVoteRecord[];
      students: StudentRosterItem[];
      headers: string[];
      rows: (string | number)[][];
    }
  | {
      kind: 'comment';
      comments: CommentItemWithDoc[];
      students: StudentRosterItem[];
      headers: string[];
      rows: (string | number)[][];
    }
  | {
      kind: 'form' | 'product';
      submissions: FormSubmissionItem[];
      students: StudentRosterItem[];
      headers: string[];
      rows: (string | number)[][];
    }
  | {
      kind: 'checkin';
      checkins: CheckinRecordWithDoc[];
      absent: StudentRosterItem[];
      headers: string[];
      rows: (string | number)[][];
    }
  | {
      kind: 'registration';
      registrations: RegistrationRecordWithDoc[];
      students: StudentRosterItem[];
      remainingSeats: number;
      totalSeats: number;
      headers: string[];
      rows: (string | number)[][];
    }
  | {
      kind: 'unsupported';
      headers: string[];
      rows: (string | number)[][];
    };

export const ResponsesTab: React.FC<ResponsesTabProps> = ({
  active,
  config,
  activities,
  savedIds,
  adminAuth,
  selectedId,
  onSelectId,
  onUpdateConfigSheetTabs,
  onUpdateActivitySheetMeta,
  onOpenImageModal,
  onOpenSlipModal,
  onToast
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sheetSyncStatus, setSheetSyncStatus] = useState('');
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [payload, setPayload] = useState<LoadedActivityPayload | null>(null);
  const [studentsRoster, setStudentsRoster] = useState<StudentRosterItem[]>([]);
  const [bookingsRefreshSignal, setBookingsRefreshSignal] = useState(0);
  const [inquiriesRefreshSignal, setInquiriesRefreshSignal] = useState(0);
  const [inquiriesReady, setInquiriesReady] = useState(false);
  const [inquiriesRows, setInquiriesRows] = useState<(string | number)[][]>([]);
  const [bookingsExport, setBookingsExport] = useState<BookingsExportState>({
    complete: false,
    headers: [],
    rows: []
  });

  const generationRef = useRef(0);
  const rosterFetchedAtRef = useRef(0);
  const rosterRef = useRef<StudentRosterItem[]>([]);
  const activitiesRef = useRef(activities);
  activitiesRef.current = activities;

  const savedBookingActivity = useMemo(
    () => activities.find(act => act.type === 'booking' && savedIds.has(act.id)) || null,
    [activities, savedIds]
  );

  const savedInquiryActivity = useMemo(
    () => activities.find(act => act.type === 'inquiry' && savedIds.has(act.id)) || null,
    [activities, savedIds]
  );

  const savedResponseActivities = useMemo(
    () =>
      activities.filter(
        act =>
          ['poll', 'comment', 'form', 'product', 'checkin', 'registration'].includes(act.type) &&
          savedIds.has(act.id)
      ),
    [activities, savedIds]
  );

  const selectedActivity = useMemo(
    () => activities.find(a => a.id === selectedId) || null,
    [activities, selectedId]
  );

  const isBookingSelection = selectedId === '__bookings__' || selectedActivity?.type === 'booking';
  const isInquirySelection = selectedId === '__inquiries__' || selectedActivity?.type === 'inquiry';

  const formatActivityStatusSuffix = (act: Activity | null): string => {
    if (!act) return '';
    const endMs = geo.parseTime(act.endDate);
    if (endMs !== null && endMs <= Date.now()) return ' · หมดเวลาแล้ว';
    if (act.active === false) return ' · ซ่อนอยู่';
    return '';
  };

  const studentsMap = useMemo(() => {
    const map: Record<string, string> = {};
    studentsRoster.forEach(s => {
      map[s.studentId] = s.name;
    });
    return map;
  }, [studentsRoster]);

  const getRoster = useCallback(async (force = false): Promise<StudentRosterItem[]> => {
    if (!force && rosterRef.current.length && Date.now() - rosterFetchedAtRef.current < 300000) {
      return rosterRef.current;
    }
    try {
      const list = await loadStudentsRoster();
      rosterRef.current = list;
      rosterFetchedAtRef.current = Date.now();
      setStudentsRoster(list);
      return list;
    } catch {
      return rosterRef.current;
    }
  }, []);

  const loadSelectedActivity = useCallback(
    async (forceRefresh = false) => {
      if (!active || !adminAuth.isAuthenticated) return;
      const act = activitiesRef.current.find(a => a.id === selectedId);
      if (
        !selectedId ||
        selectedId === '__bookings__' ||
        selectedId === '__inquiries__' ||
        act?.type === 'booking' ||
        act?.type === 'inquiry'
      ) {
        setPayload(null);
        setErrorMsg('');
        setLoading(false);
        return;
      }

      if (!act) {
        setPayload(null);
        return;
      }

      const selectionKey = `${adminAuth.adminId}:${selectedId}`;
      const generation = ++generationRef.current;
      setLoading(true);
      setPayload(null);
      setErrorMsg('');

      try {
        const result = await runtime.request<LoadedActivityPayload | null>(
          `admin:responses:${selectionKey}`,
          async () => {
            const db = await getDb();
            if (act.type === 'poll') {
              const votes: PollVoteRecord[] = [];
              const [votesRes, fbRes, studentsRes] = await Promise.allSettled([
                allDocuments(db.collection('votes').where('activityId', '==', act.id)),
                allDocuments(
                  db.collection('dynamic_submissions').where('activityId', '==', act.id)
                ),
                getRoster()
              ]);
              if (votesRes.status === 'rejected' && fbRes.status === 'rejected') {
                throw runtime.isPermissionError(votesRes.reason)
                  ? fbRes.reason
                  : votesRes.reason;
              }
              if (votesRes.status === 'rejected' && !runtime.isPermissionError(votesRes.reason)) {
                throw votesRes.reason;
              }
              const students =
                studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value)
                  ? studentsRes.value
                  : [];
              if (votesRes.status === 'fulfilled' && votesRes.value) {
                votesRes.value.forEach((doc: any) => votes.push(doc.data()));
              }
              if (fbRes.status === 'fulfilled' && fbRes.value) {
                fbRes.value.forEach((doc: any) => {
                  const d = doc.data() || {};
                  if (
                    (d.formType === 'vote' || d.type === 'poll') &&
                    !votes.some(
                      v => v.studentId === d.studentId && v.optionIndex === d.optionIndex
                    )
                  ) {
                    votes.push(d);
                  }
                });
              }
              return {
                kind: 'poll',
                votes,
                students,
                headers: ['รหัสนักศึกษา', 'ชื่อ-สกุล', 'ตัวเลือกที่โหวต', 'วัน-เวลา'],
                rows: votes.map(v => [
                  v.studentId || '',
                  v.studentName || '',
                  v.optionText || '',
                  v.votedAt || ''
                ])
              };
            }

            if (act.type === 'comment') {
              const comments: CommentItemWithDoc[] = [];
              const [commentsRes, fbRes, studentsRes] = await Promise.allSettled([
                allDocuments(
                  db.collection('comments').where('activityId', '==', act.id).orderBy('createdAt', 'desc'),
                  200,
                  true
                ),
                allDocuments(
                  db.collection('dynamic_submissions').where('activityId', '==', act.id)
                ),
                getRoster()
              ]);
              if (commentsRes.status === 'rejected' && fbRes.status === 'rejected') {
                throw runtime.isPermissionError(commentsRes.reason)
                  ? fbRes.reason
                  : commentsRes.reason;
              }
              if (
                commentsRes.status === 'rejected' &&
                !runtime.isPermissionError(commentsRes.reason)
              ) {
                throw commentsRes.reason;
              }
              const students =
                studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value)
                  ? studentsRes.value
                  : [];
              if (commentsRes.status === 'fulfilled' && commentsRes.value) {
                commentsRes.value.forEach((doc: any) =>
                  comments.push({ docId: doc.id, sourceColl: 'comments', ...(doc.data() || {}) })
                );
              }
              if (fbRes.status === 'fulfilled' && fbRes.value) {
                fbRes.value.forEach((doc: any) => {
                  const d = doc.data() || {};
                  if (
                    (d.formType === 'comment' || d.type === 'comment') &&
                    !comments.some(c => c.docId === doc.id)
                  ) {
                    comments.push({
                      docId: doc.id,
                      sourceColl: 'dynamic_submissions',
                      ...d
                    });
                  }
                });
              }
              return {
                kind: 'comment',
                comments,
                students,
                headers: [
                  'รหัสนักศึกษา',
                  'ชื่อ-สกุล',
                  'ข้อความความคิดเห็น',
                  'ลิงก์รูปภาพแนบ',
                  'วัน-เวลา'
                ],
                rows: comments.map(c => [
                  c.studentId || '',
                  c.studentName || '',
                  c.message || '',
                  c.imageUrl || '',
                  c.formattedTime || String(c.createdAt || '')
                ])
              };
            }

            if (act.type === 'form' || act.type === 'product') {
              const [subSnap, students] = await Promise.all([
                allDocuments(
                  db.collection('dynamic_submissions').where('activityId', '==', act.id)
                ),
                getRoster()
              ]);
              const subs: FormSubmissionItem[] = [];
              subSnap.forEach((doc: any) => {
                const data = doc.data() || {};
                if (data.formType === 'push_subscription' || data.formType === 'reg_counter') {
                  return;
                }
                subs.push({ docId: doc.id, ...data });
              });

              const isProduct = act.type === 'product';
              const productLabels = [
                'แบบสินค้า',
                'สี',
                'ไซส์',
                'จำนวน',
                'ราคาต่อชิ้น',
                'ยอดสั่งซื้อ',
                'สถานะ'
              ];
              const formQuestions = isProduct
                ? []
                : (act.formQuestions || [])
                    .map((q, idx) => formEngine.normalizeQuestion(q, idx))
                    .filter(q => q.type !== 'section');
              const questionLabels = isProduct
                ? [...productLabels, 'สลิปชำระเงิน']
                : formQuestions.map(q => q.label || '');
              const headers = ['รหัสนักศึกษา', 'ชื่อ-สกุล', ...questionLabels, 'วัน-เวลาที่ส่ง'];
              const rows = subs.map(s => {
                const row: (string | number)[] = [
                  String(s.studentId || ''),
                  String(s.studentName || '')
                ];
                if (isProduct) {
                  productLabels.forEach(label => {
                    if (label === 'สถานะ') {
                      row.push(
                        String(
                          (s.formData && s.formData['สถานะ']) ||
                            (s.status === 'paid' ? 'แนบสลิปแล้ว' : 'รอดำเนินการ')
                        )
                      );
                    } else {
                      row.push(s.formData ? String(s.formData[label] ?? '-') : '-');
                    }
                  });
                  const pSlips =
                    Array.isArray(s.slips) && s.slips.length
                      ? s.slips
                      : s.slipImageUrl || s.slipFileUrl
                        ? [{ imageUrl: s.slipImageUrl }]
                        : [];
                  row.push(pSlips.length ? `แนบแล้ว ${pSlips.length} ใบ` : 'ยังไม่แนบ');
                } else {
                  formQuestions.forEach(q => {
                    const rawVal = extractFormSubmissionValue(s, q);
                    row.push(formEngine.formatAnswer(q, rawVal) || '-');
                  });
                }
                row.push(String(s.submittedAt || ''));
                return row;
              });

              return {
                kind: isProduct ? 'product' : 'form',
                submissions: subs,
                students,
                headers,
                rows
              };
            }

            if (act.type === 'checkin') {
              const [primaryRes, fallbackRes, studentsRes] = await Promise.allSettled([
                allDocuments(db.collection('checkins').where('activityId', '==', act.id)),
                allDocuments(
                  db.collection('dynamic_submissions').where('activityId', '==', act.id)
                ),
                getRoster()
              ]);
              if (primaryRes.status === 'rejected' && fallbackRes.status === 'rejected') {
                throw runtime.isPermissionError(primaryRes.reason)
                  ? fallbackRes.reason
                  : primaryRes.reason;
              }
              const studentsList =
                studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value)
                  ? studentsRes.value
                  : [];
              const nameMap: Record<string, string> = {};
              studentsList.forEach(s => {
                nameMap[s.studentId] = s.name;
              });

              const checkinsList: CheckinRecordWithDoc[] = [];
              const byStudent = new Map<string, CheckinRecordWithDoc>();
              const addDoc = (doc: any) => {
                const d = doc.data() || {};
                const sid = String(d.studentId || String(doc.id).replace(`${act.id}_`, ''));
                if (byStudent.has(sid)) return;
                const rec: CheckinRecordWithDoc = {
                  docId: doc.id,
                  ...d,
                  studentId: sid,
                  studentName: String(d.studentName || nameMap[sid] || '')
                };
                checkinsList.push(rec);
                byStudent.set(sid, rec);
              };
              if (primaryRes.status === 'fulfilled' && primaryRes.value) {
                primaryRes.value.forEach(addDoc);
              }
              if (fallbackRes.status === 'fulfilled' && fallbackRes.value) {
                fallbackRes.value.forEach((doc: any) => {
                  const d = doc.data() || {};
                  if (d.formType === 'checkin') addDoc(doc);
                });
              }

              checkinsList.sort((a, b) => {
                const ta =
                  a.timestamp && typeof (a.timestamp as { toMillis?: () => number }).toMillis === 'function'
                    ? (a.timestamp as { toMillis: () => number }).toMillis()
                    : 0;
                const tb =
                  b.timestamp && typeof (b.timestamp as { toMillis?: () => number }).toMillis === 'function'
                    ? (b.timestamp as { toMillis: () => number }).toMillis()
                    : 0;
                if (tb !== ta) return tb - ta;
                return a.studentId.localeCompare(b.studentId);
              });

              const absentList = studentsList.filter(s => !byStudent.has(s.studentId));
              const rosterById = new Map<string, StudentRosterItem>();
              studentsList.forEach(s => rosterById.set(s.studentId, s));
              checkinsList.forEach(r => {
                if (!rosterById.has(r.studentId)) {
                  rosterById.set(r.studentId, {
                    studentId: r.studentId,
                    name: r.studentName || ''
                  });
                }
              });
              const sortedRoster = Array.from(rosterById.values()).sort((a, b) =>
                a.studentId.localeCompare(b.studentId)
              );

              return {
                kind: 'checkin',
                checkins: checkinsList,
                absent: absentList,
                headers: [
                  'รหัสนักศึกษา',
                  'ชื่อ',
                  'สถานะ',
                  'เวลา',
                  'ระยะ ม.',
                  'ความแม่นยำ ม.',
                  'Lat',
                  'Lng',
                  'วิธีเช็คชื่อ'
                ],
                rows: sortedRoster.map(st => {
                  const rec = byStudent.get(st.studentId);
                  if (!rec) return [st.studentId, st.name, 'ขาด', '', '', '', '', '', ''];
                  return [
                    rec.studentId,
                    rec.studentName || st.name || '',
                    rec.status === 'late' ? 'มาสาย' : 'ตรงเวลา',
                    rec.checkedAt || '',
                    rec.distance != null ? rec.distance : '',
                    rec.accuracy != null ? rec.accuracy : '',
                    rec.lat != null ? rec.lat : '',
                    rec.lng != null ? rec.lng : '',
                    rec.isManual ? 'แอดมินเช็คให้' : 'พื้นที่'
                  ];
                })
              };
            }

            if (act.type === 'registration') {
              const [subRes, studentsRes] = await Promise.allSettled([
                allDocuments(
                  db.collection('dynamic_submissions').where('activityId', '==', act.id)
                ),
                getRoster()
              ]);
              if (subRes.status === 'rejected') throw subRes.reason;

              const regStudentsList =
                studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value)
                  ? studentsRes.value
                  : [];
              const nameMap: Record<string, string> = {};
              regStudentsList.forEach(s => {
                nameMap[s.studentId] = s.name;
              });

              const regList: RegistrationRecordWithDoc[] = [];
              const seen = new Set<string>();
              let counterNextNumber: number | null = null;
              if (subRes.value) {
                subRes.value.forEach((doc: any) => {
                  const d = doc.data() || {};
                  if (d.formType === 'reg_counter') {
                    const n = Number(d.nextNumber);
                    if (Number.isFinite(n)) counterNextNumber = n;
                    return;
                  }
                  if (d.formType !== 'registration') return;
                  const sid = String(d.studentId || '');
                  if (!sid || seen.has(sid)) return;
                  seen.add(sid);
                  regList.push({
                    docId: doc.id,
                    ...d,
                    studentId: sid,
                    studentName: String(d.studentName || nameMap[sid] || ''),
                    regCode: String(
                      d.regCode || registration.formatCode(act, d.regNumber) || ''
                    )
                  });
                });
              }

              regList.sort((a, b) => {
                const na = Number(a.regNumber);
                const nb = Number(b.regNumber);
                if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
                return a.studentId.localeCompare(b.studentId);
              });

              const startNum =
                Number.isInteger(Number(act.regStartNum)) && Number(act.regStartNum) >= 0
                  ? Number(act.regStartNum)
                  : 1;
              const endNum =
                Number.isInteger(Number(act.regEndNum)) && Number(act.regEndNum) >= startNum
                  ? Number(act.regEndNum)
                  : startNum + 99;
              const totalSeats = endNum - startNum + 1;
              const nextNum =
                counterNextNumber !== null && Number.isFinite(counterNextNumber)
                  ? Math.max(startNum, counterNextNumber)
                  : startNum + regList.length;
              const remainingSeats = Math.max(
                0,
                Math.min(totalSeats, endNum - nextNum + 1)
              );

              return {
                kind: 'registration',
                registrations: regList,
                students: regStudentsList,
                remainingSeats,
                totalSeats,
                headers: [
                  'เลขลงทะเบียน',
                  'รหัสนักศึกษา',
                  'ชื่อ',
                  'เวลาลงทะเบียน',
                  'สถานะเช็คอิน',
                  'เวลาเช็คอิน',
                  'วิธีเช็คอิน',
                  'กลุ่ม'
                ],
                rows: regList.map(rec => [
                  rec.regCode,
                  rec.studentId,
                  rec.studentName || '',
                  rec.registeredAt || '',
                  rec.checkedIn ? 'เช็คอินแล้ว' : 'ยังไม่เช็คอิน',
                  rec.checkedIn ? rec.checkedInAt || '' : '',
                  rec.checkedIn
                    ? rec.checkedInBy === 'admin'
                      ? 'แอดมินเช็คอิน'
                      : 'ตนเอง'
                    : '',
                  rec.regGroup ? registration.groupLabel(rec.regGroup) : ''
                ])
              };
            }

            return { kind: 'unsupported', headers: [], rows: [] };
          },
          0,
          forceRefresh
        );

        if (generation !== generationRef.current || !adminAuth.isAuthenticated) return;
        setPayload(result);
      } catch (err) {
        if (generation !== generationRef.current) return;
        setPayload(null);
        setErrorMsg(
          `เกิดข้อผิดพลาดในการโหลดผล: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`
        );
      } finally {
        if (generation === generationRef.current) {
          setLoading(false);
        }
      }
    },
    [active, adminAuth.adminId, adminAuth.isAuthenticated, getRoster, selectedId]
  );

  useEffect(() => {
    setSheetSyncStatus('');
  }, [selectedId]);

  useEffect(() => {
    if (!isInquirySelection || !active || !adminAuth.isAuthenticated) {
      setInquiriesReady(false);
    }
    if (!active || !adminAuth.isAuthenticated) return;
    if (isBookingSelection && rosterRef.current.length === 0) {
      void getRoster();
    }
    void loadSelectedActivity(false);
  }, [
    active,
    adminAuth.isAuthenticated,
    isBookingSelection,
    isInquirySelection,
    selectedId,
    loadSelectedActivity,
    getRoster
  ]);

  const handleRefreshCurrent = async () => {
    if (!adminAuth.isAuthenticated) return;
    if (isBookingSelection) {
      runtime.invalidate('admin:bookings:');
      setBookingsRefreshSignal(s => s + 1);
      return;
    }
    if (isInquirySelection) {
      setInquiriesReady(false);
      setInquiriesRefreshSignal(s => s + 1);
      return;
    }
    runtime.invalidate('admin:responses:');
    await loadSelectedActivity(true);
  };

  const openSheetTabHref = useMemo(() => {
    if (!selectedId) return '';
    let url = '';
    if (isBookingSelection || isInquirySelection) {
      const sheetKey = isBookingSelection ? '__bookings__' : '__inquiries__';
      const tabInfo = config.SHEET_TABS && config.SHEET_TABS[sheetKey];
      url =
        (tabInfo && tabInfo.sheetUrl) ||
        (selectedActivity && selectedActivity.sheetUrl) ||
        config.MASTER_SHEET_URL ||
        '';
    } else {
      url = (selectedActivity && selectedActivity.sheetUrl) || config.MASTER_SHEET_URL || '';
    }
    return url ? runtime.safeUrl(url) : '';
  }, [
    config.MASTER_SHEET_URL,
    config.SHEET_TABS,
    isBookingSelection,
    isInquirySelection,
    selectedActivity,
    selectedId
  ]);

  const handleSyncSheet = async () => {
    if (!adminAuth.isAuthenticated) return;
    if (!selectedId) {
      onToast('กรุณาเลือกกิจกรรมก่อนซิงค์', 'error');
      return;
    }

    let tabName = '';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    const syncActivityId = isBookingSelection
      ? '__bookings__'
      : isInquirySelection
        ? '__inquiries__'
        : selectedId;

    if (isBookingSelection) {
      if (!bookingsExport.complete) {
        onToast('กรุณารอให้ข้อมูลการจองโหลดครบก่อนซิงค์', 'error');
        return;
      }
      tabName = 'การจองเสื้อช็อป';
      headers = bookingsExport.headers;
      rows = bookingsExport.rows;
    } else if (isInquirySelection) {
      if (!inquiriesReady) {
        onToast('กรุณารอให้ข้อมูลข้อความสอบถามโหลดเสร็จก่อนซิงค์', 'error');
        return;
      }
      tabName = 'ข้อความสอบถาม';
      headers = ['วัน-เวลา', 'รหัสนักศึกษา', 'ชื่อ-สกุล', 'หัวข้อ', 'ข้อความ', 'ติดต่อ', 'สถานะ'];
      rows = inquiriesRows;
    } else {
      if (!selectedActivity) {
        onToast('ไม่พบข้อมูลกิจกรรมที่เลือก', 'error');
        return;
      }
      tabName = sheets.sanitizeTabName(
        selectedActivity.sheetTabName || selectedActivity.title || selectedActivity.id
      );
      headers = payload?.headers || [];
      rows = payload?.rows || [];
      if (loading || errorMsg || !payload || !headers.length) {
        onToast(errorMsg || 'กรุณารอโหลดผลตอบกลับให้เสร็จก่อนซิงค์', 'error');
        return;
      }
    }

    setSyncingSheet(true);
    setSheetSyncStatus('กำลังซิงค์เข้า Google Sheets...');
    onToast('กำลังซิงค์เข้า Google Sheets...', 'loading');

    try {
      const res = await sheets.syncTab(API_URL, 'replaceActivitySheet', {
        activityId: syncActivityId,
        tabName: sheets.sanitizeTabName(tabName),
        headers,
        rows
      });
      if (!res || (!res.ok && !res.success)) {
        throw new Error(
          String(
            res?.message ||
              'Google Apps Script ไม่ตอบสนองหรือยังไม่ได้ติดตั้งโค้ดซิงค์แท็บ'
          )
        );
      }

      const returnedUrl = runtime.safeUrl(String(res.sheetUrl || ''));
      const resolvedTabName = String(res.tabName || tabName);
      const db = await getDb();

      if (isBookingSelection || isInquirySelection) {
        const nextTabs = {
          ...(config.SHEET_TABS || {}),
          [syncActivityId]: {
            tabName: resolvedTabName,
            gid: (res.gid as number | null | undefined) ?? null,
            sheetUrl: returnedUrl
          }
        };
        try {
          const configRef = db.collection('config').doc('main');
          await configRef.set({ SHEET_TABS: nextTabs }, { merge: true });
          const savedCfgSnap = await configRef.get().catch(() => null);
          const persistedConfig =
            savedCfgSnap && savedCfgSnap.exists
              ? (savedCfgSnap.data() as AppConfig)
              : undefined;
          onUpdateConfigSheetTabs(nextTabs, persistedConfig);
        } catch {
          onUpdateConfigSheetTabs(nextTabs);
        }
      } else if (selectedActivity) {
        const patch: Partial<Pick<Activity, 'sheetTabName' | 'sheetGid' | 'sheetUrl'>> = {
          sheetTabName: resolvedTabName,
          sheetGid: (res.gid as number | null | undefined) ?? selectedActivity.sheetGid ?? null,
          sheetUrl: returnedUrl || selectedActivity.sheetUrl || ''
        };
        try {
          const actRef = db.collection('activities').doc(selectedActivity.id);
          await actRef.set(patch, { merge: true });
          const savedActSnap = await actRef.get().catch(() => null);
          const persistedRaw =
            savedActSnap && savedActSnap.exists
              ? (savedActSnap.data() as Record<string, unknown>)
              : undefined;
          onUpdateActivitySheetMeta(selectedActivity.id, patch, persistedRaw);
        } catch {
          onUpdateActivitySheetMeta(selectedActivity.id, patch);
        }
      }

      const countText = `ซิงค์แท็บ "${resolvedTabName}" สำเร็จ ${rows.length} แถว`;
      setSheetSyncStatus(countText);
      onToast(countText, 'success');
      void recordAuditLog({
        action: 'ซิงค์ Google Sheets',
        details: countText,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
    } catch (err) {
      const errMsg = `ซิงค์ Google Sheets ไม่สำเร็จ: ${
        err instanceof Error && err.message ? err.message : 'เกิดข้อผิดพลาด'
      }`;
      setSheetSyncStatus(errMsg);
      onToast(errMsg, 'error');
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleExportCurrentCSV = () => {
    if (!payload || !payload.rows.length) {
      onToast('ไม่มีข้อมูลสำหรับส่งออก', 'error');
      return;
    }
    const cleanFilename = (selectedActivity?.title || 'responses').replace(
      /[^a-zA-Z0-9_\u0E00-\u0E7F]/g,
      '_'
    );
    exportArrayToCSV(`${cleanFilename}.csv`, payload.headers, payload.rows);
    onToast(`ดาวน์โหลด ${cleanFilename}.csv สำเร็จ`, 'success');
  };

  const handleCopyCurrentClipboard = async () => {
    if (!payload || !payload.rows.length) {
      onToast('ไม่มีข้อมูลสำหรับคัดลอก', 'error');
      return;
    }
    const ok = await copyTextWithFallback(buildTSV(payload.headers, payload.rows));
    onToast(
      ok ? 'คัดลอกข้อมูลแล้ว วางใน Google Sheets ได้ทันที' : 'คัดลอกล้มเหลว',
      ok ? 'success' : 'error'
    );
  };

  const handleDeleteComment = async (docId: string) => {
    if (!adminAuth.isAuthenticated) return;
    if (!window.confirm('ลบความคิดเห็นนี้หรือไม่?')) return;
    const lockKey = `admin:write:deleteComment:${adminAuth.adminId}:${docId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      await adminDeleteComment(docId);
      void recordAuditLog({
        action: 'ลบความคิดเห็น',
        details: `ลบความคิดเห็น ${docId} ในกิจกรรม ${selectedActivity?.title || selectedId}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('ลบความคิดเห็นสำเร็จ', 'success');
      runtime.invalidate('admin:responses:');
      await loadSelectedActivity(true);
    } catch (err) {
      onToast(
        `เกิดข้อผิดพลาด: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const showBookings = isBookingSelection;
  const showInquiries = isInquirySelection;
  const showGeneric = !showBookings && !showInquiries;
  const bookingsOptionLabel = savedBookingActivity
    ? `${savedBookingActivity.title}${formatActivityStatusSuffix(savedBookingActivity)}`
    : 'ขายเสื้อช็อป DE 06 · หมดเวลาแล้ว';
  const inquiriesOptionLabel = savedInquiryActivity
    ? `${savedInquiryActivity.title}${formatActivityStatusSuffix(savedInquiryActivity)}`
    : 'ข้อความสอบถาม · ปิดรับแล้ว';

  return (
    <div className="box">
      <div className="box-title">
        <span>ดูผลตอบรับและส่งออกชีต</span>
        <div className="responses-toolbar-actions">
          {selectedId && (
            <Button
              type="button"
              id="btnSyncSheetTab"
              variant="success"
              size="sm"
              loading={syncingSheet}
              icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => void handleSyncSheet()}
            >
              ซิงค์ชีต
            </Button>
          )}
          <div id="responsesToolbarMenu">
            <ActionMenu
              triggerLabel="ตัวเลือก"
              ariaLabel="ตัวเลือกข้อมูล"
              triggerIcon={<Menu size={16} strokeWidth={1.75} aria-hidden="true" />}
              items={[
                ...(openSheetTabHref
                  ? [
                      {
                        id: 'btnOpenSheetTab',
                        label: 'เปิดแท็บชีตนี้',
                        href: openSheetTabHref,
                        target: '_blank',
                        icon: <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
                      }
                    ]
                  : []),
                {
                  id: 'refresh-responses',
                  label: 'อัปเดตข้อมูล',
                  icon: <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />,
                  onClick: () => void handleRefreshCurrent()
                }
              ]}
            />
          </div>
        </div>
      </div>

      <label htmlFor="responseActivitySelect">เลือกกิจกรรม</label>
      <select
        id="responseActivitySelect"
        value={
          isBookingSelection
            ? '__bookings__'
            : isInquirySelection
              ? '__inquiries__'
              : selectedId
        }
        onChange={e => onSelectId(e.target.value)}
      >
        <option value="">เลือกกิจกรรม</option>
        {savedResponseActivities.map(act => (
          <option key={act.id} value={act.id}>
            {act.title}
            {formatActivityStatusSuffix(act)}
          </option>
        ))}
        <option value="__bookings__">{bookingsOptionLabel}</option>
        <option value="__inquiries__">{inquiriesOptionLabel}</option>
      </select>

      <p id="sheetSyncStatus" className="data-status" aria-live="polite">
        {sheetSyncStatus}
      </p>

      {showGeneric && (
        <div id="responsesContent" style={{ marginTop: '1.25rem' }}>
          {!selectedId ? (
            <div className="admin-empty-state">เลือกกิจกรรมด้านบนเพื่อดูผลตอบรับ</div>
          ) : loading ? (
            <SkeletonList count={3} />
          ) : errorMsg ? (
            <div className="msg-box msg-error">{errorMsg}</div>
          ) : !payload ? null : payload.kind === 'poll' && selectedActivity ? (
            <PollResponsesView
              key={selectedActivity.id}
              activity={selectedActivity}
              votes={payload.votes}
              students={payload.students}
              onExportCSV={handleExportCurrentCSV}
              onCopyClipboard={() => void handleCopyCurrentClipboard()}
              onOpenImageModal={onOpenImageModal}
            />
          ) : payload.kind === 'comment' && selectedActivity ? (
            <CommentResponsesView
              key={selectedActivity.id}
              activity={selectedActivity}
              comments={payload.comments}
              students={payload.students}
              onDeleteComment={handleDeleteComment}
              onExportCSV={handleExportCurrentCSV}
              onCopyClipboard={() => void handleCopyCurrentClipboard()}
              onOpenImageModal={onOpenImageModal}
            />
          ) : (payload.kind === 'form' || payload.kind === 'product') && selectedActivity ? (
            <FormResponsesView
              key={selectedActivity.id}
              activity={selectedActivity}
              submissions={payload.submissions}
              students={payload.students}
              headers={payload.headers}
              rows={payload.rows}
              onExportCSV={handleExportCurrentCSV}
              onCopyClipboard={() => void handleCopyCurrentClipboard()}
              onOpenImageModal={onOpenImageModal}
            />
          ) : payload.kind === 'checkin' && selectedActivity ? (
            <CheckinResponsesView
              key={selectedActivity.id}
              activity={selectedActivity}
              checkins={payload.checkins}
              absent={payload.absent}
              adminAuth={adminAuth}
              onRefresh={() => loadSelectedActivity(true)}
              onExportCSV={handleExportCurrentCSV}
              onCopyClipboard={() => void handleCopyCurrentClipboard()}
              onOpenImageModal={onOpenImageModal}
              onToast={onToast}
            />
          ) : payload.kind === 'registration' && selectedActivity ? (
            <RegistrationResponsesView
              key={selectedActivity.id}
              activity={selectedActivity}
              registrations={payload.registrations}
              students={payload.students}
              remainingSeats={payload.remainingSeats}
              totalSeats={payload.totalSeats}
              adminAuth={adminAuth}
              onRefresh={() => loadSelectedActivity(true)}
              onExportCSV={handleExportCurrentCSV}
              onCopyClipboard={() => void handleCopyCurrentClipboard()}
              onToast={onToast}
            />
          ) : (
            <div
              style={{
                background: '#f8fafc',
                padding: '1.25rem',
                borderRadius: '0.75rem',
                textAlign: 'center',
                color: 'var(--text-muted)'
              }}
            >
              กิจกรรมประเภท <b>{selectedActivity?.type || ''}</b> ไม่มีข้อมูลตอบรับ
            </div>
          )}
        </div>
      )}

      {showBookings && (
        <BookingsReportPanel
          active={active && showBookings}
          adminAuth={adminAuth}
          studentsMap={studentsMap}
          refreshSignal={bookingsRefreshSignal}
          onOpenImageModal={onOpenImageModal}
          onOpenSlipModal={onOpenSlipModal}
          onToast={onToast}
          onExportStateChange={setBookingsExport}
        />
      )}

      {showInquiries && (
        <InquiriesPanel
          active={active && showInquiries}
          adminAuth={adminAuth}
          refreshSignal={inquiriesRefreshSignal}
          onDataLoaded={setInquiriesRows}
          onReadyChange={setInquiriesReady}
          onToast={onToast}
        />
      )}
    </div>
  );
};
