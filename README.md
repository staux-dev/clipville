# Clipville

A pixel-art office for your [Paperclip](https://github.com/paperclipai/paperclip) agents. Each agent sits in a room,
works when Paperclip runs it, and raises a hand when it is waiting for you. You answer, chat and hand out work without
leaving the office.

Clipville is a Paperclip plugin. Its screen is the office of [Habblaud](https://github.com/marmottajr/habblaud) 1.0.3
by Márcio Junior, wired to Paperclip data instead of local Claude Code sessions.

By [>_ staux](https://staux.dev).

## What you get

- **The office, full screen.** Rooms with your agents, who is working and on which task, who is waiting for a person
  (hand raised) and who failed on the last run. An activity column follows what happens, and a "Social life" window
  keeps the games the characters play apart from the work.
- **Answer from the office.** Questions, confirmations and approval requests open in the agent panel. Approval pages
  open in a sandboxed window, and "Approve" stays locked until you open them.
- **Chat and hand out work.** Talk to any agent, create a task for your coordinator, comment on open tasks, attach
  files (or paste a screenshot) and follow the task in the same window, with a typing indicator while the agent runs.
- **Plan usage in the top bar.** One card per Claude subscription account, with the 5-hour and weekly windows and when
  each one resets. The numbers are the ones Claude Code writes in the run log, taken from the latest run of an agent on
  that account, and they cover the whole account.
- **Who is in the office.** A row of faces next to the Paperclip button shows who has Clipville open right now, you
  first. A greyed-out face means that person's Clipville tab is hidden.
- **Configure the office from the screen.** Rooms, who sits where, the name and colour of each AI account, and the
  name shown under each person's face. Only the company owner and admins can change it. Rename rooms right on the map.
- **Characters.** Each agent gets a character built in Habblaud's editor (plus a wizard hat, helmet, hood, crown and
  long beard). Saved per company.
- **"My day" and the timelapse.** Where the office's time went: work, time spent waiting for a person, runs and
  errors, requests, tokens and cost (what was really charged, and what the runs would cost on API pricing), by hour,
  room and account. The timelapse replays a whole day on the map. During a replay nothing that writes is available,
  because the office on screen is from another moment.
- **English and Brazilian Portuguese.**

## How it works

- The office page is a file of the plugin, served by Paperclip on its own origin. It reads the Paperclip API from the
  browser **with the session of the person looking at it**. Anything it writes (answers, messages, tasks, comments)
  goes out with that same session, so Paperclip's own permissions apply.
- The plugin worker stores only two things, in the plugin state, per company: the office configuration and the
  characters. It accepts writes only from a person who is `owner` or `admin` of the company, never from an agent.
- Who has Clipville open lives only in the worker's memory. Each open screen checks in every 30 seconds; someone who
  has not checked in for 90 seconds drops out, so a closed tab leaves the row within 2 minutes. Only active members of
  the company are accepted, and nothing is written.
- Plan usage is read in the browser, with the viewer's session, from the run log (the same route Paperclip's own run
  page uses). Clipville reads at most the first and the last 64 KB of the log, keeps only the usage notice and drops
  the rest right away.
- No API key is stored anywhere in the plugin.
- "My day" and the timelapse are rebuilt in the browser from Paperclip's run history (the last 1,000 runs, up to 30
  days). Nothing is recorded.

## Requirements

- Paperclip **2026.1117.0** (the version Clipville is tested on), with plugins enabled and an instance admin account.
- Docker on the Paperclip host, to build.
- Git, to fetch Habblaud 1.0.3.

## Build and install

On the Paperclip host, as root:

```bash
# 1. Habblaud 1.0.3 and its Docker image (Node 24), used only to compile
git clone https://github.com/marmottajr/habblaud.git /opt/habblaud
cd /opt/habblaud && git checkout v1.0.3 && docker build -t habblaud:local .

# 2. Clipville
git clone https://github.com/staux-dev/clipville.git /root/clipville/src
CV_PAPERCLIP_MODULES=/path/to/paperclip/node_modules bash /root/clipville/src/build.sh
```

`CV_PAPERCLIP_MODULES` is the `node_modules` folder of your Paperclip install, the one that contains
`@paperclipai/plugin-sdk`. The build applies one patch to Habblaud, copies Clipville's own files, runs the tests,
compiles in a container (package install scripts are not run) and publishes the plugin to `/opt/clipville`. The
previous build is kept in `/opt/clipville.anterior`. Every path can be changed; see the top of `build.sh`. With
`CV_SO_MONTAR=1` it only builds, into `/root/clipville/out`, without publishing.

Then install it in Paperclip, as an instance admin:

```
POST /api/plugins/install
{"packageName": "/opt/clipville", "isLocalPath": true}
```

Open it from the **Clipville** button in Paperclip's top bar, or at `/<COMPANY-PREFIX>/clipville`. Then open the gear,
"Configure office…", to create your rooms and name your AI accounts.

### Updating

- If `plugin/manifest.js` did not change, rebuilding is enough: the new screen loads on the next page refresh.
- If the manifest changed (version or permissions), Paperclip has to read the plugin again. With **no agent running**,
  uninstall it **without** `purge` (`DELETE /api/plugins/<plugin id>`) and install it again as above. The plugin id,
  the address and the stored configuration and characters stay.
- **Do not use `POST /api/plugins/<id>/upgrade`.** Paperclip 2026.1117.0 refuses an update that asks for a new
  permission, and the attempt also disables the plugin.

## Things to know

- `/_plugins/clipville/ui/...` returns a 500 in Paperclip 2026.1117.0: the address needs the plugin id. The entry
  page and the toolbar button look it up by themselves.
- In Paperclip's "Streamlined UI" the left menu does not show plugin items, which is why the entry point is the
  top-bar button.
- Paperclip's plugin bridge also accepts agent API keys. Clipville's worker refuses agents, but if your agents can
  reach the Paperclip API, consider blocking non-GET requests to `/api/plugins` for them, as any other plugin you
  install may not.
- A plan usage card has numbers only after an agent on that account has run, and it changes when an agent runs. API
  key accounts have no 5-hour or weekly window, so they get no card. Codex accounts are not supported yet.
- Someone who only has Paperclip open, and not Clipville, does not show up in the row of faces: Paperclip does not
  track who is online.
- A person's face is drawn from their user id. To give someone a specific face, store a character under the key
  `user:<user id>` (it goes through Export and Import with the agents' characters). There is no face editor for people
  yet.
- Some Habblaud features do not apply here and are hidden: Claude Code session history, deliveries, subagent counter,
  terminal and demo mode.
- Code comments are in Brazilian Portuguese.

## Credits and license

Clipville is released under the MIT License (see `LICENSE`), © 2026 Staux Dev.

It is built on Habblaud 1.0.3, © 2026 Márcio Junior, MIT License, and bundles the Paperclip plugin SDK, © Paperclip
AI, MIT License. Both license texts ship inside the built package. Details in `NOTICE.md`.
