import type { Pitch } from './brief.ts'

// Disconnected brainstorming uses authored ideas, never a simulated model response.
const sparks: [string, string, Pitch['scene'], string][] = [
  [
    'The Rain Library',
    'Collect sounds in glass jars and play them in the right order to wake a sleeping forest.',
    'forest',
    'quiet cozy puzzle music nature',
  ],
  [
    'Signal House',
    'Aim lighthouse mirrors to guide the last ferry through a maze of moving fog.',
    'coast',
    'puzzle light boat sea clever',
  ],
  [
    'Pocket Transit',
    'Lay out a tram network on rooftops, then ride it to discover which passengers you missed.',
    'city',
    'build train puzzle city strategy',
  ],
  [
    'Drift Garden',
    'Plant a garden on a tiny moon. Grow vines between drifting rocks to reach new seeds.',
    'orbit',
    'garden space explore cozy farming',
  ],
  [
    'Parcel Run',
    'Skate downhill delivering parcels. Trade your fastest route for shortcuts only visible at sunset.',
    'hills',
    'race fast skate action speed',
  ],
  [
    'Low Tide Café',
    'Run a beach café for migrating birds. Plan the menu around what washes ashore each morning.',
    'coast',
    'cozy food birds trade shop',
  ],
  [
    'Second Shadow',
    'Team up with a recording of your last jump to climb a tower of clockwork platforms.',
    'city',
    'platformer jump puzzle action time',
  ],
  [
    'Cloud Atlas',
    'Map the sky from a glider. Follow changing winds to photograph three rare cloud formations.',
    'hills',
    'flying explore quiet adventure flight',
  ],
  [
    'Midnight Dispatch',
    'Decode an alien distress call by routing radio pulses through a shifting belt of stars.',
    'orbit',
    'space fast mystery story puzzle',
  ],
]
export function localPitches(preferences: string, avoid: string[]): Pitch[] {
  const words = new Set(preferences.toLowerCase().match(/[a-z]+/g) || [])
  return sparks
    .map(([name, premise, scene, tags]) => ({
      pitch: { name, premise, scene },
      score: tags.split(' ').filter((w) => words.has(w)).length + Math.random() - (avoid.includes(name) ? 20 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.pitch)
}
