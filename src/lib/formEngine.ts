import type {
  FormAnswersMap,
  FormQuestion,
  FormQuestionType,
  FormSection,
  FormValidationResult
} from '../types/form';

export const FORM_TYPES = new Set<FormQuestionType>([
  'text',
  'textarea',
  'number',
  'radio',
  'checkbox',
  'select',
  'date',
  'time',
  'scale',
  'image_upload',
  'section'
]);

export const formEngine = {
  normalizeQuestion(q: unknown, idx = 0): FormQuestion {
    const src = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
    const rawType = String(src.type ?? '') as FormQuestionType;
    const type: FormQuestionType = FORM_TYPES.has(rawType) ? rawType : 'text';
    const rawOptions = Array.isArray(src.options)
      ? src.options
      : typeof src.options === 'string'
        ? src.options.split(/\r?\n|,/)
        : [];
    const options = rawOptions.map(x => String(x ?? '').trim()).filter(Boolean);
    const rawMin = Number(src.scaleMin);
    const scaleMin = Number.isInteger(rawMin) && rawMin >= 0 && rawMin <= 9 ? rawMin : 1;
    const rawMax = Number(src.scaleMax);
    const scaleMax =
      Number.isInteger(rawMax) && rawMax > scaleMin && rawMax <= 10
        ? rawMax
        : Math.max(scaleMin + 1, 5);
    const branchTargets: Record<string, string> = {};
    if (src.branchTargets && typeof src.branchTargets === 'object' && !Array.isArray(src.branchTargets)) {
      const bt = src.branchTargets as Record<string, unknown>;
      Object.keys(bt).forEach(k => {
        const v = String(bt[k] ?? '').trim();
        if (v) branchTargets[String(k)] = v;
      });
    }
    return {
      id: String(src.id ?? '').trim() || `q_${idx + 1}`,
      type,
      label: String(src.label ?? '').trim(),
      description: String(src.description ?? '').trim(),
      imageUrl: String(src.imageUrl ?? '').trim(),
      required: type === 'section' ? false : Boolean(src.required),
      options,
      allowOther: Boolean(src.allowOther),
      scaleMin,
      scaleMax,
      scaleMinLabel: String(src.scaleMinLabel ?? '').trim(),
      scaleMaxLabel: String(src.scaleMaxLabel ?? '').trim(),
      branchTargets
    };
  },

  splitSections(questions: unknown): FormSection[] {
    const list = Array.isArray(questions) ? questions : [];
    const sections: FormSection[] = [{ id: 'sec_0', title: '', description: '', questions: [] }];
    list.forEach((raw, idx) => {
      const item = formEngine.normalizeQuestion(raw, idx);
      if (item.type === 'section') {
        const next: FormSection = {
          id: item.id,
          title: item.label,
          description: item.description,
          questions: []
        };
        if (
          sections.length === 1 &&
          sections[0].questions.length === 0 &&
          !sections[0].title &&
          !sections[0].description
        ) {
          sections[0] = next;
        } else {
          sections.push(next);
        }
      } else {
        sections[sections.length - 1].questions.push(item);
      }
    });
    return sections;
  },

  nextSectionIndex(sections: FormSection[], currentIdx: number, answers: FormAnswersMap): number {
    if (!Array.isArray(sections) || currentIdx < 0 || currentIdx >= sections.length) return -1;
    const sec = sections[currentIdx];
    const ans = answers && typeof answers === 'object' ? answers : {};
    const qs = Array.isArray(sec?.questions) ? sec.questions : [];

    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      if ((q.type !== 'radio' && q.type !== 'select') || !q.branchTargets) continue;
      const raw = ans[q.id] !== undefined ? ans[q.id] : ans[q.label];
      const val =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? String((raw as Record<string, unknown>).value ?? '')
          : String(raw ?? '');
      if (!val) continue;
      const optIdx = Array.isArray(q.options) ? q.options.indexOf(val) : -1;
      const target =
        optIdx >= 0
          ? q.branchTargets[String(optIdx)]
          : val === '__other__'
            ? q.branchTargets['__other__']
            : undefined;
      if (!target) continue;
      if (target === '__submit__') return -1;
      const targetIdx = sections.findIndex(s => s && s.id === target);
      if (targetIdx > currentIdx) return targetIdx;
    }
    return currentIdx + 1 < sections.length ? currentIdx + 1 : -1;
  },

  validateSection(sectionQuestions: unknown[], answers: FormAnswersMap): FormValidationResult {
    const qs = Array.isArray(sectionQuestions) ? sectionQuestions : [];
    const ans = answers && typeof answers === 'object' ? answers : {};
    for (let i = 0; i < qs.length; i++) {
      const q = formEngine.normalizeQuestion(qs[i], i);
      if (q.type === 'section') continue;
      const raw = ans[q.id];
      let val = raw;
      let otherFromObj = '';
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const obj = raw as Record<string, unknown>;
        val = Array.isArray(obj.values) ? obj.values : obj.value;
        otherFromObj = String(obj.other ?? obj.otherText ?? '');
      }
      const otherText = String(ans[q.id + '__other'] ?? otherFromObj ?? '').trim();
      const isEmpty =
        q.type === 'checkbox'
          ? !Array.isArray(val) || val.length === 0
          : val === null || val === undefined || String(val).trim() === '';
      if (q.required && isEmpty) {
        return { ok: false, questionId: q.id, message: `กรุณาตอบคำถาม: ${q.label || q.id}` };
      }
      if (isEmpty) continue;
      if (q.type === 'number') {
        if (!Number.isFinite(Number(val))) {
          return {
            ok: false,
            questionId: q.id,
            message: `กรุณาระบุตัวเลขที่ถูกต้อง: ${q.label || q.id}`
          };
        }
      } else if (q.type === 'scale') {
        const n = Number(val);
        if (!Number.isFinite(n) || n < q.scaleMin || n > q.scaleMax) {
          return {
            ok: false,
            questionId: q.id,
            message: `กรุณาเลือกคะแนนระหว่าง ${q.scaleMin} ถึง ${q.scaleMax}: ${q.label || q.id}`
          };
        }
      } else if (q.type === 'radio' && q.allowOther && String(val) === '__other__' && !otherText) {
        return {
          ok: false,
          questionId: q.id,
          message: `กรุณาระบุรายละเอียดเพิ่มเติม: ${q.label || q.id}`
        };
      } else if (
        q.type === 'checkbox' &&
        q.allowOther &&
        Array.isArray(val) &&
        val.includes('__other__') &&
        !otherText
      ) {
        return {
          ok: false,
          questionId: q.id,
          message: `กรุณาระบุรายละเอียดเพิ่มเติม: ${q.label || q.id}`
        };
      }
    }
    return { ok: true };
  },

  formatAnswer(question: Partial<FormQuestion> | null | undefined, value: unknown): string {
    const q = question && typeof question === 'object' ? question : {};
    if (value === null || value === undefined) return '';
    if (q.type === 'image_upload') {
      const s =
        typeof value === 'string'
          ? value.trim()
          : String(
              (value as Record<string, unknown>).dataUrl ??
                (value as Record<string, unknown>).imageUrl ??
                (value as Record<string, unknown>).url ??
                ''
            ).trim();
      return s ? 'แนบรูปภาพ' : '';
    }
    if (Array.isArray(value)) {
      return value.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
    }
    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      if (Array.isArray(obj.values)) {
        const other = String(obj.other ?? obj.otherText ?? '').trim();
        return obj.values
          .map(v => (v === '__other__' ? other : String(v ?? '').trim()))
          .filter(Boolean)
          .join(', ');
      }
      if (String(obj.value ?? '') === '__other__') {
        return String(obj.other ?? obj.otherText ?? '').trim();
      }
      return String(obj.value ?? '').trim();
    }
    return String(value).trim();
  }
};
