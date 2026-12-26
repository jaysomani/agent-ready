export type TaskId = 'find-pricing' | 'sign-up' | 'add-to-cart';

export interface PageElement {
  id: number;
  tag: string;
  role: string;
  name: string;
  type?: string;
  href?: string;
  value?: string;
  /** Index in page.frames() for elements inside an embedded frame. */
  frame?: number;
}

export interface Observation {
  url: string;
  title: string;
  text: string;
  elements: PageElement[];
  /** A pop-up covers the whole page, so only its own elements are listed. */
  popup?: boolean;
  /** Addresses of the embedded frames that were read. */
  frames?: string[];
}

export type Action =
  | { kind: 'click'; id: number }
  | { kind: 'type'; id: number; text: string }
  | { kind: 'select'; id: number; value: string }
  | { kind: 'scroll'; direction: 'up' | 'down' }
  | { kind: 'back' }
  | { kind: 'done'; reason: string }
  | { kind: 'give_up'; reason: string };

// What the agent was offered on screen, with its place in the 1280x800 screenshot.
export interface SeenElement {
  id: number;
  name: string;
  box: [x: number, y: number, width: number, height: number];
}

export interface StepRecord {
  index: number;
  url: string;
  action: Action;
  thought?: string;
  error?: string;
  screenshot?: string;
  seen?: SeenElement[];
}

export type FailureReason =
  | 'captcha'
  | 'cookie-banner'
  | 'modal-trap'
  | 'element-not-found'
  | 'loop'
  | 'timeout'
  | 'gave-up'
  | 'navigation-error'
  | 'provider-error'
  | 'not-verified';

export type BlockerKind = 'captcha' | 'cookie-wall' | 'modal-trap' | 'unlabeled-buttons';

export interface Blocker {
  kind: BlockerKind;
  detail: string;
  count?: number;
  url?: string;
  evidence?: string;
}

export interface AttemptResult {
  task: TaskId;
  attempt: number;
  success: boolean;
  steps: StepRecord[];
  durationMs: number;
  failure?: { reason: FailureReason; step: number; detail: string };
  video?: string;
  costUsd: number;
}

export interface TaskSummary {
  task: TaskId;
  completionRate: number;
  avgSteps: number | null;
  avgDurationMs: number;
  attempts: AttemptResult[];
}

export interface ScoreBreakdown {
  total: number;
  completion: number;
  efficiency: number;
  blockers: number;
}

export interface ScanReport {
  url: string;
  host: string;
  startedAt: string;
  finishedAt: string;
  provider: string;
  model?: string;
  score: ScoreBreakdown;
  tasks: TaskSummary[];
  blockers: Blocker[];
  costUsd: number;
}

export interface ProviderUsage {
  costUsd: number;
}

export interface DecideInput {
  task: TaskDefinition;
  observation: Observation;
  history: StepRecord[];
}

export interface Decision {
  action: Action;
  thought?: string;
  usage?: ProviderUsage;
}

export interface Provider {
  name: string;
  model?: string;
  decide(input: DecideInput): Promise<Decision>;
}

export interface TaskDefinition {
  id: TaskId;
  title: string;
  goal: string;
  humanBaselineSteps: number;
  blockFormSubmits: boolean;
}
