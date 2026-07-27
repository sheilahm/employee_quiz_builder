// server.js
// Employee Quiz Builder — 99 Group
//
// A tiny Express server that takes a property-industry topic from an
// employee (e.g. "Top skills of a property agent in 2025") and asks
// Claude to generate a structured multiple-choice quiz about it, which
// the frontend then renders, lets the employee take, and scores.

require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5';
const API_KEY = process.env.ANTHROPIC_API_KEY;

// Mock mode lets you run and demo the full take-a-quiz -> get-scored flow
// with zero API calls and no key. It turns on automatically if there's no
// API key configured, or you can force it on/off explicitly in .env with
// MOCK_MODE=true / MOCK_MODE=false.
const MOCK_MODE = process.env.MOCK_MODE
  ? process.env.MOCK_MODE.toLowerCase() === 'true'
  : !API_KEY;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// A small set of hand-written sample quizzes for common topics, plus a
// generic fallback template for anything else. This is NOT real generation
// — it's fixture data so the frontend/scoring flow can be tested and
// demoed without an Anthropic API key.
const MOCK_QUIZZES = {
  'top skills of a property agent in 2025': {
    quiz_title: 'Top Skills of a Property Agent in 2025 (Sample)',
    topic: 'Top skills of a property agent in 2025',
    questions: [
      {
        question: 'Which skill has become most critical for property agents as more buyers start their search online?',
        options: ['Handwriting listing flyers', 'Digital marketing and social media fluency', 'Filing paper contracts', 'Memorizing zip codes'],
        correct_index: 1,
        explanation: 'Most buyers now discover listings through online platforms and social media first, so agents who can market digitally reach far more prospects.',
      },
      {
        question: 'Why is data literacy increasingly important for agents?',
        options: [
          'It replaces the need to talk to clients',
          'It helps agents price listings accurately and advise clients with market data',
          "It's only needed for commercial properties",
          "It's required for office paperwork only",
        ],
        correct_index: 1,
        explanation: 'Agents who can read market trends and comparable sales data give clients more credible pricing and negotiation advice.',
      },
      {
        question: 'What role does video content increasingly play in property listings?',
        options: [
          'None — photos are still the only format buyers trust',
          'It gives remote or busy buyers a realistic walkthrough before an in-person visit',
          "It's used only for luxury properties",
          "It's a legal requirement in most markets",
        ],
        correct_index: 1,
        explanation: 'Video and virtual tours let buyers pre-screen properties remotely, saving time for both agents and serious buyers.',
      },
      {
        question: 'Why do soft skills like negotiation and empathy remain essential even as tools become more automated?',
        options: [
          'They are not — automation has replaced them',
          'Buying or selling property is a high-stakes, emotional decision that still needs human trust-building',
          'They only matter for first-time buyers',
          'They matter only during contract signing',
        ],
        correct_index: 1,
        explanation: 'Technology can surface listings and data, but closing a deal still depends on trust, communication, and negotiation between people.',
      },
      {
        question: 'What is a practical reason for agents to understand basic financing/mortgage concepts?',
        options: [
          'So they can approve loans directly',
          'So they can help buyers understand affordability and avoid deals falling through at financing stage',
          "It's not relevant to an agent's role",
          'Only mortgage brokers need this knowledge',
        ],
        correct_index: 1,
        explanation: 'Agents who understand financing basics can flag affordability issues early, reducing the chance a deal collapses late in the process.',
      },
    ],
  },
  'property market updates in jakarta': {
    quiz_title: 'Property Market Updates in Jakarta (Sample)',
    topic: 'Property Market Updates in Jakarta',
    questions: [
      {
        question: 'Which factor most directly affects apartment demand in Central Jakarta business districts?',
        options: ['Proximity to rural farmland', 'Proximity to office hubs and transit (e.g. MRT/LRT)', 'Distance from the coastline', 'Availability of large livestock markets'],
        correct_index: 1,
        explanation: 'Properties near transit lines and business districts tend to command higher demand from professionals wanting shorter commutes.',
      },
      {
        question: 'Why do agents track infrastructure projects like new MRT/LRT lines?',
        options: [
          'They have no effect on property value',
          'New transit access typically increases nearby property demand and value over time',
          'They only affect commercial, never residential, property',
          'They decrease property value due to construction noise permanently',
        ],
        correct_index: 1,
        explanation: 'Improved transit access is one of the most consistent drivers of rising property values in surrounding areas.',
      },
      {
        question: 'What is a common reason buyers look toward satellite cities around Jakarta (e.g. Bekasi, Tangerang, Depok)?',
        options: [
          'Lower prices and more space compared to central Jakarta',
          'They are legally required to buy there first',
          'Central Jakarta has no housing available at all',
          'Satellite cities have no property tax',
        ],
        correct_index: 0,
        explanation: 'Buyers often trade a longer commute for more affordable prices and larger living space outside the city center.',
      },
      {
        question: "Why should agents stay current on Bank Indonesia's interest rate decisions?",
        options: [
          'Interest rates have no link to property demand',
          'Rate changes affect KPR (mortgage) affordability, which directly influences buyer demand',
          'Interest rates only affect rental properties',
          'This is only relevant to foreign investors',
        ],
        correct_index: 1,
        explanation: 'Mortgage rates move with central bank policy, and higher rates typically cool buyer demand by raising monthly repayment costs.',
      },
      {
        question: 'What is one reason mixed-use developments have grown in popularity in Jakarta?',
        options: [
          'They combine residential, retail, and office space, appealing to buyers who want convenience',
          'They are cheaper to build than single-use developments',
          'Government regulation bans single-use buildings',
          'They require no parking infrastructure',
        ],
        correct_index: 0,
        explanation: 'Mixed-use developments appeal to buyers seeking daily conveniences within walking distance, which supports demand and pricing.',
      },
    ],
  },
};

