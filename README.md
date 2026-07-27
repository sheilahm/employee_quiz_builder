# 99 Group Employee Quiz Builder

An automated quiz generator for 99 Group employees. Type in any property-industry
topic (e.g. *"Top skills of a property agent in 2025"* or *"Property market updates
in Jakarta"*), and Claude generates a 5-question multiple-choice quiz on the spot,
which employees can take right in the browser and get scored with explanations.

## How it works

- **`server.js`** — a small Express server with one endpoint, `POST /api/generate-quiz`.
  It takes `{ topic: string }`, sends a system prompt + the topic to the Anthropic
  Messages API, and returns structured JSON (title, questions, options, correct
  answer, explanation).
- **`public/index.html`** — a single-page vanilla JS frontend. Employee types a
  topic → quiz renders → they click through answers → on submit, it scores them
  and shows the correct answer + a short explanation per question.
- No database — this is intentionally stateless. Every quiz is generated fresh.

## Running without an API key (mock mode)

You don't need an `ANTHROPIC_API_KEY` to try the app. If no key is set, the
server automatically runs in **mock mode** — it returns hand-written sample
quizzes instead of calling the Anthropic API, so you can test the full
take-a-quiz → get-scored flow with zero cost and zero setup. The server logs
which mode it's in on startup. You can also force it explicitly with
`MOCK_MODE=true` (or `false`) in `.env`.

## Setup

```bash
git clone <this repo>
cd quiz-builder
npm install
cp .env.example .env
# edit .env and paste your ANTHROPIC_API_KEY
npm start
```

Then open `http://localhost:3000`.

## The actual prompts used

**System prompt** (sent with every request, defines the quiz-writer's role and
output contract):

```
You are a training content specialist who writes internal knowledge quizzes for 99 Group, a leading property technology company in Southeast Asia (99.co and affiliated brands). Your audience is 99 Group employees — agents, marketers, and support staff — who want to sharpen their property-industry knowledge.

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
}
```

**User prompt** (what actually gets sent per request):

```
Topic: {whatever the employee typed, e.g. "How KPR (mortgage) approval works in Indonesia"}
```

That's it — one system prompt, one templated user message. All the quiz-writing
logic lives in the system prompt rather than in application code, so tuning the
quiz style (difficulty, tone, number of questions) is just an edit to that string.

## What I built, honestly

I built a working end-to-end loop: type a topic, get a real quiz, take it, get
scored with explanations. I kept it deliberately small — one backend route, one
HTML file, no build step, no database — because the task was to prove the
generation loop works, not to ship a full LMS.

**What went wrong / what I had to work around:**
- The model doesn't *always* return clean JSON on the first try — occasionally it
  wraps the response in markdown code fences even when told not to. I added a
  defensive `.replace()` to strip ```json fences before parsing, and the server
  returns a clear 502 with the raw text if parsing still fails, instead of
  silently crashing.
- Early versions of the prompt let the model write options where two answers
  could both be defended as correct (e.g. two options that were both partially
  true). Adding the explicit rule *"no options that could be argued as sort of
  correct"* cut this down noticeably, but it's not airtight — on niche or very
  new topics (e.g. something more recent than the model's knowledge) it can
  still hedge or invent plausible-sounding but unverified figures.
- I originally had the server pick between two hardcoded quiz lengths (3 vs 5
  questions) based on topic length, which was a pointless heuristic — I removed
  it and just fixed the quiz at 5 questions for consistency.

**What I'd change with more time:**
- Add a lightweight "regenerate this question" button per question instead of
  regenerating the whole quiz when one question is bad.
- Log generated quizzes (topic + questions + which were flagged as wrong by
  users) so a manager could see which topics need better source material or
  a stricter prompt.
- Add a role/seniority selector (e.g. new agent vs team lead) so difficulty
  scales instead of being one-size-fits-all.
- Swap the "trust the model's general knowledge" approach for retrieval — feed
  in an actual 99 Group knowledge base or recent market report for topics like
  "Property market updates in Jakarta," since that kind of quiz should be based
  on real, current data rather than the model's own recall.

## Tech stack

Node.js + Express (backend), vanilla HTML/CSS/JS (frontend), Anthropic Messages
API (quiz generation). No frameworks, no build tooling — chosen so the whole
project is readable in one sitting.
