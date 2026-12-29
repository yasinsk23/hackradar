export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: string;
  email_verified: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface StudentSkill {
  id: string;
  skill_id: string;
  skill_name: string;
  category: string;
  proficiency: number;
  proficiency_label: string;
  years_experience: number | null;
  projects: string[];
  experience_verified: boolean;
  updated_at: string;
}

export interface RecommendationPreferences {
  preferred_formats: string[];
  preferred_categories: string[];
  preferred_levels: string[];
  free_only: boolean;
  preferred_team_mode: string;
  preferred_max_duration_days: number | null;
}

export interface Profile {
  user_id: string;
  full_name: string;
  email: string;
  college_name: string | null;
  degree: string | null;
  department: string | null;
  academic_year: number | null;
  graduation_year: number | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  preferred_radius_km: number;
  profile_visibility: string;
  github_url: string | null;
  portfolio_url: string | null;
  previous_hackathons: number;
  completed_projects: number;
  custom_interests: string[];
  preferences: RecommendationPreferences;
  skills: StudentSkill[];
  interest_ids: string[];
  interest_names: string[];
  goal_ids: string[];
  goal_names: string[];
  completion_percent: number;
}

export interface TaxonomyItem {
  id: string;
  name: string;
  category: string | null;
}

export interface EventCategoryDef {
  id: string;
  slug: string;
  name: string;
}

export interface Taxonomy {
  interests: TaxonomyItem[];
  skills: TaxonomyItem[];
  learning_goals: TaxonomyItem[];
  categories: EventCategoryDef[];
}

export interface MatchBreakdown {
  interest_alignment: number;
  skill_compatibility: number;
  learning_potential: number;
  experience_suitability: number;
  eligibility_match: number;
  location_availability: number;
  preferences: number;
}

export type RecommendationType = "best_skill_match" | "skill_growth" | "stretch" | "nearby" | "high_priority" | "general";

export interface Match {
  score: number;
  breakdown: MatchBreakdown;
  weights: Record<string, number>;
  recommendation_type: RecommendationType;
  explanations: string[];
  eligibility: "eligible" | "not_eligible" | "unknown";
  eligibility_reasons: string[];
}

export interface EventSource {
  id: string;
  source_name: string;
  source_type: string;
  source_url: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface EventItem {
  id: string;
  title: string;
  slug: string;
  description: string;
  organizer_name: string;
  organizer_website: string | null;
  event_type: string;
  format: string;
  status: string;
  verification_status: string;
  registration_status: string;
  registration_url: string | null;
  official_website: string | null;
  registration_start: string | null;
  registration_deadline: string | null;
  event_start: string | null;
  event_end: string | null;
  timezone: string;
  venue_name: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  registration_fee: number;
  currency: string;
  prize_pool: number | null;
  prize_currency: string;
  min_team_size: number | null;
  max_team_size: number | null;
  eligibility: string | null;
  required_skills: string[];
  preferred_skills: string[];
  experience_level: string;
  learning_outcomes: string[];
  banner_url: string | null;
  categories: string[];
  category_names: string[];
  discovered_at: string;
  last_verified_at: string | null;
  last_updated_at: string;
  is_saved: boolean;
  match: Match | null;
}

export interface EventDetail extends EventItem {
  sources: EventSource[];
}

export interface EventList {
  items: EventItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface Recommendations {
  items: EventItem[];
  generated_at: string;
}

export interface DeadlineBuckets {
  closing_today: EventItem[];
  closing_tomorrow: EventItem[];
  closing_in_three_days: EventItem[];
  closing_this_week: EventItem[];
  opening_soon: EventItem[];
  starting_soon: EventItem[];
}

export interface CategoryCount {
  slug: string;
  name: string;
  event_count: number;
}

export interface NotificationItem {
  id: string;
  event_id: string | null;
  notification_type: string;
  title: string;
  body: string;
  is_read: boolean;
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface ReminderItem {
  id: string;
  event_id: string;
  remind_at: string;
  sent_at: string | null;
  created_at: string;
}

export interface RegistrationCapabilities {
  event_id: string;
  registration_level: number;
  direct_link_supported: boolean;
  autofill_supported: boolean;
  organizer_integration_supported: boolean;
  registration_status: string;
  note: string;
}

export interface RegistrationClickResult {
  event_id: string;
  registration_url: string;
  destination_domain: string | null;
  platform: string | null;
  tracked: boolean;
  note: string;
}

export interface EventQuery {
  q?: string;
  event_type?: string;
  format?: string;
  category?: string;
  city?: string;
  state?: string;
  country?: string;
  free?: boolean;
  level?: string;
  sort?: "upcoming" | "deadline" | "newest";
  page?: number;
  page_size?: number;
  include_past?: boolean;
}
