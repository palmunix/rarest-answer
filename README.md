# Rarest Answer

A daily word game where being obvious costs you points. Everyone gets the same five open
questions each day, and the rarest valid answer wins the round.

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

Built for [quest #23934](https://github.com/pollinations/pollinations/issues/23934).

## How it works

1. **Five questions, same for everyone.** The question pool holds 40 open prompts
   ("Name something that is always cold", "Name a country that starts with the letter S").
   A seeded shuffle picks five per UTC day, so every visitor sees the same set until midnight UTC.
2. **You type real words.** Up to 60 characters per answer, free text — no multiple choice.
3. **A model judges the answer.** One chat call per question decides whether the answer is
   *valid* and on topic, and asks the model for the eight answers most people would give.
4. **A model measures how obvious you were.** The player's answer and all those obvious answers
   go into a single embedding call. Rarity is `100 − (cosine similarity to the closest obvious answer) × 100`,
   so an answer that sits far away from the crowd scores high.
5. **Points.** Each question is worth up to 20 points, `round(rarity / 100 × 20)`, for a 100-point day.
   Invalid answers score zero and are flagged with the model's reason.

Because there is no shared server, rarity is measured against the answers most people *would* give,
not against what other players typed today. Two different framings of the same idea both win.

## Running it

No build step, no dependencies, no bundler. Serve the folder over HTTP — the modules are plain
`<script>` tags, but `fetch` needs an origin, so opening the file with `file://` will not work.

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

Files:

| File | Purpose |
| --- | --- |
| `index.html` | Markup and all styling |
| `app.js` | The whole game: question picker, judge, scoring, rendering |
| `page-tests.js` | In-page test suite (dev only) |
| `build-harness.mjs` | Builds `test-harness.html`, a copy with the payment widget stubbed (dev only) |

## Pollinations endpoints

The app talks to nothing but Pollinations:

- `POST https://gen.pollinations.ai/v1/chat/completions` — validates each answer and lists the
  obvious ones (`openai/gpt-5.4-nano`). Five calls per scored day, plus one per question when you
  ask to reveal the obvious answers.
- `POST https://gen.pollinations.ai/v1/embeddings` — one call per scored day, embedding every
  player answer together with every obvious answer (`openai/text-embedding-3-small`).

## Billing

Playing costs a fraction of a cent in **Pollen credits**, paid from the player's own balance.
The payment widget is `<polli-connect budget="5" expiry="7">`: the player signs in with
pollinations.ai, sets a budget in Pollen credits, and the app only uses the key handed to it for
those requests. Nothing is charged until a request is made, and the key expires after 7 days.
If the balance runs out mid-round the app says so instead of failing silently.

## Privacy

Answers stay in the browser. The only storage is one `localStorage` entry per day
(`rarest-answer:<YYYY-MM-DD>`) so a reload does not lose your round. No analytics, no accounts,
no tracking beyond what Pollinations Pay itself does.

## Accessibility

Semantic landmarks, a visible focus ring on every control, `role="status"` on the message line so
screen readers announce results, labelled inputs, and text that holds 4.5:1 contrast on the dark
background. The layout is a single column below 560px and has no horizontal scroll down to 320px.

## Testing

```bash
node build-harness.mjs      # writes test-harness.html with a stubbed widget
python3 -m http.server 8080 # serve the folder
```

Open `http://localhost:8080/test-harness.html` and load `page-tests.js` in the page. It covers
39 assertions: question determinism, payment gating, incomplete-input handling, the full scoring
path, rarity and point ranges, editing invalidation, invalid answers, the out-of-credits message,
the reveal flow and the reset button.

## Licence

MIT.
