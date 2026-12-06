import { AiSettings, CanvasDocument, CanvasElement, NoteDocument, RenderStyle } from '../types';
import { exportCanvasToMermaid, parseMermaidToCanvasElements } from './mermaid';
import { extractEmbeds, extractWikiLinks } from './links';

async function callRemoteLlm(
  systemPrompt: string,
  userPrompt: string,
  settings: AiSettings,
): Promise<string> {
  const key = settings.apiKey.trim();
  if (!key) throw new Error('Missing API key');

  if (settings.provider === 'gemini') {
    const model = settings.model.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.3 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status})`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response');
    return text;
  }

  if (settings.provider === 'openai') {
    const model = settings.model.trim() || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI API error (${res.status})`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content;
    if (!text) throw new Error('Empty OpenAI response');
    return text;
  }

  throw new Error('Local provider selected');
}

function extractMermaidBlock(raw: string): string {
  const fenced = /```(?:mermaid)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  return raw.trim();
}

function localPromptToMermaid(prompt: string): string {
  const clean = prompt.trim();
  if (/^(?:flowchart|graph)\s+/i.test(clean)) {
    return clean;
  }

  // If user wrote explicit chains like "Client -> API -> Cache, API -> Postgres"
  if (clean.includes('->') || clean.includes('→')) {
    const chains = clean
      .split(/[\r\n;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const nodes = new Map<string, { id: string; label: string }>();
    const edges: Array<[string, string]> = [];
    let counter = 1;

    const getOrCreateNode = (rawLabel: string): string => {
      const label = rawLabel.trim();
      const key = label.toLowerCase();
      const existing = nodes.get(key);
      if (existing) return existing.id;
      const id = `N${counter++}`;
      nodes.set(key, { id, label });
      return id;
    };

    for (const chain of chains) {
      const parts = chain
        .split(/->|=>|→/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length < 2) continue;
      for (let i = 0; i < parts.length - 1; i++) {
        const fromId = getOrCreateNode(parts[i]);
        const toId = getOrCreateNode(parts[i + 1]);
        edges.push([fromId, toId]);
      }
    }

    if (nodes.size >= 2 && edges.length >= 1) {
      const lines = ['flowchart LR'];
      for (const { id, label } of nodes.values()) {
        const lowerLabel = label.toLowerCase();
        if (/(db|postgres|mysql|mongo|database|redis|store|storage|cache)/.test(lowerLabel)) {
          lines.push(`  ${id}[("${label}")]`);
        } else if (/(if|check|valid|decision|\?)/.test(lowerLabel)) {
          lines.push(`  ${id}{"${label}"}`);
        } else {
          lines.push(`  ${id}("${label}")`);
        }
      }
      for (const [fromId, toId] of edges) {
        lines.push(`  ${fromId} --> ${toId}`);
      }
      return lines.join('\n');
    }
  }

  const lower = clean.toLowerCase();

  // Smart keyword-driven local architecture synthesis
  if (/(auth|login|oauth|jwt|signup|session)/.test(lower)) {
    return `flowchart LR
  Client("Web / Mobile Client") --> Gateway("API Gateway")
  Gateway --> Auth("Auth Service")
  Auth --> Tokens("JWT / Session Store")
  Auth --> Users[("Users Database")]
  Gateway --> Core("Protected API")`;
  }

  if (/(checkout|payment|order|ecommerce|cart|stripe)/.test(lower)) {
    return `flowchart LR
  User("Shopper") --> Web("Storefront UI")
  Web --> OrderAPI("Order Service")
  OrderAPI --> Check{"In Stock?"}
  Check -->|Yes| Pay("Payment Provider")
  Check -->|No| Notify("Out of Stock")
  Pay --> DB[("Orders DB")]
  Pay -.-> Queue("Fulfillment Queue")`;
  }

  if (/(rag|ai|llm|agent|embedding|vector|search|chat)/.test(lower)) {
    return `flowchart LR
  User("User Prompt") --> API("Chat Gateway")
  API --> Embed("Embedding Model")
  Embed --> VectorDB[("Vector Index")]
  API --> LLM("Reasoning Model")
  VectorDB -->|Context| LLM
  LLM --> Stream("Streaming Response")`;
  }

  if (/(pipeline|etl|kafka|stream|analytics|data)/.test(lower)) {
    return `flowchart LR
  Sources("App Events") --> Ingest("Ingestion Collector")
  Ingest --> Bus("Event Stream")
  Bus --> Transform("Stream Processor")
  Transform --> Warehouse[("Analytics Warehouse")]
  Warehouse --> BI("Dashboards")`;
  }

  // Generic clause-splitting fallback
  const clauses = clean
    .split(/[,;\n]|\bthen\b|\band\b/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 2)
    .slice(0, 7);

  if (clauses.length >= 2) {
    const lines = ['flowchart LR'];
    clauses.forEach((c, i) => {
      const label = c.slice(0, 32);
      lines.push(`  Step${i + 1}("${label}")`);
    });
    for (let i = 0; i < clauses.length - 1; i++) {
      lines.push(`  Step${i + 1} --> Step${i + 2}`);
    }
    return lines.join('\n');
  }

  return `flowchart LR
  Client("Client") --> Gateway("API Gateway")
  Gateway --> Service("${clean.slice(0, 28) || 'Core Service'}")
  Service --> DB[("Database")]
  Service -.-> Queue("Event Bus")`;
}

export async function generateDiagramFromPrompt(
  prompt: string,
  settings: AiSettings,
  renderStyle: RenderStyle = 'crisp',
): Promise<{ elements: CanvasElement[]; mermaid: string; source: 'ai' | 'local' }> {
  if (settings.provider !== 'local' && settings.apiKey.trim()) {
    try {
      const sys =
        'You generate clean Mermaid flowchart syntax ONLY. Output a single ```mermaid fenced block using flowchart LR or TD with concise node labels and edges. No prose.';
      const raw = await callRemoteLlm(sys, prompt, settings);
      const mermaid = extractMermaidBlock(raw);
      const elements = parseMermaidToCanvasElements(mermaid, renderStyle);
      if (elements.length > 0) {
        return { elements, mermaid, source: 'ai' };
      }
    } catch {
      // Fall back gracefully to built-in local smart engine
    }
  }

  const mermaid = localPromptToMermaid(prompt);
  const elements = parseMermaidToCanvasElements(mermaid, renderStyle);
  return { elements, mermaid, source: 'local' };
}