const GENERIC_MOCK_TEMPLATE = (topic) => ({
  quiz_title: `${topic} (Sample Mock Quiz)`,
  topic,
  questions: Array.from({ length: 5 }).map((_, i) => ({
    question: `[Mock Q${i + 1}] This is placeholder question ${i + 1} about "${topic}". Which option is correct?`,
    options: ['Option A (correct)', 'Option B', 'Option C', 'Option D'],
    correct_index: 0,
    explanation: `This is a mock explanation. In real mode, Claude would generate a genuine explanation about "${topic}" here.`,
  })),
});

function getMockQuiz(topic) {
  const key = topic.trim().toLowerCase();
  return MOCK_QUIZZES[key] || GENERIC_MOCK_TEMPLATE(topic.trim());
}

// The system prompt that defines the quiz-writer's role, constraints,
// and required output shape. Kept here (not hidden in the frontend) so
// it's easy to audit and tune.
const SYSTEM_PROMPT = `You are a training content specialist who writes internal knowledge quizzes for 99 Group, a leading property technology company in Southeast Asia (99.co and affiliated brands). Your audience is 99 Group employees — agents, marketers, and support staff — who want to sharpen their property-industry knowledge.

Given a topic, write a 5-question multiple-choice quiz that tests practical, accurate, up-to-date knowledge on that topic as it relates to the property industry. Rules:
- Exactly 5 questions.
- Exactly 4 answer options per question, only one correct.
- Questions should be workplace-relevant and test understanding, not obscure trivia.
- Avoid ambiguous wording, trick questions, or options that could be argued as "sort of correct."
- Write a one-to-two sentence explanation for the correct answer that would actually teach the employee something.
- Keep language clear and professional but not stiff.
- If the topic is unrelated to property, real estate, or the property-tech industry, adapt it to that lens as best you can rather than refusing.

Respond with ONLY valid JSON, no markdown fences, no commentary, matching exactly this shape:
{
  "quiz_title": string,
  "topic": string,
  "questions": [
    {
      "question": string,
      "options": [string, string, string, string],
      "correct_index": number,
      "explanation": string
    }
  ]
}`;

app.post('/api/generate-quiz', async (req, res) => {
  try {
    const { topic } = req.body;
    if (!topic || typeof topic !== 'string' || !topic.trim()) {
      return res.status(400).json({ error: 'A quiz topic is required.' });
    }

    if (MOCK_MODE) {
      // Simulate a little latency so the loading state is visible, then
      // return fixture data instead of calling the Anthropic API.
      await new Promise((resolve) => setTimeout(resolve, 500));
      return res.json(getMockQuiz(topic));
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Server is missing ANTHROPIC_API_KEY. See .env.example.' });
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        system: SYSTEM_PROMPT,
        messages: [
          { role: 'user', content: `Topic: ${topic.trim()}` },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Anthropic API error:', response.status, errText);
      return res.status(502).json({ error: 'Quiz generation failed upstream.', detail: errText });
    }

    const data = await response.json();
    const rawText = (data.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim();

    let quiz;
    try {
      // Defensive: strip accidental markdown fences if the model adds them
      const cleaned = rawText.replace(/^```json\s*|\s*```$/g, '');
      quiz = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error('Failed to parse model output as JSON:', rawText);
      return res.status(502).json({ error: 'Could not parse quiz from model output.', raw: rawText });
    }

    // Basic shape validation before handing it to the client
    if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      return res.status(502).json({ error: 'Model returned an unexpected quiz shape.', raw: quiz });
    }

    return res.json(quiz);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Unexpected server error.' });
  }
});

app.listen(PORT, () => {
  console.log(`99 Group Employee Quiz Builder running at http://localhost:${PORT}`);
  console.log(MOCK_MODE
    ? '⚠️  MOCK MODE is ON — serving sample quizzes, no Anthropic API calls will be made.'
    : '✅ Live mode — calling the Anthropic API for real quiz generation.');
});
