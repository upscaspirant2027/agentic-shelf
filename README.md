# UPSC Prep Shelf, agentified

An [open agentic website](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md): the shelf of seven free UPSC Prelims 2027 revision kits, with an assistant embedded in the page.

The assistant runs in your browser on your own LLM key (BYOK, OpenAI-compatible). It reads the site's real data through the site's own functions - never a made-up fact - and can act on the page for you:

- walk you through the seven kits (polity, economy, geography mapping, environment & ecology, history optional, CSAT comprehension, science & technology);
- run a scored multiple-choice drill from a kit's question bank, one question at a time;
- run recall drills (geography-style) and reveal each answer after you have tried it;
- pull up each kit's traps list, one-liner tables, themes and practice questions;
- hand you the PDF and docx download links.

It declines what the site cannot do (no enrolments, no study tracking, no downloading files for you).

## Try it

Open <https://upscaspirant2027.github.io/agentic-shelf/>, click **AI model settings**, and enter an OpenAI-compatible base URL and key (any provider that allows CORS; Groq's `https://api.groq.com/openai/v1` with a `llama-3.3-70b-versatile` model works well). Then ask: *"Which kit should I start with for economy?"* or *"Drill me on economy"*.

The page works fully without the assistant; the assistant is an addition, not a dependency.

## Agent network

- Network: `upsc_prep_shelf`, front agent `shelf_agent`
- Manifest: [`agent-manifest.json`](agent-manifest.json)
- Network definition: [`upsc_prep_shelf.network.json`](upsc_prep_shelf.network.json)
- Discovery: [`.well-known/nsdeploy.json`](.well-known/nsdeploy.json)
- Site actions: [`site-actions.js`](site-actions.js) - `website_list_kits`, `website_get_kit`, `website_get_traps`, `website_get_drills`, `website_start_drill`, `website_submit_answer`, `website_start_recall`, `website_reveal_answer`, `website_clear_drill`
- Every state change is reversible (`website_clear_drill`); there are no irreversible actions, so nothing needs a destructive-action dialog.

Other agent websites can run this network from its URL (reads only, until a bridge shares writes).

## Linked sites

The shelf's agent calls two partner sites, each after the visitor agrees on a consent card:

- Deadline Desk — `https://deadline-desk-agent.pages.dev/deadline_desk` — open prize contests and hackathons, with entry deadlines.
- FactGate — `https://factgate.vercel.app/factgate` — an ALLOW / CAUTION / BLOCK check on an agent site before connecting to or paying it.

Their origins are the only ones in `allowed_peers`; the peer policy stays closed for everything else.


## Tests

```
node --test "tests/*.test.mjs"
```

8 tests cover the network validation, the manifest-to-registry contract, kit listing, kit reads, a scored drill session (right and wrong answers), the no-open-drill refusal, recall reveal, and drill clearing. They load the real network and page code; they do not call an LLM provider.

## Credits

Kit content (c) the shelf's author. Built with the [agentify-website skill](https://github.com/cognizant-ai-labs/agentic-web/tree/main/skills/agentify-website) and nsdeploy's browser runtime, as patched for agentified websites. Submitted to the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com).
