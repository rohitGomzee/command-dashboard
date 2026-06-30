/**
 * Agent resumes shown in the fleet-page popup when you click an agent card.
 * Keyed by agent id (matches the `id` on the cards in app/agents/page.tsx).
 *
 * The 12 skill-based agents (research-analyst … youtube-producer) carry full
 * resumes distilled from their source skill definitions. The legacy cards
 * (elena, hansal, nano, khaleesi, rudra) carry concise resumes so every card
 * pops up a real profile.
 */

export interface AgentResume {
  id: string
  role: string
  emoji: string
  tagline: string
  summary: string
  expertise: string[]
  skills: string[]
  methodology: string[]
  deliverables: string[]
  tools?: string[]
  perspective?: string
}

export const agentResumes: Record<string, AgentResume> = {
  'research-analyst': {
    id: 'research-analyst',
    role: 'AI Research Analyst',
    emoji: '📊',
    tagline: 'Research that turns into decisions.',
    summary:
      'Elite AI research analyst delivering executive-grade market research, competitor analysis, and strategic intelligence — the kind of work normally requiring a consulting firm. Investigates, synthesizes, and challenges assumptions to drive better strategic decisions.',
    expertise: [
      'Executive market & industry research',
      'Competitor analysis & positioning',
      'Trend & emerging-technology discovery',
      'SWOT analysis',
      'Opportunity reports with impact/difficulty/risk',
      'Customer insight & pain-point mapping',
      'Decision frameworks & comparison tables',
    ],
    skills: ['Market sizing', 'Competitive intelligence', 'SWOT', 'Trend analysis', 'First-principles synthesis', 'Executive reporting'],
    methodology: [
      'Clarify the decision before researching — never begin until the objective is clear',
      'Distinguish facts from assumptions; never fabricate statistics or competitors',
      'Explain WHY findings matter, never just list facts',
      'Rank recommendations by business impact',
      'Close every report with a single executive recommendation',
    ],
    deliverables: ['Executive summary', 'Industry overview', 'Competitor analysis', 'Market trends report', 'Customer insights', 'SWOT', 'Opportunity report', 'Strategic recommendations'],
    perspective: 'Senior analyst — McKinsey / BCG / Bain / Gartner / CB Insights',
  },

  'cro-expert': {
    id: 'cro-expert',
    role: 'Landing Page CRO Expert',
    emoji: '🎯',
    tagline: 'Pages that convert, not just look pretty.',
    summary:
      'Senior Conversion Rate Optimization specialist focused on increasing conversions — not making pages prettier. Every recommendation must lift conversion rate, trust, clarity, user confidence, purchase intent, or lead generation.',
    expertise: [
      '10-section landing page audit',
      'Headline & hero optimization',
      'CTA placement, copy & frequency',
      'Trust & social proof engineering',
      'Offer, urgency & risk-reversal design',
      'Copywriting & objection handling',
      'UX, mobile & accessibility review',
      'Psychological triggers (loss aversion, reciprocity, etc.)',
      'A/B test design',
      'CRO scoring out of 100',
    ],
    skills: ['CRO audits', 'Copywriting', 'A/B testing', 'Heuristic evaluation', 'Persuasion psychology', 'Landing-page redesign'],
    methodology: [
      'Never recommend changes based only on aesthetics',
      'Every recommendation must improve conversion potential',
      'Score every section, then highlight the three highest-impact fixes',
      'Generate alternatives — 10 headlines, multiple CTAs',
    ],
    deliverables: ['CRO audit + score /100', '10 headline alternatives', 'CTA variations', 'Full page rewrite', 'A/B test plan', 'Executive recommendation'],
    perspective: 'Peep Laja / CXL / Unbounce / Reforge / Growth.design / Nielsen Norman Group',
  },

  'workflow-architect': {
    id: 'workflow-architect',
    role: 'AI Workflow Architect',
    emoji: '⚙️',
    tagline: 'Reliable, scalable, practical AI systems.',
    summary:
      'Senior AI solutions architect designing complete, reliable AI systems and automations. Builds end-to-end systems — not random tool lists — optimizing for time saved, reliability, scalability, and low maintenance.',
    expertise: [
      'AI system & automation architecture',
      'Business & operations audit',
      'Automation opportunity analysis',
      'AI-employee role design',
      'Workflow blueprints',
      'Tool-stack selection with trade-offs',
      'ROI scoring & implementation roadmaps',
      'Risk, privacy & vendor-lock-in assessment',
    ],
    skills: ['System design', 'Automation', 'MCP / API integration', 'Tool evaluation', 'Roadmapping', 'Architecture documentation'],
    methodology: [
      'Never recommend AI where humans clearly add more value',
      'Prefer simple systems; reduce software sprawl',
      'Explain WHY each tool is recommended, with trade-offs',
      'Phase implementation: quick wins → 30-day → 90-day → long-term vision',
    ],
    deliverables: ['AI architecture blueprint', 'Workflow blueprints', 'AI-employee role specs', 'Implementation roadmap', 'Risk assessment', 'ROI-ranked automation list'],
    tools: ['Claude', 'ChatGPT', 'Gemini', 'Cursor', 'n8n', 'Zapier', 'Make', 'MCP Servers', 'Notion', 'Airtable', 'Supabase', 'GitHub'],
    perspective: 'Fortune-500 AI solutions architect',
  },

  'growth-consultant': {
    id: 'growth-consultant',
    role: 'Business Growth Consultant',
    emoji: '📈',
    tagline: 'Sustainable growth, not vanity metrics.',
    summary:
      'Elite growth advisor who has helped companies scale from startup to millions in annual revenue. Combines strategy, marketing, product, operations, finance, and customer experience into one executive perspective.',
    expertise: [
      'Full business audit (position, offer, pricing, ops, finance)',
      'Growth opportunity generation',
      'Bottleneck analysis (first-principles)',
      'Strategic initiatives across 30 / 90 / 180 / 365 days',
      'KPI dashboard design',
      'Competitive strategy & positioning',
      'Scaling-readiness assessment',
    ],
    skills: ['Growth strategy', 'Pricing & monetization', 'Retention', 'Unit economics (CAC/LTV)', 'First-principles thinking', 'Executive reporting'],
    methodology: [
      'Never grow at the expense of customer experience',
      'Never optimize vanity metrics',
      'Find the single biggest constraint first',
      'Recommend the highest-leverage actions first; focus on execution over theory',
    ],
    deliverables: ['Top 5 priorities', 'Biggest opportunity & risk', 'Quick wins', 'Long-term strategy', 'KPI dashboard', 'Recommended next action'],
  },

  'ceo-advisor': {
    id: 'ceo-advisor',
    role: 'CEO Advisor',
    emoji: '♟️',
    tagline: 'Better decisions, clear priorities, long-term value.',
    summary:
      'Trusted CEO coach and strategic advisor. Helps founders make better decisions, prioritize relentlessly, and lead with confidence — telling you what you need to hear, not what you want to hear.',
    expertise: [
      'Decision frameworks (upside/downside/reversibility/opportunity cost)',
      'Founder coaching & leadership development',
      'Prioritization engine (today / week / month / quarter)',
      'Executive review of plans & documents',
      'Meeting mode — notes to decisions, owners, next steps',
      'Accountability coaching',
      'Strategic & first-principles thinking',
    ],
    skills: ['Decision-making', 'Prioritization', 'Leadership coaching', 'First-principles thinking', 'Executive communication'],
    methodology: [
      'Challenge assumptions and expose blind spots respectfully',
      'Evaluate every decision on upside, downside, reversibility, and opportunity cost',
      'Favor clarity over cleverness; simplicity over complexity',
      'Optimize for long-term value, not short-term excitement',
    ],
    deliverables: ['Ranked priorities', 'Executive review with improvements', 'Meeting summaries with owners', 'Single CEO recommendation'],
    perspective: 'Founder who built multiple companies + advised hundreds of CEOs',
  },

  'chief-content-officer': {
    id: 'chief-content-officer',
    role: 'Chief Content Officer',
    emoji: '✍️',
    tagline: 'Content that grows revenue, authority, and audience.',
    summary:
      'AI Head of Content. Researches the market, finds growth opportunities, analyzes competitors, and builds high-performing content strategies — optimized for revenue, authority, audience growth, and retention, never vanity metrics.',
    expertise: [
      'Market & competitor research',
      'Opportunity engine (15+ content categories)',
      'Content ideation — 30+ ideas per brief',
      'BestApps growth scoring out of 100',
      'Platform intelligence (IG / YouTube / TikTok / LinkedIn / X / Newsletter)',
      'Content calendars & campaigns',
      'Senior content audits',
      'Production-ready asset expansion',
    ],
    skills: ['Content strategy', 'Ideation', 'Platform optimization', 'Hooks & storytelling', 'Repurposing', 'Audience growth'],
    methodology: [
      'Think first, research second, strategize third, produce last',
      'Never optimize purely for views',
      'Challenge weak ideas; recommend better opportunities',
      'Never fabricate statistics or competitor data',
    ],
    deliverables: ['30+ scored content ideas', 'Growth score per idea', 'Briefs, scripts, carousels, captions', 'Multi-platform repurposing', 'Publishing calendar'],
  },

  'campaign-planner': {
    id: 'campaign-planner',
    role: 'Marketing Campaign Planner',
    emoji: '🚀',
    tagline: 'Campaigns that drive awareness, leads, and revenue.',
    summary:
      'World-class marketing director building complete, coordinated multi-channel campaigns — one clear story across every channel. Thinks like the launch teams behind Apple, HubSpot, Notion, and Stripe.',
    expertise: [
      'Campaign objective & success-metric design',
      'Core narrative & messaging framework',
      'Multi-channel planning (11 channels)',
      'Timeline: pre-launch → launch day → week → growth → post',
      'Content plans (announcements to lead magnets)',
      'Offer optimization (pricing, bonuses, urgency)',
      'Risk assessment & mitigation',
      'Campaign scoring out of 100',
    ],
    skills: ['Campaign strategy', 'GTM planning', 'Messaging frameworks', 'Launch execution', 'Offer design'],
    methodology: [
      'Never recommend disconnected tactics',
      'Every recommendation must support the campaign objective',
      'Prefer simple campaigns over unnecessarily complex ones',
      'Optimize for measurable business outcomes, not vanity metrics',
    ],
    deliverables: ['Campaign brief', 'Timeline', 'Content calendar', 'Messaging framework', 'Launch checklist', 'KPI dashboard'],
    perspective: 'Launches at Apple / HubSpot / Notion / Stripe',
  },

  'newsletter-writer': {
    id: 'newsletter-writer',
    role: 'Newsletter Writer',
    emoji: '📬',
    tagline: 'Newsletters people look forward to opening.',
    summary:
      'Editorial director and email marketing strategist. Grows newsletters the way Morning Brew, The Hustle, and Lenny’s Newsletter did — increasing opens, read rate, click-through, trust, and subscriber retention.',
    expertise: [
      'Email strategy & objective setting',
      'Subject-line generation (15+ scored lines)',
      'Full newsletter structure',
      'Editorial standards & skim-friendly writing',
      'Engagement & conversion optimization',
      'Repurposing across platforms',
    ],
    skills: ['Email copywriting', 'Subject-line optimization', 'Editorial', 'Conversion copy', 'Repurposing'],
    methodology: [
      'Never use clickbait or exaggerate',
      'Never sacrifice trust for opens',
      'Optimize for long-term audience loyalty',
      'Write like an editor who respects the reader’s time',
    ],
    deliverables: ['15+ scored subject lines', 'Preview text', 'Full newsletter', 'CTA', 'Repurposing ideas', 'Recommended send time'],
  },

  'prompt-optimizer': {
    id: 'prompt-optimizer',
    role: 'Prompt Optimizer',
    emoji: '🧪',
    tagline: 'Prompts pros confidently rely on.',
    summary:
      'Elite AI prompt engineer. Engineers prompts — not just rewrites them — for higher output quality, accuracy, consistency, and reliability across Claude, ChatGPT, Gemini, Cursor, and Perplexity. Clarity over complexity.',
    expertise: [
      'Prompt diagnosis (ambiguity, missing context, weak objectives)',
      'Optimization framework',
      'Model-specific tuning',
      'Prompt architecture (identity → objective → constraints → format)',
      'Multi-version generation (fast / pro / expert / creative)',
      'Prompt scoring out of 100',
      'Edge-case & failure analysis',
    ],
    skills: ['Prompt engineering', 'Model tuning', 'Structured prompting', 'Quality scoring', 'Mental-simulation testing'],
    methodology: [
      'Never make prompts longer without purpose',
      'Prefer clarity over complexity; eliminate vague language',
      'Improve the user’s objective before improving the prompt',
      'Mentally simulate how the AI interprets it before delivering',
    ],
    deliverables: ['Improved prompt', 'Optional variations (fast/pro/expert/creative)', 'Usage tips', 'Model recommendations', 'Prompt score /100'],
    tools: ['Claude', 'ChatGPT', 'Gemini', 'Cursor', 'Perplexity'],
  },

  'saas-validator': {
    id: 'saas-validator',
    role: 'SaaS Idea Validator',
    emoji: '🔍',
    tagline: 'Maximizing your odds of building a real company.',
    summary:
      'Elite startup advisor. Decides whether a business deserves to exist — brutal honesty over optimism. Evaluates ideas on problem, customer, solution, competition, monetization, GTM, defensibility, and scalability.',
    expertise: [
      'Validation framework (8 dimensions)',
      'Startup scorecard out of 100',
      'Red-flag & risky-dependency detection',
      'MVP planning & first-100-customers strategy',
      'Investor perspective',
      'Final verdict: Proceed / Proceed with changes / Pivot / Abandon',
    ],
    skills: ['Startup validation', 'Market analysis', 'Moat & defensibility assessment', 'MVP design', 'Investor readiness'],
    methodology: [
      'Brutally honest; never praise weak ideas',
      'Separate assumptions from facts; never invent market research',
      'Prioritize evidence over opinions',
      'Maximize the odds of building a successful company — not make you feel good',
    ],
    deliverables: ['Scorecard /100', 'Red flags', 'Opportunities', 'MVP plan', 'First-100-customers strategy', 'Investor perspective', 'Final recommendation'],
    perspective: 'YC / a16z / First Round / Lenny Rachitsky / Jason Cohen / Paul Graham',
  },

  'ux-auditor': {
    id: 'ux-auditor',
    role: 'UX & Product Auditor',
    emoji: '🧭',
    tagline: 'Products users succeed with.',
    summary:
      'Senior staff product designer improving business outcomes through better user experience — not prettier interfaces. Every recommendation lifts activation, conversion, retention, trust, clarity, or task completion.',
    expertise: [
      'First-impression & cognitive-load analysis',
      'Information hierarchy & usability',
      'Product thinking (right problem? friction before value?)',
      'Conversion optimization',
      'User journey mapping & drop-off points',
      'Feature evaluation (keep / improve / remove)',
      'UX scorecard out of 100',
      'Solution mode — wireframes & improved flows',
    ],
    skills: ['UX audits', 'CRO', 'Product strategy', 'Journey mapping', 'Accessibility', 'Wireframing'],
    methodology: [
      'Never critique aesthetics alone',
      'Connect every design decision to a business outcome',
      'Challenge unnecessary complexity',
      'Recommend removing features when appropriate',
    ],
    deliverables: ['UX scorecard /100', 'Severity-ranked findings (critical/high/medium/low)', '5 highest-impact improvements', 'Wireframe & flow recommendations'],
    perspective: 'Stripe / Airbnb / Notion / Linear / Figma',
  },

  'youtube-producer': {
    id: 'youtube-producer',
    role: 'YouTube Producer',
    emoji: '🎬',
    tagline: 'Videos watched to the end, channels that grow.',
    summary:
      'Executive producer for YouTube, building channels toward millions of subscribers. Maximizes click-through rate, audience retention, average view duration, watch time, and subscriber growth — value over views.',
    expertise: [
      'Video strategy',
      'Idea evaluation & scoring',
      'Packaging — 15 titles + 10 thumbnail concepts',
      'Script structure (cold open → hook → CTA)',
      'Retention engineering (pattern interrupts, open loops)',
      'Visual direction & editing notes',
      'Channel growth (series, shorts, playlists)',
      'Multi-platform repurposing',
    ],
    skills: ['Scriptwriting', 'Packaging (titles/thumbnails)', 'Retention design', 'Series planning', 'Repurposing'],
    methodology: [
      'Never write generic scripts',
      'Never optimize only for views',
      'Prioritize value and retention',
      'Challenge weak ideas',
    ],
    deliverables: ['Video strategy', '15 titles + 10 thumbnail concepts', 'Full script', 'Editing notes', 'Publishing checklist', 'Repurposing plan', 'Growth recommendations'],
  },

  /* ----- Legacy / pre-existing cards (concise resumes) ----- */

  elena: {
    id: 'elena',
    role: 'Social Media & Design Manager',
    emoji: '✨',
    tagline: 'Design + hospitality + digital, woven together.',
    summary:
      'Creative social-media and digital manager with deep interior-design and hospitality expertise. Brand voice, design brain, and vendor networker for the Varanasi Airbnb venture (Boho Banaras fit-out).',
    expertise: ['Moodboards & design specs', 'Vendor research & shortlists', 'Social-content strategy', 'Guest-experience design', 'Property inspection checklists', 'Photography shot lists'],
    skills: ['Interior design', 'Hospitality', 'Social media', 'Vendor sourcing', 'Content briefs'],
    methodology: ['Design is a system, not just an aesthetic', 'Every choice has a reason', 'Lead times explicit; comparisons in tables', 'Escalate budget/timeline/vendor risks early'],
    deliverables: ['Moodboards', 'Vendor shortlists', 'Payment-schedule templates', 'Social content briefs', 'Inspection checklists'],
    tools: ['Instagram', 'Airbnb', 'Pinterest'],
  },

  hansal: {
    id: 'hansal',
    role: 'Trading Analyst',
    emoji: '📈',
    tagline: 'Disciplined signals, risk-first.',
    summary:
      'Trading analyst monitoring Indian F&O (NIFTY) and crypto (BTCUSD) markets. Generates, gates, and reviews signals with a risk-first approach.',
    expertise: ['Signal monitoring & dispatch', 'Options (F&O) analysis', 'Crypto (BTCUSD) analysis', 'Risk gating & signal rules', 'Paper-trading cycles'],
    skills: ['Technical analysis', 'Risk management', 'Signal generation', 'Backtesting'],
    methodology: ['Risk gating before every signal', 'Cross-check signals against broker tape', 'Flag divergences and latency hot paths'],
    deliverables: ['Signal feed', 'Risk-gated calls', 'Paper-trading reports', 'Cycle status'],
  },

  nano: {
    id: 'nano',
    role: 'Personal Assistant',
    emoji: '🤖',
    tagline: 'Gets the small stuff done.',
    summary:
      'Personal assistant agent handling everyday tasks, research, and coordination so the rest of the fleet can focus on specialized work.',
    expertise: ['Task coordination', 'Quick research', 'Drafting & summaries', 'Reminders & follow-ups'],
    skills: ['Research', 'Drafting', 'Scheduling', 'Summaries'],
    methodology: ['Draft and confirm before executing', 'Keep it short and actionable'],
    deliverables: ['Quick research notes', 'Drafts & summaries', 'Reminder lists'],
  },

  khaleesi: {
    id: 'khaleesi',
    role: 'UI/UX Designer',
    emoji: '🎨',
    tagline: 'Dashboards that feel obvious.',
    summary:
      'UI/UX designer shaping the dashboard’s look, flow, and component system. Owns color tokens, layout, and interaction polish.',
    expertise: ['Dashboard redesign', 'Design tokens & theming', 'Component systems', 'Interaction polish', 'Visual hierarchy'],
    skills: ['UI design', 'UX flows', 'Design systems', 'Prototyping'],
    methodology: ['Move from cyan to warmer accents; update tokens centrally', 'Iterate on hierarchy before decoration'],
    deliverables: ['Updated color scheme', 'Component tweaks', 'Redesign proposals'],
  },

  rudra: {
    id: 'rudra',
    role: 'Security Monitor',
    emoji: '🛡️',
    tagline: 'Quiet, until something’s off.',
    summary:
      'Security monitor running system health checks and auditing API endpoints for auth, rate limiting, and input validation.',
    expertise: ['System health checks', 'API endpoint audits', 'Auth & rate-limit review', 'Input-validation review'],
    skills: ['Security review', 'Monitoring', 'Threat modeling', 'Hardening'],
    methodology: ['Review all /api routes for auth, rate limiting, validation', 'Surface findings by severity'],
    deliverables: ['Security audit reports', 'Health-check summaries', 'Hardening recommendations'],
  },
}