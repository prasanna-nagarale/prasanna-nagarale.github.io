// Site wording on the fronts. Backs use the resume, or the project's own README where the resume says nothing.
export const work = {
  title: 'The Work',
  sub: 'Projects & systems built',
  all: { label: 'View all work:', text: 'github.com/prasanna-nagarale ↗', href: 'https://github.com/prasanna-nagarale', tail: '· 14+ projects and counting' },
};

export const wordrift = {
  name: 'WordRift AI',
  dept: 'Generative AI · Production System',
  live: 'Live in production',
  headline: ['The AI Content', 'Platform', 'That Ships.'],
  deck: "WordRift AI is Prasanna's flagship production system — a live AI content platform serving over 500 real users at 92% accuracy. Built end-to-end with Django, FastAPI and Transformers, it achieved a 75% reduction in LLM response time through intelligent caching and optimisation strategies.",
  tags: ['Django', 'FastAPI', 'Transformers', 'PostgreSQL', 'LLMs'],
  nums: [['500+', 'Users'], ['92%', 'Accuracy'], ['75%', 'Faster']],
  href: 'https://wordriftai.com/',
  url: 'wordriftai.com ↗',
  cta: 'Visit Live Site →',
};

const gh = 'https://github.com/prasanna-nagarale/', hf = 'https://huggingface.co/prasanna030/';
export interface Clipping { name: string; dept: string; text: string; tags: string[]; href: string; link: string; art: string; resume: string }
export const clippings: Clipping[] = [
  {
    name: 'QueryFox AI', art: 'queryfox', dept: 'RAG · Agentic AI', href: gh + 'QueryFoxAi', link: 'GitHub →', tags: ['RAG', 'LangChain', 'Vector DB'],
    text: 'Advanced RAG system with intelligent agentic routing. Combines retrieval-augmented generation with agentic web search for document intelligence at scale.',
    resume: 'Document intelligence platform combining RAG with LangGraph agentic web search routing. Multi-format ingestion (PDF, DOCX, CSV), FAISS vector search, Groq LLM inference (Llama 3.3 70B), Tavily API. Stack: LangChain, FastAPI, Streamlit, Docker. Results: <2s response, 5+ file formats supported.',
  },
  {
    name: 'GPT-2 QLoRA Summarizer', art: 'gpt2', dept: 'HF Published · PEFT', href: hf + 'gpt2-qlora-summarizer', link: 'HuggingFace →', tags: ['GPT-2', 'QLoRA', 'PEFT'],
    text: 'Fine-tuned GPT-2 using QLoRA (PEFT) for abstractive text summarisation under limited compute. A study in parameter-efficient fine-tuning.',
    resume: 'This model is a fine-tuned version of GPT-2 using QLoRA (Quantized Low-Rank Adaptation) for the task of abstractive text summarization. Trained on the CNN/Daily Mail dataset, demonstrating strong summarization capabilities while maintaining efficient resource usage through quantization.',
  },
  {
    name: 'Phi-2 Financial Sentiment', art: 'phi2', dept: 'HF Published · NLP', href: hf + 'phi2-financial-sentiment-lora', link: 'HuggingFace →', tags: ['QLoRA', 'Phi-2', 'Fine-tuning'],
    text: 'Fine-tuned a 2.7B parameter Phi-2 LLM using QLoRA for financial sentiment analysis. Publicly available on Hugging Face for the research community.',
    resume: 'Analyses financial news and explains its reasoning in natural language: positive, negative or neutral. QLoRA (4-bit quantization + LoRA adapters) on 4000 financial news samples, training about 0.4% of the parameters, in roughly an hour on a T4 GPU.', // model card
  },
  {
    name: 'Math Mentor AI', art: 'mathmentor', dept: 'Multi-Agent · Education', href: gh + 'Math_Mentor_AI', link: 'GitHub →', tags: ['RAG', 'Multi-Agent', 'Groq'],
    text: 'Multimodal multi-agent mathematics tutor for JEE-level problems using RAG and 5+ specialised agents orchestrated via Groq for adaptive reasoning.',
    resume: 'Multimodal JEE tutor with 5+ specialized agents using Groq.',
  },
  {
    name: 'AI Medical Claim Processor', art: 'claim', dept: 'Document AI · Multi-Agent', href: gh + 'AI_Medical_Claim', link: 'GitHub →', tags: ['LangGraph', 'FastAPI', 'PDF AI'],
    text: 'FastAPI + LangGraph multi-agent system for processing PDF medical claims with intelligent document segregation and automated review pipelines.',
    resume: 'FastAPI + LangGraph multi-agent PDF processor.',
  },
  {
    name: 'HDR Image Enhancement', art: 'hdr', dept: 'Computer Vision · Image AI', href: gh + 'HDR_Image_Enhancement_System', link: 'GitHub →', tags: ['OpenCV', 'Computer Vision', 'Python'],
    text: 'Computer vision pipeline for professional HDR image processing. Achieves 90% quality output in just 2 seconds — speed and quality engineered in tandem.',
    resume: 'Computer vision pipeline for HDR image enhancement using OpenCV (Debevec algorithm) — 90% quality with 60% noise reduction.',
  },
  {
    name: 'DocuMind RAG', art: 'documind', dept: 'Document AI · RAG', href: gh + 'DocuMind-RAG', link: 'GitHub →', tags: ['RAG', 'FAISS', 'LangChain'],
    text: 'Intelligent document Q&A using an advanced RAG pipeline with semantic search, reranking, and FAISS vector database for precise answers.',
    resume: 'Chat with your documents and web pages. Reads PDF, DOCX, TXT, CSV, JSON and XLSX, and crawls websites. FAISS semantic search with HuggingFace embeddings, LangChain orchestration and Groq LLMs, in a Streamlit interface with source attribution.', // README
  },
  {
    name: 'Crop Recommendation', art: 'crop', dept: '99.3% accuracy · Core ML', href: gh + 'Crop-Recommendation-System', link: 'GitHub →', tags: ['Random Forest', 'Flask', 'Scikit-Learn'],
    text: 'Production ML system for 22 crop types achieving 99.3% accuracy using Random Forest, deployed on Flask. Precision engineered without over-complexity.',
    resume: '99.3% accuracy, 0.98 AUC-ROC, Random Forest on 2,200+ samples, Flask deployment.',
  },
  {
    name: "Alzheimer's Detection", art: 'alzheimer', dept: 'Healthcare AI · Classification', href: gh + 'Alzheimer-s_Detection', link: 'GitHub →', tags: ['Medical AI', 'Classification', 'Python'],
    text: "Medical AI for early Alzheimer's risk detection — analysing clinical, cognitive and lifestyle data. Applied AI where stakes and human impact are highest.",
    resume: 'Engineered cardio-risk, cognitive and lifestyle scores from medical, cognitive and lifestyle data. Compared Logistic Regression with Random Forest and selected Random Forest. Deployed with Flask, predicting high or low risk.', // README
  },
];
