// Commentators of the front: two scribes, one per camp, who react to what happens (points invested, new points given, a legion power used,
// or from time to time on their own). The text comes from an LLM API when a key is set (ANTHROPIC_API_KEY, or OPENAI_API_KEY),
// otherwise from the phrase banks below. The prompt only carries public facts (which camp acts, on which planet, who leads where): never a
// player, a score or the content of a tier, and a text with a digit is refused.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// which API the keys select, and its model (nothing secret)
// Background of the campaign given to the model: only public facts, written in lore.txt (editable without touching the code)
const LORE = (() => {
  try { return fs.readFileSync(fileURLToPath(new URL('./lore.txt', import.meta.url)), 'utf8').trim(); } catch { return ''; }
})();

export function provider(env = process.env) {
  if (env.ANTHROPIC_API_KEY) return { name: 'anthropic', model: env.COMMENT_MODEL || 'claude-haiku-5-5' };
  if (env.OPENAI_API_KEY) return { name: 'openai', model: env.COMMENT_MODEL || 'gpt-4o-mini' };
  return null;
}

export const SCRIBES = {
  loyalist: { author: 'Frère Hesper, archiviste de l’Ordo Astronomica', tone: 'solennel, pieux, loyal à l’Empereur, un peu inquiet' },
  renegade: { author: 'Le Scribe de la Fosse', tone: 'cynique, sardonique, fier de la rébellion contre le faux Empereur, jamais vulgaire' },
};

const BANK = {
  invest: {
    loyalist: ['Des étendards impériaux sont plantés sur {p}. Que l’Empereur protège ceux qui les portent.', 'Les fidèles se pressent vers {p} : la foi pèse plus lourd que la poudre.', 'J’ai vu partir des renforts vers {p}. La Garde ne recule pas.'],
    renegade: ['{p} bruisse de nos bannières. Les chiens du trône vont s’en mordre les doigts.', 'Nos frères se tournent vers {p}. La Fosse approuve, et elle a faim.', 'On murmure que {p} sera bientôt à nous. Je note, je souris.'],
  },
  grant: {
    loyalist: ['Les greniers de l’Ordo se garnissent : de nouveaux moyens sont arrivés au front.', 'Un convoi de ravitaillement a franchi le Warp sans encombre. Gloire à l’Empereur.'],
    renegade: ['Des richesses nouvelles gagnent nos rangs. Le Maître de Guerre pourvoit à tout.', 'Les caisses s’ouvrent côté Fosse. Que les loyalistes comptent leurs jours.'],
  },
  power: {
    loyalist: ['Un feu purificateur s’est abattu sur {p}. Je prie pour que le prix n’en soit pas trop lourd.', '{p} a vu la colère de l’Imperium. Le fracas résonne encore dans mes archives.'],
    renegade: ['{p} a brûlé. Il faut savoir sacrifier pour gagner : voilà ce que le trône n’a jamais compris.', 'Les bombes ont chanté sur {p}. Quelle belle musique pour une Fosse.'],
  },
  tier: {
    loyalist: ['Une étape est franchie sur {p} : nos équipes ont percé quelque chose. L’Empereur protège ceux qui cherchent.', 'Les archives de {p} s’entrouvrent pour nous. Je note, je prie, je poursuis.'],
    renegade: ['{p} nous a livré un secret. Que les loyalistes se demandent ce que nous savons déjà.', 'Un pas de plus sur {p}. La Fosse sourit : les vérités sont à qui les prend.'],
  },
  note: {
    loyalist: ['Les échos du front se précisent du côté de {p}. Je les consigne, et je prie pour ceux qui y combattent.', 'On me rapporte du mouvement sur {p}. La Garde ne dort pas.'],
    renegade: ['Du bruit sur {p}, et la Fosse tend l’oreille. Les loyalistes n’y verront rien venir.', 'Les nouvelles de {p} sont bonnes pour qui sait lire entre les lignes.'],
  },
  focus: {
    loyalist: ['Je pose ma plume sur {p} : on en parlera dans les archives.', 'Il est des noms qu’un archiviste ne peut passer sous silence : {p}.'],
    renegade: ['{p}… voilà un nom que la Fosse n’oubliera pas.', 'Parlons un peu de {p}, puisqu’on me le demande si poliment.'],
  },
  end: {
    loyalist: ['Les archives se referment sur cette campagne. Que l’Empereur juge ce que nous avons gardé.', 'Les vigies déposent leurs lanternes : la campagne est close, et je consigne le dernier mot.'],
    renegade: ['La campagne est close. La Fosse a vu ce qu’elle voulait voir, et elle se souviendra.', 'Le rideau tombe sur Smaragdus. Reste à savoir qui a écrit l’histoire, et qui l’a seulement subie.'],
  },
  idle: {
    loyalist: ['La frontière est calme, mais les vigies ne dorment pas. Omnia videre.', 'Je relis mes notes : l’histoire se joue ici, planète après planète.'],
    renegade: ['Le silence est une arme comme une autre. Nous attendons.', 'Qu’ils s’endorment dans leur certitude : la Fosse veille.'],
  },
};

