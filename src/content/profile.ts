// All wording here comes from the original site and resume. Edit facts here, not in components.
export const SITE = 'https://prasanna-nagarale.github.io/';

export const seo = {
  title: 'Prasanna Nagarale – AI/ML Engineer & Software Developer',
  description:
    'AI/ML Engineer from Vijayapura, Karnataka, building production AI: RAG pipelines, LLM fine-tuning and multi-agent platforms. View projects and resume.',
  imageAlt: 'Prasanna Nagarale, AI/ML Engineer, on the cover of AI Quarterly',
};

export const cover = {
  masthead: 'AI Quarterly',
  issue: 'Vol. I · N° 001',
  strap: 'AI & Machine Learning · The Future Issue',
  year: '2026',
  lead: ['Building', 'Intelligence', 'That Matters.'],
  lines: [
    ['LLMs', 'That Think'],
    ['RAG Systems', 'In Production'],
    ['Multi-Agent', 'AI Platforms'],
  ],
  seal: ['AI', 'Engineer', 'Focused on', 'Impact'],
  role: 'AI & ML Engineer',
  foot: 'Engineering Solutions. Building Future.',
  quote: ["I don't just use AI.", 'I build the systems that think.'],
  sub: 'Production AI · RAG Pipelines · LLM Fine-tuning · Multi-Agent Platforms',
};

export const engineer = {
  bio: [
    'I am Prasanna Nagarale — an AI/ML Engineer from Vijayapura, Karnataka, India. I build AI systems that solve real-world problems at scale.',
    'Completed a B.E. in Artificial Intelligence & Machine Learning at Basaveshwar Engineering College (BEC) in 2025. My work spans GenAI, NLP, Computer Vision, and full-stack AI deployment. As a RAG developer, I built QueryFox AI and DocuMind RAG.',
    "I've shipped platforms serving 500+ real users, published models on Hugging Face, and built systems hitting 99.3% accuracy in production. I thrive at the intersection of research and engineering — turning complex AI papers into tools that actually work for real people.",
  ],
  availability: 'Open to AI/ML opportunities',
  quote: 'Turning complex AI papers into tools that actually work for real people.',
  education: { degree: 'B.E. in AI & Machine Learning', school: 'Basaveshwar Engineering College', years: '2021 — 2025' },
  certifications: [
    'Career Essentials in GenAI — Microsoft & LinkedIn',
    'Machine Learning with Python — IBM',
    'NLP — Infosys Springboard',
    'AI Fundamentals — Infosys',
  ],
  stats: [
    { value: '14+', label: 'AI Projects Built' },
    { value: '500+', label: 'Live Users Served' },
    { value: '99.3%', label: 'ML Accuracy' },
    { value: '75%', label: 'LLM Speed Gain' },
    { value: '2+', label: 'HuggingFace Models' },
    { value: '3', label: 'Internships' },
  ],
};

export const links = {
  github: 'https://github.com/prasanna-nagarale',
  linkedin: 'https://www.linkedin.com/in/prasanna-ai/',
  huggingface: 'https://huggingface.co/prasanna030',
};

// `ready` turns an index entry into a link once its spread is built.
export const spreads = [
  { id: 'about', name: 'The Engineer', ready: true },
  { id: 'projects', name: 'The Work', ready: false },
  { id: 'skills', name: 'The Stack', ready: false },
  { id: 'experience', name: 'The Record', ready: false },
  { id: 'contact', name: 'The Signal', ready: false },
];
