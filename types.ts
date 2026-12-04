
export interface Message {
  id: string;
  sender: 'Phlash!' | 'Photographer' | 'User';
  text: string;
  timestamp: number;
}

export interface FormMapping {
  url: string;
  missingInformation?: string[];
}

export interface AestheticProfile {
  lighting: string[];
  composition: string[];
  colorPalette: string[];
  mood: string[];
  aestheticKeywords: string[];
}

export interface Pill {
  label: string;
  type: 'confirmed' | 'bonus' | 'absent';
  color: 'green' | 'orange' | 'red';
}

export interface PhotographerLead {
  id: string;
  name: string;
  website: string;
  matchScore: number;
  aestheticMatch: 'High' | 'Medium' | 'Uncertain';
  status: 'Discovered' | 'Contacted' | 'Available' | 'Booked';
  description: string;
  personalizedSnippet: string;
  messages: Message[];
  formMapping?: FormMapping;
  contactMethod: 'Email' | 'Contact Form';
  isVerifiedActive?: boolean;
  serviceMatchEvidence?: string; // Specific snippet confirming the event type match
  hook?: string; 
  pills?: Pill[];
}

export interface SearchSource {
  title?: string;
  uri?: string;
}

export interface SearchProject {
  id: string;
  location: string;
  eventType: string;
  date: string;
  budget: string;
  additionalNotes?: string;
  description: string;
  tags: string[];
  aestheticProfile?: AestheticProfile;
  leads: PhotographerLead[];
  searchSources?: SearchSource[];
  isActive: boolean;
  timestamp: number;
  searchStatus?: 'Identifying' | 'Vetting' | 'Synthesizing' | 'Finalizing' | 'Complete';
  currentAction?: string;
  scannedCount?: number;
  matchCount?: number;
}

export enum AppView {
  Intake = 'INTAKE',
  History = 'HISTORY',
  SearchDetail = 'SEARCH_DETAIL'
}