const pick = (l) => l[Math.floor(Math.random() * l.length)];

export function fallbackComment(kind, camp, planetName) {
  const list = BANK[kind]?.[camp] || BANK.idle[camp];
  return pick(list).replaceAll('{p}', planetName || 'la frontière');
}

// the status and the reason the API gives (a low credit balance, an unknown model...), so the admin sees why the phrase banks are used
async function apiError(name, r) {
  const j = await r.json().catch(() => null);
  const why = String(j?.error?.message || '').replace(/\s+/g, ' ').slice(0, 160);
  return `${name}: HTTP ${r.status}${why ? ': ' + why : ''}`;
}

// the system prompt of a scribe; {auteur} and {ton} are replaced by the scribe's name and tone. The admin can replace it (see the scribe box of the services).
const DEFAULT_SYSTEM = "Tu es {auteur}, chroniqueur de la campagne de Smaragdus dans l'univers Warhammer 30 000 (Hérésie d'Horus). Ton : {ton}. Tu tiens un journal de guerre, pas un reportage : tu ne commentes pas l'action en direct, tu n'annonces ni ne décris les événements, tu ne fais ni bilan ni suspense. Écris UNE note de 1 à 2 phrases courtes (240 caractères maximum, 18 mots par phrase au plus), en français, qui exprime un état d'âme, une inquiétude, un souvenir, une rumeur, une réflexion sur l'enjeu ou une image forte. Ce qui vient de se passer n'est qu'une toile de fond : n'en reprends pas les termes (pas de « des renforts arrivent », « palier franchi », « prend l'avantage »). Ancre ta note dans Smaragdus : un monde, une légion ou un détail tiré des informations fournies, sans rien inventer d'autre. Varie le sujet, la longueur et les tournures d'une note à l'autre, et ne commence jamais deux notes de la même façon. Interdits : tout vocabulaire de sport ou de commentateur (match, manche, score, avantage, équipe, but, remonter), tout tiret cadratin ou demi-cadratin (utilise une virgule, deux-points ou un point), tout chiffre, nombre de points, nom de joueur (sauf ceux que l'organisateur nomme lui-même dans ses informations : tu peux alors les citer, comme les légions et les factions), révélation de contenu secret. Réponds uniquement par le texte de la note.";
export const defaultSystem = () => DEFAULT_SYSTEM;
export const lastSent = {}; // what the model got last time, per camp (for the admin to tune the prompts)
async function askLlm(camp, facts, env, prompts) {
  const worlds = facts.worlds ? `\nÉtat des mondes (faits publics, ce que ton camp peut savoir) :\n${facts.worlds}` : '';
  const base = (prompts?.[camp]?.trim() || defaultSystem(camp)).replaceAll('{auteur}', SCRIBES[camp].author).replaceAll('{ton}', SCRIBES[camp].tone);
  const system = base + (LORE ? `

Contexte (ne pas citer tel quel) :
${LORE}` : '');
  const recent = facts.events?.length ? `\nÉvénements récents (du plus récent au plus ancien) :\n- ${facts.events.join('\n- ')}` : '';
  const info = facts.notes?.length ? `\nInformations de l'organisateur de la campagne (exactes, à intégrer dans ton récit avec tes propres mots, sans les recopier ni citer de chiffre) :\n- ${facts.notes.join('\n- ')}` : '';
  const found = facts.discoveries?.length ? `\nDécouvertes de ton camp (documents déjà lus par ton camp ; inspire-t'en pour l'ambiance et fais-y allusion, sans jamais les citer, les recopier ni révéler un détail précis, car les deux camps te lisent) :\n- ${facts.discoveries.join('\n- ')}` : '';
  const before = facts.previous?.length ? `\nTes derniers commentaires (ne les répète pas, change d'angle et de tournure) :\n- ${facts.previous.join('\n- ')}` : '';
  const user0 = `Toile de fond (ne la raconte pas, ne reprends pas ses termes) : ${facts.event}\nSituation du front : ${facts.situation}${worlds}${found}${recent}${info}${before}`;
  const user = user0;
  lastSent[camp] = { at: Date.now(), system, user };
  const signal = AbortSignal.timeout(15000);
  if (env.ANTHROPIC_API_KEY) {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', ...(env.ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': env.ANTHROPIC_WORKSPACE_ID } : {}) }, body: JSON.stringify({ model: env.COMMENT_MODEL || 'claude-haiku-5-5', max_tokens: 200, system, messages: [{ role: 'user', content: user }] }) });
    if (!r.ok) throw new Error(await apiError('Anthropic API', r));
    return (await r.json()).content?.find((c) => c.type === 'text')?.text;
  }
  if (env.OPENAI_API_KEY) {
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', signal, headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: env.COMMENT_MODEL || 'gpt-4o-mini', max_tokens: 200, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
    if (!r.ok) throw new Error(await apiError('OpenAI API', r));
    return (await r.json()).choices?.[0]?.message?.content;
  }
  return null;
}

