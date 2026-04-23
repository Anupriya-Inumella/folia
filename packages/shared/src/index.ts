export * from "./blocks";

export type StackChoice = {
  parser: string;
  rag: string;
  storage: string[];
  status: "recommended" | "fallback";
  notes: string;
};

export type CorpusPaper = {
  id: string;
  title: string;
  year: number;
  journal: string;
  studyType: string;
  doi: string;
  topics: string[];
  summary: string;
  evidence: CitationChunk[];
};

export type CitationChunk = {
  id: string;
  paperId: string;
  paperTitle?: string;
  doi?: string;
  section: string;
  page: number;
  text: string;
  topics: string[];
};

export type GroundedAnswer = {
  answer: string;
  confidence: "low" | "medium" | "high";
  abstained: boolean;
  citations: CitationChunk[];
  nextStep?: string;
};

export type PatientMetric = {
  name: string;
  value: string;
  status: "improving" | "watch" | "unknown";
};

export type InsightCard = {
  id: string;
  title: string;
  summary: string;
  whyItMatters: string;
  suggestedFocus: string;
  confidence: "low" | "medium" | "high";
  citations: CitationChunk[];
};

export type PilotStage = {
  name: string;
  goal: string;
  checklist: string[];
};

export type ParseStatus = "pending" | "processing" | "parsed" | "failed";

export type ReviewStatus = "pending" | "approved" | "rejected";

