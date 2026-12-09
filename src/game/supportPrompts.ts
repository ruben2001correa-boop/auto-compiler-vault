export interface SupportPromptEntry {
  id: string;
  tag: string;
  text: string;
  title: string;
  body: string;
}

const RAW_PROMPTS: Array<{ id: string; tag: string; text: string }> = [
  {
    id: 'keep_alive',
    tag: 'Proyecto Vivo',
    text: 'Si este océano te entretiene, tu aporte ayuda a mantener el servidor en línea y añadir nuevas islas y mecánicas.',
  },
  {
    id: 'house_dream',
    tag: 'Meta Real',
    text: 'Cada apoyo en Bre-B (@3155552964) suma un ladrillo al sueño del creador de ahorrar para una casa propia.',
  },
  {
    id: 'world_travel',
    tag: 'Horizontes',
    text: 'Apoyar al creador también impulsa sus ganas de viajar por el mundo y traer nuevas culturas a futuras islas.',
  },
  {
    id: 'gta6_fund',
    tag: 'Humor Gamer',
    text: 'Fondo totalmente honesto de desarrollo: mitad servidores del juego y mitad ahorro para GTA 6 cuando salga.',
  },
  {
    id: 'moto_fund',
    tag: 'Sobre Ruedas',
    text: '¿Te gustó la travesía? Un apoyo opcional también acerca al creador a esa moto de alto cilindraje soñada.',
  },
];

export const CREATOR_SUPPORT_PROMPTS: SupportPromptEntry[] = RAW_PROMPTS.map((p) => ({
  ...p,
  title: p.tag,
  body: p.text,
}));

export function pickCreatorSupportPrompt(seed = 0, surface: 'credits' | 'settings' | 'profile' | 'clans'): SupportPromptEntry {
  const surfaceOffset =
    surface === 'credits' ? 0 : surface === 'settings' ? 1 : surface === 'profile' ? 2 : 3;
  const idx = Math.abs(Math.floor(seed) + surfaceOffset) % CREATOR_SUPPORT_PROMPTS.length;
  return CREATOR_SUPPORT_PROMPTS[idx];
}
