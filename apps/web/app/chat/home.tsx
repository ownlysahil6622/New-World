"use client";
// 2030 home pieces: the dish facts the bill reads. Round 16: the opening screen is the cold start in advisor.tsx
// (question, mood chips, mic); the full-screen moments and the old dock orb are gone.

/** What the catalogue knows about a dish, for the food line and ★ (descriptions, heat, portions are data). */
export interface DishFacts {
  description?: string;
  spiceLevel?: number;
  serves?: number;
  rating?: number;
  allergens?: string[];
}
