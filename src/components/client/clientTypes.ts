export type ClientPageId =
  | 'overview'
  | 'conversation'
  | 'share-review'
  | 'cases'
  | 'case-detail'
  | 'documents'
  | 'advocates'
  | 'advocate-profile'
  | 'proposals'
  | 'consultations'
  | 'room'
  | 'notifications'
  | 'profile';

export type InteractionMode = 'voice' | 'write-listen' | 'text';
export type SpeechLang = 'en-IN' | 'hi-IN';
export type DraftSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type MicStatus =
  | 'Ready'
  | 'Listening'
  | 'Transcript ready'
  | 'Thinking'
  | 'Speaking'
  | 'Paused'
  | 'Permission needed'
  | 'Microphone unavailable'
  | 'Error';

export type CaseStageStatus = 'DRAFT' | 'OPEN' | 'COUNSEL_ASSIGNED' | 'COMPLETED' | 'WITHDRAWN';

export interface TranscriptEntry {
  id: string;
  speaker: 'Client' | 'NYAYA Assistant';
  text: string;
  timestamp: string;
  mode: InteractionMode;
  edited?: boolean;
}

export interface ClientDocumentItem {
  id: string;
  caseId: string | null;
  caseTitle: string;
  name: string;
  fileType: string;
  sizeBytes: number;
  uploadedAt: string;
  status: 'uploading' | 'processing' | 'ready' | 'error';
  errorMessage?: string;
  sharingStatus: 'PRIVATE' | 'SHARED';
  sharedWithNames?: string[];
  extractedText: string;
  aiSummary?: string;
  sourceLabel?: string;
  includedInShare?: boolean;
}

export interface StructuredCaseSummary {
  whatHappened: string;
  datesAndLocation: string;
  peopleOrOrgs: string;
  noticesAmountsRefs: string;
  stepsTaken: string;
  clientGoal: string;
  unknownsToCheck: string;
  documentDerivedNotes: string;
}

export interface ClientCaseDraft {
  id: string;
  title: string;
  category: string;
  jurisdiction: string;
  incidentDate: string;
  urgency: 'STANDARD' | 'TIME_SENSITIVE';
  summary: string;
  caseNotes: string;
  piiRedacted: boolean;
  recipientMode: 'SELECTED' | 'ALL_ELIGIBLE';
  selectedAdvocateIds: string[];
  transcript: TranscriptEntry[];
  structuredSummary?: StructuredCaseSummary;
  updatedAt: string;
}

export interface DirectoryAdvocate {
  id: string;
  name: string;
  enrollmentId: string;
  barCouncil: string;
  verified: boolean;
  practiceAreas: string[];
  city: string;
  jurisdiction: string;
  languages: string[];
  experienceYears: number;
  bio: string;
  consultationTypes: Array<'Video' | 'Phone' | 'In-person'>;
  consultationFeeInr: number;
  consultationDurationMin: number;
  responseTime: string;
  availability: 'Available this week' | 'Next week' | 'By request';
  serviceScope: string[];
  exclusions: string[];
  portraitInitials: string;
  portraitBg: string;
  matchFactors?: string[];
}

export interface ConsultationItem {
  id: string;
  caseId: string;
  caseTitle: string;
  advocateId: string;
  advocateName: string;
  advocateEnrollment: string;
  advocateVerified: boolean;
  dateIso: string;
  localTime: string;
  durationMin: number;
  type: 'Video' | 'Phone';
  status: 'SCHEDULED' | 'CONFIRMED' | 'RESCHEDULED' | 'COMPLETED' | 'CANCELLED';
  preparationStatus: 'Ready' | 'Needs document check';
  roomStatus: 'Open' | 'Available 15m before' | 'Closed';
  sharedDocumentNames: string[];
  agenda: string[];
}

export interface ClientNotification {
  id: string;
  category: 'proposal' | 'consultation' | 'document' | 'case';
  title: string;
  detail: string;
  timestamp: string;
  read: boolean;
  targetPage?: ClientPageId;
  sourceNote?: string;
}

