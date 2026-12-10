/**
 * What the talent API sends and takes (backend/app/talents/schemas.py).
 * Everything here is self-reported by the player.
 * Every value on a profile is what the player says, and `source` says so.
 */

export type StrongFoot = 'left' | 'right' | 'both';
export type PlayArea = 'city' | 'country' | 'region' | 'europe' | 'gulf';

export type SignalStatus = 'trials' | 'abroad' | 'not';

export interface Signal {
  /** null while the player has not chosen. */
  status: SignalStatus | null;
  play_areas: PlayArea[];
  /** The first day of a month, as 2030-09-01. */
  available_from: string | null;
  /** The API works this out from the status. */
  open_to_trials: boolean;
}

/** What is sent. The month may be sent as 2030-09. */
export type SignalChange = Omit<Signal, 'open_to_trials'>;

/** Pick your side: the keys the API knows. Private to the player. */
export type QuizAnswer = 'box' | 'wing' | 'middle' | 'back';
export type QuizAnswers = { alive?: QuizAnswer };

export interface Clip {
  url: string;
  platform: 'youtube' | 'instagram' | 'tiktok' | 'vimeo';
}

interface PublicFacts {
  source: string;
  public_id: string;
  display_name: string;
  position: string;
  secondary_positions: string[];
  strong_foot: StrongFoot;
  age: number;
  city: string;
  country: string;
  current_club: string | null;
}

/** null means the player left it empty: show Unknown, never 0. */
interface Details {
  height_cm: number | null;
  pace: number | null;
  dribbling: number | null;
  passing: number | null;
  finishing: number | null;
  physical: number | null;
  bio: string | null;
}

export interface TalentCard extends PublicFacts {
  open_to_trials: boolean;
  has_clip: boolean;
}

export interface TalentPage {
  items: TalentCard[];
  /** There is no total, on purpose. */
  has_next: boolean;
}

/** One twin of a player, from the two players' self-rated skills. */
export interface Twin {
  public_id: string;
  display_name: string;
  position: string;
  strong_foot: StrongFoot;
  age: number;
  city: string;
  /** 81 to 100. */
  similarity: number;
  /** How many of the five both have rated. */
  skills_compared: number;
  /** The closest skills, closest first, two at most. */
  shared_skills: string[];
  same_foot: boolean;
}

export interface TwinPage {
  source: string;
  state: 'ok' | 'goalkeeper' | 'not_enough_skills';
  /** Every twin; `items` holds the closest 12. */
  total: number;
  items: Twin[];
}

/** The three chips. False means off. */
export interface TwinFilters {
  same_region: boolean;
  age_near: boolean;
  has_clip: boolean;
}

export interface TalentProfile extends PublicFacts, Details {
  signal: Signal;
  clips: Clip[];
}

export interface OwnProfile extends Details {
  source: string;
  public_id: string;
  status: 'draft' | 'published';
  display_name: string | null;
  position: string | null;
  position_group: string | null;
  secondary_positions: string[];
  strong_foot: StrongFoot | null;
  age: number;
  city: string | null;
  country: string | null;
  current_club: string | null;
  /** Once published: may someone who is not a scout or an admin open it by its address? */
  public_link: boolean;
  published_at: string | null;
  updated_at: string;
  email_verified: boolean;
  /** Fields still needed before the profile can be published. */
  missing: string[];
  signal: Signal;
  clips: Clip[];
}

/** Only what is sent changes. null empties a field that may be empty. */
export type ProfilePatch = Partial<
  Pick<
    OwnProfile,
    | 'display_name'
    | 'position'
    | 'secondary_positions'
    | 'strong_foot'
    | 'city'
    | 'country'
    | 'current_club'
    | 'height_cm'
    | 'pace'
    | 'dribbling'
    | 'passing'
    | 'finishing'
    | 'physical'
    | 'bio'
    | 'public_link'
  >
>;

export interface TalentFilters {
  position?: string; // a code such as LW, or a group such as Attack
  foot?: StrongFoot;
  age_min?: number;
  age_max?: number;
  country?: string;
  area?: 'country' | 'region';
  city?: string;
  open_to_trials?: boolean;
  has_clip?: boolean;
  q?: string;
  page?: number;
  page_size?: number;
}