// returns { camp, author, text, planetId, source, error }; never throws (an API failure falls back on the phrase banks, and says why)
export async function comment({ kind, camp, planet, situation, events = [], notes = [], focus = '', worlds = '', prompts = null, discoveries = [], previous = [] }, env = process.env) {
  const side = camp === 'loyalist' ? 'loyaliste' : 'renégat';
  const event = { invest: `des renforts du camp ${side} arrivent sur ${planet?.name}`, grant: 'de nouveaux moyens parviennent aux combattants', focus: `l'organisateur te demande de donner ton avis sur ${focus || 'un sujet'}, en t'appuyant sur ce que tu sais du front et des informations de l'organisateur`, note: `des nouvelles du front viennent d'arriver à propos de ${planet?.name || 'la campagne'}`, tier: `le camp ${side} vient de franchir une étape de ses recherches sur ${planet?.name}, sans qu'on sache ce qu'il a trouvé`, power: `un pouvoir de légion a détruit des forces sur ${planet?.name}`, end: 'la campagne de Smaragdus vient de s\'achever : les investissements sont clos et les lots vont être attribués', idle: 'rien de notable, une pause dans les combats' }[kind] || 'rien de notable';
  let text = null, error = null;
  try { text = await askLlm(camp, { event, situation, events, notes, worlds, discoveries, previous }, env, prompts); } catch (e) { error = e.name === 'TimeoutError' ? 'délai dépassé' : e.message; console.error('Commentary:', error); }
  text = String(text || '').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().replace(/^["«]\s*|\s*["»]$/g, '');
  let source = 'api';
  if (!text || /\d/.test(text) || text.length > 300) {
    if (text) error = 'texte refusé (chiffre ou trop long)';
    source = 'banks'; text = fallbackComment(kind, camp, focus || planet?.name);
  }
  return { camp, author: SCRIBES[camp].author, text, planetId: planet?.id || null, source, error };
}
