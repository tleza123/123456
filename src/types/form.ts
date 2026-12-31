export type FormQuestionType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'radio'
  | 'checkbox'
  | 'select'
  | 'date'
  | 'time'
  | 'scale'
  | 'image_upload'
  | 'section';

export interface FormQuestion {
  id: string;
  type: FormQuestionType;
  label: string;
  description: string;
  imageUrl: string;
  required: boolean;
  options: string[];
  allowOther: boolean;
  scaleMin: number;
  scaleMax: number;
  scaleMinLabel: string;
  scaleMaxLabel: string;
  branchTargets: Record<string, string>;
}

export interface FormSection {
  id: string;
  title: string;
  description: string;
  questions: FormQuestion[];
}

export interface FormValidationResult {
  ok: boolean;
  questionId?: string;
  message?: string;
}

export type FormAnswersMap = Record<string, unknown>;
