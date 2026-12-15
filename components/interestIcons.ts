import { Bike, BookOpen, Brush, Camera, ChefHat, Clapperboard, Code, Compass, Dumbbell, Gamepad2, Globe, Guitar, Heart, Landmark, Leaf, Mic, Mountain, Music, Palette, PawPrint, Plane, Shirt, Sparkles, Trophy, Tent, Waves, type LucideIcon } from 'lucide-react';

/** A small icon for each centre of interest on the tenant card; anything not listed gets a sparkle. */
const ICONS: Array<[RegExp, LucideIcon]> = [
  [/voyage|road trip/i, Plane], [/cuisine|pâtisserie|gastronomie/i, ChefHat], [/cinéma|séries/i, Clapperboard],
  [/musique|concert|festival|chant|instrument/i, Music], [/lecture|écriture|mangas|histoire|podcasts/i, BookOpen],
  [/nature|jardinage|écologie/i, Leaf], [/randonnée|escalade|ski/i, Mountain], [/art|dessin|peinture|design|décoration/i, Palette],
  [/photo/i, Camera], [/jeux/i, Gamepad2], [/technologie|informatique/i, Code], [/vélo/i, Bike],
  [/surf|voile|plongée|natation/i, Waves], [/fitness|sport|course|yoga|pilates|bien-être|méditation/i, Dumbbell],
  [/football|basket|rugby|tennis|padel|badminton|échecs/i, Trophy], [/musées|culturel|architecture/i, Landmark],
  [/langues/i, Globe], [/théâtre|danse/i, Mic], [/mode|couture/i, Shirt], [/animaux|équitation/i, PawPrint],
  [/camping/i, Tent], [/associatif/i, Heart], [/bricolage/i, Brush], [/astronomie|sciences/i, Compass], [/guitare/i, Guitar],
];
export const interestIcon = (interest: string): LucideIcon => ICONS.find(([pattern]) => pattern.test(interest))?.[1] || Sparkles;