export type PaperRecord = {
  id: string;
  sourceFilename: string;
  storagePath: string;
  artifactPath: string | null;
  title: string | null;
  authors: string | null;
  journal: string | null;
  year: number | null;
  doi: string | null;
  studyType: string | null;
  parseStatus: ParseStatus;
  reviewStatus: ReviewStatus;
  parserName: string | null;
  parserJobId: string | null;
  rawText: string | null;
  previewText: string | null;
  chunkCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type PaperChunkRecord = {
  id: string;
  paperId: string;
  chunkIndex: number;
  section: string | null;
  pageNumber: number | null;
  content: string;
  tokenCount: number | null;
  metadata: Record<string, unknown>;
  createdAt?: string;
};

export type RetentionMode = "full" | "summary" | "recent";

export type BetaUser = {
  id: string;
  displayName: string;
  email: string;
  retentionMode: RetentionMode;
  createdAt: string;
};

export type ChatMessageRole = "user" | "assistant";

export type ChatMessageKind =
  | "checkin"
  | "question"
  | "research-answer"
  | "support"
  | "relax-suggestion"
  | "relax-feedback";

export type ChatMessageRecord = {
  id: string;
  chatSessionId: string;
  role: ChatMessageRole;
  kind: ChatMessageKind;
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ChatSessionRecord = {
  id: string;
  userId: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserProfileRecord = {
  userId: string;
  retentionMode: RetentionMode;
  medicalHistory: string;
  lastCheckIn: string | null;
  currentStateOfMind: string | null;
  derivedMetrics: PatientMetric[];
  insightCards: InsightCard[];
  updatedAt: string;
};

export type RelaxCategory =
  | "vagus-nerve"
  | "cortisol"
  | "self-love"
  | "compassion"
  | "breathwork"
  | "meditation"
  | "pranayama"
  | "grounding";

export type RelaxRoutine = {
  id: string;
  title: string;
  category: RelaxCategory;
  duration: string;
  bestFor: string;
  summary: string;
  steps: string[];
  guidedBreathing?: {
    intro: string;
    cycleCount: number;
    phases: Array<{
      label: string;
      seconds: number;
      instruction: string;
    }>;
  };
};

export type RelaxActivityRecord = {
  id: string;
  userId: string;
  chatSessionId: string | null;
  routineId: string;
  routineTitle: string;
  category: RelaxCategory;
  triggerContext: string | null;
  liked: boolean | null;
  feelingAfter: string | null;
  notes: string | null;
  createdAt: string;
};

export type RelaxPreferenceRecord = {
  userId: string;
  likedRoutineIds: string[];
  updatedAt: string;
};

export const checkInOpener =
  "How are you feeling right now? Do you want to check in? I have knowledge from expert-approved PCOS research, but hearing you out is most important.";

export const relaxRoutines: RelaxRoutine[] = [
  {
    id: "vagus-reset",
    title: "Vagus nerve reset",
    category: "vagus-nerve",
    duration: "4 minutes",
    bestFor: "moments of overwhelm, body tension, or feeling keyed up",
    summary:
      "A gentle downshift routine using slower exhalations, neck release, and a softer jaw.",
    steps: [
      "Drop your shoulders and unclench your jaw.",
      "Inhale through your nose for 4 counts.",
      "Exhale slowly for 6 counts, making the exhale longer than the inhale.",
      "Repeat for 8 to 10 breaths while gently relaxing your neck and belly.",
    ],
    guidedBreathing: {
      intro: "We will take slow 4-count inhales and longer 6-count exhales for 4 minutes.",
      cycleCount: 24,
      phases: [
        {
          label: "Inhale",
          seconds: 4,
          instruction: "Breathe in gently through your nose.",
        },
        {
          label: "Exhale",
          seconds: 6,
          instruction: "Breathe out slowly and let your jaw soften.",
        },
      ],
    },
  },
  {
    id: "cortisol-downshift",
    title: "Cortisol downshift",
    category: "cortisol",
    duration: "5 minutes",
    bestFor: "stress spikes, evening tension, or feeling wired and tired",
    summary:
      "A low-friction breathing and body scan practice to help step out of urgency mode.",
    steps: [
      "Plant your feet and let your breath slow naturally.",
      "Notice your forehead, jaw, shoulders, chest, and belly.",
      "With each exhale, release one area of tension at a time.",
      "Stay with five slow breaths and a softer pace before moving on.",
    ],
    guidedBreathing: {
      intro: "We will use a gentle 4-in, 6-out rhythm to help your body step out of urgency mode.",
      cycleCount: 30,
      phases: [
        {
          label: "Inhale",
          seconds: 4,
          instruction: "Breathe in and notice where you are holding tension.",
        },
        {
          label: "Exhale",
          seconds: 6,
          instruction: "Breathe out slowly and let one area soften.",
        },
      ],
    },
  },
  {
    id: "self-love-pause",
    title: "Self-love pause",
    category: "self-love",
    duration: "3 minutes",
    bestFor: "self-criticism, frustration, or a hard body image day",
    summary:
      "A brief practice that shifts from self-judgment toward steadier, kinder self-talk.",
    steps: [
      "Place one hand on your chest or belly.",
      "Notice the hardest thought you are carrying right now.",
      "Answer it with one kinder sentence you would say to someone you love.",
      "Repeat that kinder sentence slowly three times.",
    ],
  },
  {
    id: "compassion-reset",
    title: "Compassion reset",
    category: "compassion",
    duration: "4 minutes",
    bestFor: "feeling alone, discouraged, or emotionally raw",
    summary:
      "A compassionate reflection practice to soften harsh internal pressure.",
    steps: [
      "Breathe in and say, 'This is a hard moment.'",
      "Breathe out and say, 'I do not have to carry it perfectly.'",
      "Think of one supportive person or safe memory.",
      "Stay with that image for a few breaths before returning to your day.",
    ],
  },
  {
    id: "breath-reset",
    title: "Breath reset",
    category: "breathwork",
    duration: "3 minutes",
    bestFor: "racing thoughts or mental overload",
    summary: "A short breathing sequence to slow the moment and steady attention.",
    steps: [
      "Sit comfortably and relax your shoulders.",
      "Inhale through your nose for 4 counts.",
      "Exhale through your nose or mouth for 6 counts.",
      "Repeat for 8 to 10 rounds.",
    ],
    guidedBreathing: {
      intro: "This 3-minute reset will guide you through slow 4-count inhales and 6-count exhales.",
      cycleCount: 18,
      phases: [
        {
          label: "Inhale",
          seconds: 4,
          instruction: "Breathe in through your nose.",
        },
        {
          label: "Exhale",
          seconds: 6,
          instruction: "Exhale slowly and empty your lungs fully.",
        },
      ],
    },
  },
  {
    id: "mini-meditation",
    title: "Mini meditation",
    category: "meditation",
    duration: "5 minutes",
    bestFor: "busy days when you want a gentle mental reset",
    summary:
      "A short guided attention practice that brings you back to one breath at a time.",
    steps: [
      "Sit or lie down in a comfortable position.",
      "Notice your breath without trying to change it for one minute.",
      "When your mind wanders, gently label it and return to the breath.",
      "Finish by noticing one thing that feels slightly easier now.",
    ],
  },
  {
    id: "gentle-pranayama",
    title: "Gentle pranayama",
    category: "pranayama",
    duration: "5 minutes",
    bestFor: "transitioning after stress or settling before rest",
    summary: "A simple alternate-breath pattern adapted for a calming beta routine.",
    steps: [
      "Sit tall and breathe naturally for a few breaths.",
      "Close one nostril gently and inhale through the other.",
      "Switch sides and exhale slowly.",
      "Continue alternating sides at a comfortable pace.",
    ],
    guidedBreathing: {
      intro: "We will alternate sides slowly, keeping the breath easy and unforced.",
      cycleCount: 15,
      phases: [
        {
          label: "Inhale left",
          seconds: 4,
          instruction: "Close the right nostril and inhale through the left.",
        },
        {
          label: "Exhale right",
          seconds: 6,
          instruction: "Switch sides and exhale through the right.",
        },
        {
          label: "Inhale right",
          seconds: 4,
          instruction: "Stay on the right and inhale gently.",
        },
        {
          label: "Exhale left",
          seconds: 6,
          instruction: "Switch sides and exhale through the left.",
        },
      ],
    },
  },
  {
    id: "grounding-5-senses",
    title: "5-senses grounding",
    category: "grounding",
    duration: "2 to 4 minutes",
    bestFor: "anxiety surges, dissociation, or feeling mentally scattered",
    summary: "A grounding exercise that gently reconnects you with the present moment.",
    steps: [
      "Name 5 things you can see.",
      "Name 4 things you can feel.",
      "Name 3 things you can hear.",
      "Name 2 things you can smell.",
      "Name 1 thing you can taste or are grateful for right now.",
    ],
  },
];

export const managedStack: StackChoice[] = [
  {
    parser: "LlamaParse",
    rag: "LlamaIndex",
    storage: ["Postgres", "pgvector", "Object storage"],
    status: "recommended",
    notes:
      "Best default for a fast MVP with research PDFs that include tables and figures.",
  },
  {
    parser: "Docling",
    rag: "LlamaIndex",
    storage: ["Postgres", "pgvector", "Object storage"],
    status: "fallback",
    notes:
      "Strong open-source fallback when local control matters more than managed convenience.",
  },
  {
    parser: "Azure Document Intelligence",
    rag: "LlamaIndex",
    storage: ["Postgres", "pgvector", "Object storage"],
    status: "fallback",
    notes:
      "Useful later for harder OCR and medical-upload extraction edge cases.",
  },
];

export const pilotStages: PilotStage[] = [
  {
    name: "Ingest",
    goal: "Parse the first 20 papers into structured sections and citation-ready chunks.",
    checklist: [
      "Store raw PDF in object storage",
      "Parse with LlamaParse and preserve page references",
      "Extract title, DOI, journal, year, and study type",
      "Flag tables and figures for spot review",
    ],
  },
  {
    name: "Review",
    goal: "Make sure every paper is retrieval-safe before it enters the corpus.",
    checklist: [
      "Open parsed markdown for human QA",
      "Verify page anchors on clinically important claims",
      "Check that tables were preserved correctly",
      "Reject or re-parse papers with broken structure",
    ],
  },
  {
    name: "Ship",
    goal: "Expose only the approved subset to the chat and insight layers.",
    checklist: [
      "Embed approved chunks",
      "Index metadata filters by topic and study type",
      "Record parser version and review status",
      "Add at least three evaluation questions per paper",
    ],
  },
];

export const demoPapers: CorpusPaper[] = [
  {
    id: "paper-insulin-sensitivity",
    title: "Lifestyle intervention and insulin sensitivity in women with PCOS",
    year: 2022,
    journal: "Journal of Endocrine Research",
    studyType: "Systematic review",
    doi: "10.1000/demo.2022.001",
    topics: ["insulin resistance", "exercise", "nutrition"],
    summary:
      "The review found moderate evidence that structured exercise plus calorie-aware nutrition improves insulin sensitivity markers in women with PCOS.",
    evidence: [
      {
        id: "chunk-insulin-1",
        paperId: "paper-insulin-sensitivity",
        section: "Results",
        page: 4,
        text: "Across the included trials, combined exercise and dietary programs were associated with improved fasting insulin and HOMA-IR in women with PCOS.",
        topics: ["insulin resistance", "exercise", "nutrition"],
      },
      {
        id: "chunk-insulin-2",
        paperId: "paper-insulin-sensitivity",
        section: "Discussion",
        page: 7,
        text: "Benefits were strongest when interventions were sustained for at least 12 weeks and paired with adherence support.",
        topics: ["exercise", "adherence"],
      },
    ],
  },
  {
    id: "paper-lipid-profile",
    title: "Cardiometabolic risk markers in polycystic ovary syndrome",
    year: 2021,
    journal: "Metabolic Health Reviews",
    studyType: "Narrative review",
    doi: "10.1000/demo.2021.002",
    topics: ["lipids", "cardiometabolic risk", "weight"],
    summary:
      "This review describes how elevated triglycerides, low HDL, and central adiposity can cluster with PCOS and deserve follow-up.",
    evidence: [
      {
        id: "chunk-lipid-1",
        paperId: "paper-lipid-profile",
        section: "Clinical implications",
        page: 5,
        text: "Women with PCOS frequently show an atherogenic lipid pattern, particularly elevated triglycerides and reduced HDL cholesterol.",
        topics: ["lipids", "triglycerides", "HDL"],
      },
      {
        id: "chunk-lipid-2",
        paperId: "paper-lipid-profile",
        section: "Management",
        page: 8,
        text: "Lifestyle change remains first-line, with individualized counseling around physical activity, nutrition quality, and weight-related goals.",
        topics: ["lipids", "exercise", "nutrition"],
      },
    ],
  },
  {
    id: "paper-cycle-regularity",
    title: "Weight change and menstrual regularity outcomes in PCOS",
    year: 2023,
    journal: "Reproductive Medicine Insights",
    studyType: "Prospective cohort",
    doi: "10.1000/demo.2023.003",
    topics: ["menstrual cycles", "weight", "ovulation"],
    summary:
      "The cohort found that modest, sustained weight change correlated with improved cycle regularity in a subset of participants.",
    evidence: [
      {
        id: "chunk-cycle-1",
        paperId: "paper-cycle-regularity",
        section: "Results",
        page: 6,
        text: "Participants with sustained weight reduction were more likely to report shorter cycle intervals and improved regularity over follow-up.",
        topics: ["menstrual cycles", "weight"],
      },
      {
        id: "chunk-cycle-2",
        paperId: "paper-cycle-regularity",
        section: "Limitations",
        page: 9,
        text: "The findings should not be interpreted as universal, because baseline metabolic status and adherence differed across participants.",
        topics: ["limitations", "cycle regularity"],
      },
    ],
  },
];

export const demoInsightsInput =
  "Age 29. PCOS. Fasting insulin 18 uIU/mL. Triglycerides 196 mg/dL. HDL 39 mg/dL. Cycles every 45 to 60 days. Walking 2 times per week. Wants to improve energy and cycle regularity.";