export const DEMO_DIRECTORY_ADVOCATES: DirectoryAdvocate[] = [
  {
    id: 'adv_dir_01',
    name: 'Adv. Rajeshwar Sharma',
    enrollmentId: 'D/1420/2014',
    barCouncil: 'Bar Council of Delhi',
    verified: true,
    practiceAreas: ['Property & Tenancy', 'NI Act 138', 'Civil Recovery'],
    city: 'New Delhi',
    jurisdiction: 'Delhi High Court & District Courts',
    languages: ['English', 'Hindi'],
    experienceYears: 10,
    bio: 'Civil and commercial litigator handling security deposit disputes, statutory demand notices under Section 138 NI Act, and residential tenancy agreements in Delhi NCR.',
    consultationTypes: ['Video', 'Phone'],
    consultationFeeInr: 1500,
    consultationDurationMin: 30,
    responseTime: 'Usually responds within 1 business day',
    availability: 'Available this week',
    serviceScope: [
      '30-minute review of notice, lease, or payment trail',
      'Written checklist of procedural options under Indian law',
      'Fee estimate if formal reply or filing is requested',
    ],
    exclusions: [
      'Court appearances or drafting of formal pleadings not included in initial consultation',
      'Does not guarantee any litigation or settlement outcome',
    ],
    portraitInitials: 'RS',
    portraitBg: '#2C3E2D',
    matchFactors: ['Practice area match', 'Delhi NCR jurisdiction', 'English & Hindi'],
  },
  {
    id: 'adv_dir_02',
    name: 'Adv. Meenakshi Iyer',
    enrollmentId: 'MAH/3108/2016',
    barCouncil: 'Bar Council of Maharashtra & Goa',
    verified: true,
    practiceAreas: ['Consumer Protection', 'Employment & Workplace', 'Contract Disputes'],
    city: 'Mumbai',
    jurisdiction: 'Bombay High Court & Consumer Commissions',
    languages: ['English', 'Hindi', 'Marathi', 'Tamil'],
    experienceYears: 8,
    bio: 'Advises individuals on Consumer Protection Act 2019 complaints, delayed builder possession, wrongful termination notices, and service-contract refunds.',
    consultationTypes: ['Video', 'Phone'],
    consultationFeeInr: 1200,
    consultationDurationMin: 30,
    responseTime: 'Usually responds within 24 hours',
    availability: 'Available this week',
    serviceScope: [
      'Assessment of consumer or employment notice and correspondence',
      'Clarification of Consumer Commission pecuniary jurisdiction',
    ],
    exclusions: [
      'Drafting of consumer complaint or tribunal appearance quoted separately',
      'Criminal prosecution matters outside consumer/employment scope',
    ],
    portraitInitials: 'MI',
    portraitBg: '#3D4838',
    matchFactors: ['Consumer & contract focus', 'English & Hindi'],
  },
  {
    id: 'adv_dir_03',
    name: 'Adv. Harpreet Singh Gill',
    enrollmentId: 'PH/2294/2012',
    barCouncil: 'Bar Council of Punjab & Haryana',
    verified: true,
    practiceAreas: ['Property & Tenancy', 'Family & Matrimonial', 'Cyber & Fraud'],
    city: 'Chandigarh',
    jurisdiction: 'Punjab & Haryana High Court',
    languages: ['English', 'Hindi', 'Punjabi'],
    experienceYears: 12,
    bio: 'Handles property title checks, family settlement documentation, and cyber-fraud banking complaints under IT Act and BNS provisions.',
    consultationTypes: ['Video', 'In-person'],
    consultationFeeInr: 1800,
    consultationDurationMin: 40,
    responseTime: 'Usually responds within 2 business days',
    availability: 'Next week',
    serviceScope: [
      '40-minute structured document walkthrough',
      'Guidance on police complaint / cyber-portal documentation',
    ],
    exclusions: [
      'Out-of-state physical court appearances',
      'Forensic accounting or police investigation follow-up',
    ],
    portraitInitials: 'HG',
    portraitBg: '#25332A',
    matchFactors: ['Property & Cyber practice', 'Multilingual'],
  },
  {
    id: 'adv_dir_04',
    name: 'Adv. Ananya Chatterjee',
    enrollmentId: 'WB/1875/2018',
    barCouncil: 'Bar Council of West Bengal',
    verified: true,
    practiceAreas: ['Employment & Workplace', 'Intellectual Property', 'Contract Disputes'],
    city: 'Bengaluru',
    jurisdiction: 'Karnataka High Court & Civil Courts',
    languages: ['English', 'Hindi', 'Bengali'],
    experienceYears: 6,
    bio: 'Focuses on startup employment agreements, non-compete enforceability under Section 27 of the Indian Contract Act, and unpaid freelance invoices.',
    consultationTypes: ['Video', 'Phone'],
    consultationFeeInr: 1000,
    consultationDurationMin: 30,
    responseTime: 'Usually responds same business day',
    availability: 'Available this week',
    serviceScope: [
      'Clause-by-clause review of employment or freelance contracts',
      'Guidance on issuing a formal payment demand notice',
    ],
    exclusions: [
      'Cross-border tax structuring or US/EU litigation',
      'Ongoing retainer representation without separate engagement letter',
    ],
    portraitInitials: 'AC',
    portraitBg: '#364133',
    matchFactors: ['Contract & Employment', 'Lowest consultation fee'],
  },
];

export const CLIENT_CATEGORIES = [
  'Property & Tenancy',
  'NI Act 138',
  'Consumer Protection',
  'Employment & Workplace',
  'Contract Disputes',
  'Cyber & Fraud',
  'Family & Matrimonial',
  'Other Civil Matter',
];
