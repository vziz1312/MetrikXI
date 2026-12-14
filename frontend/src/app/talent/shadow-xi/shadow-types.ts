/** What the Shadow XI API answers (backend/app/talents/schemas.py). */
import { StrongFoot } from '../talent-types';
import { Formation, Slot } from './pitch';

/** A saved or suggested player: what the list of talents shows, and no more. */
export interface SavedPlayer {
  public_id: string;
  display_name: string;
  position: string;
  strong_foot: StrongFoot;
  age: number;
  city: string;
}

export interface ShadowXi {
  source: string;
  formation: Formation;
  fit_caption: string;
  /** The formation's eleven, in its order. `fit` is null where there is none to give. */
  slots: { slot: Slot; player: SavedPlayer | null; fit: number | null }[];
  shortlist: SavedPlayer[];
  /** Of the players on the pitch only. */
  stats: { filled: number; average_age: number | null; left_footed: number };
}

export interface Suggestions {
  source: string;
  slot: Slot;
  fit_caption: string;
  items: (SavedPlayer & { fit: number | null })[];
}
