export type Quadrant = 'operator' | 'chatgpt' | 'reference_chat' | 'cowork';

export type CredentialTier = 'A' | 'B' | 'C' | 'D';

export type Confidence = 'High' | 'Medium' | 'Low';

export type ChunkKind =
  | 'persona'
  | 'expertise'
  | 'affiliations'
  | 'references'
  | 'quotes'
  | 'cross-links'
  | 'verification'
  | 'full';

export interface PersonaChunk {
  expert_id: string;
  display_name: string;
  theme: string;
  chunk_kind: ChunkKind;
  content: string;
  similarity: number;
  credential_tier: CredentialTier;
  confidence_overall: Confidence;
  source_count: number;
}

export interface PersonaBrief {
  expert_id: string;
  display_name: string;
  theme: string;
  one_liner: string;
  credential_tier: CredentialTier;
  confidence_overall: Confidence;
  source_count: number;
  top_quotes: string[];
  rrule_hint?: string;
}

export interface PersonaQuery {
  screen_id: string;
  user_intent: string;
  k?: number;
  min_similarity?: number;
  prefer_quadrant?: Quadrant;
}

export interface PersonaSearchResult {
  resolved_quadrant: Quadrant;
  resolution_source: 'screen_map' | 'llm_inference' | 'override';
  briefs: PersonaBrief[];
  raw_chunks: PersonaChunk[];
  cached_at: string;
  stale: boolean;
  degraded: boolean;
  degradation_reason?: string;
}

export interface InlineChatMessage {
  id: string;
  role: 'user' | 'persona' | 'system';
  expert_id?: string;
  content: string;
  timestamp: string;
}

export interface CacheEntry {
  key: string;
  result: PersonaSearchResult;
  hit_count: number;
  inserted_at: number;
  last_accessed_at: number;
}