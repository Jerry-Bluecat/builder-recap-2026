export type Intent = 'bug' | 'why' | 'ui' | 'go' | 'redo' | 'plan' | 'test' | 'clean' | 'better' | 'locate' | 'shot' | 'ship';
export type SlotType = 'peak' | 'deep_night' | 'weekend_burst' | 'workday_sprint';
export type Visibility = 'unlisted' | 'public' | 'private';
export type Camp = 'claude' | 'codex' | 'antigravity' | 'gemini-cli' | 'dsh' | 'pi' | 'kimi' | 'opencode' | 'goose' | 'codebuddy' | 'workbuddy' | 'qoder' | 'other';
export type PlaystyleId = 'auto_foreman' | 'gate_warden' | 'context_feeder' | 'swarm_conductor' | 'deep_diver' | 'quick_draw';
export type AxisName = 'clock' | 'prompting' | 'temperament' | 'craft';
export type ModelCampId = 'claude' | 'codex' | 'gemini' | 'deepseek' | 'kimi' | 'qwen' | 'glm' | 'minimax' | 'grok' | 'other';
export type StackPattern = 'monogamist' | 'dual_review' | 'triad_commander' | 'value_mixer' | 'domestic_power' | 'all_rounder';

export interface ModelCampInsight {
  camp: ModelCampId; tokens: number; token_share: number; auto_token_share: number;
  sessions: number; human_messages: number; top_craft: 'A' | 'F' | 'X' | null;
  swear_count: number; polite_count: number;
}
export interface ModelInsights {
  stack_pattern: StackPattern | null;
  camps: ModelCampInsight[];
}

export interface HeatmapStory {
  slot_type: SlotType; day: number; hour: number; count: number;
  top_intent: Intent | null; quote?: string; caption: string;
}
export interface ChatStyle {
  message_count: number; avg_chars: number; median_chars?: number; short_share: number; question_share: number;
  english_share: number; polite_share: number; sample_sufficient?: boolean; bubbles?: string[]; summary?: string;
}
export interface AutomationStats {
  human_only_sessions: number; auto_only_sessions: number; mixed_sessions: number;
  threads: number; messages: number; tokens: number;
  session_share: number; token_share: number;
  night_messages: number; night_share: number; mixed_clock_night: number; clock_flipped: boolean;
  human_active_days: number; human_longest_streak_days: number;
  guard_rules?: number; aborted_runs?: number;
}
export interface VibeNotes {
  operate_false_swears?: number;
  polite_water_count?: number;
  polite_water_top?: string | null;
  ask_back_count?: number;
}
export interface Report {
  schema_version: 1; collector_version: string; year: number; generated_at: string; timezone: string; coverage_end: string;
  coverage: {
    rate_limit_supported: boolean; tool_usage_supported: boolean;
    adapters: { agent: string; status: 'ok' | 'empty' | 'partial_error' | 'not_found'; files_discovered: number; files_parsed: number; files_failed: number }[];
  };
  agents: { agent: string; sessions: number; observed_tokens: number }[];
  first_session_date: string | null; active_days: number; longest_streak_days: number; streak_peak_month: number | null;
  total_sessions: number; observed_tokens: number; recovered_tokens: number; total_tokens: number;
  estimated_usd: number; pricing_version: string; flagship_token_share: number;
  user_chars: number; assistant_chars: number; swear_count: number; swear_top_word: string | null; swear_top_model: string | null;
  polite_count: number; top_phrases: { id: Intent; count: number }[]; chat_style: ChatStyle;
  tool_usage: { supported: boolean; total_calls: number; buckets: Record<'read_explore' | 'edit_write' | 'bash_exec' | 'web_search' | 'subagent' | 'other', number> };
  heatmap_7x24: number[][]; heatmap_cell_intents: Record<string, Intent>; heatmap_stories: HeatmapStory[];
  builder_persona: {
    primary_code: string; secondary_code: string; confidence: number;
    axis_scores: { clock_night: number; prompting_verbose: number; temperament_roast: number; craft_a: number; craft_f: number; craft_x: number };
    badges: string[];
    playstyle?: PlaystyleId | null;
    weak_axes?: AxisName[];
  };
  top_model: string | null; top_model_short: string | null; top_model_share: number; top_model_sessions: number; top_model_days: number;
  min_model: string | null; min_model_sessions: number; active_model_count: number;
  models: { family: string; sessions: number; tokens: number; share: number; days: number }[];
  total_projects: number; first_seen_projects: number; top_project_name: string | null; top_project_share: number; top_project_sessions: number;
  top_projects?: { name: string; sessions: number; tokens: number; share: number; days: number }[];
  latest_build: { date: string; time: string; model: string | null } | null;
  night_owl_share: number; rate_limit_hits: number | null;
  automation?: AutomationStats;
  vibe_notes?: VibeNotes;
  model_insights?: ModelInsights;
  months: { month: number; tokens: number; sessions: number; top_camp: Camp; top_model?: string | null }[];
}

export interface Persona {
  code: string; handle: string; axes: Record<string, string>; prototype_vector: number[]; title: string; subtitle: string; mbti_vibe: string;
  visual_motif: string; keywords: string[]; roast_bio: string; ai_pov: string; signature_quotes: string[];
  best_partner: string; nemesis: string; rarity_flavor: string;
}
export interface Badge { id: string; name: string; desc: string; visual_motif: string }
export interface PersonaDetail { primary: Persona; secondary: Persona; badges: Badge[] }

/** Purely client-side privacy & poster export preferences (never sent to server or written into report-v1 schema). */
export interface PrivacyPrefs {
  hideUsd: boolean;
  hideEasterEgg: boolean;
  hideAutomation: boolean;
  posterMode: 'compact' | 'full';
  posterCamps: boolean;
  posterAuto: boolean;
  posterMemes: boolean;
}

/** Everything the story needs to render: the report plus metadata that lives outside it. */
export interface Draft { report: Report; display_name: string; visibility: Visibility; prefs?: Partial<PrivacyPrefs> }

export interface SharedView {
  report_id: string; display_name: string | null; visibility: Visibility; created_at: string; updated_at: string;
  report: Report; persona_detail: PersonaDetail;
}
