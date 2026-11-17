export type AppMode = 'voice' | 'chat';

export type UserRole = 'CLIENT' | 'ADVOCATE' | 'STUDENT_INTERN' | 'ADMIN';

export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type CaseUrgency = 'STANDARD' | 'TIME_SENSITIVE' | 'URGENT';

export type LegalInfoTopic =
  | 'disclaimer'
  | 'privacy'
  | 'terms'
  | 'escrow'
  | 'grievance'
  | 'contact';

export interface StatuteEntry {
  id: string;
  code: string;
  title: string;
  legacyMapping: string;
  act: string;
  effectiveDate: string;
  lastVerified: string;
  source: string;
  sourceUrl: string;
  punishment: string;
  summary: string;
  procedureNote: string;
}

export interface DocumentFlag {
  type: 'danger' | 'warning' | 'info';
  label: string;
  desc: string;
}

export interface LegalDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  text: string;
  wordCount: number;
  characterCount: number;
  riskScore: 'High Attention' | 'Moderate Review' | 'Standard Terms';
  estimatedComplexity?: number;
  limitationGuidance?: string;
  statutoryCitations?: string[];
  flags: DocumentFlag[];
  previewSnippet: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  attachedDocs?: string[];
  provider?: string;
  isAiGenerated?: boolean;
}

export interface AdvocateQuote {
  id: string;
  caseId: string;
  counselId?: string;
  counselName: string;
  counselType: 'ADVOCATE' | 'STUDENT_INTERN';
  barOrCollege: string;
  experienceYears: number;
  proposedFee: number;
  turnaroundDays: number;
  scopeOfWork: string;
  exclusions?: string;
  coverNote: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  isVerified: boolean;
  isDemo?: boolean;
  rating: number;
  createdAt?: Date;
}

export interface EscrowRecord {
  id: string;
  caseId: string;
  quotationId: string;
  amount: number;
  platformFee: number;
  counselPayout: number;
  status: 'DEMO_HELD' | 'RELEASED' | 'DISPUTED' | 'REFUNDED';
  isDemo: boolean;
  note?: string;
  createdAt?: string;
}

export interface LegalCase {
  id: string;
  title: string;
  clientName: string;
  clientCity: string;
  createdAt: Date;
  incidentDate?: string;
  urgency?: CaseUrgency;
  piiRedacted?: boolean;
  isDemo?: boolean;
  status: 'OPEN_FOR_QUOTES' | 'COUNSEL_ASSIGNED' | 'COMPLETED';
  domain: string;
  statutoryCitations: string[];
  summary: string;
  fullNarrative: string;
  complexity: number;
  documents: LegalDocument[];
  quotes: AdvocateQuote[];
  acceptedQuoteId?: string;
  escrow?: EscrowRecord | null;
}

export interface KycApplicant {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: 'ADVOCATE' | 'STUDENT_INTERN';
  credentialId: string;
  institution: string;
  experienceYears?: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason?: string;
  isDemo?: boolean;
  submittedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  createdAt: string;
}

export interface AppSettings {
  geminiKey?: string;
  openaiKey?: string;
  selectedProvider: 'gemini' | 'openai' | 'local';
  voiceURI: string;
  voiceRate: number;
  voicePitch: number;
  autoSpeakInChat: boolean;
  silenceTimeoutSeconds: number;
}
