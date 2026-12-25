import type { PrismFlags, Summary } from "@/lib/intelligence";

/** Fictional relatives for the demo sandbox. No real people or phone numbers. */
export const DEMO_RELATIVES = [
  {
    display_name: "Sunita",
    relation_label: "Mum",
    preferred_lang: "hi-IN",
    timezone: "Asia/Kolkata",
    cadence_days: 3,
    role: "elder",
    keyterms: ["Jaipur", "Metformin", "Sunita", "Karva Chauth"],
    sarvam_voice_speaker: "roopa_hi_companion",
    sample: {
      daysSinceContact: 5,
      transcript:
        "बेटा, knee का check-up अगले हफ्ते है, और बालकनी के tomato के पौधे में फूल आ गए हैं।",
      summary: {
        summary: "Mum has a knee check-up next week and is happy her balcony tomatoes are flowering.",
        topics: ["Knee check-up", "Balcony garden"],
        memory_facts: [
          { fact_text: "Knee check-up with the orthopaedist next week", due_date: null },
          { fact_text: "Tomato plants on the balcony have started flowering", due_date: null },
        ],
        next_call_starters: [
          "How is the knee feeling before the check-up?",
          "Have any tomatoes appeared yet?",
          "Did you finish the Jaipur wedding photos?",
        ],
      },
      prism: {
        needs_followup: 0.91,
        urgency: {
          label: "soon",
          probability: 0.88,
          probabilities: { routine: 0.08, soon: 0.88, urgent_care: 0.04 },
        },
        mood: { level: 3, label: "Content", probability: 0.86 },
        confidence: "high",
      },
    },
  },
  {
    display_name: "Raman",
    relation_label: "Thatha",
    preferred_lang: "ta-IN",
    timezone: "Asia/Kolkata",
    cadence_days: 7,
    role: "elder",
    keyterms: ["Madurai", "Raman", "Amlodipine", "Pongal"],
    sarvam_voice_speaker: "vijay_ta_narration",
    sample: {
      daysSinceContact: 2,
      transcript:
        "Pongal-க்கு Madurai-லிருந்து எல்லாரும் வர்றாங்க, walking-ம் தினமும் போறேன்.",
      summary: {
        summary: "Thatha is walking daily and looking forward to family arriving for Pongal.",
        topics: ["Pongal plans", "Daily walks"],
        memory_facts: [
          { fact_text: "Family from Madurai is visiting for Pongal", due_date: null },
          { fact_text: "Walking every morning", due_date: null },
        ],
        next_call_starters: [
          "Who has confirmed for Pongal?",
          "How far are you walking these days?",
        ],
      },
      prism: {
        needs_followup: 0.34,
        urgency: {
          label: "routine",
          probability: 0.93,
          probabilities: { routine: 0.93, soon: 0.06, urgent_care: 0.01 },
        },
        mood: { level: 4, label: "Joyful", probability: 0.87 },
        confidence: "high",
      },
    },
  },
  {
    display_name: "Rhea",
    relation_label: "Cousin",
    preferred_lang: "bn-IN",
    timezone: "Europe/London",
    cadence_days: 14,
    role: "member",
    keyterms: ["Kolkata", "Rhea", "Durga Puja"],
    sarvam_voice_speaker: "roopa_bn_conversational",
    sample: {
      daysSinceContact: 20,
      transcript: "নতুন job টা ভালো লাগছে, তবে Kolkata-র কথা খুব মনে পড়ে।",
      summary: {
        summary: "Rhea likes the new job in London but is missing Kolkata.",
        topics: ["New job", "Homesickness"],
        memory_facts: [{ fact_text: "Started a new job in London", due_date: null }],
        next_call_starters: [
          "How is the new team?",
          "What do you miss most about Kolkata?",
        ],
      },
      prism: {
        needs_followup: 0.62,
        urgency: {
          label: "soon",
          probability: 0.58,
          probabilities: { routine: 0.38, soon: 0.58, urgent_care: 0.04 },
        },
        mood: { level: 1, label: "A bit low", probability: 0.55 },
        confidence: "review",
      },
    },
  },
] satisfies ReadonlyArray<{
  display_name: string;
  relation_label: string;
  preferred_lang: string;
  timezone: string;
  cadence_days: number;
  role: "member" | "elder";
  keyterms: string[];
  sarvam_voice_speaker: string;
  sample: {
    daysSinceContact: number;
    transcript: string;
    summary: Summary;
    prism: PrismFlags;
  };
}>;
