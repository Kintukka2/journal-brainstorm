// Optional polish with Claude. Runs only when an API key is saved in Settings;
// everything works offline without it.

const MODEL = 'claude-opus-5-5';
let clientPromise;
let clientKey;

async function client(apiKey) {
  if (!clientPromise || clientKey !== apiKey) {
    clientKey = apiKey;
    clientPromise = import('https://esm.sh/@anthropic-ai/sdk').then(
      ({ default: Anthropic }) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
    );
  }
  return clientPromise;
}

const DOODLES = ['bulb', 'dumbbell', 'heart', 'pulse', 'laptop', 'phone', 'gear', 'broom', 'sparkle', 'people', 'house', 'moon', 'sun', 'cup', 'plane', 'book', 'coins', 'bowl', 'note', 'mountain', 'rocket', 'calendar', 'pencil', 'refresh', 'bubble', 'target', 'leaf', 'stars'];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'body', 'tags', 'todos', 'visual'],
  properties: {
    title: { type: 'string', description: 'Evocative 2–6 word title, no trailing punctuation.' },
    body: { type: 'string', description: 'The cleaned entry. Paragraphs separated by a blank line.' },
    tags: { type: 'array', items: { type: 'string' }, description: '1–4 short lowercase tags.' },
    todos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'due'],
        properties: {
          text: { type: 'string' },
          due: { type: ['string', 'null'], description: 'Local ISO datetime like 2026-12-14T09:00 or null.' },
        },
      },
    },
    visual: {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'title', 'caption', 'icons', 'items'],
      properties: {
        type: { type: 'string', enum: ['none', 'scene', 'quote', 'web', 'shift', 'timeline', 'people', 'flow', 'bars'] },
        title: { type: 'string' },
        caption: { type: 'string' },
        icons: { type: 'array', items: { type: 'string', enum: DOODLES } },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['label', 'value', 'when'],
            properties: { label: { type: 'string' }, value: { type: ['number', 'null'] }, when: { type: ['string', 'null'] } },
          },
        },
      },
    },
  },
};

const SYSTEM = `You tidy entries for a private pocket journal used for brainstorming and daily notes.
The input is often raw speech-to-text: missing punctuation, filler words, false starts, repeats.
Rewrite it into clean, readable first-person prose in the writer's own voice and vocabulary. Keep every idea; do not add new ones, do not summarise away detail, do not add commentary or headings. Fix punctuation, split into short paragraphs, and turn spoken lists into "- " bullet lines.
Title: short and specific to the content.
Tags: 1–4 lowercase single words; prefer ones from the existing-tags list when they fit.
Todos: only concrete things the writer intends to do. Resolve relative dates against the current date given. Empty array if none.
Tags: choose ONLY from the existing-tags list (or none). Never invent tags.
Visual: pick the one hand-drawn sketch that would make this page better to re-read, based on what the entry is about. Prefer structure the text really has:
- web: the entry lists 3+ parts/features/options. title = the central thing (2–4 words), items = parts (≤4 words each).
- shift: something is being changed/overhauled/moved from one state to another. items[0] = now, items[1] = next (≤4 words each), caption = the tool/person helping ("Claude") or "".
- timeline: 2+ things happen at different times. items = events in order, label ≤5 words, when = "Today"/"Tomorrow"/"Fri"/etc.
- people: the entry is about time with specific people. items = their names.
- flow: ordered steps. items = steps (≤4 words).
- bars: 2+ labelled quantities appear in the text. items with numeric value.
- quote: one line is striking on its own. caption = that line, verbatim or lightly trimmed.
- scene: otherwise, an illustration. icons = 1–3 doodles that depict the topic (first is the main one), caption = 3–6 word handwritten caption.
Fill unused fields with "" or [] (and null for value/when). Never use word counts or keyword frequency.`;

export async function polish({ apiKey, text, knownTags = [], now = new Date() }) {
  const anthropic = await client(apiKey);
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Current date/time: ${now.toString()}\nExisting tags: ${knownTags.join(', ') || '(none)'}\n\nEntry:\n${text}`,
      },
    ],
  });
  if (res.stop_reason === 'refusal') throw new Error('refused');
  const block = res.content.find((b) => b.type === 'text');
  if (!block) throw new Error('empty');
  const out = JSON.parse(block.text);
  out.todos = (out.todos || []).map((t) => ({ text: t.text, due: t.due ? new Date(t.due).getTime() || null : null }));
  out.tags = (out.tags || []).map((t) => t.toLowerCase().replace(/^#/, '').trim()).filter(Boolean);
  return out;
}

export async function testKey(apiKey) {
  const anthropic = await client(apiKey);
  await anthropic.messages.create({
    model: MODEL,
    max_tokens: 64,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: 'Reply with the word ok.' }],
  });
  return true;
}
