import { links } from './profile';

export const signal = {
  title: 'The Signal',
  headline: 'Transmit your signal.',
  text: 'Open to full-time AI Engineer, ML Engineer and Software Engineer roles, freelance projects, research collaborations, and interesting problems worth solving. Response time: under 24 hours.',
  open: 'Currently open to opportunities',
  links: [
    { label: 'Email', text: 'nagaraleprasanna@gmail.com', href: 'mailto:nagaraleprasanna@gmail.com' },
    { label: 'LinkedIn', text: 'linkedin.com/in/prasanna-ai', href: links.linkedin },
    { label: 'GitHub', text: 'github.com/prasanna-nagarale', href: links.github },
    { label: 'HF', text: 'huggingface.co/prasanna030', href: links.huggingface },
  ],
  form: {
    action: 'https://formspree.io/f/mzdknekw',
    title: 'Send a message', note: 'All fields required', send: 'Transmit →', sent: 'Message Sent ✓',
    failed: 'Your message was not sent. Please try again, or email me directly.',
  },
};

export const back = { name: 'Prasanna Nagarale', role: 'AI / ML Engineer · Vijayapura, India', legal: '© 2026 Prasanna Nagarale', motto: 'Built without compromise.' };
