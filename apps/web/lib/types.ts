export interface Question {
  key: string;
  text: string;
  helpText: string | null;
  answerKind: 'single' | 'multi' | 'text';
  isRequired: boolean;
  options: { key: string; label: string }[];
  answer: { optionKeys: string[]; textValue: string | null } | null;
}

export interface Questionnaire {
  isComplete: boolean;
  missingRequired: string[];
  questions: Question[];
}

export type SyncResult =
  | { status: 'questionnaire_incomplete' }
  | { status: 'no_algorithm'; regionCode: string | null; scenarioCode: string | null }
  | { status: 'ok' };

export type TaskStatus = 'not_started' | 'in_progress' | 'done' | 'skipped';

export interface RouteTask {
  key: string;
  title: string;
  description: string | null;
  isRequired: boolean;
  recommendedDurationDays: number | null;
  skipWarning: string | null;
  canReportRejection: boolean;
  materials: { kind: string; title: string | null; body: string | null; url: string | null }[];
  documents: { category: string; isRequired: boolean; note: string | null }[];
  services: { id: string; title: string; priceFrom: string | null }[];
  status: TaskStatus;
  availability: 'waiting' | 'available' | 'done' | 'skipped';
  blockedBy: string[];
  skippedPrerequisites: string[];
  needsAttention: boolean;
  attentionReason: string | null;
}

export interface Route {
  id: string;
  algorithm: { title: string; scenarioCode: string; version: number };
  progress: { done: number; total: number };
  stages: { key: string; title: string; tasks: RouteTask[] }[];
}