export async function summarizeCanvasToMarkdown(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  settings: AiSettings,
): Promise<{ title: string; content: string; source: 'ai' | 'local' }> {
  const mermaid = exportCanvasToMermaid(canvas);
  const visible = canvas.elements.filter((e) => !e.hidden);
  const nodes = visible.filter(
    (e) => e.type !== 'connector' && e.type !== 'freepath' && e.type !== 'frame',
  );
  const connectors = visible.filter((e) => e.type === 'connector');
  const noteById = new Map(notes.map((n) => [n.id, n]));

  if (settings.provider !== 'local' && settings.apiKey.trim()) {
    try {
      const summaryInput = `Canvas title: ${canvas.title}\nNodes:\n${nodes
        .map((n) => `- [${n.type}] ${n.text}${n.subtext ? ` (${n.subtext})` : ''}`)
        .join('\n')}\nMermaid:\n${mermaid}`;
      const sys =
        'Write a crisp technical Markdown specification summarizing this diagram. Include an overview, component breakdown, data flows, and embed the canvas using ![[Title]].';
      const aiMd = await callRemoteLlm(sys, summaryInput, settings);
      return {
        title: `${canvas.title} — Spec`,
        content: aiMd,
        source: 'ai',
      };
    } catch {
      // Fall back to deterministic summary
    }
  }

  const lines: string[] = [
    '---',
    `date: ${new Date().toISOString().slice(0, 10)}`,
    'status: Generated',
    '---',
    '',
    `# ${canvas.title} — Architecture Summary`,
    '',
    '#summary #architecture',
    '',
    `This note summarizes **${nodes.length}** components and **${connectors.length}** connections from [[${canvas.title}]].`,
    '',
    '## Components',
  ];

  for (const n of nodes) {
    const linked = n.linkedNoteId ? noteById.get(n.linkedNoteId) : null;
    const linkSuffix = linked ? ` → [[${linked.title}]]` : '';
    const desc = n.subtext ? ` — ${n.subtext.replace(/\n/g, ', ')}` : '';
    lines.push(`- **${n.text || n.type}** (\`${n.type}\`)${desc}${linkSuffix}`);
  }

  if (connectors.length > 0) {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    lines.push('', '## Flows');
    for (const c of connectors) {
      const src = c.startBinding?.elementId ? nodeMap.get(c.startBinding.elementId) : null;
      const dst = c.endBinding?.elementId ? nodeMap.get(c.endBinding.elementId) : null;
      if (src && dst) {
        const lbl = c.text ? ` *(${c.text})*` : '';
        lines.push(`- **${src.text || src.type}** → **${dst.text || dst.type}**${lbl}`);
      }
    }
  }

  lines.push('', '## Live Canvas', `![[${canvas.title}]]`, '', '## Mermaid Representation', '```mermaid', mermaid, '```', '');

  return {
    title: `${canvas.title} — Summary`,
    content: lines.join('\n'),
    source: 'local',
  };
}

export interface WikiLinkSuggestion {
  title: string;
  kind: 'note' | 'canvas';
  matchedText: string;
  reason: string;
}

export function suggestMissingWikiLinks(
  note: NoteDocument,
  notes: NoteDocument[],
  canvases: CanvasDocument[],
): WikiLinkSuggestion[] {
  const existingLinks = new Set(extractWikiLinks(note.content).map((l) => l.toLowerCase()));
  const existingEmbeds = new Set(extractEmbeds(note.content).map((e) => e.toLowerCase()));

  // Strip code blocks & existing links so we only inspect plain prose mentions
  const plainBody = note.content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[\[[^[\]]+\]\]/g, ' ');
  const lowerBody = plainBody.toLowerCase();

  const suggestions: WikiLinkSuggestion[] = [];

  for (const other of notes) {
    if (other.id === note.id) continue;
    const targetLower = other.title.trim().toLowerCase();
    if (!targetLower || existingLinks.has(targetLower)) continue;
    const idx = lowerBody.indexOf(targetLower);
    if (idx !== -1) {
      suggestions.push({
        title: other.title,
        kind: 'note',
        matchedText: plainBody.slice(idx, idx + other.title.length),
        reason: `Mentioned in text without [[${other.title}]] link`,
      });
    }
  }

  for (const canvas of canvases) {
    const targetLower = canvas.title.trim().toLowerCase();
    if (!targetLower || existingEmbeds.has(targetLower) || existingLinks.has(targetLower)) continue;
    const idx = lowerBody.indexOf(targetLower);
    if (idx !== -1) {
      suggestions.push({
        title: canvas.title,
        kind: 'canvas',
        matchedText: plainBody.slice(idx, idx + canvas.title.length),
        reason: `Canvas mentioned in text — embed with ![[${canvas.title}]]`,
      });
    }
  }

  return suggestions;
}
