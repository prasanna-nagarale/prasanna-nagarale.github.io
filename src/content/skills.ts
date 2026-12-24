import { clippings, wordrift } from './projects';

export const stack = { title: 'The Stack', lede: 'Six domains of expertise — built in production, not in tutorials.' };

export const skills = [
  { name: 'LLM & GenAI', role: 'The Foundation', items: ['LLMs', 'RAG', 'Fine-tuning', 'QLoRA', 'PEFT', 'Prompt Engineering', 'Hugging Face'] },
  { name: 'Agent Frameworks', role: 'Orchestration Layer', items: ['LangChain', 'LangGraph', 'AutoGen', 'Multi-Agent', 'FAISS'] },
  { name: 'Core ML & Data', role: 'The Engine', items: ['Python', 'PyTorch', 'TensorFlow', 'Scikit-Learn', 'NumPy', 'Pandas'] },
  { name: 'Backend & APIs', role: 'Production Layer', items: ['FastAPI', 'Django', 'Flask', 'REST APIs', 'PostgreSQL', 'MongoDB'] },
  { name: 'CV & NLP', role: 'Perception Layer', items: ['OpenCV', 'NLTK', 'spaCy', 'Transformers', 'Sentence BERT'] },
  { name: 'DevOps & Tools', role: 'The Scaffold', items: ['Docker', 'Git', 'GitHub Actions', 'Jupyter', 'Streamlit', 'VS Code'] },
];

/** Projects that name one of these skills in their own tags or resume text. Worked out, never typed by hand. */
export const usedIn = (items: string[]) =>
  [{ ...wordrift, resume: '' }, ...clippings]
    .filter((p) => items.some((i) => p.tags.includes(i) || new RegExp(`(^|[^\\w-])${i.replace(/[^\w ]/g, '\\$&')}([^\\w-]|$)`).test(p.resume ?? '')))
    .map((p) => p.name);
