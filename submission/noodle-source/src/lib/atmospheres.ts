export const ATMOSPHERES = [
  { id: 'orbital-garden', name: 'Orbital Garden', hint: 'Tiny greenhouse planets following luminous elliptical paths', hue: 155, accent: '#8ce6bc' },
  { id: 'clockwork', name: 'Clockwork Observatory', hint: 'Brass celestial gears turning around an astronomical dial', hue: 35, accent: '#f4c778' },
  { id: 'crystal-cavern', name: 'Crystal Cavern', hint: 'Faceted amethyst spires and drifting mineral sparks', hue: 275, accent: '#d5adff' },
  { id: 'paper-sea', name: 'Paper Sea', hint: 'Origami boats sailing through layered ink-blue swells', hue: 205, accent: '#8dcfff' },
  { id: 'dream-railway', name: 'Dream Railway', hint: 'A little illuminated train crossing a starlit viaduct', hue: 325, accent: '#ffafda' },
  { id: 'bamboo-moon', name: 'Bamboo Moon', hint: 'Swaying bamboo silhouettes and golden forest lights', hue: 125, accent: '#b4e695' },
  { id: 'floating-islands', name: 'Floating Islands', hint: 'Drifting sky gardens with waterfalls dissolving into mist', hue: 180, accent: '#83e5df' },
  { id: 'prism-rain', name: 'Prism Rain', hint: 'A suspended glass prism splitting rain into a spectral fan', hue: 250, accent: '#bcb2ff' },
  { id: 'living-reef', name: 'Living Reef', hint: 'Breathing coral fans and schools of bioluminescent fish', hue: 195, accent: '#7ee0ed' },
  { id: 'celestial-library', name: 'Celestial Library', hint: 'Open books orbiting a moon with drifting golden letters', hue: 15, accent: '#ffbf9f' },
] as const

export const atmosphereFor = (id: string) => ATMOSPHERES.find((a) => id === `wp-${a.id}` || id === `theme-${a.id}`)
