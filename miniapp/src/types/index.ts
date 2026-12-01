export interface User {
  id: string;
  username: string;
  nickname: string;
  points: number;
  studentId?: string;
  schoolId?: string;
  role?: string;
  unlockedTreasures?: string[];
}

export interface LoginResult {
  token: string;
  user: User;
}

export interface School {
  _id: string;
  name: string;
  code?: string;
}

export interface Treasure {
  _id: string;
  name: string;
  description?: string;
  image?: string;
  rewardPoints?: number;
  difficulty?: number;
  location?: { lat: number; lng: number };
  recognitionRadius?: number;
  radius?: number;
  requireLocation?: boolean;
}

export interface UnlockResult {
  message: string;
  alreadyUnlocked: boolean;
  points: number;
  awardedPoints: number;
  multiplier: number;
  bonus?: number;
  distance: number | null;
  newAchievements?: Array<{ id: string; name: string; description?: string }>;
}

export interface VisionCandidate {
  treasureId: string;
  name: string;
  score: number;
  threshold: number;
}

export interface VisionResult {
  best: VisionCandidate | null;
  top3: VisionCandidate[];
  candidates: number;
  costMs: number;
}

export interface VisionStatus {
  model: string;
  backend: string;
  vectors: number;
}
